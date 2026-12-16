/**
 * The figures inside the chapters (FR-004). Every number they show is computed in the browser
 * from the bundled digits and real networks; nothing is typed in by hand.
 *
 * | Function | Chapter | Container |
 * | --- | --- | --- |
 * | mountDigitSamples | problem | [data-figure="digit-samples"] |
 * | mountPixelGrid | images-as-numbers | [data-figure="pixel-grid"] |
 * | mountNeuronDemo | neuron | [data-figure="neuron-demo"] |
 * | mountNetworkFigure | layers | [data-figure="network-diagram"] |
 * | mountHiddenWeights | layers | [data-figure="hidden-weights"] |
 * | mountTrainedForward | forward-pass | [data-figure="trained-forward"] |
 * | mountErrorCurve | loss | [data-figure="error-curve"] |
 * | mountValley | gradient-descent | [data-figure="valley"] |
 * | mountBatchSample | training-loop | [data-figure="batch-sample"] |
 * | mountGallery | evaluation | [data-figure="gallery"] |
 * | mountGradientCheck | backpropagation (advanced view) | [data-figure="gradient-check"] |
 */

import { getExample, IMAGE_WIDTH, IMAGE_HEIGHT } from "../data/decode.js";
import { miniSubset } from "../data/preprocess.js";
import { forward, backward, predict, cloneNetwork } from "../nn/network.js";
import { sigmoid } from "../nn/activations.js";
import { crossEntropy } from "../nn/loss.js";
import { checkGradient } from "../nn/gradient-check.js";
import { createRng, shuffleInPlace } from "../nn/random.js";
import { formatNumber } from "../util/format.js";
import { drawPixelImage } from "./pixel-image.js";
import { renderNetworkDiagram, createDiagramSvg } from "./network-diagram.js";
import {
  createWorkedExampleNetwork,
  workedExampleInput,
  WORKED_EXAMPLE,
} from "./worked-example.js";
import {
  element,
  svgElement,
  numberSpan,
  precisionNote,
  refreshNumbers,
  onViewChange,
} from "./dom.js";

// ---- Shared helpers -----------------------------------------------------------------------------

/** Keeps `value` between `min` and `max`. */
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Index of the largest value. */
function argmax(values) {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

/**
 * The tutorial's running example: the first handwritten 7 in the bundled training set. The
 * worked example follows the same digit.
 * @param {object} dataset
 * @returns {number} index in the training split
 */
export function runningExampleIndex(dataset) {
  return firstIndexOf(dataset, "train", WORKED_EXAMPLE.digit);
}

/**
 * Index of the first example of a digit in a split.
 * @param {object} dataset
 * @param {"train"|"test"} split
 * @param {number} digit
 * @returns {number}
 */
function firstIndexOf(dataset, split, digit) {
  const index = (split === "train" ? dataset.trainLabels : dataset.testLabels).indexOf(digit);
  if (index < 0) throw new Error(`The bundled ${split} digits contain no ${digit}.`);
  return index;
}

/** Background and text color that show a brightness value (0 = white, 1 = black). */
function shadeStyle(value) {
  const level = Math.round(255 - clamp(value, 0, 1) * 238);
  return `background-color: rgb(${level} ${level} ${level}); color: ${value > 0.5 ? "#ffffff" : "#111111"};`;
}

/** Text for a number in the current view, for places where a live span is not possible. */
function plain(value) {
  return formatNumber(
    value,
    document.documentElement.dataset.view === "advanced" ? "advanced" : "beginner",
  ).text;
}

/** Re-formats the numbers inside `container` whenever the reader switches views. */
function followViewChanges(container) {
  onViewChange((view) => refreshNumbers(container, view));
}

/**
 * Tick values for an axis: about `count` round numbers between `min` and `max`.
 * @returns {number[]}
 */
function niceTicks(min, max, count = 5) {
  const rough = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? 10 * power;
  const ticks = [];
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
  }
  return ticks;
}

/**
 * A small SVG plot of a curve, with axes, tick labels and axis titles.
 *
 * @param {object} options
 * @param {Array<[number, number]>} options.points  the curve, as [x, y] pairs in order of x
 * @param {[number, number]} options.xRange
 * @param {[number, number]} options.yRange
 * @param {string} options.xLabel
 * @param {string} options.yLabel
 * @param {string} options.title  accessible name
 * @param {string} options.description  text alternative
 * @returns {{svg: SVGSVGElement, toX: (x: number) => number, toY: (y: number) => number,
 *   layer: SVGGElement}}  `layer` is drawn above the curve, for markers
 */
function curvePlot({ points, xRange, yRange, xLabel, yLabel, title, description }) {
  const width = 480;
  const height = 270;
  const margin = { left: 56, right: 16, top: 14, bottom: 46 };
  const [x0, x1] = xRange;
  const [y0, y1] = yRange;
  const toX = (x) => margin.left + ((x - x0) / (x1 - x0)) * (width - margin.left - margin.right);
  const toY = (y) =>
    height - margin.bottom - ((y - y0) / (y1 - y0)) * (height - margin.top - margin.bottom);

  const svg = svgElement("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "curve-plot",
    role: "img",
  });
  const id = `plot-${Math.random().toString(36).slice(2, 9)}`;
  svg.append(svgElement("title", { id: `${id}-title` }, title));
  svg.append(svgElement("desc", { id: `${id}-desc` }, description));
  svg.setAttribute("aria-labelledby", `${id}-title`);
  svg.setAttribute("aria-describedby", `${id}-desc`);

  const axes = svgElement("g", { class: "curve-plot__axes" });
  for (const tick of niceTicks(x0, x1)) {
    axes.append(svgElement("line", { x1: toX(tick), y1: toY(y0), x2: toX(tick), y2: toY(y0) + 5 }));
    axes.append(
      svgElement(
        "text",
        { x: toX(tick), y: toY(y0) + 18, "text-anchor": "middle" },
        formatNumber(tick, "beginner").text,
      ),
    );
  }
  for (const tick of niceTicks(y0, y1, 4)) {
    axes.append(
      svgElement("line", {
        x1: toX(x0) - 5,
        y1: toY(tick),
        x2: toX(x1),
        y2: toY(tick),
        class: "curve-plot__grid",
      }),
    );
    axes.append(
      svgElement(
        "text",
        { x: toX(x0) - 8, y: toY(tick) + 4, "text-anchor": "end" },
        formatNumber(tick, "beginner").text,
      ),
    );
  }
  axes.append(
    svgElement("line", {
      x1: toX(x0),
      y1: toY(y0),
      x2: toX(x1),
      y2: toY(y0),
      class: "curve-plot__axis",
    }),
  );
  axes.append(
    svgElement("line", {
      x1: toX(x0),
      y1: toY(y0),
      x2: toX(x0),
      y2: toY(y1),
      class: "curve-plot__axis",
    }),
  );
  axes.append(
    svgElement(
      "text",
      {
        x: (toX(x0) + toX(x1)) / 2,
        y: height - 6,
        "text-anchor": "middle",
        class: "curve-plot__label",
      },
      xLabel,
    ),
  );
  axes.append(
    svgElement(
      "text",
      {
        x: 14,
        y: (toY(y0) + toY(y1)) / 2,
        "text-anchor": "middle",
        class: "curve-plot__label",
        transform: `rotate(-90 14 ${(toY(y0) + toY(y1)) / 2})`,
      },
      yLabel,
    ),
  );
  svg.append(axes);

  const visible = points.filter(([, y]) => Number.isFinite(y));
  const path = visible
    .map(
      ([x, y], i) =>
        `${i === 0 ? "M" : "L"}${toX(x).toFixed(1)},${toY(clamp(y, y0, y1)).toFixed(1)}`,
    )
    .join(" ");
  svg.append(svgElement("path", { d: path, class: "curve-plot__curve" }));
  const layer = svgElement("g", { class: "curve-plot__markers" });
  svg.append(layer);
  return { svg, toX, toY, layer };
}

