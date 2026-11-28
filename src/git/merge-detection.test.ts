import { test, after } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Merge detection in the commit listings (#63). Same setup as tag-lookup.test.ts:
 * `src/git/index.ts` binds simple-git to the cwd at import time, so it is
 * imported after chdir-ing into the temp repo.
 */
const originalCwd = process.cwd();
const repo = fs.mkdtempSync(path.join(os.tmpdir(), "tagman-merges-"));
process.chdir(repo);

after(() => {
  process.chdir(originalCwd);
  fs.rmSync(repo, { recursive: true, force: true });
});

function sh(...args: string[]): string {
  return execFileSync("git", args, { cwd: repo, encoding: "utf-8" }).trim();
}

function commit(file: string, message: string): string {
  fs.mkdirSync(path.dirname(path.join(repo, file)), { recursive: true });
  fs.appendFileSync(path.join(repo, file), `${message}\n`);
  sh("add", ".");
  sh("commit", "-q", "-m", message);
  return sh("rev-parse", "HEAD");
}

sh("init", "-q", "-b", "main");
sh("config", "user.email", "test@example.com");
sh("config", "user.name", "test");
sh("config", "commit.gpgsign", "false");
sh("config", "tag.gpgsign", "false");
sh("config", "core.autocrlf", "false");

const gitApi = await import("./index.js");

test("commit listings mark merge commits (#63)", async (t) => {
  // main: base ── docs ─────────── M (merge of feature)
  //          \                    /
  // feature:  └── feat: pkg ─────┘
  commit("pkg/a.txt", "chore: base");
  sh("tag", "-a", "pkg@1.0.0", "-m", "pkg@1.0.0");
  sh("checkout", "-q", "-b", "feature");
  const feat = commit("pkg/a.txt", "feat: pkg change");
  sh("checkout", "-q", "main");
  const docs = commit("README.md", "docs: readme");
  sh("merge", "-q", "--no-ff", "-m", "Merge branch 'feature'", "feature");
  const merge = sh("rev-parse", "HEAD");

  await t.test("repo-wide listing marks only the merge", async () => {
    const commits = await gitApi.getUnreleasedRepoCommits("pkg", "full");
    const byHash = new Map(commits.map(c => [c.hash, c.isMerge]));
    assert.deepStrictEqual(byHash, new Map([[merge, true], [docs, false], [feat, false]]));
  });

  await t.test("getRepoCommitsSince marks the merge too", async () => {
    const commits = await gitApi.getRepoCommitsSince("pkg@1.0.0");
    assert.deepStrictEqual(commits.filter(c => c.isMerge).map(c => c.hash), [merge]);
  });

  await t.test("path listing keeps the real commit unmarked", async () => {
    const commits = await gitApi.getUnreleasedCommitsForPath("pkg", "pkg", "full");
    assert.ok(commits.some(c => c.hash === feat && c.isMerge === false));
    assert.ok(commits.every(c => c.hash !== docs));
  });
});
