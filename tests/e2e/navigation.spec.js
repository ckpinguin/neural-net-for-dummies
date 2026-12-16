// End-to-end tests for chapter navigation (task T041, FR-002, FR-005).
// Routes and selectors: specs/001-neural-net-tutorial/contracts/ui-contract.md

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";

/** The section that is currently shown. */
const activeSection = (page) => page.locator("main > section.is-active");

test("every chapter route opens that chapter, and only that chapter", async ({ page }) => {
  for (const id of CHAPTER_IDS) {
    await page.goto(`/#/${id}`);
    await expect(activeSection(page)).toHaveCount(1);
    await expect(activeSection(page)).toHaveAttribute("id", id);
    await expect(page.locator(`#${id} h2`)).toBeVisible();
  }
});

test("the start page, the glossary and a section anchor have their own routes", async ({
  page,
}) => {
  await page.goto("/");
  await expect(activeSection(page)).toHaveAttribute("id", "start");
  await expect(page.getByTestId("start-button")).toBeVisible();

  await page.goto("/#/glossary");
  await expect(activeSection(page)).toHaveAttribute("id", "glossary");

  await page.goto("/#/weight-update/follow-one-weight");
  await expect(activeSection(page)).toHaveAttribute("id", "weight-update");
  await expect(page.locator("#follow-one-weight")).toBeInViewport();
});

test("previous and next follow the chapter order, with a progress indicator", async ({ page }) => {
  await page.goto(`/#/${CHAPTER_IDS[0]}`);
  await expect(page.getByTestId("chapter-prev")).toBeHidden();
  for (let position = 0; position < CHAPTER_IDS.length; position++) {
    await expect(activeSection(page)).toHaveAttribute("id", CHAPTER_IDS[position]);
    await expect(page.getByTestId("chapter-progress")).toHaveText(
      `Chapter ${position + 1} of ${CHAPTER_IDS.length}`,
    );
    if (position < CHAPTER_IDS.length - 1) await page.getByTestId("chapter-next").click();
  }
  await expect(page.getByTestId("chapter-next")).toBeHidden();

  await page.getByTestId("chapter-prev").click();
  await expect(activeSection(page)).toHaveAttribute("id", CHAPTER_IDS[CHAPTER_IDS.length - 2]);
});

test("the table of contents marks the current chapter", async ({ page }) => {
  await page.goto("/#/loss");
  const current = page.locator("nav.toc a[aria-current='page']");
  await expect(current).toHaveCount(1);
  await expect(current).toHaveAttribute("href", "#/loss");
});

test("the browser's back and forward buttons move between visited chapters", async ({ page }) => {
  await page.goto("/#/problem");
  await page.goto("/#/neuron");
  await page.goto("/#/loss");
  await page.goBack();
  await expect(activeSection(page)).toHaveAttribute("id", "neuron");
  await page.goBack();
  await expect(activeSection(page)).toHaveAttribute("id", "problem");
  await page.goForward();
  await expect(activeSection(page)).toHaveAttribute("id", "neuron");
});

test("an unknown route shows the start page with a notice", async ({ page }) => {
  await page.goto("/#/no-such-chapter");
  await expect(activeSection(page)).toHaveAttribute("id", "start");
  await expect(page.getByTestId("route-notice")).toBeVisible();
  await expect(page.getByTestId("route-notice")).toContainText("no-such-chapter");
});

test("opening a glossary term keeps the route and the scroll position", async ({ page }) => {
  await page.goto("/#/neuron");
  const term = page.locator("#neuron button.term[popovertarget='g-weight']").first();
  await term.scrollIntoViewIfNeeded();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await term.click();
  await expect(page.locator("#g-weight")).toBeVisible();
  expect(page.url()).toContain("#/neuron");
  const scrollAfter = await page.evaluate(() => window.scrollY);
  expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("#g-weight")).toBeHidden();
});