/**
 * A table of the network's probabilities, one row per digit, with a bar for each.
 *
 * @param {ArrayLike<number>} p  probabilities, shape K
 * @param {number[]} classLabels  the digit of each output
 * @param {object} [options]
 * @param {number|null} [options.correctIndex]  output index of the correct digit, if known
 * @param {string} [options.caption]
 * @param {string} [options.testId]  data-testid for the table
 * @returns {HTMLTableElement}
 */
export function probabilityTable(p, classLabels, { correctIndex = null, caption, testId } = {}) {
  const guess = argmax(p);
  const rows = Array.from(p, (probability, k) => {
    const notes = [];
    if (k === guess) notes.push("the network's guess");
    if (k === correctIndex) notes.push("the correct digit");
    return element(
      "tr",
      { class: k === guess ? "is-guess" : null, "data-digit": classLabels[k] },
      element("th", { scope: "row", text: String(classLabels[k]) }),
      element(
        "td",
        { class: "probability-bar-cell" },
        element("span", {
          class: "probability-bar",
          style: `--p: ${clamp(probability, 0, 1)}`,
          "aria-hidden": "true",
        }),
      ),
      element("td", { class: "probability-value" }, numberSpan(100 * probability), "%"),
      element("td", { class: "probability-note", text: notes.join(", ") }),
    );
  });
  return element(
    "table",
    { class: "probability-table", "data-testid": testId },
    caption ? element("caption", { text: caption }) : null,
    element(
      "thead",
      { class: "visually-hidden" },
      element(
        "tr",
        {},
        ...["digit", "bar", "probability", "note"].map((h) =>
          element("th", { scope: "col", text: h }),
        ),
      ),
    ),
    element("tbody", {}, ...rows),
  );
}

/**
 * A small labelled thumbnail of one example.
 * @param {object} example  a Digit Example
 * @param {string} caption
 * @returns {HTMLElement}
 */
function thumbnail(example, caption) {
  const canvas = element("canvas");
  drawPixelImage(canvas, example.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
    scale: 2,
    label: `A handwritten ${example.label}`,
  });
  return element(
    "figure",
    { class: "thumbnail" },
    canvas,
    element("figcaption", { text: caption }),
  );
}

// ---- The problem: what the digits look like ------------------------------------------------------

/**
 * Real training digits: the first two of each digit 0–9.
 * @param {HTMLElement} container  [data-figure="digit-samples"]
 * @param {object} dataset
 */
export function mountDigitSamples(container, dataset) {
  const items = [];
  for (let digit = 0; digit <= 9; digit++) {
    let found = 0;
    for (let i = 0; i < dataset.trainLabels.length && found < 2; i++) {
      if (dataset.trainLabels[i] !== digit) continue;
      items.push(thumbnail(getExample(dataset, "train", i), String(digit)));
      found++;
    }
  }
  container.replaceChildren(element("div", { class: "thumbnail-grid" }, ...items));
}

// ---- The training loop: a shuffled batch -----------------------------------------------------------

/** How many digits the batch figure shows. */
const BATCH_FIGURE_SIZE = 32;

/**
 * The first batch of an epoch: the training digits are shuffled with a seed and the first 32
 * are taken. "Shuffle again" uses the next seed.
 * @param {HTMLElement} container  [data-figure="batch-sample"]
 * @param {object} dataset
 */
export function mountBatchSample(container, dataset) {
  let seed = 1;
  const grid = element("div", { class: "thumbnail-grid" });
  const caption = element("p", { class: "figure-caption", "aria-live": "polite" });
  const button = element("button", {
    type: "button",
    class: "button button--small",
    text: "Shuffle again",
  });

  function show() {
    const order = Int32Array.from(dataset.trainLabels, (_, i) => i);
    shuffleInPlace(order, createRng(seed));
    const batch = Array.from(order.subarray(0, BATCH_FIGURE_SIZE));
    grid.replaceChildren(
      ...batch.map((index) =>
        thumbnail(getExample(dataset, "train", index), String(dataset.trainLabels[index])),
      ),
    );
    caption.textContent =
      `The first batch of ${BATCH_FIGURE_SIZE} digits after shuffling all ${dataset.trainLabels.length.toLocaleString("en")} ` +
      `training digits with random seed ${seed}. The digits come in a random mix; the next batch would be the next ${BATCH_FIGURE_SIZE} in the shuffled order.`;
  }
  button.addEventListener("click", () => {
    seed++;
    show();
  });
  container.replaceChildren(grid, caption, button);
  show();
}

// ---- Images as numbers: the pixel grid ----------------------------------------------------------

/** Canvas pixels per image pixel in the pixel grid (28 × 12 = 336). */
const GRID_SCALE = 12;

/**
 * A digit as a 28 × 28 grid of brightness values. Hovering over a pixel, tapping it, or moving
 * with the arrow keys shows its value (US1 scenario 2).
 *
 * @param {HTMLElement} container  [data-figure="pixel-grid"]
 * @param {object} dataset
 */
