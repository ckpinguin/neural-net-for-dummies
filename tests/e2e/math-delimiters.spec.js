// End-to-end test for the size of brackets in formulas (task T110, FR-011, SC-009; research R10
// "Brackets"). Browsers stretch a bracket to the height of everything else in its row, so how the
// MathML is grouped decides how big each bracket is drawn. This test checks the result in every
// browser engine:
//
// - the opening and closing bracket of a pair are drawn at the same height;
// - a pair around content on one line (no fraction, matrix, root, big operator or limits) is drawn
//   at the bracket's normal text height, whatever stands next to it or after it.
//
// Brackets around a fraction, matrix or sum may grow; they only have to match each other.

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";

/** Waits until every figure and tool in the shown chapter has drawn itself (`data-ready`). */
const chapterDrawn = (page) =>
  page.waitForFunction(() => {
    const section = document.querySelector("main > section.is-active");
    if (!section) return false;
    const boxes = section.querySelectorAll("[data-figure], [data-tool]");
    return [...boxes].every((box) => box.dataset.ready === "true");
  });

/**
 * Measures every bracket pair in the visible formulas of the shown page and returns the pairs
 * that are drawn wrongly, each with a short description.
 */
const badBracketPairs = (page) =>
  page.evaluate(() => {
    const OPENING = new Set(["(", "[", "{", "⌈", "⌊"]);
    const CLOSING = new Set([")", "]", "}", "⌉", "⌋"]);
    // Bars are the same on both sides: a bar closes the pair opened by the same bar.
    const BARS = new Set(["|", "‖"]);
    // Elements that make their content taller than one line of text, so brackets around them
    // may stretch.
    const TALL = new Set(["mfrac", "mtable", "munder", "munderover", "msqrt", "mroot"]);
    const LARGE_OPERATORS = new Set(["∑", "∏", "∫"]);
    const TOLERANCE = 1; // px

    // The normal height of a bracket at a given font size, measured once per size.
    const normalHeights = new Map();
    const normalHeight = (bracket, fontSize) => {
      const key = `${bracket} ${fontSize}`;
      if (!normalHeights.has(key)) {
        const probe = document.createElement("div");
        probe.style.cssText = "position: absolute; visibility: hidden";
        // The size is set on <math> itself, which the style sheet would otherwise scale again.
        probe.innerHTML = `<math style="font-size: ${fontSize}"><mo stretchy="false">${bracket}</mo></math>`;
        document.body.append(probe);
        normalHeights.set(key, probe.querySelector("mo").getBoundingClientRect().height);
        probe.remove();
      }
      return normalHeights.get(key);
    };

    const isTall = (element) =>
      TALL.has(element.localName) ||
      (element.localName === "mo" && LARGE_OPERATORS.has(element.textContent.trim()));

    const section = document.querySelector("main > section.is-active");
    const bad = [];
    for (const math of section.querySelectorAll("math")) {
      if (math.getClientRects().length === 0) continue; // hidden, e.g. in the other view
      const elements = [...math.querySelectorAll("*")]; // document order
      const open = [];
      for (const [position, element] of elements.entries()) {
        if (element.localName !== "mo") continue;
        const text = element.textContent.trim();
        const closesBar = BARS.has(text) && elements[open.at(-1)]?.textContent.trim() === text;
        if (OPENING.has(text) || (BARS.has(text) && !closesBar)) open.push(position);
        if (!(CLOSING.has(text) || closesBar) || open.length === 0) continue;
        const start = open.pop();
        const opening = elements[start];
        const heights = [opening, element].map((mo) => mo.getBoundingClientRect().height);
        const formula = math.textContent.replace(/\s+/g, "");
        const pair = `${opening.textContent.trim()}…${text}`;
        if (Math.abs(heights[0] - heights[1]) > TOLERANCE) {
          bad.push(
            `${pair} drawn at ${heights.map((h) => h.toFixed(1)).join(" and ")} px in ${formula}`,
          );
          continue;
        }
        const content = elements.slice(start + 1, position);
        if (content.some(isTall)) continue;
        const normal = normalHeight(text, getComputedStyle(element).fontSize);
        if (heights[1] > normal + TOLERANCE) {
          bad.push(
            `${pair} drawn at ${heights[1].toFixed(1)} px, normal is ${normal.toFixed(1)} px, in ${formula}`,
          );
        }
      }
    }
    return bad;
  });

for (const id of [...CHAPTER_IDS, "glossary"]) {
  test(`brackets in the formulas of ${id} have matching, fitting sizes`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("nnfd.view", "advanced"));
    await page.goto(`/#/${id}`);
    await chapterDrawn(page);
    expect(await badBracketPairs(page)).toEqual([]);
  });
}
