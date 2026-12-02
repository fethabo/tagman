import { test, after } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * pushRelease publishes the branch and only the release's own tags, never every
 * reachable local tag (`--follow-tags`). The bare remote has an `update` hook
 * that rejects one old tag, like a GitHub ruleset that forbids re-creating a
 * deleted tag: with `--follow-tags` that stale tag failed every later push.
 *
 * `src/git/index.ts` binds its simple-git instance to the cwd at import time,
 * so the module is imported dynamically after chdir-ing into the temp repo.
 */
const originalCwd = process.cwd();
const root = fs.mkdtempSync(path.join(os.tmpdir(), "tagman-push-"));
const remote = path.join(root, "remote.git");
const repo = path.join(root, "repo");
fs.mkdirSync(repo);
process.chdir(repo);

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(root, { recursive: true, force: true });
});

function sh(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf-8" }).trim();
}

function commit(message: string): string {
  fs.appendFileSync(path.join(repo, "file.txt"), `${message}\n`);
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", message);
  return sh(repo, "rev-parse", "HEAD");
}

sh(root, "init", "-q", "--bare", remote);
const hook = path.join(remote, "hooks", "update");
fs.writeFileSync(hook, '#!/bin/sh\n[ "$1" = "refs/tags/pkg@0.1.0" ] && exit 1\nexit 0\n');
fs.chmodSync(hook, 0o755);

sh(repo, "init", "-q");
sh(repo, "config", "user.email", "test@example.com");
sh(repo, "config", "user.name", "test");
sh(repo, "config", "commit.gpgsign", "false");
sh(repo, "config", "tag.gpgsign", "false");
sh(repo, "config", "core.autocrlf", "false");
sh(repo, "remote", "add", "origin", remote);

const gitApi = await import("./index.js");

test("pushRelease and getHeadInfo", async (t) => {
  const base = commit("feat: a");
  sh(repo, "tag", "-a", "pkg@0.1.0", "-m", "stale tag the remote rejects");
  const release = commit("chore(release): [pkg]");
  sh(repo, "tag", "-a", "pkg@0.2.0", "-m", "pkg@0.2.0");
  const branch = sh(repo, "branch", "--show-current");

  await t.test("getHeadInfo returns hash, first parent and subject", async () => {
    assert.deepStrictEqual(await gitApi.getHeadInfo(), {
      hash: release,
      parent: base,
      subject: "chore(release): [pkg]",
    });
  });

  await t.test("pushes the branch and only the given tags", async () => {
    await gitApi.pushRelease(["pkg@0.2.0"]);
    assert.strictEqual(sh(remote, "rev-parse", `refs/heads/${branch}`), release);
    const remoteTags = sh(remote, "tag", "-l").split("\n").filter(Boolean);
    assert.deepStrictEqual(remoteTags, ["pkg@0.2.0"]);
  });
});