export function mountPixelGrid(container, dataset) {
  let index = runningExampleIndex(dataset);
  let example = getExample(dataset, "train", index);
  let row = 0;
  let col = 0;

  const canvas = element("canvas", { tabindex: "0", class: "pixel-grid__canvas" });
  const readout = element("p", {
    class: "pixel-readout",
    "data-testid": "pixel-readout",
    "aria-live": "polite",
  });
  const zoom = element("div", { class: "pixel-zoom" });
  const allValues = element("div", { class: "scroll-box" });
  const allValuesDetails = element(
    "details",
    { class: "pixel-numbers" },
    element("summary", { text: "Show all 784 brightness values" }),
    allValues,
  );
  const anotherButton = element("button", {
    type: "button",
    class: "button button--small",
    text: "Show another digit",
  });

  function draw() {
    drawPixelImage(canvas, example.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: GRID_SCALE,
      gridLines: true,
      label:
        `A handwritten ${example.label}, 28 by 28 pixels. Move the pointer over it, or focus it ` +
        "and use the arrow keys, to read the brightness of each pixel.",
    });
    // Mark the selected pixel: a dark orange frame with a white inner line, visible on any shade.
    const context = canvas.getContext("2d");
    context.lineWidth = 3;
    context.strokeStyle = "#c25e00";
    context.strokeRect(
      col * GRID_SCALE + 1.5,
      row * GRID_SCALE + 1.5,
      GRID_SCALE - 3,
      GRID_SCALE - 3,
    );
    context.lineWidth = 1;
    context.strokeStyle = "#ffffff";
    context.strokeRect(
      col * GRID_SCALE + 3.5,
      row * GRID_SCALE + 3.5,
      GRID_SCALE - 7,
      GRID_SCALE - 7,
    );
  }

  function select(newRow, newCol) {
    row = clamp(newRow, 0, IMAGE_HEIGHT - 1);
    col = clamp(newCol, 0, IMAGE_WIDTH - 1);
    draw();
    const value = example.pixels[row * IMAGE_WIDTH + col];
    readout.replaceChildren(
      `Pixel in row ${row + 1}, column ${col + 1}: brightness `,
      numberSpan(value, { class: "emphasis" }),
      " (0 = white paper, 1 = black ink)",
    );
    readout.dataset.value = String(value);
    zoom.replaceChildren(neighbourhoodTable(example.pixels, row, col));
  }

  function showExample(newIndex) {
    index = newIndex;
    example = getExample(dataset, "train", index);
    container.dataset.exampleIndex = String(index);
    // Start on the brightest pixel, so the first value shown is part of the digit.
    const brightest = argmax(example.pixels);
    select(Math.floor(brightest / IMAGE_WIDTH), brightest % IMAGE_WIDTH);
    if (allValuesDetails.open) allValues.replaceChildren(fullTable(example));
    else allValues.replaceChildren();
  }

  function cellFromPointer(event) {
    const box = canvas.getBoundingClientRect();
    return [
      Math.floor(((event.clientY - box.top) / box.height) * IMAGE_HEIGHT),
      Math.floor(((event.clientX - box.left) / box.width) * IMAGE_WIDTH),
    ];
  }

  canvas.addEventListener("pointermove", (event) => select(...cellFromPointer(event)));
  canvas.addEventListener("pointerdown", (event) => select(...cellFromPointer(event)));
  canvas.addEventListener("keydown", (event) => {
    const moves = {
      ArrowUp: [row - 1, col],
      ArrowDown: [row + 1, col],
      ArrowLeft: [row, col - 1],
      ArrowRight: [row, col + 1],
      Home: [row, 0],
      End: [row, IMAGE_WIDTH - 1],
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    select(...moves[event.key]);
  });
  allValuesDetails.addEventListener("toggle", () => {
    if (allValuesDetails.open && allValues.childElementCount === 0)
      allValues.replaceChildren(fullTable(example));
  });
  anotherButton.addEventListener("click", () =>
    showExample((index + 1) % dataset.trainLabels.length),
  );

  container.replaceChildren(
    element(
      "div",
      { class: "pixel-grid" },
      element(
        "figure",
        { class: "pixel-grid__image" },
        canvas,
        element("figcaption", {}, anotherButton),
      ),
      element("div", { class: "pixel-grid__values" }, readout, zoom, precisionNote()),
    ),
    allValuesDetails,
  );
  showExample(index);
  followViewChanges(container);
}

/** The 5 × 5 brightness values around the selected pixel. */
function neighbourhoodTable(pixels, row, col) {
  const top = clamp(row - 2, 0, IMAGE_HEIGHT - 5);
  const left = clamp(col - 2, 0, IMAGE_WIDTH - 5);
  const columns = [0, 1, 2, 3, 4].map((offset) => left + offset);
  const bodyRows = [0, 1, 2, 3, 4].map((offset) => {
    const r = top + offset;
    return element(
      "tr",
      {},
      element("th", { scope: "row", text: `row ${r + 1}` }),
      ...columns.map((c) => {
        const value = pixels[r * IMAGE_WIDTH + c];
        return element(
          "td",
          { class: r === row && c === col ? "is-selected" : null, style: shadeStyle(value) },
          numberSpan(value),
        );
      }),
    );
  });
  return element(
    "table",
    { class: "pixel-table" },
    element("caption", { text: "The selected pixel (framed) and its neighbours" }),
    element(
      "thead",
      {},
      element(
        "tr",
        {},
        element("td"),
        ...columns.map((c) => element("th", { scope: "col", text: `col ${c + 1}` })),
      ),
    ),
    element("tbody", {}, ...bodyRows),
  );
}

/** All 784 brightness values of an example as a 28 × 28 table. */
function fullTable(example) {
  const header = element(
    "tr",
    {},
    element("td"),
    ...Array.from({ length: IMAGE_WIDTH }, (_, c) =>
      element("th", { scope: "col", text: String(c + 1) }),
    ),
  );
  const rows = Array.from({ length: IMAGE_HEIGHT }, (_, r) =>
    element(
      "tr",
      {},
      element("th", { scope: "row", text: String(r + 1) }),
      ...Array.from({ length: IMAGE_WIDTH }, (_, c) => {
        const value = example.pixels[r * IMAGE_WIDTH + c];
        return element("td", { style: shadeStyle(value) }, numberSpan(value));
      }),
    ),
  );
  return element(
    "table",
    { class: "pixel-table pixel-table--full" },
    element("caption", { text: `All brightness values of the ${example.label}, row by row` }),
    element("thead", {}, header),
    element("tbody", {}, ...rows),
  );
}

