import { simpleGit, SimpleGit } from "simple-git";
import semver from "semver";
import { tagGlobs, parseTagVersion, type TagScheme } from "../core/tag-scheme.js";
import { parseGitIdent, type GitIdent } from "../core/identity.js";
import {
  IDENTITY_ENV_ALLOWLIST,
  NETWORK_CONFIG_ALLOWLIST,
  NETWORK_ENV_ALLOWLIST,
  sanitizedEnv,
} from "./git-env.js";

/**
 * Milliseconds of silence (no stdout/stderr) after which simple-git forcibly
 * kills a git process. Turns an otherwise-eternal network hang (unreachable
 * remote, VPN, credential prompt) into a rejected promise we can catch.
 */
const NETWORK_TIMEOUT_MS = 15000;

/**
 * Shared instance for local operations. simple-git >= 4 drops ambient `GIT_*`
 * variables from the child, so the author/committer identity is allow-listed
 * explicitly: CI and headless runs rely on it for `commit` and `tag -a`.
 */
export const git: SimpleGit = simpleGit({
  timeout: { block: NETWORK_TIMEOUT_MS },
  allowEnvironment: [...IDENTITY_ENV_ALLOWLIST],
});

/**
 * Builds an ephemeral simple-git instance for network operations (fetch/push).
 * - Applies the block timeout so the process can never hang forever.
 * - Sets GIT_TERMINAL_PROMPT=0 so a missing credential fails fast instead of
 *   blocking on an interactive Username/Password prompt with no stdin.
 * - Uses SSH BatchMode so an unknown host / passphrase prompt fails fast too.
 *
 * A fresh instance (not the shared `git`) is used because `.env()` REPLACES the
 * child's entire environment; mutating the shared instance would leak this env
 * into unrelated local operations (git.log, git.status, ...).
 *
 * simple-git >= 4 rejects the task if a guarded variable (`GIT_*`, `EDITOR`,
 * ...) reaches `.env()` unless it is allow-listed. The ambient ones are
 * therefore stripped (`sanitizedEnv`) and only the variables tagman injects on
 * purpose are allowed, so an ambient `EDITOR`, `GIT_ASKPASS` or `GIT_SSH_COMMAND`
 * can neither break the operation nor override these settings.
 */
export function networkGit(extraEnv?: Record<string, string>): SimpleGit {
  return simpleGit({
    timeout: { block: NETWORK_TIMEOUT_MS },
    allowEnvironment: [...NETWORK_ENV_ALLOWLIST],
    allowConfig: [...NETWORK_CONFIG_ALLOWLIST],
  }).env({
    ...sanitizedEnv(),
    GIT_TERMINAL_PROMPT: "0",
    GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new",
    ...extraEnv,
  });
}

/**
 * Builds the environment that injects a GitHub token as the HTTP Authorization
 * header for git-over-HTTPS, using git's env-based config (git >= 2.31). This
 * keeps the token OUT of `ps` args and OUT of `.git/config`/disk — the token
 * only ever lives in the child process environment. Every key here must be in
 * NETWORK_ENV_ALLOWLIST / NETWORK_CONFIG_ALLOWLIST (`git-env.ts`).
 */
