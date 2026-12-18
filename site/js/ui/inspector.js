/**
 * The learning-step inspector (spec US3; FR-013 to FR-017; contracts/ui-contract.md "Tools").
 *
 * The reader follows one learning step phase by phase: the input, the hidden layer, the outputs,
 * the error, the blame for the outputs and for the hidden neurons, the update, and the same digit
 * again. Any weight or bias can be selected to see exactly how it was updated.
 *
 * Two modes:
 * - miniature: the 16-3-3 network of the worked example, with all 63 parameters on screen;
 * - full size: a copy of the ready-trained 784-32-10 network. One hidden neuron's 784 incoming
 *   weights, their gradients and their new values are shown as 28 × 28 images.
 *
 * inspector-state.js holds the phases and computes every number; this module only shows them.
 */

import { createInspector, PHASES } from "./inspector-state.js";
import { cloneNetwork, forward } from "../nn/network.js";
import { getExample, IMAGE_WIDTH, IMAGE_HEIGHT } from "../data/decode.js";
import { miniSubset, MINI_GRID } from "../data/preprocess.js";
import { formatNumber } from "../util/format.js";
import { drawPixelImage } from "./pixel-image.js";
import { renderNetworkDiagram, createDiagramSvg } from "./network-diagram.js";
import {
  element,
  svgElement,
  numberSpan,
  precisionNote,
  refreshNumbers,
  onViewChange,
  onThemeChange,
  currentView,
  schemeColor,
} from "./dom.js";
import { formulas, substitutedUpdate, generalUpdateRow } from "./formulas.js";
import { createWorkedExampleNetwork, WORKED_EXAMPLE } from "./worked-example.js";
import { runningExampleIndex } from "./figures.js";

/** The learning rate of every inspected step: the same as in the worked example. */
const LEARNING_RATE = WORKED_EXAMPLE.learningRate;

/** The title of each phase. */
const PHASE_TITLES = Object.freeze({
  input: "The input",
  "hidden-forward": "The hidden layer",
  "output-forward": "The outputs",
  loss: "The error",
  "output-backward": "Blame for the outputs",
  "hidden-backward": "Blame for the hidden neurons",
  update: "Update every weight and bias",
  compare: "The same digit again",
});

/** Short names for the row of phase buttons. */
const PHASE_SHORT = Object.freeze({
  input: "Input",
  "hidden-forward": "Hidden layer",
  "output-forward": "Outputs",
  loss: "Error",
  "output-backward": "Output blame",
  "hidden-backward": "Hidden blame",
  update: "Update",
  compare: "Compare",
});

/** The part of the diagram that each phase computes (network-diagram.js highlightLayer). */
const HIGHLIGHT = Object.freeze({
  input: "input",
  "hidden-forward": "hidden",
  "output-forward": "output",
  loss: "output",
  "output-backward": "w2",
  "hidden-backward": "w1",
  update: null,
  compare: "output",
});

/** The first phase in which the gradients of each layer are known. */
const GRADIENT_FROM = Object.freeze({
  1: PHASES.indexOf("hidden-backward"),
  2: PHASES.indexOf("output-backward"),
});
const UPDATE_FROM = PHASES.indexOf("update");

const hiddenName = (j) => `h${j + 1}`;
const pixelName = (i) =>
  `the pixel in row ${Math.floor(i / IMAGE_WIDTH) + 1}, column ${(i % IMAGE_WIDTH) + 1}`;
/** A number as text in the current view's precision (for announcements). */
const asText = (value) => formatNumber(value, currentView()).text;

