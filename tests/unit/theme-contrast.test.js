// Contrast of the color palette in both color schemes (spec 003 FR-010, SC-003; research D9).
//
// Every color in site/styles/base.css is written as light-dark(<light>, <dark>). This test reads
// both palettes from the style sheet and checks, for each scheme, the foreground/background pairs
// that the style sheets use against WCAG 2.1: 4.5:1 for text, 3:1 for borders, outlines and
// symbols that matter for using a control (success criteria 1.4.3 and 1.4.11).

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/**
 * The relative luminance of an sRGB color, as defined by WCAG 2.1: each channel is turned back
 * into linear light, then weighted by how bright it looks to the eye.
 * @param {string} hex  "#rrggbb"
 * @returns {number}  0 (black) to 1 (white)
 */
function relativeLuminance(hex) {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The WCAG 2.1 contrast ratio of two colors: (L1 + 0.05) / (L2 + 0.05), with L1 the lighter one.
 * @param {string} foreground  "#rrggbb"
 * @param {string} background  "#rrggbb"
 * @returns {number}  1 (no contrast) to 21 (black on white)
 */
function contrastRatio(foreground, background) {
  const [lighter, darker] = [relativeLuminance(foreground), relativeLuminance(background)].sort(
    (a, b) => b - a,
  );
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Reads the two palettes from base.css.
 * @returns {Promise<{light: Record<string, string>, dark: Record<string, string>}>}
 *   token name (e.g. "--color-text") → "#rrggbb"
 */
async function readPalettes() {
  const css = await readFile(new URL("../../site/styles/base.css", import.meta.url), "utf8");
  const light = {};
  const dark = {};
  for (const declaration of css.matchAll(/(--color-[a-z0-9-]+):\s*([^;]+);/g)) {
    const [, name, value] = declaration;
    const pair = value.match(/^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i);
    assert.ok(pair, `${name} must be light-dark(#rrggbb, #rrggbb), found "${value}"`);
    light[name] = pair[1].toLowerCase();
    dark[name] = pair[2].toLowerCase();
  }
  return { light, dark };
}

const TEXT = 4.5;
const NON_TEXT = 3;

/** Every pair of [foreground tokens] on [background tokens] with its minimum ratio. */
const SURFACES = ["--color-bg", "--color-surface", "--color-surface-2"];
const REQUIREMENTS = [
  // Text on the page and on panels.
  {
    foregrounds: [
      "--color-text",
      "--color-text-muted",
      "--color-accent",
      "--color-accent-strong",
      "--color-success",
      "--color-error",
      "--color-positive",
      "--color-negative",
    ],
    backgrounds: SURFACES,
    minimum: TEXT,
  },
  // Text in highlighted table cells and the selected inspector parameter (tools.css).
  {
    foregrounds: ["--color-text", "--color-text-muted", "--color-accent"],
    backgrounds: ["--color-highlight"],
    minimum: TEXT,
  },
  // Text in notices.
  {
    foregrounds: ["--color-text", "--color-text-muted"],
    backgrounds: ["--color-notice-bg"],
    minimum: TEXT,
  },
  // Text and symbols on filled buttons, including the pressed color scheme button and its hover.
  {
    foregrounds: ["--color-accent-contrast"],
    backgrounds: ["--color-accent", "--color-accent-strong"],
    minimum: TEXT,
  },
  // Control borders, focus outlines and state borders.
  {
    foregrounds: [
      "--color-border-strong",
      "--color-focus",
      "--color-accent",
      "--color-success",
      "--color-error",
      "--color-highlight-border",
    ],
    backgrounds: SURFACES,
    minimum: NON_TEXT,
  },
  // The selected inspector parameter's border on its highlighted background.
  { foregrounds: ["--color-focus"], backgrounds: ["--color-highlight"], minimum: NON_TEXT },
];

test("contrastRatio matches known values", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#ffffff", "#000000"), 21);
  assert.equal(contrastRatio("#ffffff", "#ffffff"), 1);
  // #767676 is the lightest grey that meets 4.5:1 on white.
  assert.ok(Math.abs(contrastRatio("#767676", "#ffffff") - 4.54) < 0.01);
});

test("every color token has a light and a dark value", async () => {
  const { light, dark } = await readPalettes();
  assert.ok(Object.keys(light).length >= 19, "the palette has at least 19 colors");
  assert.deepEqual(Object.keys(dark), Object.keys(light));
});

for (const scheme of ["light", "dark"]) {
  test(`every used color pair meets WCAG 2.1 AA in the ${scheme} scheme`, async () => {
    const palette = (await readPalettes())[scheme];
    const failures = [];
    for (const { foregrounds, backgrounds, minimum } of REQUIREMENTS) {
      for (const foreground of foregrounds) {
        for (const background of backgrounds) {
          assert.ok(palette[foreground], `unknown token ${foreground}`);
          assert.ok(palette[background], `unknown token ${background}`);
          const ratio = contrastRatio(palette[foreground], palette[background]);
          if (ratio < minimum) {
            failures.push(
              `${foreground} on ${background}: ${ratio.toFixed(2)}:1, needs ${minimum}:1`,
            );
          }
        }
      }
    }
    assert.deepEqual(failures, [], `${scheme} scheme:\n${failures.join("\n")}`);
  });
}
