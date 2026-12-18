// End-to-end tests for the training lab (task T075; spec US4; FR-018 to FR-023).
// Test hooks: specs/001-neural-net-tutorial/contracts/ui-contract.md "Tools". `lab-state` also
// carries the session state in `data-state` and the number of batches done in `data-steps`.

import { test, expect } from "@playwright/test";

const lab = (page) => page.locator("[data-tool='lab']");
const state = (page) => page.getByTestId("lab-state");
const steps = async (page) => Number(await state(page).getAttribute("data-steps"));
const SETTINGS = ["lab-lr", "lab-hidden", "lab-batch", "lab-epochs", "lab-seed"];

test.beforeEach(async ({ page }) => {
  await page.goto("/#/training-loop");
  await expect(lab(page)).toHaveAttribute("data-ready", "true");
  await expect(state(page)).toHaveAttribute("data-state", "idle");
});

test("start, pause, one batch and reset move through the session states (FR-018)", async ({
  page,
}) => {
  await page.getByTestId("lab-start").click();
  await expect(state(page)).toHaveAttribute("data-state", "running");
  await expect.poll(() => steps(page)).toBeGreaterThan(0);

  await page.getByTestId("lab-pause").click();
  await expect(state(page)).toHaveAttribute("data-state", "paused");
  const before = await steps(page);
  await page.getByTestId("lab-step").click();
  await expect(state(page)).toHaveAttribute("data-steps", String(before + 1));
  await expect(state(page)).toHaveAttribute("data-state", "paused");
  // The charts and the weight images follow the training.
  await expect(page.getByTestId("lab-loss-chart").locator("polyline").first()).toBeVisible();
  await expect(page.getByTestId("lab-weights").locator("canvas")).toHaveCount(32);
  await expect(page.getByTestId("lab-samples").locator("canvas")).toHaveCount(16);

  await page.getByTestId("lab-reset").click();
  await expect(state(page)).toHaveAttribute("data-state", "idle");
  await expect(state(page)).toHaveAttribute("data-steps", "0");
});

test("the settings can only be changed while the session is idle (FR-019)", async ({ page }) => {
  for (const id of SETTINGS) await expect(page.getByTestId(id)).toBeEnabled();
  await page.getByTestId("lab-start").click();
  await expect(state(page)).toHaveAttribute("data-state", "running");
  for (const id of SETTINGS) await expect(page.getByTestId(id)).toBeDisabled();
  // The speed changes only the delay between batches, so it can change at any time.
  await expect(page.getByTestId("lab-speed")).toBeEnabled();

  await page.getByTestId("lab-pause").click();
  await expect(state(page)).toHaveAttribute("data-state", "paused");
  for (const id of SETTINGS) await expect(page.getByTestId(id)).toBeDisabled();
  await page.getByTestId("lab-reset").click();
  await expect(state(page)).toHaveAttribute("data-state", "idle");
  for (const id of SETTINGS) await expect(page.getByTestId(id)).toBeEnabled();
});

test("the page stays responsive while training runs, and leaving the chapter pauses it (FR-023)", async ({
  page,
}) => {
  await page.getByTestId("lab-speed").selectOption("fast");
  await page.getByTestId("lab-start").click();
  await expect(state(page)).toHaveAttribute("data-state", "running");
  await expect.poll(() => steps(page)).toBeGreaterThan(5);

  // A stopwatch inside the page, from the click to the first frame that shows the new chapter:
  // the delay the reader sees. It leaves out the test runner's own overhead, which grows when
  // many browsers run tests (and train networks) at once.
  await page.evaluate(() => {
    window.navigationDuration = new Promise((resolve) => {
      let clickedAt = null;
      document.addEventListener("click", (event) => (clickedAt = event.timeStamp), {
        capture: true,
        once: true,
      });
      document.addEventListener(
        "chapterchange",
        () => requestAnimationFrame(() => resolve(performance.now() - clickedAt)),
        { once: true },
      );
    });
  });
  await page
    .getByRole("navigation", { name: "Chapters" })
    .getByRole("link", { name: /Testing on digits/ })
    .click();
  await expect(page.locator("#evaluation h2")).toBeVisible();
  expect(await page.evaluate(() => window.navigationDuration)).toBeLessThan(1000);

  await page.goBack();
  await expect(page.locator("#training-loop h2")).toBeVisible();
  await expect(state(page)).toHaveAttribute("data-state", "paused");
  const paused = await steps(page);
  await page.waitForTimeout(500);
  expect(await steps(page)).toBe(paused);
});

test("a learning rate of 10 is detected as diverging, explained, and can be reset (FR-021)", async ({
  page,
}) => {
  const slider = page.getByTestId("lab-lr");
  await slider.focus();
  await page.keyboard.press("End");
  await expect(slider).toHaveAttribute("aria-valuetext", /^10\b/);
  await page.getByTestId("lab-speed").selectOption("fast");
  await page.getByTestId("lab-start").click();

  const panel = page.getByTestId("lab-divergence");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(state(page)).toHaveAttribute("data-state", "diverged");
  await expect(panel).toContainText(/learning rate/i);
  await panel.getByRole("button", { name: /reset/i }).click();
  await expect(state(page)).toHaveAttribute("data-state", "idle");
  await expect(panel).toBeHidden();
});

test("after init, the page's own copy of the dataset is still usable (contracts/worker-messages.md)", async ({
  page,
}) => {
  const sizes = await page.evaluate(async () => {
    const { loadDataset } = await import("./js/data/load.js");
    const dataset = await loadDataset(); // the page's shared dataset
    return { bytes: dataset.trainImages.byteLength, expected: dataset.manifest.train.count * 784 };
  });
  expect(sizes.bytes).toBe(sizes.expected);
  // A figure that starts after the worker received its copy still reads the digits.
  await page.goto("/#/images-as-numbers");
  await expect(page.locator("[data-figure='pixel-grid']")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("pixel-readout")).toContainText(/brightness/i);
});

test("switching the color scheme does not disturb a running training (spec 003 FR-002)", async ({
  page,
}) => {
  await page.getByTestId("lab-start").click();
  await expect(state(page)).toHaveAttribute("data-state", "running");
  await page.getByTestId("theme-toggle").click();
  await expect(page.getByTestId("theme-toggle")).toHaveAttribute("aria-pressed", "true");
  const before = await steps(page);
  await expect.poll(() => steps(page)).toBeGreaterThan(before);
  await expect(state(page)).toHaveAttribute("data-state", "running");
});
