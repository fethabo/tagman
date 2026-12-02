import fs from "node:fs/promises";
import path from "node:path";
import { fileExists } from "../utils/index.js";
import { WorkspacePackage } from "./workspace.js";
import { CommitInfo } from "../git/index.js";

export interface ReleaseState {
  pkg: WorkspacePackage;
  commits: CommitInfo[];
  changelogCommits?: CommitInfo[]; // full pre-release cycle commits for graduation CHANGELOG
  bump: "patch" | "minor" | "major" | "none" | "custom"
      | "premajor" | "preminor" | "prepatch" | "prerelease" | "graduate" | "hotfix";
  prereleaseChannel?: string;  // "alpha", "beta", "rc", or custom
  githubPrerelease?: boolean;  // overrides config.github.prerelease when set
  liftCommits?: string[];      // global commit hashes (oldest-first) to cherry-pick after release commit
  newVersion: string;
  tagMessage: string;
}

export interface Checkpoint {
  step: "writing" | "committing";
  state: [string, ReleaseState][]; // Serialized map
  origHead?: string;               // HEAD prior to a reorder's `reset --hard` (only when liftCommits present)
  /**
   * HEAD right before the release commit (saved with the "committing" step).
   * Identifies the release commit as "the child of this hash", since the
   * message alone repeats across releases of the same packages. Absent in
   * checkpoints written by older versions.
   */
  headBeforeCommit?: string;
}

export type ReleaseCommitState = "missing" | "present" | "unexpected";

/**
 * Decides whether the release commit of a checkpointed release already exists.
 * Pure, so resume and rollback share one rule and it can be tested without git.
 *
 * With `headBeforeCommit`: HEAD equal to it → the commit is missing; HEAD being
 * its direct child with the expected message → present; anything else means
 * HEAD moved outside tagman → unexpected. Without it (checkpoint from an older
 * version) only the message is compared, as before.
 */
export function classifyReleaseCommit(input: {
  head: string;
  headParent: string | null;
  headMessage: string;
  expectedMessage: string;
  headBeforeCommit?: string;
}): ReleaseCommitState {
  const { head, headParent, headMessage, expectedMessage, headBeforeCommit } = input;
  if (!headBeforeCommit) {
    return headMessage === expectedMessage ? "present" : "missing";
  }
  if (head === headBeforeCommit) return "missing";
  if (headParent === headBeforeCommit && headMessage === expectedMessage) return "present";
  return "unexpected";
}

const CHECKPOINT_FILE = path.join(process.cwd(), ".tagman-checkpoint.json");

const PRE_RELEASE_BUMPS = new Set<ReleaseState["bump"]>([
  "premajor", "preminor", "prepatch", "prerelease",
]);

/**
 * Build the release commit message from the plan. Pre-release bumps produce a
 * `chore(pre-release): [...]` subject; everything else (including `hotfix`, a
 * hot release by product decision) uses `chore(release): [...]`. Shared between
 * execution and rollback so both recognize the same commit.
 */
export function buildReleaseCommitMessage(state: Map<string, ReleaseState>): string {
  const pkgsArray = Array.from(state.keys());
  const isPreRelease = Array.from(state.values()).some(d => PRE_RELEASE_BUMPS.has(d.bump));
  return `chore(${isPreRelease ? "pre-release" : "release"}): [${pkgsArray.join(", ")}]`;
}

export async function hasCheckpoint(): Promise<boolean> {
  return await fileExists(CHECKPOINT_FILE);
}

export async function loadCheckpoint(): Promise<Checkpoint | null> {
  if (!(await hasCheckpoint())) return null;
  const content = await fs.readFile(CHECKPOINT_FILE, "utf-8");
  try {
    return JSON.parse(content) as Checkpoint;
  } catch {
    return null;
  }
}

export async function saveCheckpoint(
  step: "writing" | "committing",
  stateMap: Map<string, ReleaseState>,
  opts: { origHead?: string; headBeforeCommit?: string } = {},
): Promise<void> {
  const { origHead, headBeforeCommit } = opts;
  const data: Checkpoint = {
    step,
    state: Array.from(stateMap.entries()),
    ...(origHead ? { origHead } : {}),
    ...(headBeforeCommit ? { headBeforeCommit } : {}),
  };
  await fs.writeFile(CHECKPOINT_FILE, JSON.stringify(data, null, 2), "utf-8");
}

export async function clearCheckpoint(): Promise<void> {
  if (await hasCheckpoint()) {
    await fs.unlink(CHECKPOINT_FILE);
  }
}