/** Index of the largest value. */
function argmax(values) {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

/** The id of a parameter, as used by the diagrams: "W1-0-5", "b2-1-0". */
const parameterId = ({ layer, kind, row, col }) => `${kind}${layer}-${row}-${col}`;

/** Position of a parameter in its Float64Array. */
function parameterIndex({ layer, kind, row, col }, [N, H]) {
  if (kind === "b") return row;
  return row * (layer === 1 ? N : H) + col;
}

/**
 * A parameter in words, e.g. "Weight from h1 to the output for “7”".
 * @param {object} parameter  {layer, kind, row, col}
 * @param {number[]} labels  the digit of each output
 * @param {(i: number) => string} inputName  name of input i
 */
function describeParameter({ layer, kind, row, col }, labels, inputName) {
  if (layer === 2) {
    return kind === "W"
      ? `Weight from ${hiddenName(col)} to the output for “${labels[row]}”`
      : `Bias of the output for “${labels[row]}”`;
  }
  return kind === "W"
    ? `Weight from ${inputName(col)} to ${hiddenName(row)}`
    : `Bias of ${hiddenName(row)}`;
}

/** A value that is not computed yet in the current phase. */
const pending = () =>
  element(
    "span",
    { class: "pending" },
    element("span", { "aria-hidden": "true", text: "·" }),
    element("span", { class: "visually-hidden", text: "not computed yet" }),
  );

/**
 * Selectable parameter buttons (`inspector-param-<layer>-<kind>-<row>-<col>`). Each shows the
 * parameter's value in the current phase and, once it is known, its gradient.
 * @param {(parameter: object) => void} onSelect
 */
function parameterButtons(onSelect) {
  const buttons = new Map();
  return {
    /** Creates the button for one parameter. */
    make(parameter, name) {
      const value = element("span", { class: "param__value" });
      const gradient = element("span", { class: "param__gradient" });
      const button = element(
        "button",
        {
          type: "button",
          class: "param",
          "data-testid": `inspector-param-${parameter.layer}-${parameter.kind}-${parameter.row}-${parameter.col}`,
          "aria-pressed": "false",
        },
        element("span", { class: "visually-hidden", text: `${name}: ` }),
        value,
        gradient,
      );
      button.addEventListener("click", () => onSelect(parameter));
      buttons.set(parameterId(parameter), { parameter, button, value, gradient });
      return button;
    },
    /** Shows the values of the current phase and marks the selected parameter. */
    update(state, selected) {
      const parameters = state.parametersForPhase();
      const { step, phaseIndex } = state;
      const selectedId = selected ? parameterId(selected) : null;
      for (const [id, entry] of buttons) {
        const { layer, kind } = entry.parameter;
        const index = parameterIndex(entry.parameter, [step.x.length, step.a1.length]);
        entry.value.replaceChildren(numberSpan(parameters[`${kind}${layer}`][index]));
        if (phaseIndex >= GRADIENT_FROM[layer]) {
          entry.gradient.replaceChildren(
            element("span", { class: "visually-hidden", text: ", gradient " }),
            numberSpan(step[`d${kind}${layer}`][index]),
          );
        } else {
          entry.gradient.replaceChildren();
        }
        entry.button.setAttribute("aria-pressed", String(id === selectedId));
      }
    },
    /** Forgets every button (before a part of the page is rebuilt). */
    clear() {
      buttons.clear();
    },
  };
}

/** A select for the correct answer (FR-013); its value is the digit. */
function labelPicker(id, labels) {
  return element(
    "select",
    { id, "data-testid": "inspector-label" },
    ...labels.map((label) => element("option", { value: String(label), text: String(label) })),
  );
}

/**
 * Draws the selected pixel's outline on a 28 × 28 image.
 * @param {HTMLCanvasElement} canvas
 * @param {number|null} pixel  index 0–783, or null for none
 */
function drawCursor(canvas, pixel) {
  if (pixel === null) return;
  const context = canvas.getContext("2d");
  if (!context) return;
  const scale = canvas.width / IMAGE_WIDTH;
  const row = Math.floor(pixel / IMAGE_WIDTH);
  const col = pixel % IMAGE_WIDTH;
  // Resolved to the active color scheme's focus color (see schemeColor in dom.js).
  context.strokeStyle = schemeColor("--color-focus") || "#b85400";
  context.lineWidth = 2;
  context.strokeRect(col * scale + 1, row * scale + 1, scale - 2, scale - 2);
}

/** Outlines the selected parameter in a network diagram. */
function markSelection(svg, selected) {
  if (!selected) return;
  const label = svg.querySelector(`[data-parameter="${parameterId(selected)}"]`);
  if (!label || typeof label.getBBox !== "function") return;
  const box = label.getBBox();
  if (box.width === 0) return;
  label.parentNode.append(
    svgElement("rect", {
      x: box.x - 4,
      y: box.y - 3,
      width: box.width + 8,
      height: box.height + 6,
      rx: 4,
      class: "diagram-selection",
    }),
  );
}

/** The values to show in the diagram's nodes in the current phase. */
function diagramValues(state) {
  const { step, phase, phaseIndex } = state;
  if (phase === "compare") {
    const again = forward(state.networkForPhase(), step.x);
    return { input: step.x, hidden: again.a1, output: again.p };
  }
  return {
    input: step.x,
    hidden: phaseIndex >= PHASES.indexOf("hidden-forward") ? step.a1 : undefined,
    output: phaseIndex >= PHASES.indexOf("output-forward") ? step.p : undefined,
  };
}

// ---- Miniature mode --------------------------------------------------------------------------------

/**
 * The miniature mode: the worked example's untrained 16-3-3 network and the training digits
 * 0, 1 and 7, shrunk to 4 × 4.
 * @param {object} dataset
 * @param {object} hooks  {select, inputChanged}
 */
function miniMode(dataset, hooks) {
  const subset = miniSubset(dataset);
  const net = createWorkedExampleNetwork();
  const labels = net.classLabels;
  const [N, H] = net.sizes;
  /** For each class, the positions of its training examples in the subset. */
  const positions = labels.map((_, c) => {
    const list = [];
    subset.trainLabels.forEach((label, m) => {
      if (label === c) list.push(m);
    });
    return list;
  });
  const choice = { classIndex: labels.indexOf(WORKED_EXAMPLE.digit), occurrence: 0 };
  const currentExample = () => {
    const m = positions[choice.classIndex][choice.occurrence];
    return {
      x: subset.trainImages.slice(m * N, (m + 1) * N),
      index: subset.trainIndices[m],
      example: getExample(dataset, "train", subset.trainIndices[m]),
    };
  };
  let input = currentExample();
  const state = createInspector(net, input.x, choice.classIndex, LEARNING_RATE);
  const buttons = parameterButtons((parameter) => hooks.select(parameter));
  const inputName = (i) => `x${i + 1}`;

  // Input controls: the digit, another example of it, and the correct answer.
  const digitChoice = element(
    "fieldset",
    { class: "choice-row", "data-testid": "inspector-digit" },
    element("legend", { text: "Training digit" }),
    ...labels.map((label, c) =>
      element(
        "label",
        {},
        element("input", {
          type: "radio",
          name: "inspector-digit",
          value: String(c),
          checked: c === choice.classIndex,
        }),
        String(label),
      ),
    ),
  );
  const another = element("button", {
    type: "button",
    class: "button button--small",
    "data-testid": "inspector-another",
  });
  const labelSelect = labelPicker("inspector-label-mini", labels);
  const controls = element(
    "div",
    { class: "inspector__inputs" },
    digitChoice,
    element("p", { class: "control-row" }, another),
    element(
      "p",
      { class: "control-row" },
      element("label", { for: "inspector-label-mini", text: "Correct answer" }),
      labelSelect,
    ),
  );

  // The digit, the diagram, the 63 parameters and the neuron values.
  const original = element("canvas");
  const pooled = element("canvas");
  const digitCaption = element("p", { class: "inspector__digit-caption" });
  const svg = createDiagramSvg();
  const hiddenBlocks = Array.from({ length: H }, (_, j) => {
    const rows = [];
    for (let r = 0; r < MINI_GRID; r++) {
      const cells = [];
      for (let c = 0; c < MINI_GRID; c++) {
        const i = r * MINI_GRID + c;
        cells.push(
          element(
            "td",
            {},
            buttons.make(
              { layer: 1, kind: "W", row: j, col: i },
              `Weight from ${inputName(i)} to ${hiddenName(j)}`,
            ),
          ),
        );
      }
      rows.push(element("tr", {}, ...cells));
    }
    return element(
      "figure",
      { class: "param-block" },
      element("figcaption", {
        text: `Into ${hiddenName(j)}: one weight per input square, and a bias`,
      }),
      element(
        "div",
        { class: "scroll-box" },
        element("table", { class: "param-grid" }, element("tbody", {}, ...rows)),
      ),
      element(
        "p",
        { class: "param-bias" },
        "bias ",
        buttons.make({ layer: 1, kind: "b", row: j, col: 0 }, `Bias of ${hiddenName(j)}`),
      ),
    );
  });
  const outputTable = element(
    "table",
    { class: "param-grid param-grid--outputs" },
    element("caption", { text: "Into the outputs: 9 weights and 3 biases" }),
    element(
      "thead",
      {},
      element(
        "tr",
        {},
        element("td"),
        ...Array.from({ length: H }, (_, j) =>
          element("th", { scope: "col", text: `from ${hiddenName(j)}` }),
        ),
        element("th", { scope: "col", text: "bias" }),
      ),
    ),
    element(
      "tbody",
      {},
      ...labels.map((label, k) =>
        element(
          "tr",
          {},
          element("th", { scope: "row", text: `to “${label}”` }),
          ...Array.from({ length: H }, (_, j) =>
            element(
              "td",
              {},
              buttons.make(
                { layer: 2, kind: "W", row: k, col: j },
                `Weight from ${hiddenName(j)} to the output for “${label}”`,
              ),
            ),
          ),
          element(
            "td",
            {},
            buttons.make(
              { layer: 2, kind: "b", row: k, col: 0 },
              `Bias of the output for “${label}”`,
            ),
          ),
        ),
      ),
    ),
  );
  const neuronTable = element("div", { class: "scroll-box" });
  const detailSlot = element("div", { class: "inspector__detail-slot" });
  const stage = element(
    "div",
    { class: "inspector__mini" },
    element(
      "div",
      { class: "inspector__digit" },
      element("figure", {}, original, element("figcaption", { text: "28 × 28 pixels" })),
      element("span", { class: "figure-arrow", "aria-hidden": "true", text: "→" }),
      element("figure", {}, pooled, element("figcaption", { text: "4 × 4: the 16 inputs" })),
      digitCaption,
    ),
    element(
      "figure",
      { class: "diagram-figure" },
      element("div", { class: "scroll-box" }, svg),
      element("figcaption", {
        text: "The miniature network. The part computed in the current phase is highlighted; the selected parameter is outlined.",
      }),
    ),
    element("h4", { text: "All 63 parameters" }),
    element(
      "p",
      { class: "inspector__legend" },
      "Each button shows a parameter's value and, once it has been computed, its gradient (below, in color). The values change in phase 7, when the update is applied. Select one to see how it is updated.",
    ),
    element(
      "div",
      { class: "param-grids" },
      ...hiddenBlocks,
      element("div", { class: "scroll-box" }, outputTable),
    ),
    detailSlot,
    element("h4", { text: "Neuron values" }),
    neuronTable,
  );

  /** Shows the chosen digit. */
  function showDigit() {
    drawPixelImage(original, input.example.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: 3,
      label: `A handwritten ${input.example.label}, 28 by 28 pixels`,
    });
    drawPixelImage(pooled, input.x, MINI_GRID, MINI_GRID, {
      scale: 21,
      gridLines: true,
      label: `The same digit shrunk to 4 by 4 squares, the network's 16 inputs`,
    });
    digitCaption.textContent = `Training digit ${input.index + 1}: a handwritten ${input.example.label}. Correct answer: ${labels[state.step.target]}.`;
  }

  /** The table of sums, activations, targets and blame, filled in phase by phase. */
  function neuronValues() {
    const { step, phaseIndex } = state;
    const shown = (from, value) => (phaseIndex >= from ? numberSpan(value) : pending());
    const cell = (content) => element("td", {}, content);
    const rows = [];
    for (let j = 0; j < H; j++) {
      rows.push(
        element(
          "tr",
          {},
          element("th", { scope: "row", text: hiddenName(j) }),
          cell(shown(1, step.z1[j])),
          cell(shown(1, step.a1[j])),
          element("td", { text: "–" }),
          cell(shown(GRADIENT_FROM[1], step.delta1[j])),
        ),
      );
    }
    labels.forEach((label, k) => {
      rows.push(
        element(
          "tr",
          {},
          element("th", { scope: "row", text: `“${label}”` }),
          cell(shown(2, step.z2[k])),
          cell(shown(2, step.p[k])),
          cell(shown(3, k === step.target ? 1 : 0)),
          cell(shown(GRADIENT_FROM[2], step.delta2[k])),
        ),
      );
    });
    return element(
      "table",
      { class: "data-table neuron-table" },
      element("caption", { text: "Hidden neurons and outputs, before the update" }),
      element(
        "thead",
        {},
        element(
          "tr",
          {},
          ...["neuron", "weighted sum", "activation or probability", "target", "blame"].map(
            (text) => element("th", { scope: "col", text }),
          ),
        ),
      ),
      element("tbody", {}, ...rows),
    );
  }

  /** Changes the input and starts again at the first phase. */
  function useExample(description) {
    input = currentExample();
    labelSelect.value = String(labels[choice.classIndex]);
    another.textContent = `Another ${labels[choice.classIndex]}`;
    state.setInput(input.x, choice.classIndex);
    showDigit();
    hooks.inputChanged(description);
  }

  digitChoice.addEventListener("change", (event) => {
    choice.classIndex = Number(event.target.value);
    choice.occurrence = 0;
    useExample(`a handwritten ${labels[choice.classIndex]}`);
  });
  another.addEventListener("click", () => {
    choice.occurrence = (choice.occurrence + 1) % positions[choice.classIndex].length;
    useExample(`another handwritten ${labels[choice.classIndex]}`);
  });
  labelSelect.addEventListener("change", () => {
    const target = labels.indexOf(Number(labelSelect.value));
    state.setInput(input.x, target);
    showDigit();
    hooks.inputChanged(`the same digit, with the correct answer set to ${labelSelect.value}`);
  });

  labelSelect.value = String(labels[choice.classIndex]);
  another.textContent = `Another ${labels[choice.classIndex]}`;
  showDigit();

  return {
    key: "mini",
    state,
    labels,
    selected: null,
    controls,
    stage,
    detailSlot,
    inputName,
    networkName: "miniature network",
    /** Redraws everything that depends on the phase or the selection. */
    update() {
      renderNetworkDiagram(svg, state.networkForPhase(), {
        labelAll: true,
        values: diagramValues(state),
        highlightLayer: HIGHLIGHT[state.phase],
        title: `The miniature network in phase ${state.phaseIndex + 1}: ${PHASE_TITLES[state.phase]}`,
      });
      markSelection(svg, this.selected);
      buttons.update(state, this.selected);
      neuronTable.replaceChildren(neuronValues());
    },
  };
}

