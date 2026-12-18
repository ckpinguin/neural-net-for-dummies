// End-to-end tests for "Draw your digit" (task T085; spec US5; FR-024 to FR-027).
// Test hooks: specs/001-neural-net-tutorial/contracts/ui-contract.md "Tools". `draw-probabilities`
// also says what it shows in `data-input`: "empty" for an empty drawing area, "drawing" otherwise.
// The sample-digit buttons are `draw-sample-<digit>`.

import { test, expect } from "@playwright/test";

const tool = (page) => page.locator("[data-tool='draw']");
const canvas = (page) => page.getByTestId("draw-canvas");
const probabilities = (page) => page.getByTestId("draw-probabilities");

/** The ten probabilities, read from the exact numbers behind the percentages. */
const readProbabilities = (page) =>
  probabilities(page)
    .locator(".probability-value .num")
    .evaluateAll((spans) => spans.map((span) => Number(span.dataset.number) / 100));

/** The digit the network ranks first. */
const topDigit = (page) => probabilities(page).locator("tr.is-guess").getAttribute("data-digit");

/**
 * Draws a "1" with the mouse: one stroke down the middle of the drawing area. The area is
 * scrolled into view first, as a reader would: Firefox's automation does not deliver mouse
 * events outside the window, so a stroke ending below it would never end.
 */
