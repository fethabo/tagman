import { test } from "node:test";
import assert from "node:assert";
import { excludeCommits, relevanceFilter } from "./commit-filter.js";
import { tagmanConfigSchema } from "../config.js";

const c = (message: string, extra: { body?: string; isMerge?: boolean } = {}) => ({ message, body: "", ...extra });

test("excludeCommits (#63, #69)", async (t) => {
  const feat = c("feat: a");
  const merge = c("Merge pull request #1 from org/x", { isMerge: true });
  const fix = c("fix: b");
  const docs = c("docs: c");
  const loose = c("arreglo rápido");

  await t.test("without exclude, nothing is dropped", () => {
    assert.deepStrictEqual(excludeCommits([feat, merge, fix]), [feat, merge, fix]);
    assert.deepStrictEqual(excludeCommits([feat, merge, fix], []), [feat, merge, fix]);
  });

  await t.test("excludes merges by parent count", () => {
    assert.deepStrictEqual(excludeCommits([feat, merge, fix], ["merge"]), [feat, fix]);
  });

  await t.test("excludes conventional types case-insensitively", () => {
    assert.deepStrictEqual(excludeCommits([feat, docs, c("Docs: d")], ["DOCS"]), [feat]);
  });

  await t.test("excludes non-conventional commits with `other`", () => {
    assert.deepStrictEqual(excludeCommits([feat, loose, merge], ["other"]), [feat, merge]);
  });

  await t.test("never excludes a breaking commit", () => {
    const bang = c("chore!: drop node 18");
    const note = c("chore: drop y", { body: "BREAKING CHANGE: y is gone" });
    assert.deepStrictEqual(excludeCommits([bang, note, c("chore: z")], ["chore"]), [bang, note]);
  });

  await t.test("unknown types match nothing", () => {
    assert.deepStrictEqual(excludeCommits([feat, fix], ["nope"]), [feat, fix]);
  });
});

test("relevanceFilter (#69)", async (t) => {
  await t.test("defaults to feat, fix and perf", () => {
    const isRelevant = relevanceFilter();
    assert.deepStrictEqual(
      ["feat: a", "fix: b", "perf: c", "docs: d", "chore: e", "arreglo"].map(m => isRelevant(c(m))),
      [true, true, true, false, false, false],
    );
    assert.strictEqual(isRelevant(c("feat: merged", { isMerge: true })), false);
  });

  await t.test("uses the configured types", () => {
    const isRelevant = relevanceFilter(["feat"]);
    assert.strictEqual(isRelevant(c("feat: a")), true);
    assert.strictEqual(isRelevant(c("fix: b")), false);
  });

  await t.test("a breaking commit is always relevant", () => {
    assert.strictEqual(relevanceFilter(["feat"])(c("docs!: rewrite the api docs")), true);
  });
});

test("commits config (#63, #69)", async (t) => {
  await t.test("accepts exclude/relevant and fills defaults", () => {
    const parsed = tagmanConfigSchema.parse({ commits: { exclude: ["merge"] } });
    assert.deepStrictEqual(parsed.commits, { exclude: ["merge"], relevant: ["feat", "fix", "perf"] });
  });

  await t.test("rejects an unknown key inside commits", () => {
    assert.strictEqual(tagmanConfigSchema.safeParse({ commits: { ignoreMerge: true } }).success, false);
  });

  await t.test("commits stays optional", () => {
    assert.strictEqual(tagmanConfigSchema.parse({}).commits, undefined);
  });
});