// ---- A single neuron ----------------------------------------------------------------------------

/** The slider settings of the neuron demo. */
const NEURON_SLIDER = { min: -3, max: 3, step: 0.1 };

/**
 * The three pixels the demo neuron looks at, chosen on the running example (a 7): the
 * brightest pixel of the top bar, the brightest pixel of the lower stroke, and a pixel in the
 * empty bottom-left corner.
 * @param {Float64Array} pixels  the 7, shape 784
 * @returns {number[]} three pixel indices
 */
function neuronDemoPixels(pixels) {
  const brightestIn = (rowFrom, rowTo) => {
    let best = rowFrom * IMAGE_WIDTH;
    for (let i = rowFrom * IMAGE_WIDTH; i < (rowTo + 1) * IMAGE_WIDTH; i++)
      if (pixels[i] > pixels[best]) best = i;
    return best;
  };
  return [brightestIn(3, 10), brightestIn(15, 24), 24 * IMAGE_WIDTH + 3];
}

/**
 * One neuron that looks at three pixels of a digit. The reader moves the three weights and the
 * bias and sees the weighted sum and the squashed output change; the same neuron can be shown
 * a 7, a 1 or a 0.
 *
 * @param {HTMLElement} container  [data-figure="neuron-demo"]
 * @param {object} dataset
 */
export function mountNeuronDemo(container, dataset) {
  const digits = [7, 1, 0].map((digit) =>
    getExample(dataset, "train", firstIndexOf(dataset, "train", digit)),
  );
  const pixelIndices = neuronDemoPixels(digits[0].pixels);
  const names = ["A", "B", "C"];
  const state = { digit: digits[0], w: [1, 1, -1], b: -1 };

  const picture = element("canvas");
  const sliderOutputs = [];
  const formula = element("p", { class: "formula neuron-formula", "aria-live": "polite" });
  const plotHolder = element("div", { class: "neuron-plot" });

  const makeSlider = (labelText, value, onInput, param) => {
    const id = `neuron-${param}`;
    const output = element("output", { for: id });
    const input = element("input", {
      type: "range",
      id,
      min: NEURON_SLIDER.min,
      max: NEURON_SLIDER.max,
      step: NEURON_SLIDER.step,
      value,
      "data-param": param,
    });
    input.addEventListener("input", () => {
      onInput(Number(input.value));
      update();
    });
    sliderOutputs.push([output, () => Number(input.value)]);
    return element(
      "div",
      { class: "slider-row" },
      element("label", { for: id, text: labelText }),
      input,
      output,
    );
  };

  const weightSliders = names.map((name, i) =>
    makeSlider(`Weight of pixel ${name}`, state.w[i], (value) => (state.w[i] = value), `w${i + 1}`),
  );
  const biasSlider = makeSlider("Bias", state.b, (value) => (state.b = value), "b");

  const digitChoice = element(
    "fieldset",
    { class: "choice-row" },
    element("legend", { text: "Show the neuron" }),
    ...digits.map((digit, i) => {
      const id = `neuron-digit-${i}`;
      const radio = element("input", {
        type: "radio",
        name: "neuron-digit",
        id,
        value: String(i),
        checked: i === 0,
      });
      radio.addEventListener("change", () => {
        state.digit = digits[i];
        update();
      });
      return element("label", { for: id }, radio, ` a ${digit.label}`);
    }),
  );

  function update() {
    const x = pixelIndices.map((pixel) => state.digit.pixels[pixel]);
    const z = x.reduce((sum, value, i) => sum + value * state.w[i], state.b);
    const a = sigmoid(z);

    drawPixelImage(picture, state.digit.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: 6,
      label: `A handwritten ${state.digit.label}. The neuron looks at three of its pixels, marked A, B and C.`,
    });
    const context = picture.getContext("2d");
    context.font = "bold 13px system-ui, sans-serif";
    pixelIndices.forEach((pixel, i) => {
      const px = (pixel % IMAGE_WIDTH) * 6;
      const py = Math.floor(pixel / IMAGE_WIDTH) * 6;
      context.lineWidth = 2;
      context.strokeStyle = "#c25e00";
      context.strokeRect(px - 2, py - 2, 10, 10);
      context.fillStyle = "#c25e00";
      context.fillText(names[i], px + 10, py + 6);
    });

    for (const [output, read] of sliderOutputs) output.replaceChildren(numberSpan(read()));

    const term = (value, param) =>
      value < 0
        ? ["(", numberSpan(value, { "data-value": param }), ")"]
        : [numberSpan(value, { "data-value": param })];
    formula.replaceChildren(
      element(
        "span",
        { class: "formula__line" },
        "weighted sum = ",
        ...x.flatMap((value, i) => [
          i > 0 ? " + " : "",
          ...term(value, `x${i + 1}`),
          " × ",
          ...term(state.w[i], `w${i + 1}`),
        ]),
        " + ",
        ...term(state.b, "b"),
        " = ",
        numberSpan(z, { "data-value": "z", class: "emphasis" }),
      ),
      element(
        "span",
        { class: "formula__line" },
        "output = squash(",
        numberSpan(z),
        ") = ",
        numberSpan(a, { "data-value": "a", class: "emphasis" }),
      ),
    );

    const plot = curvePlot({
      points: Array.from({ length: 161 }, (_, i) => {
        const value = -8 + i * 0.1;
        return [value, sigmoid(value)];
      }),
      xRange: [-8, 8],
      yRange: [0, 1],
      xLabel: "weighted sum",
      yLabel: "output",
      title: "The squashing curve (sigmoid)",
      description:
        `An S-shaped curve: large negative weighted sums give an output close to 0, large positive ` +
        `ones an output close to 1, and a sum of 0 gives 0.5. The current weighted sum ${plain(z)} ` +
        `gives the output ${plain(a)}.`,
    });
    const shownZ = clamp(z, -8, 8);
    plot.layer.append(
      svgElement("line", {
        x1: plot.toX(shownZ),
        y1: plot.toY(0),
        x2: plot.toX(shownZ),
        y2: plot.toY(a),
        class: "curve-plot__guide",
      }),
      svgElement("line", {
        x1: plot.toX(-8),
        y1: plot.toY(a),
        x2: plot.toX(shownZ),
        y2: plot.toY(a),
        class: "curve-plot__guide",
      }),
      svgElement("circle", {
        cx: plot.toX(shownZ),
        cy: plot.toY(a),
        r: 6,
        class: "curve-plot__point",
      }),
    );
    plotHolder.replaceChildren(plot.svg);
  }

  container.replaceChildren(
    element(
      "div",
      { class: "neuron-demo" },
      element(
        "figure",
        { class: "neuron-demo__picture" },
        picture,
        element("figcaption", {}, digitChoice),
      ),
      element("div", { class: "neuron-demo__controls" }, ...weightSliders, biasSlider),
    ),
    formula,
    plotHolder,
    precisionNote(),
  );
  update();
  followViewChanges(container);
}