export function tokenAuthEnv(token: string): Record<string, string> {
  const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
  return {
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.extraHeader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/**
 * Classifies a failed network git operation into a coarse reason, without ever
 * surfacing the raw token or command. Used to explain why a remote check could
 * not be completed.
 */
function classifyRemoteError(error: unknown): "timeout" | "auth" | "error" {
  const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
  if (msg.includes("timeout")) return "timeout";
  if (
    msg.includes("authentication") ||
    msg.includes("could not read username") ||
    msg.includes("could not read password") ||
    msg.includes("terminal prompts disabled") ||
    msg.includes("permission denied") ||
    msg.includes("403")
  ) {
    return "auth";
  }
  return "error";
}

export interface CommitInfo {
  hash: string;
  date: string;
  message: string;
  body: string;
  author_name: string;
  author_email: string;
  /** More than one parent (#63). Optional: checkpoints and drafts saved before #63 lack it. */
  isMerge?: boolean;
}

export interface TagInfo {
  name: string;
  date: string;
  tagger: string;
}

export async function hasUncommittedChanges(): Promise<boolean> {
  const status = await git.status();
  return !status.isClean();
}

type PackageTag = { tag: string; version: string };

/**
 * Lists the release tags of a package under the configured scheme (#74), sorted
 * by semver descending (highest first). Sorting happens in JS because git's
 * `--sort=-v:refname` doesn't understand pre-release suffixes (it ranks
 * `1.2.0-beta.3` above `1.2.0`), which made the scan baseline regress to an old
 * pre-release tag after a graduation (#62). Tags that are not semver release
 * tags of the package are discarded — including when used as `^tag` exclusions,
 * where an unrelated tag (`2fa-setup`) would hide unreleased commits.
 */
async function listPackageTags(packageName: string, tagName: TagScheme): Promise<PackageTag[]> {
  const raw = await git.raw(["tag", "-l", ...tagGlobs(packageName, tagName)]);
  return raw
    .split("\n")
    .filter(Boolean)
    .flatMap(tag => {
      const version = parseTagVersion(tag, packageName, tagName);
      return version === null ? [] : [{ tag, version }];
    })
    .sort((a, b) => semver.rcompare(a.version, b.version));
}

/**
 * Gets the last release tag for a package (`name@version` or `version`,
 * per `tagName`). Returns null if no such tag exists.
 */
export async function getLastTagForPackage(packageName: string, tagName: TagScheme): Promise<string | null> {
  try {
    const tags = await listPackageTags(packageName, tagName);
    return tags.length > 0 ? tags[0].tag : null;
  } catch (error) {
    return null;
  }
}

/**
 * Returns the most recent non-prerelease tag for a package (e.g. "my-pkg@1.2.0"),
 * or null if no stable tag exists. Used to gather changelog commits for a graduation.
 */
export async function getLastStableTagForPackage(packageName: string, tagName: TagScheme): Promise<string | null> {
  try {
    const tags = await listPackageTags(packageName, tagName);
    return tags.find(({ version }) => semver.prerelease(version) === null)?.tag ?? null;
  } catch {
    return null;
  }
}

/**
 * Fetches remote tags and returns the highest stable (non-prerelease) version
 * for a package. Returns null if the remote is unavailable or no stable tag exists.
 * Uses a network-hardened git (timeout + no interactive prompts) so a missing
 * credential or unreachable remote fails fast instead of hanging.
 */
export async function getLatestRemoteStableVersion(packageName: string, tagName: TagScheme, token?: string | null): Promise<string | null> {
  try {
    await networkGit(token ? tokenAuthEnv(token) : undefined).fetch(["--tags", "--quiet"]);
    const tags = await listPackageTags(packageName, tagName);
    return tags.find(({ version }) => semver.prerelease(version) === null)?.version ?? null;
  } catch {
    return null;
  }
}

/**
 * Runs `git log <args>` and returns the commits tagman lists for selection:
 * release commits are dropped, and each commit is marked `isMerge` when it has
 * more than one parent (#63). Merges are detected with `git rev-list --merges`
 * over the same revisions and paths, so the detection never depends on the
 * commit message and the simple-git log parsing stays untouched.
 */
async function listCommits(args: string[]): Promise<CommitInfo[]> {
  const [log, mergesRaw] = await Promise.all([
    git.log(args),
    git.raw(["rev-list", "--merges", ...args]),
  ]);
  const merges = new Set(mergesRaw.split("\n").map(h => h.trim()).filter(Boolean));

  return log.all
    .filter(c => !c.message.startsWith("chore(release):") && !c.message.startsWith("chore(pre-release):"))
    .map(c => ({
      hash: c.hash,
      date: c.date,
      message: c.message,
      body: c.body,
      author_name: c.author_name,
      author_email: c.author_email,
      isMerge: merges.has(c.hash),
    }));
}

/**
 * Gets all commits that affected a specific path since a given tag.
 * If tag is null, gets all commits from the beginning.
 */
export async function getCommitsForPath(path: string, sinceTag: string | null): Promise<CommitInfo[]> {
  try {
    return await listCommits([sinceTag ? `${sinceTag}..HEAD` : "HEAD", "--", path]);
  } catch (error) {
    console.error(`Error getting commits for path ${path}:`, error);
    return [];
  }
}

/**
 * Gets commits that affected a specific path and are not reachable from ANY
 * existing tag of the package. A single `lastTag..HEAD` range is not enough in
 * repos with parallel pre-release channels (#62): the semver-highest tag can
 * belong to another branch's history, while the current branch's commits were
 * already released under its own channel tags — a single-tag baseline re-lists
 * them. Excluding every release tag of the package handles any branching topology.
 */
export async function getUnreleasedCommitsForPath(path: string, packageName: string, tagName: TagScheme): Promise<CommitInfo[]> {
  try {
    const tags = await listPackageTags(packageName, tagName);
    return await listCommits(["HEAD", ...tags.map(({ tag }) => `^${tag}`), "--", path]);
  } catch (error) {
    console.error(`Error getting unreleased commits for path ${path}:`, error);
    return [];
  }
}

/**
 * Gets all repo commits (no path filter) not reachable from any tag of the
 * package. Counterpart of getUnreleasedCommitsForPath for "extra" commits.
 */
export async function getUnreleasedRepoCommits(packageName: string, tagName: TagScheme): Promise<CommitInfo[]> {
  try {
    const tags = await listPackageTags(packageName, tagName);
    return await listCommits(["HEAD", ...tags.map(({ tag }) => `^${tag}`)]);
  } catch {
    return [];
  }
}

/**
 * Gets all commits in the repository since a given tag (no path filter).
 * Used to find commits that don't touch a specific package's directory.
 */
export async function getRepoCommitsSince(sinceTag: string | null): Promise<CommitInfo[]> {
  try {
    return await listCommits([sinceTag ? `${sinceTag}..HEAD` : "HEAD"]);
  } catch {
    return [];
  }
}

/**
 * Create a release commit
 */
export async function createReleaseCommit(files: string[], message: string): Promise<void> {
  await git.add(files);
  await git.commit(message);
}

/**
 * Create an annotated tag
 */
export async function createAnnotatedTag(tagName: string, message: string): Promise<void> {
  await git.addAnnotatedTag(tagName, message);
}

/**
 * Delete a local tag by name.
 */
export async function deleteLocalTag(tagName: string): Promise<void> {
  await git.tag(["-d", tagName]);
}

/**
 * Return true if a local tag with the given name already exists.
 */
export async function tagExists(tagName: string): Promise<boolean> {
  const out = await git.tag(["-l", tagName]);
  return out.trim().length > 0;
}

/**
 * Undo the last commit, keeping changes in the working tree (--mixed).
 */
export async function resetLastCommit(): Promise<void> {
  await git.reset(["HEAD~1", "--mixed"]);
}

/**
 * Result of checking how far the local branch is behind its upstream.
 * `verified` means the remote was reached; `unverified` means the check could
 * not be completed (and must NOT be treated as "in sync" silently).
 */
export type RemoteSyncResult =
  | { status: "verified"; behind: number }
  | { status: "unverified"; reason: "no-remote" | "timeout" | "auth" | "error" };

/**
 * Fetches remote tracking refs and reports how many commits the local branch is
 * behind its upstream. Network-hardened: the fetch runs with a timeout and with
 * interactive prompts disabled, so a missing credential or unreachable remote
 * returns `unverified` instead of hanging forever.
 *
 * When a token is supplied it is injected for HTTPS auth; the caller decides
 * whether to pass one (lazy read: only if already available, never prompt).
 *
 * A missing upstream tracking branch (fetch succeeds, `@{u}` unresolved) is
 * reported as `verified` with `behind: 0` — there is nothing to be behind of,
 * matching the previous non-noisy behavior for local-only branches.
 */
export async function checkRemoteSync(token?: string | null): Promise<RemoteSyncResult> {
  try {
    await networkGit(token ? tokenAuthEnv(token) : undefined).fetch(["--quiet", "--no-tags"]);
  } catch (error) {
    return { status: "unverified", reason: classifyRemoteError(error) };
  }

  try {
    const raw = await git.raw(["rev-list", "--count", "HEAD..@{u}"]);
    return { status: "verified", behind: parseInt(raw.trim(), 10) || 0 };
  } catch {
    // No upstream tracking branch configured — nothing to compare against.
    return { status: "verified", behind: 0 };
  }
}

/**
 * Commits a trailing-commit reorder would lift: `<base>..HEAD`, oldest first.
 * `hasMerges` is true when the range contains a merge commit. Such a range
 * cannot be reordered: the reset walks first parents only (`HEAD~N` would land
 * before `base`) and a merge cannot be cherry-picked without `-m`.
 */
export async function getLiftCommits(base: string): Promise<{ hashes: string[]; hasMerges: boolean }> {
  const [raw, merges] = await Promise.all([
    git.raw(["log", "--format=%H", `${base}..HEAD`]),
    git.raw(["rev-list", "--merges", `${base}..HEAD`]),
  ]);
  return {
    hashes: raw.trim().split("\n").filter(Boolean).reverse(),
    hasMerges: merges.trim().length > 0,
  };
}

/** The merge commits among `hashes` (commits with more than one parent). */
export async function findMergeCommits(hashes: string[]): Promise<string[]> {
  if (hashes.length === 0) return [];
  const raw = await git.raw(["rev-list", "--no-walk", "--merges", ...hashes]);
  return raw.trim().split("\n").filter(Boolean);
}

/**
 * Returns the set of commit hashes that are ahead of origin/<branch> (not yet pushed).
 * Returns null when the remote tracking branch doesn't exist (no remote configured),
 * which should be treated as "all commits are local — safe to reorder".
 */
export async function getNotPushedHashes(branch: string): Promise<Set<string> | null> {
  try {
    const raw = await git.raw(["log", "--format=%H", `origin/${branch}..HEAD`]);
    return new Set(raw.trim().split("\n").filter(Boolean));
  } catch {
    return null;
  }
}

/**
 * Returns the name of the current git branch.
 */
export async function getCurrentBranch(): Promise<string> {
  const branch = await git.branch();
  return branch.current;
}

/**
 * Return the full SHA of the current HEAD commit.
 */
export async function getHeadHash(): Promise<string> {
  return (await git.revparse(["HEAD"])).trim();
}

/**
 * The identities git will use for the release commit (author) and its tags
 * (committer, the tagger of `git tag -a`), exactly as git resolves them:
 * environment variables, repo config, global config. `git var` is used instead
 * of `git config user.*` because the latter misses `GIT_AUTHOR_*` and git's
 * own fallbacks. Returns null when git cannot resolve either identity — a
 * commit would fail too (#79).
 */
export async function getGitIdentity(): Promise<{ author: GitIdent; committer: GitIdent } | null> {
  try {
    const [author, committer] = await Promise.all([
      git.raw(["var", "GIT_AUTHOR_IDENT"]),
      git.raw(["var", "GIT_COMMITTER_IDENT"]),
    ]);
    const a = parseGitIdent(author);
    const c = parseGitIdent(committer);
    return a && c ? { author: a, committer: c } : null;
  } catch {
    return null;
  }
}

export type HeadInfo = {
  hash: string;
  /** First parent, or null for a root commit. */
  parent: string | null;
  /** Subject line (what simple-git's `log().latest.message` returns). */
  subject: string;
};

/**
 * HEAD's hash, first parent and subject in one call. Used to tell the release
 * commit of this run apart from an earlier release of the same packages, whose
 * subject is identical.
 */
export async function getHeadInfo(): Promise<HeadInfo> {
  const raw = await git.raw(["log", "-1", "--format=%H%n%P%n%s", "HEAD"]);
  const [hash = "", parents = "", ...subject] = raw.replace(/\n$/, "").split("\n");
  return {
    hash: hash.trim(),
    parent: parents.trim().split(" ")[0] || null,
    subject: subject.join("\n"),
  };
}

/**
 * Push the current branch and the given tags to origin, with explicit refs.
 * Not `--follow-tags`: that also pushes every older local annotated tag
 * reachable from the branch, so one stale tag the remote rejects (e.g. a
 * ruleset forbidding re-created tags) fails every later release push.
 * Network-hardened so it fails fast (instead of hanging on a credential
 * prompt) when auth is missing. An optional GitHub token is injected for
 * HTTPS remotes; SSH remotes and remotes with a working credential helper
 * ignore it.
 */
export async function pushRelease(tags: string[], token?: string | null): Promise<void> {
  const branch = await git.branch();
  await networkGit(token ? tokenAuthEnv(token) : undefined)
    .push("origin", branch.current, tags.map(tag => `refs/tags/${tag}`));
}

/**
 * List all local git tags, sorted by version descending.
 * Optionally filtered by a glob pattern (e.g. "my-pkg@*").
 */
export async function listAllTags(pattern?: string): Promise<string[]> {
  try {
    const args = pattern
      ? ["tag", "-l", pattern, "--sort=-v:refname"]
      : ["tag", "-l", "--sort=-v:refname"];
    const output = await git.raw(args);
    return output.split("\n").filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * List all local git tags with metadata (date, tagger), sorted by creation date descending.
 * Uses a single git call with --format to avoid N+1 round-trips.
 */
export async function listTagsWithMeta(): Promise<TagInfo[]> {
  try {
    const SEP = "\x1f";
    const format = `%(refname:short)${SEP}%(creatordate:short)${SEP}%(taggername)`;
    const output = await git.raw(["tag", "-l", `--sort=-creatordate`, `--format=${format}`]);
    return output
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const parts = line.split(SEP);
        return {
          name: parts[0] ?? line,
          date: parts[1] ?? "",
          tagger: parts[2] ?? "",
        };
      });
  } catch {
    return [];
  }
}

/**
 * Get the annotation body of an annotated tag.
 * Falls back to empty string if the tag is lightweight or not found.
 */
export async function getTagAnnotation(tagName: string): Promise<string> {
  try {
    const raw = await git.raw(["tag", "-l", "--format=%(contents)", tagName]);
    return raw.trim();
  } catch {
    return "";
  }
}

export interface GitHubRemoteInfo {
  owner: string;
  repo: string;
  /** Transport used by the origin remote — determines whether token-based
   * HTTPS auth applies (only meaningful for "https"). */
  protocol: "https" | "ssh";
}

/**
 * Parse the GitHub owner, repo and transport from the origin remote URL.
 * Supports HTTPS (https://github.com/owner/repo.git) and SSH (git@github.com:owner/repo.git).
 * Returns null if origin is not a GitHub remote or cannot be parsed.
 */
export async function getGitHubRemoteInfo(): Promise<GitHubRemoteInfo | null> {
  try {
    const remotes = await git.getRemotes(true);
    const origin = remotes.find(r => r.name === "origin");
    const url = origin?.refs?.fetch ?? "";

    const https = url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
    if (https) return { owner: https[1], repo: https[2], protocol: "https" };

    const ssh = url.match(/git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/);
    if (ssh) return { owner: ssh[1], repo: ssh[2], protocol: "ssh" };

    return null;
  } catch {
    return null;
  }
}
