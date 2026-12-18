// Helpers for the end-to-end tests that check the colour of the inspector's selected-pixel frame
// (spec 003 FR-012). Not a test file itself: Playwright only runs files ending in .spec.js.

import { expect } from "@playwright/test";

/** Canvas pixels per square in the inspector's 28 × 28 images (inspector.js, drawNeuronImages). */
const SCALE = 5;

/**
 * Opens the backpropagation inspector in full-size mode and selects the pixel in row 15,
 * column 16 of hidden neuron h1's weight images (the arrow keys start from the centre, row 14,
 * column 14 counted from 0, and ArrowRight moves one column to the right).
 * @param {import("@playwright/test").Page} page
 * @returns {Promise<{row: number, col: number}>}  the selected pixel, counted from 0
 */
export async function selectInspectorPixel(page) {
  await page.goto("/#/backpropagation");
  const tool = page.locator("[data-tool='inspector']");
  await expect(tool).toHaveAttribute("data-ready", "true");
  await page
    .getByTestId("inspector-mode")
    .getByLabel(/Full-size/)
    .check();
  await expect(tool.locator(".inspector")).toHaveAttribute("data-mode", "full");
  await inspectorImage(page).focus();
  await page.keyboard.press("ArrowRight");
  return { row: 14, col: 15 };
}

/** The first of the selected neuron's 28 × 28 weight images. */
export function inspectorImage(page) {
  return page.locator("[data-testid='inspector-neuron-images'] canvas[data-grid='28x28']").first();
}

/**
 * Reads the colour of the frame drawn around a selected pixel: a canvas pixel on the frame's left
 * edge. The frame is a 2-pixel line centred one pixel inside the square, so the square's first
 * pixel column is fully covered by it.
 * @param {import("@playwright/test").Page} page
 * @param {{row: number, col: number}} pixel  counted from 0
 * @returns {Promise<string>}  e.g. "rgb(184, 84, 0)"
 */
export async function frameColor(page, { row, col }) {
  return inspectorImage(page).evaluate(
    (canvas, [x, y]) => {
      const [r, g, b] = canvas.getContext("2d").getImageData(x, y, 1, 1).data;
      return `rgb(${r}, ${g}, ${b})`;
    },
    [col * SCALE, row * SCALE + 2],
  );
}

/** The resolved `--color-focus` of each scheme (site/styles/base.css). */
export const FOCUS_COLOR = { light: "rgb(184, 84, 0)", dark: "rgb(255, 179, 92)" };
