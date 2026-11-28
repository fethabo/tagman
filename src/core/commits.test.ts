import { test } from "node:test";
import assert from "node:assert";
import { suggestBump, defaultBumpFor, commitType, isBreaking } from "./commits.js";

test("suggestBump", async (t) => {
  await t.test("should return 'patch' for empty commit list", () => {
    assert.strictEqual(suggestBump([]), "patch");
  });

  await t.test("should return 'patch' for non-feat non-breaking commits", () => {
    const commits = [
      "fix: minor bug fix",
      "docs: update readme",
      "chore: update dependencies"
    ];
    assert.strictEqual(suggestBump(commits), "patch");
  });

  await t.test("should return 'minor' if at least one feat commit is present", () => {
    const commits = [
      "fix: minor bug fix",
      "feat: add new feature",
      "chore: update dependencies"
    ];
    assert.strictEqual(suggestBump(commits), "minor");
  });

  await t.test("should return 'major' if BREAKING CHANGE is in the message", () => {
    const commits = [
      "feat: add new feature\n\nBREAKING CHANGE: this is a breaking change",
      "fix: minor bug fix"
    ];
    assert.strictEqual(suggestBump(commits), "major");
  });

  await t.test("should return 'major' if !: is used", () => {
    const commits = [
      "feat!: add new feature with breaking change",
      "fix: minor bug fix"
    ];
    assert.strictEqual(suggestBump(commits), "major");
  });

  await t.test("should return 'major' even if feat commits are also present", () => {
    const commits = [
      "feat: add new feature",
      "feat!: breaking feature"
    ];
    assert.strictEqual(suggestBump(commits), "major");
  });

  await t.test("should return 'major' if BREAKING CHANGE is in the header", () => {
    const commits = [
      "fix: BREAKING CHANGE: something broke"
    ];
    assert.strictEqual(suggestBump(commits), "major");
  });

  await t.test("should return 'minor' for capitalized Feat: commit", () => {
    const commits = [
      "Feat: add new feature",
      "fix: minor bug fix"
    ];
    assert.strictEqual(suggestBump(commits), "minor");
  });

  await t.test("should return 'minor' for all-uppercase FEAT: commit", () => {
    const commits = [
      "FEAT: add new feature"
    ];
    assert.strictEqual(suggestBump(commits), "minor");
  });

  await t.test("should return 'major' for capitalized Feat! breaking commit", () => {
    const commits = [
      "Feat!: breaking change"
    ];
    assert.strictEqual(suggestBump(commits), "major");
  });
});

test("defaultBumpFor (#71: --yes without --bump)", async (t) => {
  await t.test("stable version takes the suggested bump", () => {
    const suggested = suggestBump(["feat: add thing"]);
    assert.strictEqual(defaultBumpFor({ isGraduation: false, currentVersion: "1.2.3", suggested }), "minor");
  });
  await t.test("pre-release with new commits continues its channel", () => {
    assert.strictEqual(defaultBumpFor({ isGraduation: false, currentVersion: "2.0.0-rc.1", suggested: "minor" }), "prerelease");
  });
  await t.test("hotfix pre-release stays on the hotfix line", () => {
    assert.strictEqual(defaultBumpFor({ isGraduation: false, currentVersion: "1.0.1-hotfix.0", suggested: "patch" }), "hotfix");
  });
  await t.test("graduation candidate graduates", () => {
    assert.strictEqual(defaultBumpFor({ isGraduation: true, currentVersion: "2.0.0-rc.3", suggested: "patch" }), "graduate");
  });
});

test("commitType (#63, #69)", async (t) => {
  await t.test("a commit with two parents is a merge whatever its message", () => {
    assert.strictEqual(commitType({ message: "Merge pull request #75 from org/rama", isMerge: true }), "merge");
    assert.strictEqual(commitType({ message: "feat: integra rama de pagos", isMerge: true }), "merge");
  });
  await t.test("a conventional commit takes its type lowercased", () => {
    assert.strictEqual(commitType({ message: "Docs(readme): corrige typo" }), "docs");
    assert.strictEqual(commitType({ message: "feat!: drop node 18", isMerge: false }), "feat");
  });
  await t.test("a non-conventional commit is other", () => {
    assert.strictEqual(commitType({ message: "arreglo rápido" }), "other");
    assert.strictEqual(commitType({ message: "Merge branch 'main' into x" }), "other");
  });
});

test("isBreaking", async (t) => {
  await t.test("detects the header bang, with or without scope", () => {
    assert.strictEqual(isBreaking("chore!: drop node 18"), true);
    assert.strictEqual(isBreaking("fix(api)!: change response"), true);
  });
  await t.test("detects a BREAKING CHANGE note", () => {
    assert.strictEqual(isBreaking("feat: x\n\nBREAKING CHANGE: removed y"), true);
  });
  await t.test("ignores a `!:` outside the header", () => {
    assert.strictEqual(isBreaking("docs: explain the `foo!: bar` syntax"), false);
    assert.strictEqual(isBreaking("feat: add thing"), false);
  });
});
