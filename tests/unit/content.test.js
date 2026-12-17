// Checks the hand-written content of site/index.html (tasks T038 and T053).
//
// The page is parsed with plain regular expressions. That is enough because the content follows
// simple conventions: chapters are <section class="chapter"> elements that contain no nested
// <section>, and every glossary definition is a <div class="glossary-entry" popover> that contains
// no nested <div>. The notation popover (spec 002) is a popover too, but not a glossary entry.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { CHAPTER_IDS } from "../../site/js/ui/router.js";

const html = readFileSync(new URL("../../site/index.html", import.meta.url), "utf8");

/** Every chapter section: { id, body } in document order. */
const chapters = [...html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)]
  .filter(([, attributes]) => /\bclass="[^"]*\bchapter\b/.test(attributes))
  .map(([, attributes, body]) => ({ id: attributes.match(/\bid="([^"]+)"/)[1], body }));

/** Every glossary popover: { id, body }. */
const glossaryEntries = [...html.matchAll(/<div\b([^>]*\bpopover\b[^>]*)>([\s\S]*?)<\/div>/g)]
  .filter(([, attributes]) => /\bclass="[^"]*\bglossary-entry\b/.test(attributes))
  .map(([, attributes, body]) => ({ id: attributes.match(/\bid="([^"]+)"/)?.[1], body }));

/** The popovertarget of every glossary term button, with the chapter it appears in. */
const termLinks = [...html.matchAll(/<button\b([^>]*)>/g)]
  .map(([, attributes]) => attributes)
  .filter((attributes) => /\bclass="[^"]*\bterm\b/.test(attributes))
  .map((attributes) => attributes.match(/\bpopovertarget="([^"]+)"/)?.[1]);

/** Whether some element in `fragment` has one of the given classes. */
function hasBlockWithClass(fragment, classNames) {
  return [...fragment.matchAll(/\bclass="([^"]*)"/g)].some(([, classes]) =>
    classes.split(/\s+/).some((name) => classNames.includes(name)),
  );
}

test("all 13 chapters are present, in order", () => {
  assert.deepEqual(
    chapters.map((chapter) => chapter.id),
    CHAPTER_IDS,
  );
});

test("each chapter has exactly one <h2> title", () => {
  for (const { id, body } of chapters) {
    const headings = body.match(/<h2\b/g) ?? [];
    assert.equal(headings.length, 1, `chapter ${id} has ${headings.length} <h2> elements`);
  }
});

test("each chapter has content for the beginner view", () => {
  for (const { id, body } of chapters) {
    assert.ok(hasBlockWithClass(body, ["v-beginner", "v-shared"]), `chapter ${id}`);
  }
});

test("there are at least 35 glossary terms, each a popover with an id of the form g-<term>", () => {
  assert.ok(glossaryEntries.length >= 35, `only ${glossaryEntries.length} glossary entries`);
  for (const { id } of glossaryEntries) assert.match(id ?? "", /^g-[a-z0-9-]+$/);
  const ids = glossaryEntries.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length, "glossary ids must be unique");
});

test("glossary popovers are outside <main>, so a hidden chapter never hides them", () => {
  const main = html.match(/<main\b[\s\S]*?<\/main>/)[0];
  assert.ok(!/\bpopover\b/.test(main.replace(/popovertarget/g, "")), "a popover is inside <main>");
});

test("every glossary entry has a term and a beginner definition", () => {
  for (const { id, body } of glossaryEntries) {
    assert.match(body, /<dfn\b[^>]*>[^<]+<\/dfn>/, `${id} has no <dfn> term`);
    assert.ok(hasBlockWithClass(body, ["v-beginner", "v-shared"]), `${id} has no beginner text`);
  }
});

test("every term button points to an existing glossary entry", () => {
  const ids = new Set(glossaryEntries.map(({ id }) => id));
  assert.ok(termLinks.length > 0, "no term buttons found");
  for (const target of termLinks) {
    assert.ok(target, "a term button has no popovertarget");
    assert.ok(ids.has(target), `term button points to missing entry ${target}`);
  }
});

test("every glossary term is used at least once in the chapters", () => {
  const used = new Set(termLinks);
  for (const { id } of glossaryEntries) assert.ok(used.has(id), `${id} is never linked`);
});

