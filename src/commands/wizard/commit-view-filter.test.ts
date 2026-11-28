import { test } from "node:test";
import assert from "node:assert";
import { applyViewFilter, fullSelection, EMPTY_PLACEHOLDER } from "./commit-view-filter.js";

const opt = (value: string) => ({ value });
const all = ["feat", "docs", "fix", "chore"].map(opt);
const placeholder = opt(EMPTY_PLACEHOLDER);
const isRelevant = (v: string) => v === "feat" || v === "fix";
const base = { all, isRelevant, placeholder, hiddenSelected: [] as string[] };

test("applyViewFilter (#69)", async (t) => {
  await t.test("relevant only shows relevant options and counts the hidden ones", () => {
    const s = applyViewFilter({ ...base, relevantOnly: true, value: [] });
    assert.deepStrictEqual(s.options.map(o => o.value), ["feat", "fix"]);
    assert.strictEqual(s.hiddenCount, 2);
  });

  await t.test("a hidden selected commit moves to hiddenSelected, not out of the selection", () => {
    const s = applyViewFilter({ ...base, relevantOnly: true, value: ["feat", "docs"] });
    assert.deepStrictEqual(s.value, ["feat"]);
    assert.deepStrictEqual(s.hiddenSelected, ["docs"]);
    assert.deepStrictEqual(fullSelection(s.value, s.hiddenSelected).sort(), ["docs", "feat"]);
  });

  await t.test("turning the filter off restores hidden selections into the value", () => {
    const on = applyViewFilter({ ...base, relevantOnly: true, value: ["feat", "docs"] });
    const off = applyViewFilter({ ...base, relevantOnly: false, value: on.value, hiddenSelected: on.hiddenSelected });
    assert.deepStrictEqual(off.value, ["feat", "docs"]);
    assert.deepStrictEqual(off.hiddenSelected, []);
    assert.strictEqual(off.hiddenCount, 0);
  });

  await t.test("deselecting the visible commits keeps the hidden ones selected", () => {
    const on = applyViewFilter({ ...base, relevantOnly: true, value: ["feat", "docs", "fix", "chore"] });
    // [n] empties the prompt value, which only holds visible selections.
    assert.deepStrictEqual(fullSelection([], on.hiddenSelected).sort(), ["chore", "docs"]);
  });

  await t.test("selecting all visible commits keeps the hidden selection untouched", () => {
    const on = applyViewFilter({ ...base, relevantOnly: true, value: [] });
    // [a] sets the prompt value to the visible options.
    const selected = fullSelection(on.options.map(o => o.value), on.hiddenSelected);
    assert.deepStrictEqual(selected.sort(), ["feat", "fix"]);
  });

  await t.test("the cursor follows its commit when it stays visible", () => {
    assert.strictEqual(applyViewFilter({ ...base, relevantOnly: true, value: [], cursorValue: "fix" }).cursor, 1);
    assert.strictEqual(applyViewFilter({ ...base, relevantOnly: true, value: [], cursorValue: "docs" }).cursor, 0);
    assert.strictEqual(applyViewFilter({ ...base, relevantOnly: false, value: [], cursorValue: "chore" }).cursor, 3);
  });

  await t.test("nothing relevant leaves only the placeholder, never in the selection", () => {
    const s = applyViewFilter({ ...base, isRelevant: () => false, relevantOnly: true, value: ["docs", EMPTY_PLACEHOLDER] });
    assert.deepStrictEqual(s.options, [placeholder]);
    assert.deepStrictEqual(s.value, []);
    assert.deepStrictEqual(s.hiddenSelected, ["docs"]);
    assert.strictEqual(s.hiddenCount, 4);
  });

  await t.test("is idempotent", () => {
    const once = applyViewFilter({ ...base, relevantOnly: true, value: ["feat", "docs"] });
    const twice = applyViewFilter({ ...base, relevantOnly: true, value: once.value, hiddenSelected: once.hiddenSelected });
    assert.deepStrictEqual(twice, once);
  });
});

test("fullSelection drops the placeholder and duplicates", () => {
  assert.deepStrictEqual(fullSelection(["a", EMPTY_PLACEHOLDER], ["a", "b"]), ["a", "b"]);
});