// ---- Layers: the whole network ------------------------------------------------------------------

/**
 * A diagram of a full-size network's structure.
 * @param {HTMLElement} container  [data-figure="network-diagram"]
 * @param {object} net
 */
export function mountNetworkFigure(container, net) {
  const svg = createDiagramSvg();
  const [N, H, K] = net.sizes;
  renderNetworkDiagram(svg, net, {});
  container.replaceChildren(
    element(
      "figure",
      { class: "diagram-figure" },
      svg,
      element("figcaption", {
        text: `The network used in this tutorial: ${N} inputs (one per pixel), ${H} hidden neurons and ${K} outputs (one per digit). Every line is a weight. Only some of the inputs are drawn.`,
      }),
    ),
  );
}

/**
 * Pictures of the weights of some hidden neurons of the trained network: each neuron has one
 * weight per pixel, so its weights can be drawn as a 28 × 28 image.
 *
 * @param {HTMLElement} container  [data-figure="hidden-weights"]
 * @param {object} net  the trained network
 * @param {number} [count]  how many hidden neurons to show
 */
export function mountHiddenWeights(container, net, count = 8) {
  const [N] = net.sizes;
  const figures = Array.from({ length: Math.min(count, net.sizes[1]) }, (_, j) => {
    const canvas = element("canvas");
    drawPixelImage(canvas, net.W1.subarray(j * N, (j + 1) * N), IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: 3,
      diverging: true,
      label: `Weights of hidden neuron ${j + 1}: blue where ink makes it fire more, red (hatched) where ink makes it fire less`,
    });
    return element(
      "figure",
      { class: "weight-image" },
      canvas,
      element("figcaption", { text: `Neuron ${j + 1}` }),
    );
  });
  container.replaceChildren(
    element("div", { class: "weight-gallery" }, ...figures),
    element(
      "p",
      { class: "legend" },
      element("span", { class: "legend__swatch legend__swatch--positive", "aria-hidden": "true" }),
      " blue: ink here makes the neuron fire more   ",
      element("span", { class: "legend__swatch legend__swatch--negative", "aria-hidden": "true" }),
      " red, hatched: ink here makes it fire less   white: this pixel hardly matters",
    ),
  );
}

// ---- The forward pass of the trained network ------------------------------------------------------

/**
 * The trained network reading the running example: the diagram with the activations and the
 * ten probabilities.
 *
 * @param {HTMLElement} container  [data-figure="trained-forward"]
 * @param {object} dataset
 * @param {object} net  the trained network
 */
export function mountTrainedForward(container, dataset, net) {
  const example = getExample(dataset, "train", runningExampleIndex(dataset));
  const result = forward(net, example.pixels);
  const svg = createDiagramSvg();
  renderNetworkDiagram(svg, net, {
    values: { hidden: result.a1, output: result.p },
    title: `The trained network reading a handwritten ${example.label}`,
  });
  const thumbnail = element("canvas");
  drawPixelImage(thumbnail, example.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
    scale: 3,
    label: `The handwritten ${example.label}`,
  });
  container.replaceChildren(
    element(
      "figure",
      { class: "diagram-figure" },
      element(
        "div",
        { class: "figure-row" },
        thumbnail,
        element("span", { class: "figure-arrow", "aria-hidden": "true", text: "→" }),
        svg,
      ),
      element("figcaption", {
        text: "Darker circles are neurons that fire more strongly. The output circles show how sure the network is of each digit.",
      }),
    ),
    probabilityTable(result.p, net.classLabels, {
      correctIndex: net.classLabels.indexOf(example.label),
      caption: `What the trained network thinks this ${example.label} is`,
    }),
    precisionNote(),
  );
  followViewChanges(container);
}

// ---- Measuring the error ------------------------------------------------------------------------

/**
 * The error for one example as a function of the probability the network gave the correct
 * digit, with the real values of the untrained miniature network and the trained network on the
 * running example.
 *
 * @param {HTMLElement} container  [data-figure="error-curve"]
 * @param {object} dataset
 * @param {object} trained  the trained full-size network
 */
