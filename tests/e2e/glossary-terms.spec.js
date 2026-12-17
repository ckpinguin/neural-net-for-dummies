// End-to-end tests for glossary terms and their definitions (spec 002 tasks T002, T011;
// FR-005 of spec 001, FR-009 and FR-010 of spec 002).
// Rules: specs/002-notation-popup/contracts/ui-contract.md "Glossary terms".

import { test, expect } from "@playwright/test";

/**
 * Every term button and every definition on the page, including the term buttons inside
 * <template> contents (texts that a tool inserts later). Copies on the glossary page are left
 * out: they repeat the definitions, so they are not uses of their own.
 */
async function termsAndDefinitions(page) {
  return page.evaluate(() => {
    const buttons = [];
    const collect = (root) => {
      for (const button of root.querySelectorAll("button.term[popovertarget]")) {
        if (!button.closest("[data-glossary-list]")) buttons.push(button);
      }
      for (const template of root.querySelectorAll("template")) collect(template.content);
    };
    collect(document);
    const definitions = [...document.querySelectorAll(".glossary-definitions [popover]")];
    return {
      targets: buttons.map((button) => button.getAttribute("popovertarget")),
      definitions: definitions.map((definition) => ({
        id: definition.id,
        term: definition.querySelector("dfn")?.textContent.trim() ?? "",
      })),
    };
  });
}

test("every term button opens a definition that exists", async ({ page }) => {
  await page.goto("/#/");
  const { targets, definitions } = await termsAndDefinitions(page);
  const ids = new Set(definitions.map((definition) => definition.id));
  const dangling = [...new Set(targets.filter((target) => !ids.has(target)))];
  expect(dangling, "term buttons without a definition").toEqual([]);
});

test("every definition has a term and is opened by at least one term button", async ({ page }) => {
  await page.goto("/#/");
  const { targets, definitions } = await termsAndDefinitions(page);
  expect(definitions.filter((definition) => definition.term === "")).toEqual([]);
  const used = new Set(targets);
  const unused = definitions.map((definition) => definition.id).filter((id) => !used.has(id));
  expect(unused, "definitions that no term button opens").toEqual([]);
});

test("the glossary page lists every definition in alphabetical order", async ({ page }) => {
  await page.goto("/#/glossary");
  const { definitions } = await termsAndDefinitions(page);
  const listed = await page
    .locator("[data-glossary-list] dt")
    .evaluateAll((entries) => entries.map((entry) => entry.textContent.trim()));
  const expected = definitions
    .map((definition) => definition.term)
    .sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
  expect(listed).toEqual(expected);
});

/**
 * Waits until every figure and tool of the shown page has been drawn. They are drawn from data
 * after the page opens and change the height of the text around them; a scroll position measured
 * before that would move (Firefox keeps the content in view by adjusting it).
 */
async function waitForFigures(page) {
  await expect(
    page.locator(
      "main > section.is-active :is([data-figure], [data-tool]):not([data-ready='true'])",
    ),
  ).toHaveCount(0, { timeout: 30_000 });
}

/** The terms added by spec 002 (research N7 "Which expressions get a glossary entry"). */
const NEW_TERMS = [
  "row-major-order",
  "vector",
  "matrix",
  "one-hot-vector",
  "index",
  "class-balanced",
  "transpose",
  "element-wise",
  "outer-product",
  "linear-map",
  "exponential",
  "logarithm",
  "derivative",
  "partial-derivative",
  "variance",
  "uniform-distribution",
  "stochastic-gradient-descent",
  "gradient-check",
  "validation-set",
  // Added by the review of all chapters (task T015).
  "classification",
  "byte",
  "saturation",
  "hyperplane",
  "overflow",
  "curvature",
  "unbiased-estimate",
  "standard-error",
  "bounding-box",
  "center-of-mass",
  "regularization",
  "fully-connected",
  // Added by the convergence review (task T025).
  "first-order-approximation",
  "distribution",
  "analytic-gradient",
  "unit-test",
];

test("each new term is defined, used in the text and listed on the glossary page", async ({
  page,
}) => {
  await page.goto("/#/glossary");
  const { targets, definitions } = await termsAndDefinitions(page);
  const ids = new Set(definitions.map((definition) => definition.id));
  const used = new Set(targets);
  for (const term of NEW_TERMS) {
    expect(ids.has(`g-${term}`), `definition g-${term}`).toBe(true);
    expect(used.has(`g-${term}`), `a term button for g-${term}`).toBe(true);
    await expect(page.locator(`[data-glossary-list] dt#entry-${term}`)).toHaveCount(1);
  }
});

test("row-major order is a term that opens in place (spec 002 Story 2)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nnfd.view", "advanced"));
  await page.goto("/#/layers");
  await waitForFigures(page);
  // Every "row-major" in the chapter's text is inside the term button.
  const loose = await page.locator("#layers").evaluate((section) => {
    const copy = section.cloneNode(true);
    for (const button of copy.querySelectorAll("button.term[popovertarget='g-row-major-order']"))
      button.remove();
    return copy.textContent.includes("row-major");
  });
  expect(loose, "row-major outside the term button").toBe(false);

  const term = page.locator("#layers button.term[popovertarget='g-row-major-order']").first();
  await term.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await term.click();
  await expect(page.locator("#g-row-major-order")).toBeVisible();
  expect(page.url()).toContain("#/layers");
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);
});