// ---- Full-size mode --------------------------------------------------------------------------------

/**
 * The full-size mode: a copy of the ready-trained network, any training digit or a drawing.
 * @param {object} dataset
 * @param {import("../nn/network.js").Network} pretrained  never changed: the mode uses a copy
 * @param {object} hooks  {select, inputChanged}
 */
function fullMode(dataset, pretrained, hooks) {
  const net = cloneNetwork(pretrained);
  const labels = net.classLabels;
  const [N, H] = net.sizes;
  const trainCount = dataset.trainLabels.length;
  const source = { index: runningExampleIndex(dataset), drawing: null, drawingLabel: null };
  const pixels = () => source.drawing ?? getExample(dataset, "train", source.index).pixels;
  const trueLabel = () =>
    source.drawing ? source.drawingLabel : dataset.trainLabels[source.index];
  let state = null; // created when the mode is first shown
  const getState = () => {
    state ??= createInspector(net, pixels(), labels.indexOf(trueLabel()), LEARNING_RATE);
    return state;
  };
  let neuron = null; // selected hidden neuron; the most active one at first
  const buttons = parameterButtons((parameter) => hooks.select(parameter));
  const inputName = pixelName;

  // Input controls: a training digit by number, or a drawing; the correct answer.
  const numberInput = element("input", {
    type: "number",
    id: "inspector-example",
    min: 1,
    max: trainCount,
    value: source.index + 1,
    inputmode: "numeric",
    "data-testid": "inspector-example",
  });
  const previousDigit = element("button", {
    type: "button",
    class: "button button--small",
    text: "Previous digit",
  });
  const nextDigit = element("button", {
    type: "button",
    class: "button button--small",
    text: "Next digit",
  });
  const drawingNote = element("p", {
    class: "inspector__drawing",
    hidden: true,
    text: "The input is your drawing.",
  });
  const labelSelect = labelPicker("inspector-label-full", labels);
  const controls = element(
    "div",
    { class: "inspector__inputs" },
    element(
      "p",
      { class: "control-row" },
      element("label", {
        for: "inspector-example",
        text: `Training digit (1 to ${trainCount.toLocaleString("en")})`,
      }),
      numberInput,
      previousDigit,
      nextDigit,
    ),
    drawingNote,
    element(
      "p",
      { class: "control-row" },
      element("label", { for: "inspector-label-full", text: "Correct answer" }),
      labelSelect,
    ),
  );

  // The digit, the diagram, one hidden neuron's images and its outgoing weights.
  const digitCanvas = element("canvas");
  const digitCaption = element("p", { class: "inspector__digit-caption" });
  const svg = createDiagramSvg();
  const neuronSelect = element(
    "select",
    { id: "inspector-neuron", "data-testid": "inspector-neuron" },
    ...Array.from({ length: H }, (_, j) =>
      element("option", { value: String(j), text: hiddenName(j) }),
    ),
  );
  const images = [0, 1, 2].map(() =>
    element("canvas", { tabindex: "0", "data-grid": "28x28", class: "neuron-image" }),
  );
  const imageCaptions = [0, 1, 2].map(() => element("figcaption"));
  const pixelReadout = element("p", { class: "inspector__pixel-readout" });
  const outgoing = element("div", { class: "scroll-box" });
  const biasHolder = element("p", { class: "param-bias" });
  const detailSlot = element("div", { class: "inspector__detail-slot" });
  const stage = element(
    "div",
    { class: "inspector__full" },
    element(
      "div",
      { class: "inspector__digit" },
      element(
        "figure",
        {},
        digitCanvas,
        element("figcaption", { text: "28 × 28 pixels: the 784 inputs" }),
      ),
      digitCaption,
    ),
    element(
      "figure",
      { class: "diagram-figure" },
      element("div", { class: "scroll-box" }, svg),
      element("figcaption", {
        text: "The full-size network (only some of its neurons are drawn). The part computed in the current phase is highlighted.",
      }),
    ),
    element("h4", { text: "One hidden neuron up close" }),
    element(
      "p",
      { class: "control-row" },
      element("label", { for: "inspector-neuron", text: "Hidden neuron" }),
      neuronSelect,
    ),
    element(
      "div",
      { class: "neuron-images", "data-testid": "inspector-neuron-images" },
      ...images.map((canvas, n) => element("figure", {}, canvas, imageCaptions[n])),
    ),
    element(
      "p",
      { class: "inspector__legend" },
      "Blue: positive, red: negative. Click a square, or focus an image and use the arrow keys, to select the weight of that pixel.",
    ),
    pixelReadout,
    biasHolder,
    outgoing,
    detailSlot,
  );

  /** Shows the input digit or drawing. */
  function showDigit() {
    const current = getState();
    drawPixelImage(digitCanvas, current.step.x, IMAGE_WIDTH, IMAGE_HEIGHT, {
      scale: 4,
      label: source.drawing
        ? "Your drawing, 28 by 28 pixels"
        : `A handwritten ${trueLabel()}, 28 by 28 pixels`,
    });
    const what = source.drawing
      ? "Your drawing"
      : `Training digit ${source.index + 1}: a handwritten ${trueLabel()}`;
    digitCaption.textContent = `${what}. Correct answer: ${labels[current.step.target]}.`;
    numberInput.value = String(source.index + 1);
    drawingNote.hidden = !source.drawing;
  }

  /** Builds the table of the selected neuron's outgoing weights and its bias button. */
  function buildNeuronParameters() {
    buttons.clear();
    const j = neuron;
    biasHolder.replaceChildren(
      `Bias of ${hiddenName(j)}: `,
      buttons.make({ layer: 1, kind: "b", row: j, col: 0 }, `Bias of ${hiddenName(j)}`),
    );
    outgoing.replaceChildren(
      element(
        "table",
        { class: "param-grid param-grid--outputs" },
        element("caption", { text: `The 10 weights from ${hiddenName(j)} to the outputs` }),
        element(
          "tbody",
          {},
          element(
            "tr",
            {},
            element("th", { scope: "row", text: "to" }),
            ...labels.map((label) => element("th", { scope: "col", text: `“${label}”` })),
          ),
          element(
            "tr",
            {},
            element("th", { scope: "row", text: "weight" }),
            ...labels.map((label, k) =>
              element(
                "td",
                {},
                buttons.make(
                  { layer: 2, kind: "W", row: k, col: j },
                  `Weight from ${hiddenName(j)} to the output for “${label}”`,
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  /** The selected pixel, if the selection is one of this neuron's incoming weights. */
  function selectedPixel(selected) {
    return selected && selected.layer === 1 && selected.kind === "W" && selected.row === neuron
      ? selected.col
      : null;
  }

  /** Draws the neuron's weights before, their gradients and the weights after the update. */
  function drawNeuronImages(selected) {
    const current = getState();
    const { step, phaseIndex } = current;
    const j = neuron;
    const before = step.before.W1.subarray(j * N, (j + 1) * N);
    const after = step.after.W1.subarray(j * N, (j + 1) * N);
    let scale = 0;
    for (let i = 0; i < N; i++) scale = Math.max(scale, Math.abs(before[i]), Math.abs(after[i]));
    const gradientKnown = phaseIndex >= GRADIENT_FROM[1];
    const updated = phaseIndex >= UPDATE_FROM;
    const name = hiddenName(j);
    const draw = (canvas, values, label, maxAbs) =>
      drawPixelImage(canvas, values, IMAGE_WIDTH, IMAGE_HEIGHT, {
        scale: 5,
        diverging: true,
        maxAbs,
        label,
      });
    draw(
      images[0],
      before,
      `The 784 weights into ${name} before the update, as a 28 by 28 image`,
      scale || 1,
    );
    imageCaptions[0].textContent = `Weights into ${name} before the update`;
    if (gradientKnown) {
      draw(
        images[1],
        step.dW1.subarray(j * N, (j + 1) * N),
        `The gradients of the 784 weights into ${name}`,
      );
      imageCaptions[1].textContent = `Their gradients (own color scale)`;
    } else {
      draw(
        images[1],
        new Float64Array(N),
        `The gradients of the weights into ${name}: not computed yet`,
      );
      imageCaptions[1].textContent = `Their gradients: computed in phase ${GRADIENT_FROM[1] + 1}`;
    }
    draw(
      images[2],
      updated ? after : before,
      `The weights into ${name} ${updated ? "after" : "before"} the update`,
      scale || 1,
    );
    imageCaptions[2].textContent = updated
      ? `Weights into ${name} after the update`
      : `After the update: applied in phase ${UPDATE_FROM + 1}`;
    const pixel = selectedPixel(selected);
    for (const canvas of images) drawCursor(canvas, pixel);
    if (pixel === null) {
      pixelReadout.textContent = "No pixel selected.";
    } else {
      const index = j * N + pixel;
      pixelReadout.replaceChildren(
        `Selected: ${pixelName(pixel)} (brightness `,
        numberSpan(step.x[pixel]),
        "), weight ",
        numberSpan(step.before.W1[index]),
        ...(gradientKnown ? [", gradient ", numberSpan(step.dW1[index])] : []),
        ...(updated ? [", after the update ", numberSpan(step.after.W1[index])] : []),
        ".",
      );
    }
  }

  /** Selects the weight of one pixel of the selected neuron. */
  function selectPixel(row, col) {
    const r = Math.min(IMAGE_HEIGHT - 1, Math.max(0, row));
    const c = Math.min(IMAGE_WIDTH - 1, Math.max(0, col));
    hooks.select({ layer: 1, kind: "W", row: neuron, col: r * IMAGE_WIDTH + c });
  }

  for (const canvas of images) {
    canvas.addEventListener("click", (event) => {
      const rect = canvas.getBoundingClientRect();
      selectPixel(
        Math.floor(((event.clientY - rect.top) / rect.height) * IMAGE_HEIGHT),
        Math.floor(((event.clientX - rect.left) / rect.width) * IMAGE_WIDTH),
      );
    });
    canvas.addEventListener("keydown", (event) => {
      const moves = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
      if (!(event.key in moves)) return;
      event.preventDefault();
      const pixel =
        selectedPixel(mode.selected) ?? (IMAGE_HEIGHT / 2) * IMAGE_WIDTH + IMAGE_WIDTH / 2;
      const [dr, dc] = moves[event.key];
      selectPixel(Math.floor(pixel / IMAGE_WIDTH) + dr, (pixel % IMAGE_WIDTH) + dc);
    });
  }

  /** Changes the input and starts again at the first phase. */
  function useInput(description) {
    labelSelect.value = String(trueLabel());
    getState().setInput(pixels(), labels.indexOf(trueLabel()));
    showDigit();
    hooks.inputChanged(description);
  }

  const goToDigit = (index) => {
    source.index = ((index % trainCount) + trainCount) % trainCount;
    source.drawing = null;
    useInput(`training digit ${source.index + 1}, a handwritten ${trueLabel()}`);
  };
  numberInput.addEventListener("change", () => {
    const value = Math.round(Number(numberInput.value));
    goToDigit(Number.isFinite(value) ? Math.min(trainCount, Math.max(1, value)) - 1 : source.index);
  });
  previousDigit.addEventListener("click", () => goToDigit(source.index - 1));
  nextDigit.addEventListener("click", () => goToDigit(source.index + 1));
  labelSelect.addEventListener("change", () => {
    getState().setInput(pixels(), labels.indexOf(Number(labelSelect.value)));
    showDigit();
    hooks.inputChanged(`the same digit, with the correct answer set to ${labelSelect.value}`);
  });
  neuronSelect.addEventListener("change", () => {
    neuron = Number(neuronSelect.value);
    // The selected parameter belonged to the previous neuron.
    mode.selected = null;
    buildNeuronParameters();
    hooks.refresh();
  });

  const mode = {
    key: "full",
    labels,
    selected: null,
    controls,
    stage,
    detailSlot,
    inputName,
    networkName: "full-size network",
    get state() {
      return getState();
    },
    /** Prepares the mode the first time it is shown. */
    ensureReady() {
      if (neuron !== null) return;
      neuron = argmax(getState().step.a1);
      neuronSelect.value = String(neuron);
      labelSelect.value = String(labels[getState().step.target]);
      buildNeuronParameters();
      showDigit();
    },
    /**
     * Uses a drawing as the input (from "Draw your digit").
     * @param {ArrayLike<number>} drawing  784 values, 0 = white, 1 = black
     * @param {number} label  the correct digit
     */
    useDrawing(drawing, label) {
      this.ensureReady();
      source.drawing = Float64Array.from(drawing);
      source.drawingLabel = label;
      useInput(`your drawing, with the correct answer ${label}`);
    },
    /** Redraws everything that depends on the phase or the selection. */
    update() {
      this.ensureReady();
      const current = getState();
      renderNetworkDiagram(svg, current.networkForPhase(), {
        values: diagramValues(current),
        highlightLayer: HIGHLIGHT[current.phase],
        title: `The full-size network in phase ${current.phaseIndex + 1}: ${PHASE_TITLES[current.phase]}`,
      });
      drawNeuronImages(this.selected);
      buttons.update(current, this.selected);
    },
  };
  return mode;
}

// ---- The inspector ---------------------------------------------------------------------------------

/**
 * Shows the inspector in its container.
 *
 * @param {HTMLElement} container  [data-tool="inspector"]
 * @param {object} dataset  Dataset Bundle
 * @param {import("../nn/network.js").Network} pretrained  the shared ready-trained network; the
 *   inspector works on a copy and never changes it
 * @returns {{loadInput: (pixels: ArrayLike<number>, label: number) => void}}  loadInput sends a
 *   drawing to the full-size mode (used by "Draw your digit", FR-013)
 */
export function mountInspector(container, dataset, pretrained) {
  const phaseTexts = document.getElementById("inspector-phase-texts");
  const status = element("p", {
    class: "visually-hidden",
    "aria-live": "polite",
    "data-testid": "inspector-status",
  });
  const hooks = {
    select(parameter) {
      current().selected = parameter;
      current().update();
      renderDetail();
      announceSelection();
    },
    inputChanged(description) {
      render();
      announce(`New input: ${description}. ${phaseSentence()}`);
    },
    refresh() {
      render();
    },
  };
  const modes = { mini: miniMode(dataset, hooks), full: fullMode(dataset, pretrained, hooks) };
  let modeKey = "mini";
  const current = () => modes[modeKey];

  const modeChoice = element(
    "fieldset",
    { class: "choice-row", "data-testid": "inspector-mode" },
    element("legend", { text: "Network" }),
    element(
      "label",
      {},
      element("input", { type: "radio", name: "inspector-mode", value: "mini", checked: true }),
      "Miniature network (63 parameters)",
    ),
    element(
      "label",
      {},
      element("input", { type: "radio", name: "inspector-mode", value: "full" }),
      "Full-size network (25,450 parameters)",
    ),
  );
  const inputHolder = element("div", { class: "inspector__input" });
  const phaseButtons = PHASES.map((phase, i) =>
    element(
      "button",
      { type: "button", class: "phase-chip", "data-phase": phase },
      element("span", { class: "phase-chip__number", text: String(i + 1) }),
      PHASE_SHORT[phase],
    ),
  );
  const previous = element("button", {
    type: "button",
    class: "button",
    "data-testid": "inspector-prev",
    text: "← Previous",
  });
  const next = element("button", {
    type: "button",
    class: "button button--primary",
    "data-testid": "inspector-next",
    text: "Next →",
  });
  const phaseLabel = element("p", { class: "inspector__phase", "data-testid": "inspector-phase" });
  const explanation = element("div", { class: "inspector__explanation" });
  const stageHolder = element("div", { class: "inspector__stage" });
  const detail = element("section", {
    class: "inspector__detail",
    "data-testid": "inspector-detail",
    "aria-label": "Selected parameter",
  });
  const compare = element("section", {
    class: "inspector__compare",
    "data-testid": "inspector-compare",
    "aria-label": "Before and after the update",
    hidden: true,
  });
  const root = element(
    "div",
    {
      class: "inspector",
      tabindex: "0",
      "aria-label": "Learning-step inspector",
      "aria-describedby": "inspector-hint",
      "aria-keyshortcuts": "ArrowLeft ArrowRight",
      "data-mode": modeKey,
    },
    status,
    element(
      "p",
      { id: "inspector-hint", class: "inspector__hint" },
      "Step through one learning step with Previous and Next, or with the left and right arrow keys while the inspector has focus. Select any weight or bias to see how it is updated.",
    ),
    element("div", { class: "inspector__setup" }, modeChoice, inputHolder),
    element(
      "nav",
      { class: "inspector__phases", "aria-label": "Phases of the learning step" },
      element(
        "ol",
        { class: "phase-list" },
        ...phaseButtons.map((button) => element("li", {}, button)),
      ),
    ),
    element("div", { class: "inspector__nav" }, previous, phaseLabel, next),
    explanation,
    compare,
    stageHolder,
    precisionNote(),
  );

  /** "Phase 3 of 8: The outputs." */
  const phaseSentence = () =>
    `Phase ${current().state.phaseIndex + 1} of ${PHASES.length}: ${PHASE_TITLES[current().state.phase]}.`;

  /** Tells screen readers about a change (FR-031). */
  function announce(text) {
    status.textContent = text;
  }

  function announceSelection() {
    const mode = current();
    const parameter = mode.selected;
    if (!parameter) return;
    const d = mode.state.detail(parameter.layer, parameter.kind, parameter.row, parameter.col);
    const name = describeParameter(d, mode.labels, mode.inputName);
    const parts = [`${name}: ${asText(d.before)}`];
    if (mode.state.phaseIndex >= GRADIENT_FROM[d.layer]) {
      parts.push(`gradient ${asText(d.gradient)}`, `after the update ${asText(d.after)}`);
    }
    announce(`${parts.join(", ")}.`);
  }

  /** Fills the phase explanation from the page's template (data-fill elements get the numbers). */
  function renderExplanation() {
    const { state, labels } = current();
    const block = phaseTexts?.content.querySelector(`[data-phase="${state.phase}"]`);
    if (!block) {
      explanation.replaceChildren(element("p", { text: PHASE_TITLES[state.phase] }));
      return;
    }
    const { step } = state;
    const comparison = state.compare();
    const t = step.target;
    const fills = {
      "input-count": () => step.x.length.toLocaleString("en"),
      "hidden-count": () => String(step.a1.length),
      digit: () => String(labels[t]),
      prediction: () => String(labels[argmax(step.p)]),
      "correct-probability": () => numberSpan(step.p[t]),
      loss: () => numberSpan(step.loss),
      "learning-rate": () => numberSpan(step.learningRate),
      "new-probability": () => numberSpan(comparison.after.p[t]),
      "new-loss": () => numberSpan(comparison.after.loss),
    };
    const copy = block.cloneNode(true);
    for (const slot of copy.querySelectorAll("[data-fill]")) {
      const fill = fills[slot.dataset.fill];
      if (fill) slot.replaceChildren(fill());
    }
    explanation.replaceChildren(...copy.childNodes);
  }

  /** A value in the detail panel, with its exact number for checking by hand (SC-005). */
  const value = (number, name, attributes = {}) =>
    numberSpan(number, { "data-value": name, ...attributes });
  /** A factor in a written-out product: negative numbers get parentheses. */
  const factor = (number, name) =>
    number < 0 ? ["(", value(number, name), ")"] : [value(number, name)];

  /** Fills the detail panel for the selected parameter (FR-015). */
  function renderDetail() {
    const mode = current();
    const parameter = mode.selected;
    if (!parameter) {
      detail.replaceChildren(
        element("h4", { text: "Selected parameter" }),
        element("p", {
          class: "inspector__empty",
          text: "Select any weight or bias to see its value, its gradient and how it is updated.",
        }),
      );
      return;
    }
    const { state, labels } = mode;
    const d = state.detail(parameter.layer, parameter.kind, parameter.row, parameter.col);
    const known = state.phaseIndex >= GRADIENT_FROM[d.layer];
    const updated = state.phaseIndex >= UPDATE_FROM;
    const items = [["Value before the update", [value(d.before, "before")]]];
    if (known) {
      if (d.layer === 2) {
        items.push([
          `Blame of the output for “${labels[d.row]}”`,
          [
            "probability − target = ",
            value(d.output.p, "p"),
            " − ",
            value(d.output.y, "y"),
            " = ",
            value(d.delta, "delta"),
          ],
        ]);
      } else {
        const { terms, blame, activation, slope } = d.hidden;
        const sum = terms.flatMap((term, k) => [
          k > 0 ? " + " : "",
          ...factor(term.weight, "w2"),
          " × ",
          ...factor(term.delta, "delta2"),
        ]);
        items.push([
          `Blame of ${hiddenName(d.row)}`,
          [
            "from the outputs (weight × output blame, added up): ",
            ...sum,
            " = ",
            value(blame, "blame"),
            ". Sensitivity, activation × (1 − activation): ",
            value(activation, "activation"),
            " × (1 − ",
            value(activation, "activation"),
            ") = ",
            value(slope, "slope"),
            ". Blame: ",
            ...factor(blame, "blame"),
            " × ",
            value(slope, "slope"),
            " = ",
            value(d.delta, "delta"),
          ],
        ]);
      }
      let signalText;
      if (d.kind === "b") signalText = "A bias works like a weight on an input that is always 1: ";
      else if (d.layer === 2) signalText = `The activation of ${hiddenName(d.col)}: `;
      else
        signalText =
          mode.key === "mini"
            ? `Input ${mode.inputName(d.col)}: `
            : `The brightness of ${mode.inputName(d.col)}: `;
      items.push(["Value that flowed through it", [signalText, value(d.signal, "signal")]]);
      items.push([
        "Gradient = blame × value",
        [
          ...factor(d.delta, "delta"),
          " × ",
          value(d.signal, "signal"),
          " = ",
          value(d.gradient, "gradient", { class: "emphasis" }),
        ],
      ]);
      items.push(["Learning rate", [value(d.learningRate, "learning-rate")]]);
      items.push([
        updated
          ? "Value after the update"
          : `Value after the update (applied in phase ${UPDATE_FROM + 1})`,
        [
          "old value − learning rate × gradient = ",
          value(d.before, "before"),
          " − ",
          value(d.learningRate, "learning-rate"),
          " × ",
          ...factor(d.gradient, "gradient"),
          " = ",
          value(d.after, "after", { class: "emphasis" }),
        ],
      ]);
    } else {
      const phase = GRADIENT_FROM[d.layer];
      items.push([
        "Gradient",
        [
          `computed in phase ${phase + 1}, “${PHASE_TITLES[PHASES[phase]]}”. Step forward to see it.`,
        ],
      ]);
    }
    const nodes = [
      element("h4", { text: describeParameter(d, labels, mode.inputName) }),
      element(
        "dl",
        { class: "detail-list" },
        ...items.flatMap(([term, parts]) => [
          element("dt", { text: term }),
          element("dd", {}, ...parts),
        ]),
      ),
    ];
    if (known) {
      // The advanced view adds the general update rule and the same rule with the numbers.
      const F = formulas();
      nodes.push(
        element(
          "div",
          { class: "v-advanced" },
          F.dense(F.aligned([generalUpdateRow(d.layer, d.kind), substitutedUpdate(d)])),
        ),
      );
    }
    detail.replaceChildren(...nodes);
  }

  /** Shows the old and new output and error side by side in the compare phase (FR-017). */
  function renderCompare() {
    const { state, labels } = current();
    const show = state.phase === "compare";
    compare.hidden = !show;
    if (!show) {
      compare.replaceChildren();
      return;
    }
    const comparison = state.compare();
    const t = state.step.target;
    const rows = labels.map((label, k) =>
      element(
        "tr",
        { class: k === t ? "is-target" : null },
        element("th", { scope: "row", text: k === t ? `“${label}” (correct)` : `“${label}”` }),
        element("td", {}, numberSpan(comparison.before.p[k])),
        element("td", {}, numberSpan(comparison.after.p[k], k === t ? { class: "emphasis" } : {})),
      ),
    );
    rows.push(
      element(
        "tr",
        {},
        element("th", { scope: "row", text: "error" }),
        element("td", {}, numberSpan(comparison.before.loss, { "data-value": "loss-before" })),
        element(
          "td",
          {},
          numberSpan(comparison.after.loss, { "data-value": "loss-after", class: "emphasis" }),
        ),
      ),
    );
    compare.replaceChildren(
      element("h4", { text: "Before and after the update" }),
      element(
        "p",
        {},
        `The network's guess was ${labels[comparison.before.prediction]} before the update and is ${labels[comparison.after.prediction]} after it.`,
      ),
      element(
        "div",
        { class: "scroll-box" },
        element(
          "table",
          { class: "data-table" },
          element("caption", { text: "Probabilities and error for the same input" }),
          element(
            "thead",
            {},
            element(
              "tr",
              {},
              ...["output", "before the update", "after the update"].map((text) =>
                element("th", { scope: "col", text }),
              ),
            ),
          ),
          element("tbody", {}, ...rows),
        ),
      ),
    );
  }

  /** Redraws everything for the current mode and phase. */
  function render() {
    const mode = current();
    const { state } = mode;
    root.dataset.mode = modeKey;
    previous.disabled = !state.canPrevious;
    next.disabled = !state.canNext;
    phaseLabel.dataset.phase = state.phase;
    phaseLabel.textContent = `Phase ${state.phaseIndex + 1} of ${PHASES.length}: ${PHASE_TITLES[state.phase]}`;
    phaseButtons.forEach((button, i) => {
      if (i === state.phaseIndex) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
      button.classList.toggle("is-done", i < state.phaseIndex);
    });
    renderExplanation();
    mode.update();
    renderDetail();
    renderCompare();
  }

  /** After the phase changed: redraw, announce, and keep the focus inside the inspector. */
  function phaseChanged() {
    render();
    announce(phaseSentence());
    if (document.activeElement?.disabled) root.focus();
  }

  /** Shows the current mode's controls and stage. */
  function showMode() {
    const mode = current();
    inputHolder.replaceChildren(mode.controls);
    mode.detailSlot.replaceChildren(detail);
    stageHolder.replaceChildren(mode.stage);
    render();
  }

  previous.addEventListener("click", () => current().state.previous() && phaseChanged());
  next.addEventListener("click", () => current().state.next() && phaseChanged());
  phaseButtons.forEach((button) =>
    button.addEventListener(
      "click",
      () => current().state.goTo(button.dataset.phase) && phaseChanged(),
    ),
  );
  root.addEventListener("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    // Form controls and the pixel images use the arrow keys themselves.
    if (event.target.closest("input, select, textarea, canvas")) return;
    event.preventDefault();
    const moved = event.key === "ArrowRight" ? current().state.next() : current().state.previous();
    if (moved) phaseChanged();
  });
  modeChoice.addEventListener("change", (event) => {
    modeKey = event.target.value;
    showMode();
    announce(
      `${current().networkName[0].toUpperCase()}${current().networkName.slice(1)}. ${phaseSentence()}`,
    );
  });
  onViewChange(() => refreshNumbers(root));
  // The selected pixel's frame is drawn on a canvas in the scheme's focus color, so a new color
  // scheme needs a redraw (spec 003 FR-012).
  onThemeChange(() => render());

  container.replaceChildren(root);
  showMode();

  return {
    loadInput(pixels, label) {
      modes.full.useDrawing(pixels, label);
      modeKey = "full";
      modeChoice.querySelector("input[value='full']").checked = true;
      showMode();
      announce(
        `Your drawing is the input of the full-size network, with the correct answer ${label}. ${phaseSentence()}`,
      );
      root.scrollIntoView({ block: "start" });
      root.focus({ preventScroll: true });
    },
  };
}