async function drawOne(page) {
  await canvas(page).scrollIntoViewIfNeeded();
  const box = await canvas(page).boundingBox();
  const x = box.x + box.width * 0.5;
  await page.mouse.move(x, box.y + box.height * 0.15);
  await page.mouse.down();
  await page.mouse.move(x + box.width * 0.03, box.y + box.height * 0.85, { steps: 12 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.goto("/#/try-it");
  await expect(tool(page)).toHaveAttribute("data-ready", "true");
});

test("a drawing is prepared like the training digits and read within a second (US5 scenario 1)", async ({
  page,
}) => {
  await expect(probabilities(page)).toHaveAttribute("data-input", "empty");
  await drawOne(page);
  // The answer appears within one second of the end of the stroke (SC-006).
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing", { timeout: 1000 });

  const p = await readProbabilities(page);
  expect(p).toHaveLength(10);
  for (const value of p) expect(value).toBeGreaterThanOrEqual(0);
  expect(Math.abs(p.reduce((sum, value) => sum + value, 0) - 1)).toBeLessThan(1e-9);

  // The three preparation stages (FR-025) and the hidden neurons' activations (FR-026).
  const stages = page.getByTestId("draw-stages").locator("canvas");
  await expect(stages).toHaveCount(3);
  for (const stage of await stages.all()) await expect(stage).toBeVisible();
  await expect(tool(page).locator(".draw__hidden canvas")).toBeVisible();
});

test("clearing resets the drawing area, the stages and the probabilities (US5 scenario 2)", async ({
  page,
}) => {
  const empty = await readProbabilities(page);
  await drawOne(page);
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");

  await page.getByTestId("draw-clear").click();
  await expect(probabilities(page)).toHaveAttribute("data-input", "empty");
  expect(await readProbabilities(page)).toEqual(empty);
  await expect(page.getByTestId("draw-stages")).toHaveAttribute("data-empty", "true");
  // No ink is left on the drawing area.
  const ink = await canvas(page).evaluate((element) => {
    const { data } = element.getContext("2d").getImageData(0, 0, element.width, element.height);
    return data.some((value, i) => i % 4 === 3 && value > 0);
  });
  expect(ink).toBe(false);
});

test("an empty drawing area still gets an answer, with a note on uncertainty (US5 scenario 3)", async ({
  page,
}) => {
  await expect(probabilities(page)).toHaveAttribute("data-input", "empty");
  await expect(tool(page).locator(".draw__note")).toBeVisible();
  await expect(tool(page).locator(".draw__note")).toContainText("always");
});

test("the sample digits work with the keyboard and are read like a drawing (FR-031, SC-006)", async ({
  page,
}) => {
  const sample = page.getByTestId("draw-sample-7");
  await sample.focus();
  await page.keyboard.press("Enter");
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing", { timeout: 1000 });
  const p = await readProbabilities(page);
  expect(Math.abs(p.reduce((sum, value) => sum + value, 0) - 1)).toBeLessThan(1e-9);

  // The test digits pass through the same preparation as a drawing. The ready-trained network
  // should read at least 8 of the 10 correctly (SC-006).
  let correct = 0;
  for (let digit = 0; digit <= 9; digit++) {
    await page.getByTestId(`draw-sample-${digit}`).press("Space");
    await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");
    if ((await topDigit(page)) === String(digit)) correct++;
  }
  expect(correct).toBeGreaterThanOrEqual(8);
});

test("a labelled drawing can be sent to the learning-step inspector (US5 scenario 4)", async ({
  page,
}) => {
  const send = page.getByTestId("draw-send-to-inspector");
  await drawOne(page);
  // The correct digit has to be chosen first.
  await send.click();
  await expect(page.getByTestId("draw-label")).toBeFocused();
  await expect(page).toHaveURL(/#\/try-it$/);

  await page.getByTestId("draw-label").selectOption("1");
  await send.click();
  await expect(page).toHaveURL(/#\/backpropagation/);
  const inspector = page.locator("[data-tool='inspector'] .inspector");
  await expect(inspector).toHaveAttribute("data-mode", "full");
  await expect(inspector).toBeFocused();
  await expect(page.getByTestId("inspector-label")).toHaveValue("1");
  await expect(inspector.locator(".inspector__drawing")).toBeVisible();
});

test("the network choice offers the lab's network once a lab session has finished (FR-027)", async ({
  page,
}) => {
  const select = page.getByTestId("draw-network-select");
  await expect(select.locator("option")).toHaveCount(1);
  await drawOne(page);
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");
  const pretrained = await readProbabilities(page);

  // A short lab session (in the same page, so the drawing stays).
  await page.evaluate(() => (location.hash = "#/training-loop"));
  await expect(page.locator("[data-tool='lab']")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("lab-hidden").selectOption("8");
  await page.getByTestId("lab-batch").selectOption("256");
  await page.getByTestId("lab-epochs").fill("1");
  await page.getByTestId("lab-speed").selectOption("fast");
  await page.getByTestId("lab-start").click();
  await expect(page.getByTestId("lab-state")).toHaveAttribute("data-state", "finished", {
    timeout: 60_000,
  });

  await page.evaluate(() => (location.hash = "#/try-it"));
  await expect(select.locator("option")).toHaveCount(2);
  await select.selectOption("lab");
  await expect.poll(() => readProbabilities(page)).not.toEqual(pretrained);
  // The lab network has 8 hidden neurons.
  await expect(tool(page).locator(".draw__hidden canvas")).toHaveAttribute(
    "aria-label",
    /8 hidden neurons/,
  );
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("drawing with a finger does not scroll the page (FR-024)", async ({ page, browserName }) => {
    test.skip(
      browserName !== "chromium",
      "the touch strokes are sent with the Chrome DevTools Protocol",
    );
    await canvas(page).scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    const box = await canvas(page).boundingBox();
    const x = box.x + box.width / 2;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y: box.y + 30 }],
    });
    for (let i = 1; i <= 12; i++) {
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x, y: box.y + 30 + i * 18 }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");
    expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  });
});

test("switching the color scheme keeps the drawing (spec 003 FR-002)", async ({ page }) => {
  await drawOne(page);
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");
  const before = await readProbabilities(page);
  await page.getByTestId("theme-toggle").click();
  await expect(page.getByTestId("theme-toggle")).toHaveAttribute("aria-pressed", "true");
  await expect(probabilities(page)).toHaveAttribute("data-input", "drawing");
  expect(await readProbabilities(page)).toEqual(before);
});
