import { test } from "node:test";
import assert from "node:assert";
import {
  IDENTITY_ENV_ALLOWLIST,
  NETWORK_ENV_ALLOWLIST,
  isGuardedEnvKey,
  sanitizedEnv,
} from "./git-env.js";

test("isGuardedEnvKey: protects GIT_* and the editor/pager/askpass family, case-insensitively", () => {
  for (const key of [
    "GIT_DIR",
    "git_askpass",
    "GIT_SSH_COMMAND",
    "EDITOR",
    "Visual",
    "PAGER",
    "SSH_ASKPASS",
    "PREFIX",
  ]) {
    assert.equal(isGuardedEnvKey(key), true, key);
  }
});

test("isGuardedEnvKey: leaves ordinary variables alone", () => {
  for (const key of ["PATH", "HOME", "SSH_AUTH_SOCK", "HTTPS_PROXY", "GITHUB_TOKEN", "EDITORCONFIG"]) {
    assert.equal(isGuardedEnvKey(key), false, key);
  }
});

test("sanitizedEnv: drops guarded and undefined values, keeps the rest", () => {
  const env = sanitizedEnv({
    PATH: "/bin",
    HOME: "/home/x",
    SSH_AUTH_SOCK: "/tmp/agent",
    EDITOR: "vim",
    GIT_ASKPASS: "/bin/ask",
    GIT_AUTHOR_NAME: "someone",
    PAGER: "less",
    UNSET: undefined,
  });
  assert.deepEqual(env, { PATH: "/bin", HOME: "/home/x", SSH_AUTH_SOCK: "/tmp/agent" });
});

test("allowlists only name variables simple-git guards, and never overlap in meaning", () => {
  for (const key of [...NETWORK_ENV_ALLOWLIST, ...IDENTITY_ENV_ALLOWLIST]) {
    assert.equal(isGuardedEnvKey(key), true, `${key} is guarded, so it must be allow-listed`);
  }
  const identity = new Set<string>(IDENTITY_ENV_ALLOWLIST);
  for (const key of NETWORK_ENV_ALLOWLIST) {
    assert.equal(identity.has(key), false, `${key} must not be in both lists`);
  }
});
