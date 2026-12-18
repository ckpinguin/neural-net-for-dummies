// Unit tests for the safe localStorage wrapper in site/js/util/storage.js (task T016).
// Contract: specs/001-neural-net-tutorial/contracts/ui-contract.md#stored-settings-localstorage

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  readPreference,
  writePreference,
  STORAGE_KEYS,
  isView,
  isTheme,
} from "../../site/js/util/storage.js";
import { CHAPTER_IDS, isChapterId } from "../../site/js/ui/router.js";

/** An in-memory object with the two Storage methods we use. */
function fakeStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
  };
}

/** A storage whose every access throws, as in some private-browsing modes. */
const throwingStorage = {
  getItem() {
    throw new Error("SecurityError: storage is disabled");
  },
  setItem() {
    throw new Error("QuotaExceededError");
  },
};

test("the storage keys are the documented ones", () => {
  assert.equal(STORAGE_KEYS.view, "nnfd.view");
  assert.equal(STORAGE_KEYS.lastChapter, "nnfd.lastChapter");
});

test("a valid stored value is returned", () => {
  const storage = fakeStorage({ "nnfd.view": "advanced", "nnfd.lastChapter": "loss" });
  assert.equal(readPreference(STORAGE_KEYS.view, isView, "beginner", storage), "advanced");
  assert.equal(readPreference(STORAGE_KEYS.lastChapter, isChapterId, null, storage), "loss");
});

test("a missing value returns the fallback", () => {
  const storage = fakeStorage();
  assert.equal(readPreference(STORAGE_KEYS.view, isView, "beginner", storage), "beginner");
  assert.equal(readPreference(STORAGE_KEYS.lastChapter, isChapterId, null, storage), null);
});

test("an invalid stored value falls back to the default", () => {
  const storage = fakeStorage({ "nnfd.view": "expert", "nnfd.lastChapter": "no-such-chapter" });
  assert.equal(readPreference(STORAGE_KEYS.view, isView, "beginner", storage), "beginner");
  assert.equal(readPreference(STORAGE_KEYS.lastChapter, isChapterId, null, storage), null);
});

test("a storage that throws on read returns the fallback", () => {
  assert.equal(readPreference(STORAGE_KEYS.view, isView, "beginner", throwingStorage), "beginner");
});

test("a missing storage returns the fallback and writes are ignored", () => {
  assert.equal(readPreference(STORAGE_KEYS.view, isView, "beginner", null), "beginner");
  assert.equal(writePreference(STORAGE_KEYS.view, "advanced", null), false);
});

test("writePreference stores the value and reports success", () => {
  const storage = fakeStorage();
  assert.equal(writePreference(STORAGE_KEYS.view, "advanced", storage), true);
  assert.equal(storage.data.get("nnfd.view"), "advanced");
});

test("a storage that throws on write does not throw and reports failure", () => {
  assert.equal(writePreference(STORAGE_KEYS.view, "advanced", throwingStorage), false);
});

test("isView and isChapterId accept only valid values", () => {
  assert.ok(isView("beginner") && isView("advanced"));
  assert.ok(!isView("Advanced") && !isView("") && !isView(null));
  assert.equal(CHAPTER_IDS.length, 13);
  for (const id of CHAPTER_IDS) assert.ok(isChapterId(id));
  assert.ok(!isChapterId("glossary") && !isChapterId("") && !isChapterId(undefined));
});

// ---- The color scheme (spec 003, data-model.md "Colour scheme preference") ---------------------

test("the color scheme is stored under nnfd.theme", () => {
  assert.equal(STORAGE_KEYS.theme, "nnfd.theme");
});

test("isTheme accepts exactly light and dark", () => {
  assert.ok(isTheme("light") && isTheme("dark"));
  for (const value of ["", "Dark", "LIGHT", "system", " dark", null, undefined, 1]) {
    assert.ok(!isTheme(value), `isTheme(${JSON.stringify(value)})`);
  }
});

test("a stored color scheme is read back; anything else means no choice", () => {
  const read = (storage) => readPreference(STORAGE_KEYS.theme, isTheme, null, storage);
  assert.equal(read(fakeStorage({ "nnfd.theme": "dark" })), "dark");
  assert.equal(read(fakeStorage({ "nnfd.theme": "light" })), "light");
  assert.equal(read(fakeStorage()), null);
  assert.equal(read(fakeStorage({ "nnfd.theme": "purple" })), null);
  assert.equal(read(throwingStorage), null);
  assert.equal(read(null), null);
});
