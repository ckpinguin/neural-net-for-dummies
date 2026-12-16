/**
 * The training lab (spec US4; FR-018 to FR-023; contracts/ui-contract.md "Tools").
 *
 * The reader chooses settings, then starts, pauses, advances one batch at a time or resets a
 * training session that runs in the training worker (contracts/worker-messages.md). While it
 * trains, the lab shows:
 * - the training error of every batch and its moving average (lab-loss-chart);
 * - the accuracy on the test digits (lab-accuracy-chart);
 * - each hidden neuron's 784 incoming weights as a 28 × 28 image (lab-weights);
 * - 16 fixed test digits with the network's current answers (lab-samples);
 * - a summary for screen readers, at most every few seconds.
 *
 * If training goes wrong, it stops and the lab explains why (lab-divergence, FR-021). The
 * network of a finished session is handed to `onNetwork`, for "Draw your digit" (FR-027).
 */

import {
  DEFAULT_SETTINGS,
  SETTING_RULES,
  DIVERGENCE_RULE,
  TEST_EVERY,
  recentBatchCount,
} from "../nn/training.js";
import { createNetwork, networkFromParameters } from "../nn/network.js";
import { chooseSamples } from "../training/worker-core.js";
import { getExample, IMAGE_WIDTH, IMAGE_HEIGHT } from "../data/decode.js";
import { drawPixelImage } from "./pixel-image.js";
import { renderLineChart, renderChartTable } from "./charts.js";
import {
  element,
  svgElement,
  numberSpan,
  refreshNumbers,
  onViewChange,
  currentView,
  precisionNote,
} from "./dom.js";
import { formatNumber } from "../util/format.js";

/**
 * The learning rates on the slider: a 1–2–5 sequence, so each notch multiplies the rate by 2
 * or 2.5 (a logarithmic scale from 0.001 to 10).
 */
export const LEARNING_RATES = Object.freeze([
  0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10,
]);

/** How often the screen-reader summary may change while training runs. */
const ANNOUNCE_EVERY = 5000;
/** The moving average in the error chart covers this many batches (as in the divergence rule). */
const AVERAGE_OVER = DIVERGENCE_RULE.window;
/** The error chart's y axis ends at least here (the error of random guessing is ln 10 ≈ 2.3). */
const MIN_LOSS_AXIS = 2.5;
/** Larger errors are drawn at the top of the chart. */
const MAX_LOSS_AXIS = 25;

const SPEED_LABELS = Object.freeze({ slow: "Slow", normal: "Normal", fast: "Fast" });
const STATE_NAMES = Object.freeze({
  idle: "Ready",
  running: "Training",
  paused: "Paused",
  finished: "Finished",
  diverged: "Stopped",
});

/**
 * @typedef {object} TrainingWorker
 * @property {Promise<void>} ready  resolves when the worker has the dataset (its `ready` event)
 * @property {(command: object) => void} send  posts a command (contracts/worker-messages.md)
 * @property {(listener: (event: object) => void) => () => void} onEvent  listens to every event;
 *   returns a function that stops listening
 */

/**
 * Starts the training worker and, once the dataset has loaded, sends it **copies** of the
 * dataset's buffers (transferred), so the page's own dataset stays usable (research R22;
 * contracts/worker-messages.md "init").
 *
 * @param {URL|string} url  the worker module, site/js/training/worker.js
 * @param {Promise<object>} datasetPromise  the page's dataset
 * @returns {TrainingWorker}
 */
