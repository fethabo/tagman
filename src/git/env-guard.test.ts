import { test, after, before } from "node:test";
import assert from "node:assert";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * simple-git >= 4 guards the child environment (`GIT_*`, `EDITOR`, ...). These
 * tests run real git against temp repos with a hostile ambient environment and
 * check that tagman's network and local operations still behave. `src/git/index.ts`
 * binds its simple-git instance to the cwd at import time, so it is imported
 * dynamically after chdir-ing into the temp repo (node:test isolates each file
 * in its own process, so neither the chdir nor the env changes leak).
 */
const originalCwd = process.cwd();
const originalEnv = { ...process.env };
const root = fs.mkdtempSync(path.join(os.tmpdir(), "tagman-envguard-"));
const home = path.join(root, "home");
const remote = path.join(root, "remote.git");
const repo = path.join(root, "repo");
fs.mkdirSync(home);
fs.mkdirSync(repo);

// Isolate from the developer's global git config so identity must come from env.
process.env.HOME = home;
process.env.USERPROFILE = home;
process.env.XDG_CONFIG_HOME = path.join(home, ".config");

const warnings: Array<{ code?: string; message: string }> = [];
process.on("warning", (w) => warnings.push({ code: (w as { code?: string }).code, message: w.message }));

function sh(cwd: string, ...args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf-8" }).trim();
}

type GitModule = typeof import("./index.js");
let mod: GitModule;

before(async () => {
  sh(root, "init", "-q", "--bare", remote);
  sh(repo, "init", "-q");
  sh(repo, "config", "user.email", "seed@example.com");
  sh(repo, "config", "user.name", "seed");
  fs.writeFileSync(path.join(repo, "file.txt"), "seed\n");
  sh(repo, "add", ".");
  sh(repo, "commit", "-q", "-m", "seed");
  sh(repo, "remote", "add", "origin", remote);
  sh(repo, "push", "-q", "-u", "origin", "HEAD");
  process.chdir(repo);
  mod = await import("./index.js");
});

after(() => {
  process.chdir(originalCwd);
  for (const key of Object.keys(process.env)) if (!(key in originalEnv)) delete process.env[key];
  Object.assign(process.env, originalEnv);
  fs.rmSync(root, { recursive: true, force: true });
});

function withEnv(vars: Record<string, string>, fn: () => Promise<void>): Promise<void> {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    process.env[k] = v;
  }
  return fn().finally(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
}

test("network fetch succeeds with EDITOR, VISUAL, PAGER, GIT_ASKPASS and GIT_DIR-like noise in the environment", async () => {
  await withEnv(
    {
      EDITOR: "vim",
      VISUAL: "vim",
      PAGER: "less",
      GIT_ASKPASS: "/nonexistent/askpass",
      GIT_PAGER: "cat",
      GIT_AUTHOR_NAME: "ambient",
    },
    async () => {
      await mod.networkGit().fetch(["--quiet", "--no-tags"]);
      const result = await mod.checkRemoteSync();
      assert.equal(result.status, "verified");
    },
  );
});

test("network instance ignores an ambient GIT_SSH_COMMAND and uses tagman's own", async () => {
  const marker = path.join(root, "ambient-ssh-ran");
  const script = path.join(root, "ambient-ssh.sh");
  fs.writeFileSync(script, `#!/bin/sh\ntouch "${marker.replace(/\\/g, "/")}"\nexit 1\n`, { mode: 0o755 });
  const sshRepo = path.join(root, "ssh-repo");
  fs.mkdirSync(sshRepo);
  sh(sshRepo, "init", "-q");
  sh(sshRepo, "remote", "add", "origin", "ssh://127.0.0.1:1/nowhere.git");

  const previous = process.cwd();
  process.chdir(sshRepo);
  try {
    await withEnv({ GIT_SSH_COMMAND: `sh "${script.replace(/\\/g, "/")}"` }, async () => {
      // The fetch must fail (nothing listens on port 1) without ever running the ambient command.
      await assert.rejects(() => mod.networkGit().cwd(sshRepo).fetch(["--quiet"]));
    });
  } finally {
    process.chdir(previous);
  }
  assert.equal(fs.existsSync(marker), false, "the ambient GIT_SSH_COMMAND must not be inherited");
});

test("token injection through GIT_CONFIG_* is accepted and raises no config warning", async () => {
  warnings.length = 0;
  await mod.networkGit(mod.tokenAuthEnv("ghp_faketoken123")).fetch(["--quiet", "--no-tags"]);
  const configWarnings = warnings.filter((w) => w.code === "SIMPLE_GIT_UNLISTED_CONFIG");
  assert.deepEqual(configWarnings, []);
  for (const w of warnings) assert.ok(!w.message.includes("ghp_faketoken123"), "token leaked in a warning");
});

test("a failing authenticated operation never surfaces the token", async () => {
  const bad = path.join(root, "bad-remote");
  fs.mkdirSync(bad);
  sh(bad, "init", "-q");
  sh(bad, "remote", "add", "origin", path.join(root, "does-not-exist.git"));
  await assert.rejects(
    () => mod.networkGit(mod.tokenAuthEnv("ghp_faketoken123")).cwd(bad).fetch(["--quiet"]),
    (err: Error) => {
      assert.ok(!err.message.includes("ghp_faketoken123"));
      const basic = Buffer.from("x-access-token:ghp_faketoken123").toString("base64");
      assert.ok(!err.message.includes(basic));
      return true;
    },
  );
});

test("only http.extraHeader may be injected through the environment", async () => {
  await assert.rejects(() =>
    mod
      .networkGit({
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "core.hooksPath",
        GIT_CONFIG_VALUE_0: path.join(root, "hooks"),
      })
      .fetch(["--quiet", "--no-tags"]),
  );
});

test("commit and annotated tag use the identity given through GIT_AUTHOR_* / GIT_COMMITTER_*", async () => {
  const idRepo = path.join(root, "identity-repo");
  fs.mkdirSync(idRepo);
  sh(idRepo, "init", "-q");
  fs.writeFileSync(path.join(idRepo, "a.txt"), "a\n");
  // The shared `git` instance is bound to the cwd it was created in, so point it at the new repo.
  await withEnv(
    {
      GIT_AUTHOR_NAME: "Env Author",
      GIT_AUTHOR_EMAIL: "author@env.test",
      GIT_COMMITTER_NAME: "Env Committer",
      GIT_COMMITTER_EMAIL: "committer@env.test",
    },
    async () => {
      await mod.git.cwd(idRepo);
      await mod.createReleaseCommit(["a.txt"], "chore(release): identity");
      await mod.createAnnotatedTag("identity@1.0.0", "identity tag");
    },
  );
  assert.equal(sh(idRepo, "log", "-1", "--format=%an|%ae|%cn|%ce"), "Env Author|author@env.test|Env Committer|committer@env.test");
  assert.equal(sh(idRepo, "for-each-ref", "--format=%(taggername)|%(taggeremail)", "refs/tags/identity@1.0.0"), "Env Committer|<committer@env.test>");
});
