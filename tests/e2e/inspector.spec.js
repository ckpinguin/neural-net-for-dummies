// End-to-end tests for the learning-step inspector (task T066; spec US3; FR-013 to FR-017,
// SC-005). Test hooks: specs/001-neural-net-tutorial/contracts/ui-contract.md "Tools".

import { test, expect } from "@playwright/test";
import { PHASES } from "../../site/js/ui/inspector-state.js";
import { selectInspectorPixel, frameColor, FOCUS_COLOR } from "./inspector-frame.js";

const tool = (page) => page.locator("[data-tool='inspector']");
const phase = (page) => page.getByTestId("inspector-phase");

/** Clicks "next" until the inspector shows `target`. */
async function goTo(page, target) {
  for (let i = 0; i < PHASES.indexOf(target); i++) await page.getByTestId("inspector-next").click();
  await expect(phase(page)).toHaveAttribute("data-phase", target);
}

/** Reads the exact number behind a value in the detail or compare panel. */
const readValue = async (panel, name) =>
  Number(await panel.locator(`[data-value='${name}']`).first().getAttribute("data-number"));

test.beforeEach(async ({ page }) => {
  await page.goto("/#/backpropagation");
  await expect(tool(page)).toHaveAttribute("data-ready", "true");
});

test("steps through every phase with the buttons and with the arrow keys (FR-014)", async ({
  page,
}) => {
  const next = page.getByTestId("inspector-next");
  const previous = page.getByTestId("inspector-prev");
  await expect(phase(page)).toHaveAttribute("data-phase", "input");
  await expect(previous).toBeDisabled();
  for (const name of PHASES.slice(1)) {
    await next.click();
    await expect(phase(page)).toHaveAttribute("data-phase", name);
    // The current phase is highlighted in the diagram, except for the update, which changes all.
    if (name !== "update")
      await expect(tool(page).locator("svg .is-highlighted").first()).toBeVisible();
  }
  await expect(next).toBeDisabled();
  for (const name of PHASES.slice(0, -1).reverse()) {
    await previous.click();
    await expect(phase(page)).toHaveAttribute("data-phase", name);
  }

  await tool(page).locator(".inspector").focus();
  for (const name of PHASES.slice(1)) {
    await page.keyboard.press("ArrowRight");
    await expect(phase(page)).toHaveAttribute("data-phase", name);
  }
  await page.keyboard.press("ArrowLeft");
  await expect(phase(page)).toHaveAttribute("data-phase", PHASES.at(-2));
  // Phase changes are announced to screen readers.
  await expect(tool(page).locator("[aria-live='polite']").first()).not.toBeEmpty();
});

test("miniature mode shows all 63 parameters at once (FR-016)", async ({ page }) => {
  const parameters = tool(page).locator("[data-testid^='inspector-param-']");
  await expect(parameters).toHaveCount(63);
  for (const parameter of await parameters.all()) await expect(parameter).toBeVisible();
});

test("a selected parameter shows its values and the arithmetic that connects them (FR-015, SC-005)", async ({
  page,
}) => {
  await goTo(page, "update");
  const detail = page.getByTestId("inspector-detail");
  for (const id of [
    "inspector-param-2-W-2-0",
    "inspector-param-2-b-1-0",
    "inspector-param-1-W-0-5",
    "inspector-param-1-b-2-0",
  ]) {
    await page.getByTestId(id).click();
    await expect(page.getByTestId(id)).toHaveAttribute("aria-pressed", "true");
    const before = await readValue(detail, "before");
    const delta = await readValue(detail, "delta");
    const signal = await readValue(detail, "signal");
    const gradient = await readValue(detail, "gradient");
    const learningRate = await readValue(detail, "learning-rate");
    const after = await readValue(detail, "after");
    // Recomputing the update from the displayed values gives the displayed result. The values
    // are full-precision numbers, so the tolerance is tight; it also treats -0 and 0 as equal
    // (a zero input gives a gradient of -0, which `data-number` writes as "0").
    expect(gradient).toBeCloseTo(delta * signal, 12);
    expect(after).toBeCloseTo(before - learningRate * gradient, 12);
    await expect(detail).toContainText("learning rate");
  }
});

test("the user picks the input digit and sets its label (FR-013)", async ({ page }) => {
  await page.getByTestId("inspector-next").click();
  await page.getByTestId("inspector-digit").getByLabel("1", { exact: true }).check();
  await expect(phase(page)).toHaveAttribute("data-phase", "input");
  await expect(page.getByTestId("inspector-label")).toHaveValue("1");
  await page.getByTestId("inspector-label").selectOption("7");
  await goTo(page, "loss");
  await expect(tool(page)).toContainText("7");
});

test("full-size mode shows a hidden neuron's weights and gradients as 28 × 28 images (FR-016)", async ({
  page,
}) => {
  await page
    .getByTestId("inspector-mode")
    .getByLabel(/Full-size/)
    .check();
  await expect(tool(page).locator(".inspector")).toHaveAttribute("data-mode", "full");
  await goTo(page, "hidden-backward");
  await page.getByTestId("inspector-neuron").selectOption("4");
  const images = page.locator("[data-testid='inspector-neuron-images'] canvas[data-grid='28x28']");
  await expect(images).toHaveCount(3);
  await expect(images.first()).toHaveAttribute("aria-label", /h5/);
  await expect(tool(page).locator("[data-testid^='inspector-param-2-W-']")).toHaveCount(10);
});

test("the compare phase shows the old and new output and loss side by side (FR-017)", async ({
  page,
}) => {
  await goTo(page, "compare");
  const compare = page.getByTestId("inspector-compare");
  await expect(compare).toBeVisible();
  const before = await readValue(compare, "loss-before");
  const after = await readValue(compare, "loss-after");
  expect(after).toBeLessThan(before);
});

// Spec 003 FR-012: the frame is drawn in the active scheme's focus colour. Its colour token is
// defined with light-dark(), so the inspector must resolve it rather than read the raw value.
for (const scheme of ["light", "dark"]) {
  test.describe(`with the system set to ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("the selected pixel's frame is drawn in the focus colour", async ({ page }) => {
      const pixel = await selectInspectorPixel(page);
      await expect.poll(() => frameColor(page, pixel)).toBe(FOCUS_COLOR[scheme]);
    });
  });
}
