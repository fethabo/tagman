import { test, after } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Lift computation for the trailing-commit reorder against a real repo. Same
 * setup as tag-lookup.test.ts: `src/git/index.ts` binds simple-git to the cwd
 * at import time, so it is imported after chdir-ing into the temp repo.
 */
const originalCwd = process.cwd();
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "tagman-lift-"));
process.chdir(repo);

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(repo, { recursive: true, force: true });
});

function sh(...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf-8" }).trim();
}

function commit(file: string, message: string): string {
  fs.appendFileSync(path.join(repo, file), `${message}\n`);
  sh("add", ".");
  sh("commit", "-q", "-m", message);
  return sh("rev-parse", "HEAD");
}

sh("init", "-q", "-b", "main");
sh("config", "user.email", "test@example.com");
sh("config", "user.name", "test");
sh("config", "commit.gpgsign", "false");
sh("config", "core.autocrlf", "false");

const gitApi = await import("./index.js");

test("getLiftCommits / findMergeCommits", async (t) => {
  commit("pkg.txt", "feat: older");
  const base = commit("pkg.txt", "feat: selected");
  const docs = commit("docs.txt", "docs: trailing");
  const chore = commit("other.txt", "chore: trailing");

  await t.test("linear history: oldest first, no merges", async () => {
    assert.deepStrictEqual(await gitApi.getLiftCommits(base), { hashes: [docs, chore], hasMerges: false });
    assert.deepStrictEqual(await gitApi.findMergeCommits([docs, chore]), []);
  });

  // base ── docs ── chore ─────── M
  //                  \           /
  //                   └─ f1 ── f2
  sh("checkout", "-q", "-b", "feature");
  const f1 = commit("other.txt", "fix: f1");
  commit("other.txt", "fix: f2");
  sh("checkout", "-q", "main");
  commit("docs.txt", "docs: more");
  sh("merge", "-q", "--no-ff", "-m", "Merge branch 'feature'", "feature");
  const merge = sh("rev-parse", "HEAD");

  await t.test("a merge in the range is reported", async () => {
    const lift = await gitApi.getLiftCommits(base);
    assert.strictEqual(lift.hasMerges, true);
    assert.ok(lift.hashes.includes(merge) && lift.hashes.includes(f1));
    // The bug this guards against: `HEAD~N` walks first parents only, and the
    // first-parent distance to the base is shorter than N, so it overshoots.
    const firstParentDistance = Number(sh("rev-list", "--count", "--first-parent", `${base}..HEAD`));
    assert.ok(firstParentDistance < lift.hashes.length);
  });

  await t.test("findMergeCommits returns only the merges", async () => {
    const lift = await gitApi.getLiftCommits(base);
    assert.deepStrictEqual(await gitApi.findMergeCommits(lift.hashes), [merge]);
    assert.deepStrictEqual(await gitApi.findMergeCommits([]), []);
  });
});
