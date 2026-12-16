/**
 * "Draw your digit" (tasks T087–T090; spec US5; FR-024 to FR-027, FR-030).
 *
 * The reader draws a digit with a mouse, a finger or a pen. When a stroke ends, the drawing is
 * prepared like the training digits (normalizeDrawing, research R7) and the chosen network reads
 * it. The tool shows the three preparation stages, the probability of every digit and how
 * strongly each hidden neuron fires. Keyboard and screen-reader users load digits from the test
 * set instead of drawing.
 *
 * The drawing only exists in the canvas on the page: it is never stored or sent anywhere
 * (FR-030). Sending it to the inspector hands the 784 numbers to another part of the same page.
 */

import { normalizeDrawing, DRAWING_SIZE } from "../data/preprocess.js";
import { getExample, IMAGE_WIDTH } from "../data/decode.js";
import { forward } from "../nn/network.js";
import { element, onViewChange, refreshNumbers, precisionNote } from "./dom.js";
import { drawPixelImage } from "./pixel-image.js";
import { probabilityTable } from "./figures.js";

/**
 * Brush diameter, in pixels of the 280 × 280 drawing area. A digit drawn at the usual size
 * (about 200 pixels tall) is scaled down to 20 pixels, which makes its strokes about 2 pixels
 * wide: as wide as the pen strokes in the training digits.
 */
const BRUSH = 22;
/** Ink color of the drawing area. Only the ink's coverage (alpha) is read back. */
const INK = "#111111";
/** Paper and ink shades of the stage images, the same as every digit image (pixel-image.js). */
const PAPER_SHADE = 255;
const INK_SHADE = 17;
/** The stage images are shown in boxes of this many CSS pixels. */
const STAGE_BOX = 112;
/** Screen pixels per grid pixel in the 20 × 20 and 28 × 28 stages, so both use the same grid. */
const STAGE_ZOOM = STAGE_BOX / IMAGE_WIDTH; // 4
/** Below this probability for its best guess, the network counts as unsure (FR-026). */
const UNSURE_BELOW = 0.5;

/** A probability as a percentage, e.g. "97.1%". */
const percent = (value) => `${(100 * value).toFixed(1)}%`;