export function startTrainingWorker(url, datasetPromise) {
  const worker = new Worker(url, { type: "module" });
  const listeners = new Set();
  let resolveReady;
  let rejectReady;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const emit = (event) => {
    for (const listener of listeners) listener(event);
  };
  worker.addEventListener("message", (event) => {
    if (event.data?.type === "ready") resolveReady();
    emit(event.data);
  });
  worker.addEventListener("error", (event) => {
    const message = `The training worker stopped working${event.message ? `: ${event.message}` : ""}.`;
    rejectReady(new Error(message));
    emit({ type: "error", code: "internal", message });
  });
  datasetPromise.then((dataset) => {
    const copy = (array) => array.slice().buffer;
    const buffers = {
      trainImages: copy(dataset.trainImages),
      trainLabels: copy(dataset.trainLabels),
      testImages: copy(dataset.testImages),
      testLabels: copy(dataset.testLabels),
    };
    worker.postMessage({ type: "init", dataset: buffers }, Object.values(buffers));
  }, rejectReady);
  return {
    ready,
    send: (command) => worker.postMessage(command),
    onEvent(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** A label, a control and a hint, in one row of the settings. */
function settingRow(id, labelText, control, hint) {
  return element(
    "div",
    { class: "lab-setting" },
    element("label", { for: id, text: labelText }),
    control,
    hint ? element("p", { class: "lab-setting__hint", id: `${id}-hint`, text: hint }) : null,
  );
}

/** A <select> with the given values. */
function selectControl(id, values, selected, label = String) {
  return element(
    "select",
    { id, "data-testid": id, "aria-describedby": `${id}-hint` },
    ...values.map((value) =>
      element("option", { value: String(value), selected: value === selected, text: label(value) }),
    ),
  );
}

/** "0.5" → the slider position of the learning rate (the nearest one on the slider). */
function sliderPosition(learningRate) {
  let best = 0;
  for (let i = 1; i < LEARNING_RATES.length; i++) {
    if (
      Math.abs(Math.log(LEARNING_RATES[i] / learningRate)) <
      Math.abs(Math.log(LEARNING_RATES[best] / learningRate))
    )
      best = i;
  }
  return best;
}

/** A percentage with one decimal, e.g. "91.3%". */
const percent = (fraction) => `${(fraction * 100).toFixed(1)}%`;

/**
 * Shows the training lab.
 *
 * @param {HTMLElement} container  [data-tool="lab"]
 * @param {TrainingWorker} worker  from startTrainingWorker, ready
 * @param {object} dataset  the page's dataset (for the sample digits and the number of batches)
 * @param {object} [options]
 * @param {(network: import("../nn/network.js").Network, info: {testAccuracy: number|undefined,
 *   settings: object}) => void} [options.onNetwork]  receives the network of every session that
 *   finishes (origin "lab")
 */
export function mountLab(container, worker, dataset, { onNetwork } = {}) {
  const trainCount = dataset.trainLabels.length;
  const sampleIndices = chooseSamples(dataset.testLabels);

  // ---- Settings -------------------------------------------------------------------------------
  const rateSlider = element("input", {
    type: "range",
    id: "lab-lr",
    "data-testid": "lab-lr",
    min: 0,
    max: LEARNING_RATES.length - 1,
    step: 1,
    value: sliderPosition(DEFAULT_SETTINGS.learningRate),
    "aria-describedby": "lab-lr-hint",
  });
  const rateOutput = element("output", { for: "lab-lr", class: "lab-setting__value" });
  const hiddenSelect = selectControl(
    "lab-hidden",
    SETTING_RULES.hidden.values,
    DEFAULT_SETTINGS.hidden,
  );
  const batchSelect = selectControl(
    "lab-batch",
    SETTING_RULES.batchSize.values,
    DEFAULT_SETTINGS.batchSize,
  );
  const epochsInput = element("input", {
    type: "number",
    id: "lab-epochs",
    "data-testid": "lab-epochs",
    min: SETTING_RULES.epochs.min,
    max: SETTING_RULES.epochs.max,
    step: 1,
    value: DEFAULT_SETTINGS.epochs,
    inputmode: "numeric",
    "aria-describedby": "lab-epochs-hint",
  });
  const seedInput = element("input", {
    type: "number",
    id: "lab-seed",
    "data-testid": "lab-seed",
    min: SETTING_RULES.seed.min,
    max: SETTING_RULES.seed.max,
    step: 1,
    value: DEFAULT_SETTINGS.seed,
    inputmode: "numeric",
    "aria-describedby": "lab-seed-hint",
  });
  const randomSeed = element("button", {
    type: "button",
    class: "button button--small",
    text: "Pick a random seed",
  });
  const defaults = element("button", {
    type: "button",
    class: "button button--small",
    text: "Default settings",
  });
  const speedSelect = selectControl(
    "lab-speed",
    SETTING_RULES.speed.values,
    DEFAULT_SETTINGS.speed,
    (speed) => SPEED_LABELS[speed],
  );
  const settingsError = element("p", { class: "lab__error", role: "alert" });
  const plan = element("p", { class: "lab__plan" });

  const settingsFieldset = element(
    "fieldset",
    { class: "lab__settings" },
    element("legend", { text: "Settings" }),
    settingRow(
      "lab-lr",
      "Learning rate",
      element(
        "span",
        { class: "lab-setting__range" },
        element("span", { "aria-hidden": "true", text: "0.001" }),
        rateSlider,
        element("span", { "aria-hidden": "true", text: "10" }),
        rateOutput,
      ),
      "From 0.001 to 10. Each notch multiplies it by 2 or 2.5.",
    ),
    settingRow("lab-hidden", "Hidden neurons", hiddenSelect, "8, 16, 32, 64 or 128."),
    settingRow("lab-batch", "Batch size", batchSelect, "Digits per update: 1 to 256."),
    settingRow(
      "lab-epochs",
      "Epochs",
      epochsInput,
      `Passes over the ${trainCount.toLocaleString("en")} training digits: 1 to 20.`,
    ),
    settingRow("lab-seed", "Random seed", seedInput, "Any whole number from 0 to 4,294,967,295."),
    element("p", { class: "control-row" }, randomSeed, defaults),
  );

  // ---- Controls and status --------------------------------------------------------------------
  const startButton = element("button", {
    type: "button",
    class: "button button--primary",
    "data-testid": "lab-start",
    text: "Start",
  });
  const pauseButton = element("button", {
    type: "button",
    class: "button",
    "data-testid": "lab-pause",
    text: "Pause",
  });
  const stepButton = element("button", {
    type: "button",
    class: "button",
    "data-testid": "lab-step",
    text: "One batch",
  });
  const resetButton = element("button", {
    type: "button",
    class: "button",
    "data-testid": "lab-reset",
    text: "Reset",
  });
  const stateLine = element("p", {
    class: "lab__state",
    "data-testid": "lab-state",
    "data-state": "idle",
    "data-steps": "0",
  });
  const progress = element("progress", {
    class: "lab__progress",
    max: 1,
    value: 0,
    "aria-label": "Training progress",
  });
  const summary = element("p", {
    class: "visually-hidden",
    "aria-live": "polite",
    "data-testid": "lab-summary",
  });
  const finishedNote = element("p", { class: "lab__finished", hidden: true });

  // ---- Divergence panel -----------------------------------------------------------------------
  const divergencePanel = element("section", {
    class: "lab__divergence",
    "data-testid": "lab-divergence",
    "aria-labelledby": "lab-divergence-title",
    hidden: true,
  });
  const divergenceReset = element("button", {
    type: "button",
    class: "button button--primary",
    text: "Reset the lab",
  });

  // ---- Charts ---------------------------------------------------------------------------------
  const lossSvg = svgElement("svg", { id: "lab-loss-svg", "data-testid": "lab-loss-chart" });
  const accuracySvg = svgElement("svg", {
    id: "lab-accuracy-svg",
    "data-testid": "lab-accuracy-chart",
  });
  const lossTableHolder = element("div", { class: "scroll-box" });
  const accuracyTableHolder = element("div", { class: "scroll-box" });
  const lossDetails = element(
    "details",
    {},
    element("summary", { text: "Show the numbers" }),
    lossTableHolder,
  );
  const accuracyDetails = element(
    "details",
    {},
    element("summary", { text: "Show the numbers" }),
    accuracyTableHolder,
  );

  // ---- Weight images and sample answers -------------------------------------------------------
  const weightsGrid = element("div", { class: "lab-weights", "data-testid": "lab-weights" });
  const weightsNote = element("p", { class: "lab__note" });
  const samplesGrid = element("div", { class: "lab-samples", "data-testid": "lab-samples" });
  const samplesNote = element("p", { class: "lab__note" });

  const root = element(
    "div",
    { class: "lab", role: "group", "aria-label": "Training lab" },
    summary,
    element(
      "div",
      { class: "lab__top" },
      settingsFieldset,
      element(
        "div",
        { class: "lab__run" },
        settingRow(
          "lab-speed",
          "Speed",
          speedSelect,
          "Only the pause between batches: the results stay the same.",
        ),
        plan,
        element("p", { class: "lab__buttons" }, startButton, pauseButton, stepButton, resetButton),
        stateLine,
        progress,
        settingsError,
        finishedNote,
      ),
    ),
    divergencePanel,
    element(
      "div",
      { class: "lab__charts" },
      element(
        "figure",
        { class: "lab-chart" },
        lossSvg,
        element(
          "figcaption",
          {},
          element("span", {
            class: "v-beginner",
            text: "The error of each batch (thin line) and its average over the last 20 batches (thick line).",
          }),
          element("span", {
            class: "v-advanced",
            text: "Mean cross-entropy loss of each batch, before its update (thin), and its 20-batch moving average (thick).",
          }),
        ),
        lossDetails,
      ),
      element(
        "figure",
        { class: "lab-chart" },
        accuracySvg,
        element(
          "figcaption",
          {},
          `The share of the ${dataset.testLabels.length.toLocaleString("en")} test digits, never used for training, that the network classifies correctly. Measured every ${TEST_EVERY} batches and at the end of each epoch.`,
        ),
        accuracyDetails,
      ),
    ),
    element(
      "figure",
      { class: "lab-figure" },
      element(
        "figcaption",
        {},
        element("strong", { text: "What each hidden neuron looks for. " }),
        weightsNote,
      ),
      weightsGrid,
    ),
    element(
      "figure",
      { class: "lab-figure" },
      element(
        "figcaption",
        {},
        element("strong", { text: "The network's answers for 16 test digits. " }),
        samplesNote,
      ),
      samplesGrid,
    ),
    precisionNote(),
  );

  // ---- Page-side state ------------------------------------------------------------------------
  let state = "idle";
  let stepsDone = 0;
  let totalSteps = 0;
  let epochs = DEFAULT_SETTINGS.epochs;
  let lastEntry = null;
  let lastAccuracy = undefined;
  let lastAnnouncedAt = -Infinity;
  /** The settings of the session in the worker (null before the first start). */
  let sessionSettings = null;
  const loss = { xs: [], ys: [] };
  const average = { xs: [], ys: [] };
  const accuracy = { xs: [], ys: [] };
  let recentLosses = [];
  let weightCanvases = [];
  let sampleCaptions = [];

  /** Reads the controls into a settings object (numbers where numbers are expected). */
  function readSettings() {
    return {
      learningRate: LEARNING_RATES[Number(rateSlider.value)],
      hidden: Number(hiddenSelect.value),
      batchSize: Number(batchSelect.value),
      epochs: epochsInput.value === "" ? Number.NaN : Number(epochsInput.value),
      seed: seedInput.value === "" ? Number.NaN : Number(seedInput.value),
      speed: speedSelect.value,
    };
  }

  /**
   * Checks the settings the reader typed. Returns them if they are valid; otherwise shows what
   * is wrong and returns null.
   */
  function checkSettings() {
    const settings = readSettings();
    const problems = [];
    const check = (input, name, label) => {
      const { min, max } = SETTING_RULES[name];
      const value = settings[name];
      const valid = Number.isInteger(value) && value >= min && value <= max;
      input.setAttribute("aria-invalid", String(!valid));
      if (!valid)
        problems.push(
          `${label} must be a whole number from ${min.toLocaleString("en")} to ${max.toLocaleString("en")}.`,
        );
    };
    check(epochsInput, "epochs", "Epochs");
    check(seedInput, "seed", "The random seed");
    settingsError.textContent = problems.join(" ");
    return problems.length === 0 ? settings : null;
  }

  /** Shows the number of batches the settings lead to, and the starting weights. */
  function previewSettings() {
    rateOutput.textContent = String(LEARNING_RATES[Number(rateSlider.value)]);
    rateSlider.setAttribute("aria-valuetext", String(LEARNING_RATES[Number(rateSlider.value)]));
    const settings = checkSettings();
    if (!settings) {
      plan.textContent = "";
      return;
    }
    const perEpoch = Math.ceil(trainCount / settings.batchSize);
    plan.textContent =
      `One epoch is ${perEpoch.toLocaleString("en")} batches of ${settings.batchSize} digits, ` +
      `so ${settings.epochs} ${settings.epochs === 1 ? "epoch is" : "epochs are"} ` +
      `${(perEpoch * settings.epochs).toLocaleString("en")} batches.`;
    if (state === "idle") {
      // The worker starts from exactly these weights: same function, same seed.
      const start = createNetwork({ sizes: [784, settings.hidden, 10], seed: settings.seed });
      drawWeights(start.W1, settings.hidden, "the random starting weights, before any training");
      totalSteps = perEpoch * settings.epochs;
      renderCharts();
    }
  }

  /** Draws each hidden neuron's incoming weights, on one color scale shared by all. */
  function drawWeights(W1, hidden, when) {
    if (weightCanvases.length !== hidden) {
      weightCanvases = Array.from({ length: hidden }, (_, j) =>
        element("canvas", { "data-grid": "28x28", title: `Hidden neuron h${j + 1}` }),
      );
      weightsGrid.replaceChildren(...weightCanvases);
      weightsGrid.dataset.size = hidden > 64 ? "small" : hidden > 32 ? "medium" : "large";
    }
    let maxAbs = 0;
    for (const value of W1) maxAbs = Math.max(maxAbs, Math.abs(value));
    const scale = hidden > 64 ? 2 : hidden > 32 ? 3 : 4;
    weightCanvases.forEach((canvas, j) => {
      drawPixelImage(canvas, W1.subarray(j * 784, (j + 1) * 784), IMAGE_WIDTH, IMAGE_HEIGHT, {
        scale,
        diverging: true,
        maxAbs: maxAbs || 1,
        label: `Hidden neuron h${j + 1}: its 784 incoming weights as a 28 by 28 image, ${when}`,
      });
    });
    weightsNote.replaceChildren(
      `Each image shows one hidden neuron's 784 incoming weights, one square per pixel: blue where ink raises the neuron's sum, red (hatched in the larger images) where ink lowers it. All images share one color scale; the strongest color is a weight of ±`,
      numberSpan(maxAbs),
      `. Showing ${when}.`,
    );
  }

  /** Draws the 16 sample digits once. */
  function buildSamples() {
    sampleCaptions = [];
    const figures = sampleIndices.map((testIndex) => {
      const example = getExample(dataset, "test", testIndex);
      const canvas = element("canvas");
      drawPixelImage(canvas, example.pixels, IMAGE_WIDTH, IMAGE_HEIGHT, {
        scale: 2,
        label: `Test digit ${testIndex + 1}, a handwritten ${example.label}`,
      });
      const caption = element("figcaption", { class: "lab-sample__answer" });
      sampleCaptions.push(caption);
      return element("figure", { class: "lab-sample" }, canvas, caption);
    });
    samplesGrid.replaceChildren(...figures);
    showSampleAnswers(null);
  }

  /** Shows the network's current answer under each sample digit (null: not trained yet). */
  function showSampleAnswers(predictions) {
    let correct = 0;
    sampleCaptions.forEach((caption, n) => {
      const prediction = predictions?.[n];
      const figure = caption.parentElement;
      figure.classList.toggle("is-correct", Boolean(prediction?.correct));
      figure.classList.toggle("is-wrong", Boolean(prediction && !prediction.correct));
      if (!prediction) {
        caption.textContent = "answer: –";
        return;
      }
      if (prediction.correct) correct++;
      caption.replaceChildren(
        `answer: ${prediction.predictedDigit} `,
        element("span", { "aria-hidden": "true", text: prediction.correct ? "✓" : "✗" }),
        element("span", {
          class: "visually-hidden",
          text: prediction.correct ? "(correct)" : "(wrong)",
        }),
      );
    });
    samplesNote.textContent = predictions
      ? `${correct} of ${sampleCaptions.length} are correct right now (✓ correct, ✗ wrong).`
      : "Their answers appear once training starts.";
  }

  /** Redraws both charts (and their tables, if open). */
  function renderCharts() {
    const view = currentView();
    const latestLoss = loss.ys.at(-1);
    let maxLoss = MIN_LOSS_AXIS;
    for (const value of loss.ys) if (value > maxLoss) maxLoss = value;
    const lossTop = Math.min(MAX_LOSS_AXIS, Math.ceil(maxLoss));
    const fmt = (value) => formatNumber(value, view).text;
    renderLineChart(
      lossSvg,
      [
        { name: "each batch", xs: loss.xs, ys: loss.ys, className: "chart-line--raw" },
        {
          name: `average of ${AVERAGE_OVER}`,
          xs: average.xs,
          ys: average.ys,
          className: "chart-line--smooth",
        },
      ],
      {
        title: view === "advanced" ? "Training loss per batch" : "Training error per batch",
        description:
          loss.ys.length === 0
            ? "No batches yet."
            : `After ${stepsDone.toLocaleString("en")} batches, the error of the last batch is ${fmt(latestLoss)} and the average of the last ${AVERAGE_OVER} batches is ${fmt(average.ys.at(-1))}. The first batch had ${fmt(loss.ys[0])}.`,
        yLabel: view === "advanced" ? "loss L" : "error",
        yRange: [0, lossTop],
        xMax: totalSteps || 1,
        formatTick: (value) => String(value),
      },
    );
    renderLineChart(
      accuracySvg,
      [
        {
          name: "test accuracy",
          xs: accuracy.xs,
          ys: accuracy.ys,
          markers: accuracy.xs.length <= 60,
        },
      ],
      {
        title: "Accuracy on the test digits",
        description:
          accuracy.ys.length === 0
            ? `Not measured yet: the first measurement comes after ${TEST_EVERY} batches or at the end of the first epoch.`
            : `After ${accuracy.xs.at(-1).toLocaleString("en")} batches, ${accuracy.ys.at(-1).toFixed(1)}% of the test digits are classified correctly. The first measurement was ${accuracy.ys[0].toFixed(1)}%.`,
        yLabel: "correct (%)",
        yRange: [0, 100],
        xMax: totalSteps || 1,
        formatTick: (value) => `${value}`,
      },
    );
    if (lossDetails.open) {
      renderChartTable(lossTableHolder, {
        caption: "Training error by batch",
        columns: ["batch", "error of the batch", `average of the last ${AVERAGE_OVER}`],
        rows: loss.xs.map((x, i) => [x.toLocaleString("en"), loss.ys[i], average.ys[i]]),
      });
    }
    if (accuracyDetails.open) {
      renderChartTable(accuracyTableHolder, {
        caption: "Test accuracy by batch",
        columns: ["batch", "test accuracy"],
        rows: accuracy.xs.map((x, i) => [x.toLocaleString("en"), `${accuracy.ys[i].toFixed(1)}%`]),
      });
    }
  }

  /** Forgets the charts and answers of the previous session. */
  function clearProgress() {
    for (const series of [loss, average, accuracy]) {
      series.xs.length = 0;
      series.ys.length = 0;
    }
    recentLosses = [];
    stepsDone = 0;
    lastEntry = null;
    lastAccuracy = undefined;
    divergencePanel.hidden = true;
    finishedNote.hidden = true;
    showSampleAnswers(null);
    previewSettings();
    renderCharts();
  }

  /** Adds the steps reported in a snapshot to the chart data. */
  function addHistory(entries) {
    for (const entry of entries) {
      loss.xs.push(entry.step);
      loss.ys.push(entry.trainLoss);
      recentLosses.push(entry.trainLoss);
      if (recentLosses.length > AVERAGE_OVER) recentLosses.shift();
      average.xs.push(entry.step);
      average.ys.push(recentLosses.reduce((sum, value) => sum + value, 0) / recentLosses.length);
      if (entry.testAccuracy !== undefined) {
        accuracy.xs.push(entry.step);
        accuracy.ys.push(entry.testAccuracy * 100);
        lastAccuracy = entry.testAccuracy;
      }
      lastEntry = entry;
    }
  }

  /** One sentence on the progress so far. */
  function progressSentence() {
    if (!lastEntry) return "";
    const perEpoch = Math.ceil(trainCount / sessionSettings.batchSize);
    const epoch = Math.ceil(lastEntry.step / perEpoch);
    const parts = [
      `Epoch ${epoch} of ${epochs}, batch ${lastEntry.step.toLocaleString("en")} of ${totalSteps.toLocaleString("en")}.`,
    ];
    parts.push(
      `Error of the last batch: ${formatNumber(lastEntry.trainLoss, currentView()).text}.`,
    );
    if (lastAccuracy !== undefined) parts.push(`Test accuracy: ${percent(lastAccuracy)}.`);
    return parts.join(" ");
  }

  /**
   * Updates the status line, the buttons and the disabled state of the settings. If the focused
   * control becomes disabled (Pause after pausing, say), focus moves to the next useful button.
   */
  function renderState(hadFocus = root.contains(document.activeElement)) {
    stateLine.dataset.state = state;
    stateLine.dataset.steps = String(stepsDone);
    const progressText = progressSentence();
    let text;
    if (state === "idle") text = "press Start to train a new network with these settings.";
    else if (state === "running") text = progressText || "Starting…";
    else if (state === "paused" || state === "finished") text = progressText;
    else text = `after ${stepsDone.toLocaleString("en")} batches, training went wrong (see below).`;
    stateLine.replaceChildren(element("strong", { text: `${STATE_NAMES[state]}: ` }), text);
    progress.max = Math.max(totalSteps, 1);
    progress.value = stepsDone;

    settingsFieldset.disabled = state !== "idle";
    startButton.disabled = !(state === "idle" || state === "paused");
    startButton.textContent = state === "paused" ? "Resume" : "Start";
    pauseButton.disabled = state !== "running";
    stepButton.disabled = !(state === "idle" || state === "paused");
    resetButton.disabled = state === "idle";

    const active = document.activeElement;
    const lost =
      !root.contains(active) || active.disabled || active.closest("fieldset:disabled, [hidden]");
    if (hadFocus && lost) {
      const next = {
        idle: startButton,
        running: pauseButton,
        paused: startButton,
        finished: resetButton,
      }[state];
      (state === "diverged" ? divergenceReset : next).focus();
    }
  }

  function announce(text) {
    summary.textContent = text;
    lastAnnouncedAt = performance.now();
  }

  /** Shows why training stopped, in the wording of both views (FR-021). */
  function showDivergence({ reason, suggestion, step }) {
    const learningRate = sessionSettings?.learningRate;
    const batchSize = sessionSettings?.batchSize ?? DEFAULT_SETTINGS.batchSize;
    const recentBatches = recentBatchCount(batchSize);
    const recentDigits = recentBatches * batchSize;
    const recentWhat =
      recentBatches === 1
        ? `the mean loss of batch ${step} (${recentDigits} digits)`
        : `the mean loss of the last ${recentBatches} batches (${recentDigits} digits)`;
    const beginner = {
      "non-finite-loss":
        "The numbers in the network grew so large that the computer could no longer represent them: the error became infinite.",
      "loss-too-high":
        "The error grew far above where it started: the network now answers worse than random guessing.",
      "loss-rising": `The error kept growing for ${DIVERGENCE_RULE.risingBatches} batches in a row instead of shrinking.`,
    }[reason];
    const advanced = {
      "non-finite-loss": `The loss became NaN or infinite at batch ${step}: the weights overflowed.`,
      "loss-too-high": `At batch ${step}, ${recentWhat} exceeded 3 ln 10 ≈ ${DIVERGENCE_RULE.maxAverageLoss.toFixed(2)}, three times the loss of guessing uniformly: the network was confidently wrong about almost all of those digits.`,
      "loss-rising": `The ${DIVERGENCE_RULE.window}-batch moving average of the loss rose for ${DIVERGENCE_RULE.risingBatches} consecutive batches, up to batch ${step}.`,
    }[reason];
    const valley =
      learningRate >= DIVERGENCE_RULE.highLearningRate
        ? element(
            "p",
            { class: "v-beginner" },
            "Think of the valley from the gradient-descent chapter: with a learning rate this large, every step jumps past the bottom and lands higher on the other side.",
          )
        : null;
    const overshoot =
      learningRate >= DIVERGENCE_RULE.highLearningRate
        ? element(
            "p",
            { class: "v-advanced" },
            `With η = ${learningRate}, the step −η∇L is far longer than the region in which the loss decreases along it, so each update overshoots.`,
          )
        : null;
    divergencePanel.replaceChildren(
      element("h4", { id: "lab-divergence-title", text: "Training went wrong" }),
      element("p", { class: "v-beginner", text: beginner }),
      element("p", { class: "v-advanced", text: advanced }),
      valley,
      overshoot,
      element("p", { text: suggestion }),
      element("p", {}, divergenceReset),
    );
    divergencePanel.hidden = false;
    announce(`Training stopped: it went wrong. ${beginner} ${suggestion}`);
  }

  // ---- Events from the worker -----------------------------------------------------------------
  worker.onEvent((event) => {
    switch (event.type) {
      case "state": {
        // Checked first: clearing the progress hides the divergence panel and its focused button.
        const hadFocus = root.contains(document.activeElement);
        const previous = state;
        state = event.state;
        if (state === "idle" && previous !== "idle") clearProgress();
        if (state === "finished") worker.send({ type: "exportNetwork" });
        renderState(hadFocus);
        if (state !== previous) {
          if (state === "running")
            announce(`Training ${previous === "paused" ? "resumed" : "started"}.`);
          else if (state === "paused") announce(`Paused. ${progressSentence()}`);
          else if (state === "finished") announce(`Training finished. ${progressSentence()}`);
          else if (state === "idle") announce("The lab was reset.");
        }
        break;
      }
      case "snapshot": {
        addHistory(event.history);
        stepsDone = event.step;
        totalSteps = event.totalSteps;
        if (event.hiddenWeightImages) {
          drawWeights(
            event.hiddenWeightImages,
            sessionSettings.hidden,
            `after ${event.step.toLocaleString("en")} batches`,
          );
        }
        if (event.samplePredictions) showSampleAnswers(event.samplePredictions);
        renderCharts();
        renderState();
        if (state === "running" && performance.now() - lastAnnouncedAt >= ANNOUNCE_EVERY)
          announce(progressSentence());
        break;
      }
      case "diverged":
        showDivergence(event);
        break;
      case "network": {
        const network = networkFromParameters({ ...event, origin: "lab" });
        finishedNote.hidden = false;
        finishedNote.replaceChildren(
          "Your network is ready. Try it on your own handwriting in ",
          element("a", { href: "#/try-it", text: "Try it: draw your own digit" }),
          ".",
        );
        onNetwork?.(network, { testAccuracy: lastAccuracy, settings: sessionSettings });
        break;
      }
      case "error":
        // A command that crossed a state change on its way (a double click) is harmless.
        if (event.code !== "invalid-state") settingsError.textContent = event.message;
        break;
      default:
        break;
    }
  });

  // ---- Reader actions -------------------------------------------------------------------------
  /** Sends the settings to the worker before the first batch of a new session. */
  function configureFromControls() {
    const settings = checkSettings();
    if (!settings) {
      (epochsInput.getAttribute("aria-invalid") === "true" ? epochsInput : seedInput).focus();
      return false;
    }
    sessionSettings = settings;
    epochs = settings.epochs;
    totalSteps = Math.ceil(trainCount / settings.batchSize) * settings.epochs;
    worker.send({ type: "configure", settings });
    return true;
  }

  startButton.addEventListener("click", () => {
    if (state === "idle" && !configureFromControls()) return;
    worker.send({ type: "start" });
  });
  pauseButton.addEventListener("click", () => worker.send({ type: "pause" }));
  stepButton.addEventListener("click", () => {
    if (state === "idle" && !configureFromControls()) return;
    worker.send({ type: "step" });
  });
  resetButton.addEventListener("click", () => worker.send({ type: "reset" }));
  divergenceReset.addEventListener("click", () => worker.send({ type: "reset" }));
  speedSelect.addEventListener("change", () =>
    worker.send({ type: "setSpeed", speed: speedSelect.value }),
  );
  for (const control of [rateSlider, hiddenSelect, batchSelect, epochsInput, seedInput]) {
    control.addEventListener("input", previewSettings);
  }
  randomSeed.addEventListener("click", () => {
    seedInput.value = String(Math.floor(Math.random() * 2 ** 32));
    previewSettings();
  });
  defaults.addEventListener("click", () => {
    rateSlider.value = String(sliderPosition(DEFAULT_SETTINGS.learningRate));
    hiddenSelect.value = String(DEFAULT_SETTINGS.hidden);
    batchSelect.value = String(DEFAULT_SETTINGS.batchSize);
    epochsInput.value = String(DEFAULT_SETTINGS.epochs);
    seedInput.value = String(DEFAULT_SETTINGS.seed);
    previewSettings();
  });
  for (const details of [lossDetails, accuracyDetails])
    details.addEventListener("toggle", renderCharts);
  // The charts are drawn at their width on the page, so they are redrawn when it changes.
  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(renderCharts);
  });

  // Leaving the chapter while training runs pauses it; coming back, the reader resumes it.
  document.addEventListener("chapterchange", (event) => {
    if (event.detail.chapterId !== "training-loop" && state === "running")
      worker.send({ type: "pause" });
  });
  onViewChange(() => {
    refreshNumbers(root);
    renderCharts();
  });

  container.replaceChildren(root);
  buildSamples();
  previewSettings();
  renderCharts();
  renderState();
}
