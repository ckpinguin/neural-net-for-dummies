// End-to-end tests for the notation control (spec 002 tasks T003, T017; FR-001 to FR-008,
// SC-001, SC-003, SC-006).
// Selectors: specs/002-notation-popup/contracts/ui-contract.md "The notation control".

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";

const PAGES_WITH_FORMULAS = [...CHAPTER_IDS, "glossary"];

/** The section that is currently shown. */
const activeSection = (page) => page.locator("main > section.is-active");

/** Starts the page in the given view, as a returning reader who chose it would. */
async function openIn(page, view, route) {
  await page.addInitScript((chosen) => localStorage.setItem("nnfd.view", chosen), view);
  await page.goto(route);
  await expect(page.locator("html")).toHaveAttribute("data-view", view);
}

/** Shows another page through its route, as the links and the back button do. */
async function showPage(page, id) {
  await page.evaluate((route) => (location.hash = route), `#/${id}`);
  await expect(activeSection(page)).toHaveAttribute("id", id);
}

/** The text of every row of a table, one [symbols, description] pair per row. */
const rowTexts = (table) =>
  table
    .locator("tr")
    .evaluateAll((rows) =>
      rows.map((row) =>
        [...row.children].map((cell) => cell.textContent.replace(/\s+/g, " ").trim()),
      ),
    );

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

/** Scrolls to a formula halfway down the chapter, so the reading position means something. */
async function scrollToMiddleFormula(page) {
  await waitForFigures(page);
  const formulas = activeSection(page).locator("math");
  const middle = formulas.nth(Math.floor((await formulas.count()) / 2));
  await middle.scrollIntoViewIfNeeded();
  return page.evaluate(() => window.scrollY);
}

test("the control is shown on every page with formulas in the advanced view only", async ({
  page,
}) => {
  await openIn(page, "advanced", "/#/");
  const button = page.getByTestId("notation-button");
  await expect(button).toBeHidden();
  for (const id of PAGES_WITH_FORMULAS) {
    await showPage(page, id);
    await expect(button, `advanced view, ${id}`).toBeVisible();
    await expect(button).toHaveAccessibleName("Notation");
  }
  await showPage(page, "start");
  await expect(button).toBeHidden();

  await page.keyboard.press("Alt+V");
  await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");
  for (const id of PAGES_WITH_FORMULAS) {
    await showPage(page, id);
    await expect(button, `beginner view, ${id}`).toBeHidden();
  }
});

test("the notation shows the same rows as the table in the problem chapter", async ({ page }) => {
  await openIn(page, "advanced", "/#/backpropagation");
  await page.getByTestId("notation-button").click();
  const notation = page.getByTestId("notation");
  await expect(notation).toBeVisible();
  await expect(notation).toHaveAttribute("role", "dialog");
  await expect(notation).toHaveAccessibleName("Notation");

  const shown = await rowTexts(notation.locator("table"));
  const source = await rowTexts(page.locator("#notation-table"));
  expect(source.length).toBeGreaterThan(8);
  expect(shown).toEqual(source);
});

test("Escape, the close button and a click outside close it without moving the page", async ({
  page,
}) => {
  await openIn(page, "advanced", "/#/backpropagation");
  const button = page.getByTestId("notation-button");
  const notation = page.getByTestId("notation");
  const scrollBefore = await scrollToMiddleFormula(page);
  const expectUnmoved = async () => {
    await expect(notation).toBeHidden();
    expect(page.url()).toContain("#/backpropagation");
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);
  };

  // Opened and closed with the keyboard: focus goes back to the control.
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(notation).toBeVisible();
  await page.keyboard.press("Escape");
  await expectUnmoved();
  await expect(button).toBeFocused();

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(notation).toBeVisible();
  await page.getByTestId("notation-close").focus();
  await page.keyboard.press("Enter");
  await expectUnmoved();
  await expect(button).toBeFocused();

  // A click outside it, here on the left edge of the window near the bottom, opened with the
  // mouse and then with the keyboard: focus goes back to the control as well (FR-003, task T024).
  const viewport = page.viewportSize();
  await button.click();
  await expect(notation).toBeVisible();
  await page.mouse.click(2, viewport.height - 2);
  await expectUnmoved();
  await expect(button).toBeFocused();

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(notation).toBeVisible();
  await page.mouse.click(2, viewport.height - 2);
  await expectUnmoved();
  await expect(button).toBeFocused();
});

