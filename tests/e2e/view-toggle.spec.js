// End-to-end tests for the beginner/advanced view switch (task T055, FR-007, FR-008, FR-012,
// SC-003). Selectors: specs/001-neural-net-tutorial/contracts/ui-contract.md "The view switch".

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";

/** The view currently shown: html[data-view]. */
const currentView = (page) => page.evaluate(() => document.documentElement.dataset.view);

/**
 * Marks the topmost heading that is shown in both views and visible below the sticky header,
 * and returns its position on screen (or null if none is visible).
 */
function markTopSharedHeading(page) {
  return page.evaluate(() => {
    const headerBottom = document.querySelector(".site-header").getBoundingClientRect().bottom;
    const section = document.querySelector("main > section.is-active");
    const headings = section.querySelectorAll(":scope > h2, .v-shared h2, .v-shared h3");
    for (const heading of headings) {
      const { top } = heading.getBoundingClientRect();
      if (top >= headerBottom && top < window.innerHeight) {
        heading.dataset.probe = "true";
        return top;
      }
    }
    return null;
  });
}

const probePosition = (page) =>
  page.evaluate(() => document.querySelector("[data-probe]")?.getBoundingClientRect().top ?? null);

/**
 * Waits until every figure and tool in the shown chapter has drawn itself (`data-ready`). Until
 * then the chapter's layout still changes as figures appear, which would move the probe whether
 * or not the view is switched, so this test would not measure the switch.
 */
const chapterDrawn = (page) =>
  page.waitForFunction(() => {
    const section = document.querySelector("main > section.is-active");
    const boxes = section.querySelectorAll("[data-figure], [data-tool]");
    return [...boxes].every((box) => box.dataset.ready === "true");
  });

/**
 * Starts a stopwatch inside the page. It runs from the next click event to the first frame drawn
 * after the view has changed: the delay the reader sees (SC-003). Measuring inside the page leaves
 * out the test runner's own overhead, which grows when many browsers run tests at once.
 * @returns {Promise<void>} once the stopwatch is set; read it with `switchDuration`
 */
const startSwitchStopwatch = (page) =>
  page.evaluate(() => {
    window.switchDuration = new Promise((resolve) => {
      let clickedAt = null;
      document.addEventListener("click", (event) => (clickedAt = event.timeStamp), {
        capture: true,
        once: true,
      });
      document.addEventListener(
        "viewchange",
        () => requestAnimationFrame(() => resolve(performance.now() - clickedAt)),
        { once: true },
      );
    });
  });
const switchDuration = (page) => page.evaluate(() => window.switchDuration);

for (const id of CHAPTER_IDS) {
  test(`${id}: switching views keeps the reading position and takes under 1 s`, async ({
    page,
  }) => {
    await page.goto(`/#/${id}`);
    await chapterDrawn(page);
    await page.evaluate(() => {
      const section = document.querySelector("main > section.is-active");
      window.scrollTo(0, section.offsetTop + section.offsetHeight / 3);
    });
    const before = await markTopSharedHeading(page);

    await startSwitchStopwatch(page);
    await page.getByTestId("view-toggle").click();
    await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
    expect(await switchDuration(page)).toBeLessThan(1000);
    if (before !== null) expect(Math.abs((await probePosition(page)) - before)).toBeLessThan(50);
    await expect(page.locator(`#${id} .v-advanced`).first()).toBeVisible();

    // The keyboard shortcut switches back.
    await page.keyboard.press("Alt+v");
    await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");
    if (before !== null) expect(Math.abs((await probePosition(page)) - before)).toBeLessThan(50);
  });
}

test("the switch is a labelled switch that can be reached with the keyboard", async ({ page }) => {
  await page.goto("/#/neuron");
  const toggle = page.getByTestId("view-toggle");
  await expect(toggle).toHaveAttribute("role", "switch");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(toggle).toContainText("Beginner");
  await expect(toggle).toContainText("Advanced");
  await toggle.focus();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(await currentView(page)).toBe("advanced");
});

test("tools keep their state when the view changes (FR-008)", async ({ page }) => {
  await page.goto("/#/gradient-descent");
  const valley = page.locator("[data-figure='valley']");
  await expect(valley).toHaveAttribute("data-ready", "true");
  await valley.getByRole("button", { name: "Take a step downhill" }).click();
  await valley.getByRole("button", { name: "Take a step downhill" }).click();
  const weightBefore = await valley
    .locator(".valley-readout .num")
    .first()
    .getAttribute("data-number");

  await page.getByTestId("view-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
  expect(await valley.locator(".valley-readout .num").first().getAttribute("data-number")).toBe(
    weightBefore,
  );
  await expect(valley.locator(".curve-plot__past")).toHaveCount(2);

  await page.goto("/#/weight-update");
  const worked = page.locator("[data-tool='worked-example']");
  await expect(worked).toHaveAttribute("data-ready", "true");
  const firstDetails = worked.locator("details").first();
  await firstDetails.locator("summary").click();
  await page.getByTestId("view-toggle").click();
  await expect(firstDetails).toHaveAttribute("open", "");
});

test("the chosen view is remembered after a reload (FR-012)", async ({ page }) => {
  await page.goto("/#/loss");
  await page.getByTestId("view-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
  await expect(page.getByTestId("view-toggle")).toHaveAttribute("aria-checked", "true");
});

test("the page works when localStorage is not available", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new Error("storage is blocked");
      },
    });
  });
  await page.goto("/#/neuron");
  await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");
  await page.getByTestId("view-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
  await page.getByTestId("chapter-next").click();
  await expect(page.locator("main > section.is-active")).toHaveAttribute("id", "layers");
  expect(errors).toEqual([]);
});