test("term buttons are real buttons and never links (a #g-… link would break routing)", () => {
  assert.ok(!/<a\b[^>]*href="#g-/.test(html), "found a link to #g-…");
  for (const [tag] of html.matchAll(/<button\b[^>]*\bclass="[^"]*\bterm\b[^"]*"[^>]*>/g)) {
    assert.match(tag, /\btype="button"/, `${tag} needs type="button"`);
  }
});

test("each tool container appears exactly once, in its chapter", () => {
  const expected = {
    "worked-example": "weight-update",
    inspector: "backpropagation",
    lab: "training-loop",
    draw: "try-it",
  };
  for (const [tool, chapterId] of Object.entries(expected)) {
    const pattern = new RegExp(`data-tool="${tool}"`, "g");
    assert.equal((html.match(pattern) ?? []).length, 1, `tool ${tool} must appear once`);
    const chapter = chapters.find(({ id }) => id === chapterId);
    assert.match(chapter.body, pattern, `tool ${tool} must be in ${chapterId}`);
  }
});

// ---- Advanced view (task T053, FR-009, FR-011) ---------------------------------------------------

/**
 * The complete elements (opening tag to matching closing tag) in `fragment` that have the given
 * class. Nested elements with the same tag name are counted, so the whole block is returned.
 */
function blocksWithClass(fragment, className) {
  const blocks = [];
  for (const match of fragment.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\bclass="([^"]*)"[^>]*>/g)) {
    const [tag, tagName, classes] = match;
    if (!classes.split(/\s+/).includes(className)) continue;
    const sameTag = new RegExp(`<${tagName}\\b[^>]*>|</${tagName}>`, "g");
    sameTag.lastIndex = match.index + tag.length;
    let depth = 1;
    let end = fragment.length;
    let inner;
    while (depth > 0 && (inner = sameTag.exec(fragment))) {
      depth += inner[0].startsWith("</") ? -1 : 1;
      if (depth === 0) end = sameTag.lastIndex;
    }
    blocks.push(fragment.slice(match.index, end));
  }
  return blocks;
}

test("each chapter has content for the advanced view", () => {
  for (const { id, body } of chapters) {
    assert.ok(
      blocksWithClass(body, "v-advanced").length > 0,
      `chapter ${id} has no .v-advanced block`,
    );
  }
});

test("the advanced backpropagation content is written in MathML", () => {
  const { body } = chapters.find(({ id }) => id === "backpropagation");
  const advanced = blocksWithClass(body, "v-advanced").join("\n");
  assert.ok((advanced.match(/<math\b/g) ?? []).length >= 5, "expected several <math> formulas");
  // The chain rule for both layers: the output error signal and the hidden one.
  assert.match(advanced, /<mi>δ<\/mi>/, "the error signal δ is used");
  assert.match(advanced, /⊙/, "the element-wise product ⊙ appears in δ of the hidden layer");
});

test("every <math> element has balanced tags", () => {
  // A closing tag may have whitespace before its ">" (Prettier writes `</math\n>` to avoid
  // adding visible space between inline elements).
  for (const [math] of html.matchAll(/<math\b[^>]*>[\s\S]*?<\/math\s*>/g)) {
    const opened = (math.match(/<(?!\/)([a-z]+)\b[^>]*?(?<!\/)>/g) ?? []).length;
    const closed = (math.match(/<\/[a-z]+\s*>/g) ?? []).length;
    assert.equal(opened, closed, `unbalanced tags in ${math.slice(0, 120)}`);
  }
});

test("browsers without module support see a notice that the interactive parts need a current browser", () => {
  // Such browsers skip <noscript> (they do run scripts) and the module code, so the page shows a
  // notice of its own. It starts hidden, and only the nomodule script reveals it.
  const notice = html.match(/<p\b([^>]*\bdata-notice="old-browser"[^>]*)>([\s\S]*?)<\/p>/);
  assert.ok(notice, 'expected a <p data-notice="old-browser"> element');
  const [, attributes, text] = notice;
  assert.match(attributes, /\bhidden\b/, "the notice starts hidden");
  assert.match(text, /current\s+browser/);
  for (const [block] of html.matchAll(/<noscript>[\s\S]*?<\/noscript>/g)) {
    assert.doesNotMatch(block, /data-notice="old-browser"/, "the notice is not inside <noscript>");
  }

  const nomodule = html.match(/<script nomodule>([\s\S]*?)<\/script>/);
  assert.ok(nomodule, "expected a <script nomodule>");
  assert.match(nomodule[1], /data-notice=.old-browser./, "the nomodule script reveals the notice");
});
