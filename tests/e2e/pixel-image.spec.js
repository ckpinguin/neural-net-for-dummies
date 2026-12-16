// End-to-end tests for the pixel images (site/js/ui/pixel-image.js; research R11, R21): the
// colors of the squares, the hatching of negative values and the size of the canvas, read back
// from a real canvas in each browser.

import { test, expect } from "@playwright/test";

/**
 * Draws `values` with drawPixelImage in the page and returns the canvas size, its label and the
 * colors of two pixels of every square: one far from the diagonal (the fill) and one on it
 * (where a hatch line runs).
 */
async function draw(page, values, width, height, options) {
  return page.evaluate(
    async ({ values, width, height, options }) => {
      const { drawPixelImage } = await import("/js/ui/pixel-image.js");
      const canvas = document.createElement("canvas");
      drawPixelImage(canvas, values, width, height, options);
      const { scale } = options;
      const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
      const pixel = (x, y) =>
        Array.from(data.subarray((y * canvas.width + x) * 4, (y * canvas.width + x) * 4 + 3));
      const squares = values.map((_, i) => {
        const left = (i % width) * scale;
        const top = Math.floor(i / width) * scale;
        return {
          fill: pixel(left + 1, top + scale - 2),
          diagonal: pixel(left + scale / 2, top + scale / 2),
        };
      });
      return {
        width: canvas.width,
        height: canvas.height,
        label: canvas.getAttribute("aria-label"),
        squares,
      };
    },
    { values, width, height, options },
  );
}

/** Each channel within 1 of the expected value. */
function expectColor(actual, expected, what) {
  for (let i = 0; i < 3; i++) {
    expect(
      Math.abs(actual[i] - expected[i]),
      `${what}: ${actual} vs ${expected}`,
    ).toBeLessThanOrEqual(1);
  }
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

test("diverging images: white at 0, blue for positive, red for negative, hatched when clearly negative", async ({
  page,
}) => {
  const values = [1, 0.5, 0, -0.02, -0.3, -1, 0.25, -0.6];
  const drawn = await draw(page, values, 4, 2, {
    scale: 8,
    diverging: true,
    maxAbs: 1,
    label: "Test weights",
  });
  expect(drawn.width).toBe(32);
  expect(drawn.height).toBe(16);
  expect(drawn.label).toBe("Test weights");

  const expected = [
    [31, 95, 168], // +1: full blue
    [143, 175, 212], // +0.5: halfway from white to blue
    [255, 255, 255], // 0: white
    [252, 251, 251], // −0.02: almost white, too faint to hatch
    [232, 190, 188], // −0.3
    [179, 38, 30], // −1: full red
    [199, 215, 233], // +0.25
    [209, 125, 120], // −0.6
  ];
  values.forEach((value, i) => {
    const { fill, diagonal } = drawn.squares[i];
    expectColor(fill, expected[i], `fill of ${value}`);
    const hatched = value < 0 && Math.abs(value) > 0.05;
    if (hatched) expect(diagonal, `hatch line on ${value}`).not.toEqual(fill);
    else expectColor(diagonal, fill, `no hatch line on ${value}`);
  });
});

test("diverging images share a color scale through maxAbs, and small squares are not hatched", async ({
  page,
}) => {
  const drawn = await draw(page, [0.5, -0.5], 2, 1, { scale: 2, diverging: true, maxAbs: 0.5 });
  expect(drawn.width).toBe(4);
  expectColor(drawn.squares[0].fill, [31, 95, 168], "0.5 of 0.5 is full blue");
  expectColor(drawn.squares[1].fill, [179, 38, 30], "−0.5 of 0.5 is full red");
  expectColor(drawn.squares[1].diagonal, [179, 38, 30], "too small to hatch");
});

test("grayscale images: 0 is white paper, 1 is black ink", async ({ page }) => {
  const drawn = await draw(page, [0, 0.5, 1, 0.25], 2, 2, { scale: 4, label: "A digit" });
  expect(drawn.width).toBe(8);
  expect(drawn.height).toBe(8);
  const expected = [
    [255, 255, 255],
    [136, 136, 136],
    [17, 17, 17],
    [196, 196, 196],
  ];
  drawn.squares.forEach(({ fill, diagonal }, i) => {
    expectColor(fill, expected[i], `brightness ${[0, 0.5, 1, 0.25][i]}`);
    expectColor(diagonal, fill, "grayscale squares are never hatched");
  });
});