export function mountErrorCurve(container, dataset, trained) {
  const errorFor = (probability) => crossEntropy(Float64Array.of(probability, 1 - probability), 0);
  const { x, target } = workedExampleInput(dataset);
  const miniP = forward(createWorkedExampleNetwork(), x).p[target];
  const example = getExample(dataset, "train", runningExampleIndex(dataset));
  const trainedP = forward(trained, example.pixels).p[trained.classLabels.indexOf(example.label)];
  const realPoints = [
    { label: "untrained miniature network", p: miniP },
    { label: "trained network", p: trainedP },
  ];

  const plotHolder = element("div", { class: "error-plot" });
  const readout = element("p", { class: "formula", "aria-live": "polite" });
  const sliderId = "error-curve-p";
  const slider = element("input", {
    type: "range",
    id: sliderId,
    min: 0.01,
    max: 1,
    step: 0.01,
    value: 0.5,
  });

  function update() {
    const p = Number(slider.value);
    const error = errorFor(p);
    readout.replaceChildren(
      "Probability for the correct digit ",
      numberSpan(p),
      " → error ",
      numberSpan(error, { class: "emphasis" }),
    );
    const plot = curvePlot({
      points: Array.from({ length: 200 }, (_, i) => {
        const probability = 0.005 + (i * 0.995) / 199;
        return [probability, errorFor(probability)];
      }),
      xRange: [0, 1],
      yRange: [0, 5],
      xLabel: "probability the network gives the correct digit",
      yLabel: "error",
      title: "The error for one digit",
      description:
        "The error is 0 when the correct digit gets probability 1, and it grows faster and faster " +
        `as that probability approaches 0. The current probability ${plain(p)} gives the error ${plain(error)}. ` +
        realPoints
          .map(
            (point) =>
              `The ${point.label} gives our 7 a probability of ${plain(point.p)}, an error of ${plain(errorFor(point.p))}.`,
          )
          .join(" "),
    });
    // The two real points: labels to the right of the first and to the left of the second, and
    // stacked if the points are close together.
    const close = Math.abs(realPoints[0].p - realPoints[1].p) < 0.3;
    for (const [i, point] of realPoints.entries()) {
      const px = plot.toX(point.p);
      const py = plot.toY(Math.min(5, errorFor(point.p)));
      plot.layer.append(
        svgElement("rect", {
          x: px - 5,
          y: py - 5,
          width: 10,
          height: 10,
          class: "curve-plot__real",
        }),
        svgElement(
          "text",
          {
            x: px + (i === 0 ? 10 : -10),
            y: py - 10 - (close && i === 1 ? 18 : 0),
            "text-anchor": i === 0 ? "start" : "end",
            class: "curve-plot__note",
          },
          point.label,
        ),
      );
    }
    plot.layer.append(
      svgElement("circle", {
        cx: plot.toX(p),
        cy: plot.toY(Math.min(5, error)),
        r: 6,
        class: "curve-plot__point",
      }),
    );
    plotHolder.replaceChildren(plot.svg);
  }
  slider.addEventListener("input", update);

  const tableRows = [1, 0.9, 0.5, 0.1, 0.01].map((probability) =>
    element(
      "tr",
      {},
      element("td", {}, numberSpan(probability)),
      element("td", {}, numberSpan(errorFor(probability))),
    ),
  );
  container.replaceChildren(
    element(
      "div",
      { class: "slider-row" },
      element("label", { for: sliderId, text: "Probability for the correct digit" }),
      slider,
    ),
    readout,
    plotHolder,
    element(
      "details",
      {},
      element("summary", { text: "Show some values as a table" }),
      element(
        "table",
        { class: "data-table" },
        element(
          "thead",
          {},
          element(
            "tr",
            {},
            element("th", { scope: "col", text: "probability for the correct digit" }),
            element("th", { scope: "col", text: "error" }),
          ),
        ),
        element("tbody", {}, ...tableRows),
      ),
    ),
    precisionNote(),
  );
  update();
  followViewChanges(container);
}

// ---- Gradient descent: the valley ---------------------------------------------------------------

/** How many training digits of each class the valley's average error is computed on. */
const VALLEY_EXAMPLES_PER_CLASS = 100;

/**
 * The error of the miniature network, averaged over 300 training digits (100 each of 0, 1
 * and 7), as one weight changes while every other weight stays fixed. The reader rolls a ball
 * downhill with gradient descent: each step is "new weight = weight − learning rate × slope",
 * with the real slope at that point.
 *
 * The weight is the one followed in the weight-update chapter: from the hidden neuron that
 * fires most for the running 7 to the output for 7.
 *
 * @param {HTMLElement} container  [data-figure="valley"]
 * @param {object} dataset
 */
export function mountValley(container, dataset) {
  const net = createWorkedExampleNetwork();
  const [, H] = net.sizes;
  const { x, target } = workedExampleInput(dataset);
  const hidden = argmax(forward(net, x).a1);
  const weightIndex = target * H + hidden;
  const { inputs, targets } = valleyExamples(dataset, net.sizes[0]);
  const probe = cloneNetwork(net);

  /** Average error over the examples with the weight set to w. */
  const averageError = (w) => {
    probe.W2[weightIndex] = w;
    let total = 0;
    for (let m = 0; m < inputs.length; m++)
      total += crossEntropy(forward(probe, inputs[m]).p, targets[m]);
    return total / inputs.length;
  };
  /** Average gradient of the error with respect to the weight, at w (the slope of the valley). */
  const averageSlope = (w) => {
    probe.W2[weightIndex] = w;
    let total = 0;
    for (let m = 0; m < inputs.length; m++)
      total += backward(probe, inputs[m], targets[m]).dW2[weightIndex];
    return total / inputs.length;
  };

  // Centre the picture on the bottom of the valley.
  let lowest = 0;
  let lowestError = Infinity;
  for (let w = -16; w <= 16; w += 0.25) {
    const error = averageError(w);
    if (error < lowestError) [lowest, lowestError] = [w, error];
  }
  const xRange = [Math.round(lowest) - 7, Math.round(lowest) + 7];
  const curve = Array.from({ length: 141 }, (_, i) => {
    const w = xRange[0] + i * 0.1;
    return [w, averageError(w)];
  });
  const yMax = Math.max(...curve.map(([, error]) => error));
  const yRange = [0, Math.ceil(yMax * 2) / 2];
  const start = xRange[0] + 1.5;

  const state = { w: start, history: [start], lastStep: null };
  const plotHolder = element("div", { class: "valley-plot" });
  const readout = element("div", { class: "valley-readout", "aria-live": "polite" });
  const rateId = "valley-rate";
  const rateSlider = element("input", {
    type: "range",
    id: rateId,
    min: 1,
    max: 60,
    step: 1,
    value: 10,
  });
  const rateOutput = element("output", { for: rateId });
  const stepButton = element("button", {
    type: "button",
    class: "button button--primary",
    text: "Take a step downhill",
  });
  const resetButton = element("button", { type: "button", class: "button", text: "Start again" });

  function render() {
    const error = averageError(state.w);
    const slope = averageSlope(state.w);
    rateOutput.replaceChildren(numberSpan(Number(rateSlider.value)));

    const plot = curvePlot({
      points: curve,
      xRange,
      yRange,
      xLabel: `weight from hidden neuron h${hidden + 1} to the output for 7`,
      yLabel: "average error",
      title: "The error valley for one weight",
      description:
        `The average error over ${inputs.length} training digits as this one weight changes. ` +
        `It is lowest near ${plain(lowest)}. The ball is at weight ${plain(state.w)}, where the ` +
        `average error is ${plain(error)} and the slope is ${plain(slope)}.`,
    });
    // Earlier positions, joined in order, so overshooting shows as a zigzag.
    const shown = state.history.map((w) => [
      clamp(w, xRange[0], xRange[1]),
      Math.min(yRange[1], averageError(w)),
    ]);
    if (shown.length > 1) {
      plot.layer.append(
        svgElement("polyline", {
          points: shown.map(([w, e]) => `${plot.toX(w)},${plot.toY(e)}`).join(" "),
          class: "curve-plot__trail",
        }),
      );
    }
    for (const [w, e] of shown.slice(0, -1)) {
      plot.layer.append(
        svgElement("circle", { cx: plot.toX(w), cy: plot.toY(e), r: 3, class: "curve-plot__past" }),
      );
    }
    // The slope at the ball: a short line with the same steepness.
    const ballW = clamp(state.w, xRange[0], xRange[1]);
    const ballE = Math.min(yRange[1], error);
    const half = 1.2;
    plot.layer.append(
      svgElement("line", {
        x1: plot.toX(ballW - half),
        y1: plot.toY(ballE - slope * half),
        x2: plot.toX(ballW + half),
        y2: plot.toY(ballE + slope * half),
        class: "curve-plot__tangent",
      }),
      svgElement("circle", {
        cx: plot.toX(ballW),
        cy: plot.toY(ballE),
        r: 8,
        class: "curve-plot__ball",
      }),
    );
    plotHolder.replaceChildren(plot.svg);

    const outside = state.w < xRange[0] || state.w > xRange[1];
    const lines = [
      element(
        "p",
        {},
        "Weight: ",
        numberSpan(state.w),
        ". Average error: ",
        numberSpan(error),
        ". Slope here: ",
        numberSpan(slope),
        slope < 0 ? " (downhill is to the right)." : " (downhill is to the left).",
      ),
    ];
    if (state.lastStep) {
      const { from, slope: stepSlope, rate } = state.lastStep;
      lines.push(
        element(
          "p",
          { class: "formula" },
          "new weight = weight − learning rate × slope = ",
          numberSpan(from),
          " − ",
          numberSpan(rate),
          " × (",
          numberSpan(stepSlope),
          ") = ",
          numberSpan(state.w, { class: "emphasis" }),
        ),
      );
    }
    if (outside) {
      lines.push(
        element("p", {
          class: "notice",
          text: "The step was so big that the ball flew out of the picture. Try a smaller learning rate.",
        }),
      );
    }
    readout.replaceChildren(...lines);
  }

  stepButton.addEventListener("click", () => {
    const slope = averageSlope(state.w);
    const rate = Number(rateSlider.value);
    const from = state.w;
    state.w = from - rate * slope;
    state.lastStep = { from, slope, rate };
    state.history.push(state.w);
    render();
  });
  resetButton.addEventListener("click", () => {
    state.w = start;
    state.history = [start];
    state.lastStep = null;
    render();
  });
  rateSlider.addEventListener("input", () =>
    rateOutput.replaceChildren(numberSpan(Number(rateSlider.value))),
  );

  container.replaceChildren(
    plotHolder,
    element(
      "div",
      { class: "valley-controls" },
      element(
        "div",
        { class: "slider-row" },
        element("label", { for: rateId, text: "Learning rate (step size)" }),
        rateSlider,
        rateOutput,
      ),
      element("div", { class: "button-row" }, stepButton, resetButton),
    ),
    readout,
    precisionNote(),
  );
  render();
  followViewChanges(container);
}

