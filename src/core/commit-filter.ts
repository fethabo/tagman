import { commitType, isBreaking } from "./commits.js";

/** The fields of a commit the type filters look at. */
export interface FilterableCommit {
  message: string;
  body?: string;
  isMerge?: boolean;
}

/** Default of `commits.relevant` in tagman.config.json. */
export const DEFAULT_RELEVANT_TYPES = ["feat", "fix", "perf"];

function fullMessage(commit: FilterableCommit): string {
  return commit.body ? `${commit.message}\n\n${commit.body}` : commit.message;
}

function normalize(types: readonly string[]): Set<string> {
  return new Set(types.map(type => type.trim().toLowerCase()));
}

/**
 * Drops the commits whose type is in `exclude` (`commits.exclude`, #63/#69).
 * A breaking commit is never dropped, whatever its type.
 */
export function excludeCommits<T extends FilterableCommit>(commits: T[], exclude: readonly string[] = []): T[] {
  if (exclude.length === 0) return commits;
  const excluded = normalize(exclude);
  return commits.filter(c => !excluded.has(commitType(c)) || isBreaking(fullMessage(c)));
}

/**
 * Builds the predicate of the [f] "relevant only" view (#69): a commit is
 * relevant when its type is in `relevant` (`commits.relevant`) or it is breaking.
 */
export function relevanceFilter(relevant: readonly string[] = DEFAULT_RELEVANT_TYPES): (commit: FilterableCommit) => boolean {
  const types = normalize(relevant);
  return commit => types.has(commitType(commit)) || isBreaking(fullMessage(commit));
}
