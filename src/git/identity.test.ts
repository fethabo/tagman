import { test, after } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * getGitIdentity against a real repo (#79): it must report what git will use,
 * including environment variables that override the config. `src/git/index.ts`
 * binds its simple-git instance to the cwd at import time, so the module is
 * imported dynamically after chdir-ing into the temp repo; node:test runs each
 * file in its own process, so the chdir and env changes do not leak.
 */
const originalCwd = process.cwd();
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "tagman-identity-"));
process.chdir(repo);

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(repo, { recursive: true, force: true });
});

function sh(...args: string[]): void {
  execFileSync("git", args, { cwd: repo });
}

sh("init", "-q");
sh("config", "user.name", "t");
sh("config", "user.email", "t@t");
for (const v of ["GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"]) {
  delete process.env[v];
}

const gitApi = await import("./index.js");

test("getGitIdentity", async (t) => {
  await t.test("reads the repo-local identity", async () => {
    assert.deepStrictEqual(await gitApi.getGitIdentity(), {
      author: { name: "t", email: "t@t" },
      committer: { name: "t", email: "t@t" },
    });
  });

  await t.test("environment variables win over the config", async () => {
    process.env.GIT_AUTHOR_NAME = "ci";
    process.env.GIT_AUTHOR_EMAIL = "ci@empresa.com";
    try {
      const identity = await gitApi.getGitIdentity();
      assert.deepStrictEqual(identity?.author, { name: "ci", email: "ci@empresa.com" });
      assert.deepStrictEqual(identity?.committer, { name: "t", email: "t@t" });
    } finally {
      delete process.env.GIT_AUTHOR_NAME;
      delete process.env.GIT_AUTHOR_EMAIL;
    }
  });
});
