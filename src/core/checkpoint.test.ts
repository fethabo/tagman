import { test } from "node:test";
import assert from "node:assert";
import { classifyReleaseCommit } from "./checkpoint.js";

const MSG = "chore(release): [empleado]";
const BASE = "aaaa";
const RELEASE = "bbbb";

test("classifyReleaseCommit with headBeforeCommit", async (t) => {
  await t.test("HEAD is still the base → missing", () => {
    // Crash before committing, with the previous release of the same packages
    // at HEAD: same message, but HEAD is the saved base (the delta incident).
    assert.strictEqual(
      classifyReleaseCommit({ head: BASE, headParent: "zzzz", headMessage: MSG, expectedMessage: MSG, headBeforeCommit: BASE }),
      "missing",
    );
  });

  await t.test("HEAD is the base's child with the expected message → present", () => {
    assert.strictEqual(
      classifyReleaseCommit({ head: RELEASE, headParent: BASE, headMessage: MSG, expectedMessage: MSG, headBeforeCommit: BASE }),
      "present",
    );
  });

  await t.test("same message but a different parent → unexpected", () => {
    assert.strictEqual(
      classifyReleaseCommit({ head: RELEASE, headParent: "cccc", headMessage: MSG, expectedMessage: MSG, headBeforeCommit: BASE }),
      "unexpected",
    );
  });

  await t.test("base's child with another message → unexpected", () => {
    assert.strictEqual(
      classifyReleaseCommit({ head: RELEASE, headParent: BASE, headMessage: "fix: something", expectedMessage: MSG, headBeforeCommit: BASE }),
      "unexpected",
    );
  });
});

test("classifyReleaseCommit without headBeforeCommit (old checkpoint)", async (t) => {
  await t.test("same message → present", () => {
    assert.strictEqual(
      classifyReleaseCommit({ head: RELEASE, headParent: BASE, headMessage: MSG, expectedMessage: MSG }),
      "present",
    );
  });

  await t.test("different message → missing", () => {
    assert.strictEqual(
      classifyReleaseCommit({ head: BASE, headParent: null, headMessage: "fix: something", expectedMessage: MSG }),
      "missing",
    );
  });
});