/**
 * The first VALLEY_EXAMPLES_PER_CLASS training digits of each class of the miniature network.
 * @returns {{inputs: Float64Array[], targets: number[]}}  inputs shape 16 each; class indices
 */
function valleyExamples(dataset, inputSize) {
  const mini = miniSubset(dataset);
  const counts = [0, 0, 0];
  const inputs = [];
  const targets = [];
  for (let m = 0; m < mini.trainLabels.length; m++) {
    const label = mini.trainLabels[m];
    if (counts[label] >= VALLEY_EXAMPLES_PER_CLASS) continue;
    counts[label]++;
    inputs.push(mini.trainImages.subarray(m * inputSize, (m + 1) * inputSize));
    targets.push(label);
  }
  return { inputs, targets };
}

// ---- Evaluation: the gallery ----------------------------------------------------------------------

/** How many correct and incorrect test digits the gallery shows. */
const GALLERY_WRONG = 12;

/** Lets the browser draw and respond to input between chunks of long computations. */
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * The trained network's answer for every example of a split, computed in chunks so the page
 * stays responsive.
 * @returns {Promise<{predictions: Int8Array, confidence: Float64Array, correct: number}>}
 */
async function evaluateSplit(net, dataset, split) {
  const labels = split === "train" ? dataset.trainLabels : dataset.testLabels;
  const predictions = new Int8Array(labels.length);
  const confidence = new Float64Array(labels.length);
  let correct = 0;
  for (let i = 0; i < labels.length; i++) {
    const { digit, classIndex, p } = predict(net, getExample(dataset, split, i).pixels);
    predictions[i] = digit;
    confidence[i] = p[classIndex];
    if (digit === labels[i]) correct++;
    if (i % 400 === 399) await nextTask();
  }
  return { predictions, confidence, correct };
}

/**
 * The trained network's results on digits it learned from and on test digits it has never
 * seen, with a gallery of correct and incorrect answers.
 *
 * @param {HTMLElement} container  [data-figure="gallery"]
 * @param {object} dataset
 * @param {object} net  the trained network
 * @returns {Promise<void>}
 */
export async function mountGallery(container, dataset, net) {
  const status = element("p", {
    class: "figure-status",
    role: "status",
    text: "The network is reading all 2,000 test digits…",
  });
  container.replaceChildren(status);
  const test = await evaluateSplit(net, dataset, "test");
  status.textContent = "Now the 10,000 training digits…";
  const train = await evaluateSplit(net, dataset, "train");

  const testCount = dataset.testLabels.length;
  const trainCount = dataset.trainLabels.length;
  const item = (index) => {
    const label = dataset.testLabels[index];
    const predicted = test.predictions[index];
    const correct = predicted === label;
    const canvas = element("canvas");
    drawPixelImage(canvas, getExample(dataset, "test", index).pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: 3,
      label: `A handwritten ${label}, read by the network as ${predicted}`,
    });
    return element(
      "figure",
      {
        class: `gallery-item ${correct ? "is-correct" : "is-wrong"}`,
        "data-test-index": index,
        "data-predicted": predicted,
        "data-correct": String(correct),
      },
      canvas,
      element(
        "figcaption",
        {},
        element("span", {
          class: "gallery-mark",
          "aria-hidden": "true",
          text: correct ? "✓" : "✗",
        }),
        ` It is a ${label}. The network said ${predicted} (`,
        numberSpan(100 * test.confidence[index]),
        "% sure).",
      ),
    );
  };

  // One correct example of each digit, and the first mistakes.
  const correctItems = [];
  for (let digit = 0; digit <= 9; digit++) {
    const index = dataset.testLabels.findIndex(
      (label, i) => label === digit && test.predictions[i] === digit,
    );
    if (index >= 0) correctItems.push(index);
  }
  const wrongItems = [];
  for (let i = 0; i < testCount && wrongItems.length < GALLERY_WRONG; i++) {
    if (test.predictions[i] !== dataset.testLabels[i]) wrongItems.push(i);
  }

  container.replaceChildren(
    element(
      "div",
      { class: "result-summary" },
      element(
        "p",
        {},
        `On the ${testCount.toLocaleString("en")} test digits it has never seen, the trained network is right ${test.correct.toLocaleString("en")} times: `,
        numberSpan((100 * test.correct) / testCount, { class: "emphasis" }),
        "%.",
      ),
      element(
        "p",
        {},
        `On ${trainCount.toLocaleString("en")} digits it learned from, it is right `,
        numberSpan((100 * train.correct) / trainCount, { class: "emphasis" }),
        "% of the time.",
      ),
    ),
    element("h3", { class: "gallery-heading", text: "Some digits it read correctly" }),
    element("div", { class: "gallery" }, ...correctItems.map(item)),
    element("h3", { class: "gallery-heading", text: "Some digits it got wrong" }),
    element("div", { class: "gallery" }, ...wrongItems.map(item)),
    precisionNote(),
  );
  followViewChanges(container);
}

