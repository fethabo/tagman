/**
 * Environment and config policy for the simple-git child processes.
 *
 * simple-git >= 4 treats some environment variables as dangerous: any `GIT_*`
 * plus `EDITOR`, `VISUAL`, `PAGER`, `SSH_ASKPASS` and `PREFIX`. Ambient values
 * are silently dropped, and passing one through `.env()` without naming it in
 * `allowEnvironment` rejects the task. This module is the single place that
 * states which of those tagman needs on purpose.
 */

const GUARDED_EXACT = new Set(["editor", "visual", "pager", "ssh_askpass", "prefix"]);

/** True for the variable names simple-git's environment guard protects. */
export function isGuardedEnvKey(key: string): boolean {
  const k = key.toLowerCase().trim();
  return k.startsWith("git_") || GUARDED_EXACT.has(k);
}

/**
 * What tagman injects into network operations on purpose: no interactive
 * prompts, non-interactive SSH, and (with a token) the env-based git config
 * that carries the HTTP authorization header.
 */
export const NETWORK_ENV_ALLOWLIST = [
  "GIT_TERMINAL_PROMPT",
  "GIT_SSH_COMMAND",
  "GIT_CONFIG_COUNT",
  "GIT_CONFIG_KEY_0",
  "GIT_CONFIG_VALUE_0",
] as const;

/** The only config key tagman is allowed to inject through the environment. */
export const NETWORK_CONFIG_ALLOWLIST = ["http.extraHeader"] as const;

/**
 * Author/committer identity from the environment, so `commit` and `tag -a`
 * work in CI and headless runs where the repository has no `user.name`.
 */
export const IDENTITY_ENV_ALLOWLIST = [
  "GIT_AUTHOR_NAME",
  "GIT_AUTHOR_EMAIL",
  "GIT_AUTHOR_DATE",
  "GIT_COMMITTER_NAME",
  "GIT_COMMITTER_EMAIL",
  "GIT_COMMITTER_DATE",
] as const;

/**
 * Copy of the ambient environment without the guarded variables (and without
 * undefined values). `.env()` REPLACES the child's whole environment, so the
 * rest (PATH, HOME, SSH_AUTH_SOCK, proxies, ...) must be carried over.
 */
export function sanitizedEnv(
  base: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(base)) {
    if (value === undefined || isGuardedEnvKey(key)) continue;
    out[key] = value;
  }
  return out;
}
