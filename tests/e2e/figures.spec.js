// End-to-end tests for the chapter figures and drawing helpers (tasks T042 and T056).
//
// The values shown in the page are checked against an independent computation: the test imports
// the site's own modules inside the page (page.evaluate) and recomputes the value (Principle IV).

import { test, expect } from "@playwright/test";
import { parseFormattedNumber } from "../../site/js/util/format.js";

/** Reads a number displayed by the page (format.js style, e.g. "−0.123" or "1.2 × 10⁻⁴"). */
const numberIn = async (locator) => parseFormattedNumber((await locator.textContent()).trim());

/** Moves a native range slider to `value`, as a user dragging it would. */
const setSlider = (locator, value) =>
  locator.evaluate((input, newValue) => {
    input.value = newValue;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, String(value));

test("pixel grid: the readout shows the brightness of the pixel under the pointer", async ({
  page,
}) => {
  await page.goto("/#/images-as-numbers");
  const figure = page.locator("[data-figure='pixel-grid']");
  await expect(figure).toHaveAttribute("data-ready", "true");
  const canvas = figure.locator("canvas");
  const box = await canvas.boundingBox();
  const row = 14;
  const col = 13;
  await page.mouse.move(
    box.x + ((col + 0.5) * box.width) / 28,
    box.y + ((row + 0.5) * box.height) / 28,
  );
  const readout = figure.getByTestId("pixel-readout");
  await expect(readout).toContainText(`row ${row + 1}, column ${col + 1}`);
  const shown = Number((await readout.getAttribute("data-value")) ?? "NaN");
  const exampleIndex = Number(await figure.getAttribute("data-example-index"));
  const expected = await page.evaluate(
    async ({ exampleIndex, row, col }) => {
      const { loadDataset } = await import("/js/data/load.js");
      const { getExample } = await import("/js/data/decode.js");
      return getExample(await loadDataset(), "train", exampleIndex).pixels[row * 28 + col];
    },
    { exampleIndex, row, col },
  );
  expect(shown).toBeCloseTo(expected, 12);

  // Keyboard: focusing the image and pressing an arrow key moves the readout.
  await canvas.focus();
  await page.keyboard.press("ArrowRight");
  await expect(readout).toContainText(/row \d+, column \d+/);
});

test("single-neuron demo: the output equals σ(w·x + b) for the displayed values", async ({
  page,
}) => {
  await page.goto("/#/neuron");
  const demo = page.locator("[data-figure='neuron-demo']");
  await expect(demo).toHaveAttribute("data-ready", "true");
  await setSlider(demo.locator("input[data-param='w1']"), 1.5);
  await setSlider(demo.locator("input[data-param='b']"), -0.5);
  const value = async (name) => numberIn(demo.locator(`[data-value='${name}']`));
  const z =
    (await value("w1")) * (await value("x1")) +
    (await value("w2")) * (await value("x2")) +
    (await value("w3")) * (await value("x3")) +
    (await value("b"));
  const expectedOutput = 1 / (1 + Math.exp(-z));
  // Inputs are displayed to 3 significant digits, so allow for that rounding.
  expect(Math.abs((await value("a")) - expectedOutput)).toBeLessThan(0.01);
  expect(Math.abs((await value("z")) - z)).toBeLessThan(0.02);
});

test("gallery: every example marked correct or incorrect agrees with the pretrained network", async ({
  page,
}) => {
  await page.goto("/#/evaluation");
  const gallery = page.locator("[data-figure='gallery']");
  await expect(gallery).toHaveAttribute("data-ready", "true");
  const items = await gallery.locator("[data-test-index]").evaluateAll((elements) =>
    elements.map((element) => ({
      index: Number(element.dataset.testIndex),
      predicted: Number(element.dataset.predicted),
      correct: element.dataset.correct === "true",
    })),
  );
  expect(items.length).toBeGreaterThan(0);
  expect(items.some((item) => !item.correct)).toBe(true);
  const recomputed = await page.evaluate(
    async (indices) => {
      const { loadDataset, loadPretrained } = await import("/js/data/load.js");
      const { getExample } = await import("/js/data/decode.js");
      const { predict } = await import("/js/nn/network.js");
      const [dataset, net] = await Promise.all([loadDataset(), loadPretrained()]);
      return indices.map((index) => {
        const example = getExample(dataset, "test", index);
        const digit = predict(net, example.pixels).digit;
        return { predicted: digit, correct: digit === example.label };
      });
    },
    items.map((item) => item.index),
  );
  items.forEach((item, i) => {
    expect(item.predicted).toBe(recomputed[i].predicted);
    expect(item.correct).toBe(recomputed[i].correct);
  });
});

test("network diagrams have a title and description; the miniature one labels all 63 parameters", async ({
  page,
}) => {
  await page.goto("/#/layers");
  const diagram = page.locator("[data-figure='network-diagram'] svg").first();
  await expect(diagram).toBeVisible();
  await expect(diagram.locator("title")).toHaveCount(1);
  await expect(diagram.locator("desc")).toHaveCount(1);

  await page.goto("/#/weight-update");
  const mini = page.locator("[data-tool='worked-example'] svg[data-label-all='true']").first();
  await expect(mini).toBeVisible();
  const labels = mini.locator("[data-parameter]");
  await expect(labels).toHaveCount(63);
  for (const label of await labels.all()) await expect(label).toBeVisible();
});

test("pixel heatmaps: every canvas drawn by pixel-image.js has an accessible name", async ({
  page,
}) => {
  for (const route of ["images-as-numbers", "evaluation", "weight-update"]) {
    await page.goto(`/#/${route}`);
    await expect(page.locator(`#${route} canvas.pixel-image`).first()).toBeVisible();
    const names = await page
      .locator(`#${route} canvas.pixel-image`)
      .evaluateAll((canvases) => canvases.map((canvas) => canvas.getAttribute("aria-label") ?? ""));
    for (const name of names) expect(name.trim().length).toBeGreaterThan(0);
  }
});

test("glossary fallback: without popover support a term opens the glossary entry", async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete HTMLElement.prototype.showPopover;
    delete HTMLElement.prototype.hidePopover;
    delete HTMLElement.prototype.togglePopover;
  });
  await page.goto("/#/neuron");
  await page.locator("#neuron button.term[popovertarget='g-weight']").first().click();
  await expect(page).toHaveURL(/#\/glossary$/);
  await expect(page.locator("#entry-weight")).toBeFocused();
});