test("a click on another control closes it and leaves focus to that control", async ({ page }) => {
  await openIn(page, "advanced", "/#/backpropagation");
  await waitForFigures(page);
  const button = page.getByTestId("notation-button");
  const notation = page.getByTestId("notation");

  // At this width the notation covers the text column, so a control is placed at the edge of the
  // window. The page counts how often the notation closed, to check focus only after that.
  await page.evaluate(() => {
    const control = document.createElement("button");
    control.type = "button";
    control.textContent = "Another control";
    control.dataset.testid = "other-control";
    control.style.cssText = "position: fixed; left: 0; bottom: 0; z-index: 1";
    control.addEventListener("click", () => (window.otherClicks = (window.otherClicks ?? 0) + 1));
    document.body.append(control);
    window.notationCloses = 0;
    document.getElementById("notation").addEventListener("toggle", (event) => {
      if (event.newState === "closed") window.notationCloses += 1;
    });
  });
  const other = page.getByTestId("other-control");
  const count = (name) => page.evaluate((key) => window[key], name);

  // Opened with the mouse, then with the keyboard. Chromium and Firefox focus the clicked button;
  // WebKit, like Safari, focuses no button on a click. Either way focus does not jump back.
  for (const [round, open] of [
    [1, () => button.click()],
    [2, () => button.focus().then(() => page.keyboard.press("Enter"))],
  ]) {
    await open();
    await expect(notation).toBeVisible();
    await other.click();
    await expect(notation).toBeHidden();
    await expect.poll(() => count("notationCloses")).toBe(round);
    expect(await count("otherClicks")).toBe(round);
    await expect(button).not.toBeFocused();
  }
});

test("switching the view or showing another page closes it", async ({ page }) => {
  await openIn(page, "advanced", "/#/loss");
  const notation = page.getByTestId("notation");

  await page.getByTestId("notation-button").click();
  await expect(notation).toBeVisible();
  await page.keyboard.press("Alt+V");
  await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");
  await expect(notation).toBeHidden();

  await page.keyboard.press("Alt+V");
  await page.getByTestId("notation-button").click();
  await expect(notation).toBeVisible();
  await showPage(page, "gradient-descent");
  await expect(notation).toBeHidden();
});

test("on a 360 px wide screen it fits and scrolls without moving the page", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openIn(page, "advanced", "/#/layers");
  const scrollBefore = await scrollToMiddleFormula(page);
  await page.getByTestId("notation-button").click();
  const notation = page.getByTestId("notation");
  await expect(notation).toBeVisible();

  const box = await notation.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(360);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(640);

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 400);
  await expect.poll(() => notation.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);
});

test("without popover support the control goes to the table in the problem chapter", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete HTMLElement.prototype.showPopover;
  });
  await openIn(page, "advanced", "/#/backpropagation");
  await page.getByTestId("notation-button").click();
  await expect(activeSection(page)).toHaveAttribute("id", "problem");
  expect(page.url()).toContain("#/problem/notation-table");
  await expect(page.locator("#notation-table")).toBeInViewport();
});

test("a glossary term in the notation opens on top of it and leaves it open (Story 3)", async ({
  page,
}) => {
  await openIn(page, "advanced", "/#/training-loop");
  await page.getByTestId("notation-button").click();
  const notation = page.getByTestId("notation");
  await expect(notation).toBeVisible();

  const term = notation.locator("button.term[popovertarget='g-learning-rate']");
  await term.scrollIntoViewIfNeeded();
  await term.click();
  await expect(page.locator("#g-learning-rate")).toBeVisible();
  await expect(notation).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(page.locator("#g-learning-rate")).toBeHidden();
  await expect(notation).toBeVisible();

  // The symbols ⊤ and ⊙ lead to their terms.
  for (const id of ["g-transpose", "g-element-wise"]) {
    await notation.locator(`button.term[popovertarget='${id}']`).click();
    await expect(page.locator(`#${id}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notation).toBeVisible();
  }
});
