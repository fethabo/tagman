/**
 * Git identity shown before a release commits and tags (#79). Pure helpers, so
 * the parsing and the "looks like a test identity" rule are testable without git.
 */

export type GitIdent = { name: string; email: string };

/**
 * Parses the output of `git var GIT_AUTHOR_IDENT` / `GIT_COMMITTER_IDENT`:
 * `Name Surname <email> 1796224302 -0300`. Returns null if it does not match.
 */
export function parseGitIdent(raw: string): GitIdent | null {
  const m = raw.trim().match(/^(.*?)\s*<([^>]*)>\s+\d+\s+[-+]\d{4}$/);
  if (!m) return null;
  return { name: m[1], email: m[2] };
}

/**
 * True when the email looks like a placeholder: empty, without `@`, or whose
 * domain (after the last `@`) has no dot — `t@t`, `root@localhost`. Real
 * addresses and GitHub noreply emails always have a dotted domain.
 */
export function isPlaceholderEmail(email: string): boolean {
  const at = email.lastIndexOf("@");
  if (at === -1) return true;
  return !email.slice(at + 1).includes(".");
}

export function formatIdent({ name, email }: GitIdent): string {
  return `${name} <${email}>`;
}