test("gradient check: the analytic gradient matches the numerical estimate (FR-011)", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("nnfd.view", "advanced"));
  await page.goto("/#/backpropagation");
  const demo = page.locator("[data-figure='gradient-check']");
  await expect(demo).toHaveAttribute("data-ready", "true");
  await expect(demo).toBeVisible();
  const read = async (name) =>
    Number(await demo.locator(`[data-value='${name}']`).getAttribute("data-number"));
  const select = demo.getByTestId("gradient-check-param");

  await select.selectOption("W2-0-1");
  const first = {
    analytic: await read("analytic"),
    numeric: await read("numeric"),
    error: await read("relative-error"),
  };
  expect(first.error).toBeLessThan(1e-6);
  const recomputed =
    Math.abs(first.analytic - first.numeric) /
    Math.max(Math.abs(first.analytic), Math.abs(first.numeric));
  expect(Math.abs(recomputed - first.error)).toBeLessThan(1e-12);

  await select.selectOption("b2-1-0");
  const second = {
    analytic: await read("analytic"),
    numeric: await read("numeric"),
    error: await read("relative-error"),
  };
  expect(second.error).toBeLessThan(1e-6);
  expect(second.analytic).not.toBe(first.analytic);
  expect(second.numeric).not.toBe(first.numeric);
});
