import { CommitParser } from "conventional-commits-parser";
import semver from "semver";

export type SemverBump = "patch" | "minor" | "major";

export interface ParsedCommit {
  type: string | null;
  scope: string | null;
  subject: string | null;
  header: string | null;
  body: string | null;
  footer: string | null;
  notes: { title: string; text: string }[];
  references: any[];
}

const parser = new CommitParser();

export function parseCommitMessage(message: string): ParsedCommit {
  return parser.parse(message) as unknown as ParsedCommit;
}

/**
 * Whether a commit message declares a breaking change: a `!` that belongs to a
 * conventional header (`type!:` or `type(scope)!:`, not any incidental `!:` in
 * the body), a `BREAKING CHANGE` note, or the phrase anywhere in the message.
 */
export function isBreaking(message: string, parsed: ParsedCommit = parseCommitMessage(message)): boolean {
  const hasBreakingBang = /^[a-zA-Z]+(\([^)]*\))?!:/.test(message);
  return parsed.notes.some(note => note.title.toUpperCase() === "BREAKING CHANGE")
    || hasBreakingBang
    || message.toUpperCase().includes("BREAKING CHANGE");
}

/** Type token for a commit that has more than one parent, whatever its message. */
export const MERGE_TYPE = "merge";
/** Type token for a non-merge commit that is not conventional. */
export const OTHER_TYPE = "other";

/**
 * The single type of a listed commit (#63, #69): `merge` when it has more than
 * one parent, else its conventional type lowercased, else `other`.
 */
export function commitType(commit: { message: string; isMerge?: boolean }): string {
  if (commit.isMerge) return MERGE_TYPE;
  // The parser's default header pattern rejects the `type!:` breaking form.
  const type = parseCommitMessage(commit.message).type
    ?? /^([a-zA-Z]+)(?:\([^)]*\))?!:/.exec(commit.message)?.[1];
  return type?.toLowerCase() || OTHER_TYPE;
}

export function suggestBump(commits: string[]): SemverBump {
  let bump: SemverBump = "patch";

  for (const commitMsg of commits) {
    const parsed = parseCommitMessage(commitMsg);

    if (isBreaking(commitMsg, parsed)) {
      return "major"; // Major takes precedence, we can return early
    }

    // parsed.type is null when the commit doesn't follow conventional format; treat as non-feat
    if (parsed.type?.toLowerCase() === "feat") {
      bump = "minor";
    }
  }

  return bump;
}

/**
 * The bump the interactive bump prompt preselects for a package. `--yes`
 * without `--bump` takes exactly this value, so headless and interactive
 * defaults can never diverge (#71):
 * - a graduation candidate graduates;
 * - a pre-release continues its line (`hotfix` stays on the hotfix line);
 * - a stable version takes the bump suggested by its conventional commits.
 */
export function defaultBumpFor(opts: {
  isGraduation: boolean;
  currentVersion: string;
  suggested: SemverBump;
}): "graduate" | "hotfix" | "prerelease" | SemverBump {
  if (opts.isGraduation) return "graduate";
  const pre = semver.prerelease(opts.currentVersion);
  if (pre !== null) return String(pre[0]) === "hotfix" ? "hotfix" : "prerelease";
  return opts.suggested;
}