// ---- Gradient check (backpropagation, advanced view) --------------------------------------------------

/** "3,12" → "₃,₁₂": digits written as subscripts, for parameter names in plain text. */
const subscriptDigits = (text) => String(text).replace(/\d/g, (digit) => "₀₁₂₃₄₅₆₇₈₉"[digit]);

/**
 * The live gradient check (FR-011): for a parameter of the miniature network that the reader
 * picks, the gradient from backpropagation is compared with the numerical estimate
 * (L(θ + ε) − L(θ − ε)) / 2ε, computed by checkGradient() on the worked example's 7.
 * @param {HTMLElement} container  [data-figure="gradient-check"]
 * @param {object} dataset  Dataset Bundle
 */
export function mountGradientCheck(container, dataset) {
  const net = createWorkedExampleNetwork();
  const { x, target } = workedExampleInput(dataset);
  const [N, H, K] = net.sizes;
  const digit = (k) => `“${net.classLabels[k]}”`;

  /** One <option> per parameter; the value is the parameter id used by the diagrams. */
  const option = (id, name, description) =>
    element("option", { value: id, text: `${name}: ${description}` });
  const outputOptions = [];
  const hiddenOptions = [];
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < H; j++)
      outputOptions.push(
        option(
          `W2-${k}-${j}`,
          `W⁽²⁾${subscriptDigits(`${k + 1},${j + 1}`)}`,
          `weight from h${j + 1} to ${digit(k)}`,
        ),
      );
    outputOptions.push(option(`b2-${k}-0`, `b⁽²⁾${subscriptDigits(k + 1)}`, `bias of ${digit(k)}`));
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < N; i++)
      hiddenOptions.push(
        option(
          `W1-${j}-${i}`,
          `W⁽¹⁾${subscriptDigits(`${j + 1},${i + 1}`)}`,
          `weight from x${i + 1} to h${j + 1}`,
        ),
      );
    hiddenOptions.push(option(`b1-${j}-0`, `b⁽¹⁾${subscriptDigits(j + 1)}`, `bias of h${j + 1}`));
  }
  const select = element(
    "select",
    { id: "gradient-check-param", "data-testid": "gradient-check-param" },
    element("optgroup", { label: "Output layer" }, ...outputOptions),
    element("optgroup", { label: "Hidden layer" }, ...hiddenOptions),
  );
  // Start with the weight followed in the worked example: from the most active hidden neuron
  // to the correct output.
  select.value = `W2-${target}-${argmax(forward(net, x).a1)}`;

  const values = {
    analytic: numberSpan(0, { "data-value": "analytic" }),
    lossChange: numberSpan(0, { "data-value": "loss-change" }),
    numeric: numberSpan(0, { "data-value": "numeric" }),
    relativeError: numberSpan(0, { "data-value": "relative-error", class: "emphasis" }),
  };
  const row = (label, value) =>
    element("tr", {}, element("th", { scope: "row", text: label }), element("td", {}, value));
  const verdict = element("p", { class: "gradient-check__verdict", "aria-live": "polite" });

  /** Runs the check for the selected parameter and shows the results. */
  function update() {
    const [name, rowIndex, colIndex] = select.value.split("-");
    const result = checkGradient(net, x, target, {
      layer: Number(name[1]),
      kind: name[0],
      row: Number(rowIndex),
      col: Number(colIndex),
    });
    const show = (span, value) => {
      span.dataset.number = String(value);
      span.textContent = plain(value);
    };
    show(values.analytic, result.analytic);
    show(values.lossChange, result.lossPlus - result.lossMinus);
    show(values.numeric, result.numeric);
    show(values.relativeError, result.relativeError);
    if (result.analytic === 0 && result.numeric === 0) {
      verdict.textContent =
        "Both are exactly 0: the input this weight multiplies is 0 for this digit, so changing the weight does not change the loss.";
    } else if (result.relativeError < 1e-6) {
      verdict.textContent = `They agree: the relative error is below 10⁻⁶, so the two values match to at least 6 significant digits. Backpropagation computed this gradient correctly.`;
    } else {
      verdict.textContent =
        "The relative error is above 10⁻⁶. This gradient is so small that rounding in the two loss values limits how closely the estimate can match.";
    }
  }
  select.addEventListener("change", update);
  update();

  container.replaceChildren(
    element(
      "div",
      { class: "gradient-check" },
      element(
        "p",
        { class: "control-row" },
        element("label", { for: "gradient-check-param", text: "Parameter " }),
        select,
      ),
      element(
        "div",
        { class: "scroll-box" },
        element(
          "table",
          { class: "data-table gradient-check__table" },
          element("caption", {
            text: `The same gradient computed two ways (miniature network, the handwritten ${WORKED_EXAMPLE.digit})`,
          }),
          element(
            "tbody",
            {},
            row("Backpropagation (chain rule)", values.analytic),
            row("Loss change L(θ + ε) − L(θ − ε), with ε = 10⁻⁵", values.lossChange),
            row("Numerical estimate: loss change ÷ 2ε", values.numeric),
            row("Relative error", values.relativeError),
          ),
        ),
      ),
      verdict,
      precisionNote(),
    ),
  );
  followViewChanges(container);
}