/** The index of the largest value. */
function argmax(values) {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

/**
 * Draws one preparation stage as a grayscale image (0 = white paper, 1 = black ink).
 * @param {HTMLCanvasElement} canvas
 * @param {{width: number, height: number, values: Float64Array}} stage
 * @param {number} zoom  screen pixels per stage pixel
 * @param {string} label  accessible name
 */
function drawStage(canvas, stage, zoom, label) {
  canvas.width = stage.width;
  canvas.height = stage.height;
  const context = canvas.getContext("2d");
  const image = context.createImageData(stage.width, stage.height);
  for (let i = 0; i < stage.values.length; i++) {
    const shade = Math.round(PAPER_SHADE + (INK_SHADE - PAPER_SHADE) * stage.values[i]);
    image.data[4 * i] = shade;
    image.data[4 * i + 1] = shade;
    image.data[4 * i + 2] = shade;
    image.data[4 * i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  canvas.style.width = `${stage.width * zoom}px`;
  canvas.style.height = `${stage.height * zoom}px`;
  canvas.setAttribute("aria-label", label);
  canvas.hidden = false;
}

/**
 * Shows the drawing tool in its container.
 *
 * @param {HTMLElement} container  [data-tool="draw"]
 * @param {object} dataset  Dataset Bundle: the sample digits and the recorded accuracy
 * @param {import("../nn/network.js").Network} pretrained  the ready-trained network
 * @param {object} [options]
 * @param {{current: ({network: object, info: {testAccuracy: number|null, settings: object}}|null),
 *          listeners: Set<Function>}|null} [options.labNetwork]  the network of the lab's last
 *   finished session, and listeners for newer ones (FR-027)
 * @param {((pixels: Float64Array, label: number) => void)|null} [options.sendToInspector]  shows
 *   the inspector with a drawing as its input; null hides that part of the tool
 * @returns {void}
 */
export function mountDraw(
  container,
  dataset,
  pretrained,
  { labNetwork = null, sendToInspector = null } = {},
) {
  // ---- The drawing area (T087) ---------------------------------------------------------------
  const hint = element("p", {
    id: "draw-hint",
    class: "draw__hint",
    text: "Draw one digit, large and in the middle of the box, with the mouse, a finger or a pen. The network reads it each time you lift the pen.",
  });
  const canvas = element("canvas", {
    width: String(DRAWING_SIZE),
    height: String(DRAWING_SIZE),
    class: "draw__canvas",
    role: "img",
    "aria-label": "Drawing area, empty",
    "aria-describedby": "draw-hint",
    "data-testid": "draw-canvas",
  });
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const clearButton = element("button", {
    type: "button",
    class: "button",
    "data-testid": "draw-clear",
    text: "Clear",
  });

  /** The test digits of each digit 0–9, and which one its button loads next. */
  const testIndices = Array.from({ length: 10 }, () => []);
  dataset.testLabels.forEach((label, index) => testIndices[label].push(index));
  const nextSample = new Array(10).fill(0);
  const sampleButtons = testIndices.map((indices, digit) =>
    element("button", {
      type: "button",
      class: "button draw__sample",
      "aria-label": `Load a handwritten ${digit} from the test set`,
      "data-testid": `draw-sample-${digit}`,
      disabled: indices.length === 0 ? true : null,
      text: String(digit),
    }),
  );
  const samples = element(
    "fieldset",
    { class: "draw__samples" },
    element("legend", { text: "Or load a test digit" }),
    element("div", { class: "draw__sample-buttons" }, ...sampleButtons),
  );

  // ---- The network choice (T089) -------------------------------------------------------------
  const pretrainedAccuracy = dataset.manifest?.pretrained?.testAccuracy;
  const networkSelect = element(
    "select",
    {
      id: "draw-network",
      "data-testid": "draw-network-select",
      "aria-describedby": "draw-network-info",
    },
    element("option", { value: "pretrained", text: "Ready-trained network" }),
  );
  /** Size and test accuracy of the chosen network. */
  const networkInfo = element("p", { id: "draw-network-info", class: "draw__network-info" });
  const labHint = element(
    "p",
    { class: "draw__network-hint" },
    "Train your own network in ",
    element("a", { href: "#/training-loop", text: "the training lab" }),
    " to compare it here.",
  );

  // ---- The results (T088) --------------------------------------------------------------------
  const stageCanvases = [0, 1, 2].map(() =>
    element("canvas", {
      class: "draw-stage__image",
      role: "img",
      "aria-label": "Nothing drawn yet",
      hidden: true,
    }),
  );
  stageCanvases[1].classList.add("is-pixelated");
  stageCanvases[2].classList.add("is-pixelated");
  const stageTitles = [
    "1. Cut to the ink",
    "2. Scaled to fit 20 × 20",
    "3. Centered in 28 × 28",
  ].map((text) => element("strong", { class: "draw-stage__title", text }));
  const stageSizes = [0, 1, 2].map(() => element("span", { class: "draw-stage__size" }));
  const stagePlaceholders = [0, 1, 2].map(() =>
    element("span", { class: "draw-stage__empty", text: "empty" }),
  );
  const stages = element(
    "div",
    { class: "draw__stages", "data-testid": "draw-stages" },
    ...[0, 1, 2].map((i) =>
      element(
        "figure",
        { class: "draw-stage" },
        element("div", { class: "draw-stage__box" }, stageCanvases[i], stagePlaceholders[i]),
        element("figcaption", {}, stageTitles[i], stageSizes[i]),
      ),
    ),
  );
  const probabilitySlot = element("div", { class: "draw__probabilities" });
  const note = element("p", { class: "draw__note", hidden: true });
  const hiddenCanvas = element("canvas");
  const hiddenCaption = element("figcaption");
  const hiddenFigure = element("figure", { class: "draw__hidden" }, hiddenCanvas, hiddenCaption);
  const status = element("p", { class: "visually-hidden", "aria-live": "polite" });

  // ---- Sending the drawing to the inspector (T090) -------------------------------------------
  const labelSelect = element(
    "select",
    { id: "draw-label", "data-testid": "draw-label" },
    element("option", { value: "", text: "choose…" }),
    ...Array.from({ length: 10 }, (_, digit) =>
      element("option", { value: String(digit), text: String(digit) }),
    ),
  );
  const sendButton = element("button", {
    type: "button",
    class: "button",
    "data-testid": "draw-send-to-inspector",
    text: "Watch the network learn from it",
  });
  const sendError = element("p", { class: "draw__send-error", role: "alert" });
  const send = element(
    "fieldset",
    { class: "draw__send", hidden: sendToInspector ? null : true },
    element("legend", { text: "Learn from your drawing" }),
    element(
      "p",
      { class: "draw__send-hint" },
      "Say which digit you drew, and the learning-step inspector shows how the ready-trained network learns from your drawing in one step.",
    ),
    element(
      "div",
      { class: "draw__send-row" },
      element("label", { for: "draw-label", text: "Correct digit" }),
      labelSelect,
      sendButton,
    ),
    sendError,
  );

  const root = element(
    "div",
    { class: "draw" },
    status,
    element(
      "div",
      { class: "draw__input" },
      hint,
      canvas,
      element("div", { class: "draw__buttons" }, clearButton),
      samples,
    ),
    element(
      "div",
      { class: "draw__output" },
      element(
        "div",
        { class: "draw__network" },
        element("label", { for: "draw-network", text: "Network" }),
        networkSelect,
      ),
      networkInfo,
      labHint,
      element("h3", { class: "draw__heading", text: "What the network sees" }),
      stages,
      element("h3", { class: "draw__heading", text: "What the network reads" }),
      probabilitySlot,
      note,
      precisionNote(),
      hiddenFigure,
    ),
    send,
  );

  // ---- Behavior -------------------------------------------------------------------------------

  /** The result of the last preparation, used by "send to the inspector". */
  let prepared = null;

  /** The network the reader chose. */
  function chosenNetwork() {
    return networkSelect.value === "lab" && labNetwork?.current
      ? labNetwork.current.network
      : pretrained;
  }

  /** Reads the ink coverage of every pixel of the drawing area: 0 = paper, 1 = ink. */
  function readRaster() {
    const { data } = context.getImageData(0, 0, DRAWING_SIZE, DRAWING_SIZE);
    const raster = new Float64Array(DRAWING_SIZE * DRAWING_SIZE);
    for (let i = 0; i < raster.length; i++) raster[i] = data[4 * i + 3] / 255;
    return raster;
  }

  /** Prepares the drawing, lets the chosen network read it and shows the results. */
  function update() {
    prepared = normalizeDrawing(readRaster());
    const network = chosenNetwork();
    const accuracy =
      network === pretrained ? pretrainedAccuracy : labNetwork.current.info?.testAccuracy;
    networkInfo.textContent = `${network.sizes[1]} hidden neurons${Number.isFinite(accuracy) ? `, ${percent(accuracy)} correct on the test digits` : ""}.`;
    const { a1, p } = forward(network, prepared.pixels);
    showStages(prepared);
    showProbabilities(p, network, prepared.isEmpty);
    showHidden(a1);
    const best = argmax(p);
    const unsure = prepared.isEmpty || p[best] < UNSURE_BELOW;
    note.hidden = !unsure;
    if (prepared.isEmpty) {
      note.textContent =
        "The drawing area is empty, and yet the network answers. It always shares out 100% among the ten digits: it has no way to say “this is no digit”.";
    } else if (unsure) {
      note.textContent = `The network is unsure: no digit gets more than ${percent(p[best])}. It always picks one of the ten digits, even for a drawing that is no digit at all. Low probabilities for every digit are how it shows that it is unsure.`;
    }
    const digit = network.classLabels[best];
    status.textContent = prepared.isEmpty
      ? `The drawing area is empty. The network still guesses ${digit}, with ${percent(p[best])}.`
      : `The network reads a ${digit}, with ${percent(p[best])}${p[best] < UNSURE_BELOW ? ", so it is unsure" : ""}.`;
  }

  /** Shows the three preparation stages (FR-025). */
  function showStages({ stages: stage, isEmpty }) {
    stages.dataset.empty = String(isEmpty);
    const sizes = isEmpty
      ? ["nothing to cut", "", "the network's input"]
      : [
          `${stage.cropped.width} × ${stage.cropped.height} pixels`,
          `${stage.scaled20.width} × ${stage.scaled20.height} pixels`,
          "the network's input",
        ];
    sizes.forEach((size, i) => (stageSizes[i].textContent = size));
    if (isEmpty) {
      for (const image of stageCanvases) image.hidden = true;
      for (const placeholder of stagePlaceholders) placeholder.hidden = false;
      return;
    }
    for (const placeholder of stagePlaceholders) placeholder.hidden = true;
    const fit = STAGE_BOX / Math.max(stage.cropped.width, stage.cropped.height);
    drawStage(
      stageCanvases[0],
      stage.cropped,
      fit,
      `Your drawing cut to its ink, ${stage.cropped.width} by ${stage.cropped.height} pixels`,
    );
    drawStage(
      stageCanvases[1],
      stage.scaled20,
      STAGE_ZOOM,
      `Scaled down to ${stage.scaled20.width} by ${stage.scaled20.height} pixels`,
    );
    drawStage(
      stageCanvases[2],
      stage.centered28,
      STAGE_ZOOM,
      "Centered in a 28 by 28 grid: what the network reads",
    );
  }

  /** Shows the probability of every digit (FR-026). */
  function showProbabilities(p, network, isEmpty) {
    const table = probabilityTable(p, network.classLabels, {
      caption: `How sure the ${network === pretrained ? "ready-trained network" : "network from your lab"} is of each digit`,
      testId: "draw-probabilities",
    });
    table.dataset.input = isEmpty ? "empty" : "drawing";
    probabilitySlot.replaceChildren(table);
  }

  /** Shows how strongly each hidden neuron fires (FR-026). */
  function showHidden(a1) {
    const count = a1.length;
    const width = Math.min(count, 16);
    const height = Math.ceil(count / width);
    const values = new Float64Array(width * height);
    values.set(a1);
    const strongest = [...a1.keys()].sort((a, b) => a1[b] - a1[a]).slice(0, 3);
    const list = strongest.map((j) => `${j + 1} (${a1[j].toFixed(2)})`).join(", ");
    drawPixelImage(hiddenCanvas, values, width, height, {
      scale: 16,
      gridLines: true,
      label: `Activations of the ${count} hidden neurons, row by row, from white (0) to black (1). The most active are neurons ${list}.`,
    });
    hiddenCaption.textContent = `The ${count} hidden neurons, row by row: white is silent (0), black fires fully (1). The most active are neurons ${list}.`;
  }

  // Drawing with Pointer Events: one code path for mouse, touch and pen (touch-action: none in
  // tools.css keeps a finger from scrolling the page instead).
  context.lineCap = "round";
  context.lineJoin = "round";
  context.lineWidth = BRUSH;
  context.strokeStyle = INK;
  context.fillStyle = INK;
  let stroke = null;

  /** The point of a pointer event in drawing-area pixels. */
  function pointOf(event) {
    const rect = canvas.getBoundingClientRect();
    const scale = DRAWING_SIZE / canvas.clientWidth;
    return [
      (event.clientX - rect.left - canvas.clientLeft) * scale,
      (event.clientY - rect.top - canvas.clientTop) * scale,
    ];
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (stroke || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    const [x, y] = pointOf(event);
    stroke = { pointerId: event.pointerId, x, y };
    context.beginPath();
    context.arc(x, y, BRUSH / 2, 0, 2 * Math.PI);
    context.fill();
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!stroke || event.pointerId !== stroke.pointerId) return;
    // Fast movements arrive as several coalesced points; using them all keeps curves smooth.
    const coalesced = event.getCoalescedEvents?.() ?? [];
    for (const point of coalesced.length > 0 ? coalesced : [event]) {
      const [x, y] = pointOf(point);
      context.beginPath();
      context.moveTo(stroke.x, stroke.y);
      context.lineTo(x, y);
      context.stroke();
      stroke.x = x;
      stroke.y = y;
    }
  });
  const endStroke = (event) => {
    if (!stroke || event.pointerId !== stroke.pointerId) return;
    stroke = null;
    canvas.setAttribute("aria-label", "Drawing area, with your drawing");
    update();
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(type, endStroke);

  clearButton.addEventListener("click", () => {
    context.clearRect(0, 0, DRAWING_SIZE, DRAWING_SIZE);
    canvas.setAttribute("aria-label", "Drawing area, empty");
    labelSelect.value = "";
    labelSelect.removeAttribute("aria-invalid");
    sendError.textContent = "";
    update();
  });

  sampleButtons.forEach((button, digit) =>
    button.addEventListener("click", () => {
      const indices = testIndices[digit];
      const index = indices[nextSample[digit]++ % indices.length];
      const { pixels } = getExample(dataset, "test", index);
      // Paint the 28 × 28 digit enlarged and smoothed, as if drawn with a thick pen.
      const small = element("canvas", { width: String(IMAGE_WIDTH), height: String(IMAGE_WIDTH) });
      const smallContext = small.getContext("2d");
      const image = smallContext.createImageData(IMAGE_WIDTH, IMAGE_WIDTH);
      for (let i = 0; i < pixels.length; i++) {
        image.data[4 * i] = INK_SHADE;
        image.data[4 * i + 1] = INK_SHADE;
        image.data[4 * i + 2] = INK_SHADE;
        image.data[4 * i + 3] = Math.round(255 * pixels[i]);
      }
      smallContext.putImageData(image, 0, 0);
      context.clearRect(0, 0, DRAWING_SIZE, DRAWING_SIZE);
      context.imageSmoothingEnabled = true;
      context.drawImage(small, 0, 0, DRAWING_SIZE, DRAWING_SIZE);
      canvas.setAttribute(
        "aria-label",
        `Drawing area, with a handwritten ${digit} from the test set (number ${index + 1})`,
      );
      labelSelect.value = String(digit);
      labelSelect.removeAttribute("aria-invalid");
      sendError.textContent = "";
      update();
    }),
  );

  networkSelect.addEventListener("change", update);

  /** Offers the lab's network, or updates the offer when a newer session has finished. */
  function offerLabNetwork() {
    let option = networkSelect.querySelector("option[value='lab']");
    if (!option) {
      option = element("option", { value: "lab" });
      networkSelect.append(option);
    }
    option.textContent = "Your network from the lab";
    labHint.hidden = true;
    if (networkSelect.value === "lab") update();
  }
  if (labNetwork) {
    if (labNetwork.current) offerLabNetwork(labNetwork.current);
    labNetwork.listeners.add(offerLabNetwork);
  }

  labelSelect.addEventListener("change", () => {
    labelSelect.removeAttribute("aria-invalid");
    sendError.textContent = "";
  });
  sendButton.addEventListener("click", () => {
    if (!prepared || prepared.isEmpty) {
      sendError.textContent = "Draw a digit first, or load one from the test set.";
      return;
    }
    if (labelSelect.value === "") {
      sendError.textContent = "First choose which digit you drew.";
      labelSelect.setAttribute("aria-invalid", "true");
      labelSelect.focus();
      return;
    }
    sendError.textContent = "";
    sendToInspector(prepared.pixels, Number(labelSelect.value));
  });

  onViewChange(() => refreshNumbers(root));
  container.replaceChildren(root);
  update();
}
