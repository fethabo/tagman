import { test } from "node:test";
import assert from "node:assert";
import { parseGitIdent, isPlaceholderEmail, formatIdent } from "./identity.js";

test("parseGitIdent", async (t) => {
  await t.test("name and email, dropping timestamp and zone", () => {
    assert.deepStrictEqual(parseGitIdent("t <t@t> 1796224302 -0300\n"), { name: "t", email: "t@t" });
  });
  await t.test("names with spaces are kept whole", () => {
    assert.deepStrictEqual(
      parseGitIdent("Federico Thaiel Borgna <73237365+fethabo@users.noreply.github.com> 1796224302 +0000"),
      { name: "Federico Thaiel Borgna", email: "73237365+fethabo@users.noreply.github.com" },
    );
  });
  await t.test("unparseable output → null", () => {
    assert.strictEqual(parseGitIdent("fatal: unable to auto-detect email address"), null);
    assert.strictEqual(parseGitIdent(""), null);
  });
});

test("isPlaceholderEmail", async (t) => {
  for (const email of ["t@t", "root@localhost", "", "sin-arroba"]) {
    await t.test(`${JSON.stringify(email)} → true`, () => {
      assert.strictEqual(isPlaceholderEmail(email), true);
    });
  }
  for (const email of ["x@gmail.com", "nombre@empresa.gob.ar", "123+u@users.noreply.github.com"]) {
    await t.test(`${email} → false`, () => {
      assert.strictEqual(isPlaceholderEmail(email), false);
    });
  }
});

test("formatIdent", () => {
  assert.strictEqual(formatIdent({ name: "t", email: "t@t" }), "t <t@t>");
});
