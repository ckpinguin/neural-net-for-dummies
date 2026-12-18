/**
 * Starts the tutorial page (research R22).
 *
 * - Starts the router, which shows one chapter at a time.
 * - Imports every module statically (there is no dynamic import()), so all code arrives with
 *   the page and nothing has to be downloaded later.
 * - After the first paint, loads the dataset and the ready-trained network in the background.
 * - Shows "Ready — works offline" in the footer once everything has loaded.
 * - Starts each figure and tool the first time its chapter is shown. Starting one never
 *   downloads anything: it only waits for the data that is already being loaded.
 */

import { startRouter } from "./ui/router.js";
import { startGlossary } from "./ui/glossary.js";
import { startNotation } from "./ui/notation.js";
import { startViewToggle } from "./ui/view-toggle.js";
import { startThemeToggle } from "./ui/theme-toggle.js";
import { loadDataset, loadPretrained } from "./data/load.js";
import { renderWhenLoaded } from "./ui/dom.js";
import {
  mountDigitSamples,
  mountPixelGrid,
  mountNeuronDemo,
  mountNetworkFigure,
  mountHiddenWeights,
  mountTrainedForward,
  mountErrorCurve,
  mountValley,
  mountBatchSample,
  mountGallery,
  mountGradientCheck,
} from "./ui/figures.js";
import { mountInspector } from "./ui/inspector.js";
import { mountLab, startTrainingWorker } from "./ui/lab.js";
import { mountDraw } from "./ui/draw.js";
import {
  buildWorkedExample,
  createWorkedExampleNetwork,
  mountFollowedWeight,
  mountOutputBlame,
  mountWorkedExample,
  workedExampleInput,
  WORKED_EXAMPLE,
} from "./ui/worked-example.js";

// ---- Offline readiness ---------------------------------------------------------------------------

/** Loads that are still running; the page works offline once this is empty. */
const pendingPreloads = new Set();
let preloadError = null;

/** Shows the loading state in the footer ([data-testid="offline-ready"]). */
function updateOfflineStatus() {
  const status = document.querySelector("[data-testid='offline-ready']");
  if (!status) return;
  if (preloadError) {
    status.textContent = `Some parts could not be loaded: ${preloadError.message}`;
    status.dataset.state = "error";
  } else if (pendingPreloads.size > 0) {
    status.textContent = "Loading…";
    status.dataset.state = "loading";
  } else {
    status.textContent = "Ready — works offline";
    status.dataset.state = "ready";
  }
}

/**
 * Registers something the page needs before it can work offline (data, the training worker).
 * The footer status switches to "Ready — works offline" when every registered promise has
 * resolved.
 * @param {Promise<unknown>} promise
 * @returns {Promise<unknown>} the same promise
 */
function registerPreload(promise) {
  pendingPreloads.add(promise);
  updateOfflineStatus();
  promise.then(
    () => {
      pendingPreloads.delete(promise);
      updateOfflineStatus();
    },
    (error) => {
      pendingPreloads.delete(promise);
      preloadError = error;
      updateOfflineStatus();
    },
  );
  return promise;
}

/** Resolves after the browser has painted the first frame, so loading data never delays it. */
function afterFirstPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

const firstPaint = afterFirstPaint();
/** The bundled MNIST subset, loaded once and shared by every tool. */
const datasetPromise = registerPreload(firstPaint.then(() => loadDataset()));
/** The ready-trained network, loaded once and shared by every tool. */
const pretrainedPromise = registerPreload(firstPaint.then(() => loadPretrained()));
/**
 * The training worker, started with the page rather than with its chapter, so the lab works
 * offline too. It gets its own copy of the dataset (contracts/worker-messages.md "init").
 */
const trainingWorkerPromise = registerPreload(
  firstPaint
    .then(() =>
      startTrainingWorker(new URL("./training/worker.js", import.meta.url), datasetPromise),
    )
    .then((worker) => worker.ready.then(() => worker)),
);

/** The network of the lab's last finished session, for "Draw your digit" (FR-027). */
const labNetwork = {
  current: null,
  listeners: new Set(),
  /** Stores a newly finished network and tells everyone who listens. */
  set(network, info) {
    this.current = { network, info };
    for (const listener of this.listeners) listener(this.current);
  },
};

/** The worked example's view model, computed once when a chapter first needs it. */
let workedExamplePromise = null;
function workedExample() {
  workedExamplePromise ??= datasetPromise.then((dataset) => {
    const { x, target, example } = workedExampleInput(dataset);
    const view = buildWorkedExample(
      createWorkedExampleNetwork(),
      x,
      target,
      WORKED_EXAMPLE.learningRate,
    );
    return { view, example };
  });
  return workedExamplePromise;
}

// ---- Figures and tools, started when their chapter is first shown -----------------------------------

/** chapter id → functions that start the figures and tools in that chapter */
const starters = new Map();
const startedChapters = new Set();

/**
 * Registers a function that starts a figure or tool the first time `chapterId` is shown.
 * @param {string} chapterId
 * @param {() => void} start
 */
function whenChapterFirstShown(chapterId, start) {
  if (!starters.has(chapterId)) starters.set(chapterId, []);
  starters.get(chapterId).push(start);
}

/**
 * Registers a figure: when its chapter is first shown, it waits for its data and then draws
 * itself into `[data-figure="<name>"]` or `[data-tool="<name>"]`.
 * @param {string} chapterId
 * @param {string} selector  the container
 * @param {() => Promise<any>[]} needs  the data the figure needs
 * @param {(container: HTMLElement, ...values: any[]) => (void|Promise<void>)} mount
 */
function figure(chapterId, selector, needs, mount) {
  whenChapterFirstShown(chapterId, () => {
    const container = document.querySelector(selector);
    if (container) renderWhenLoaded(container, needs(), (...values) => mount(container, ...values));
  });
}

const dataset = () => [datasetPromise];
const datasetAndNetwork = () => [datasetPromise, pretrainedPromise];

figure("problem", "[data-figure='digit-samples']", dataset, mountDigitSamples);
figure("images-as-numbers", "[data-figure='pixel-grid']", dataset, mountPixelGrid);
figure("neuron", "[data-figure='neuron-demo']", dataset, mountNeuronDemo);
figure("layers", "[data-figure='network-diagram']", () => [pretrainedPromise], mountNetworkFigure);
figure("layers", "[data-figure='hidden-weights']", () => [pretrainedPromise], mountHiddenWeights);
figure("forward-pass", "[data-figure='trained-forward']", datasetAndNetwork, mountTrainedForward);
figure(
  "forward-pass",
  "[data-figure='worked-forward']",
  () => [workedExample()],
  (container, { view, example }) =>
    mountWorkedExample(container, view, example, { mode: "forward" }),
);
figure("loss", "[data-figure='error-curve']", datasetAndNetwork, mountErrorCurve);
figure("gradient-descent", "[data-figure='valley']", dataset, mountValley);
figure(
  "backpropagation",
  "[data-figure='output-blame']",
  () => [workedExample()],
  (container, { view }) => mountOutputBlame(container, view),
);
figure("backpropagation", "[data-figure='gradient-check']", dataset, mountGradientCheck);

/** Resolves with the inspector once it has been shown; "Draw your digit" sends drawings to it. */
let resolveInspector;
const inspectorReady = new Promise((resolve) => (resolveInspector = resolve));
figure("backpropagation", "[data-tool='inspector']", datasetAndNetwork, (container, data, net) =>
  resolveInspector(mountInspector(container, data, net)),
);
figure(
  "weight-update",
  "[data-figure='one-weight']",
  () => [workedExample()],
  (container, { view }) => mountFollowedWeight(container, view),
);
figure(
  "weight-update",
  "[data-tool='worked-example']",
  () => [workedExample()],
  (container, { view, example }) => mountWorkedExample(container, view, example),
);
figure("training-loop", "[data-figure='batch-sample']", dataset, mountBatchSample);
figure(
  "training-loop",
  "[data-tool='lab']",
  () => [datasetPromise, trainingWorkerPromise],
  (container, data, worker) =>
    mountLab(container, worker, data, {
      onNetwork: (network, info) => labNetwork.set(network, info),
    }),
);
figure("evaluation", "[data-figure='gallery']", datasetAndNetwork, mountGallery);

/**
 * Opens the inspector with a drawing as its input (US5 scenario 4). The inspector is started
 * when its chapter is first shown, so this waits until that chapter is shown and the router has
 * moved focus there; the inspector then scrolls itself into view and takes the focus.
 * @param {Float64Array} pixels  784 values, 0 = white, 1 = black
 * @param {number} label  the correct digit
 */
function sendToInspector(pixels, label) {
  const shown = new Promise((resolve) => {
    const onChange = (event) => {
      if (event.detail.chapterId !== "backpropagation") return;
      document.removeEventListener("chapterchange", onChange);
      resolve();
    };
    document.addEventListener("chapterchange", onChange);
  });
  location.hash = "#/backpropagation";
  shown.then(() => inspectorReady).then((inspector) => inspector.loadInput(pixels, label));
}

figure("try-it", "[data-tool='draw']", datasetAndNetwork, (container, data, net) =>
  mountDraw(container, data, net, {
    labNetwork,
    // Without the inspector on the page, the drawing tool offers no way to send drawings to it.
    sendToInspector: document.querySelector("[data-tool='inspector']") ? sendToInspector : null,
  }),
);

document.addEventListener("chapterchange", (event) => {
  const { chapterId } = event.detail;
  if (startedChapters.has(chapterId)) return;
  startedChapters.add(chapterId);
  for (const start of starters.get(chapterId) ?? []) {
    try {
      start();
    } catch (error) {
      console.error(`A figure or tool in chapter "${chapterId}" failed to start:`, error);
    }
  }
});

// ---- Page-wide behaviour --------------------------------------------------------------------------

// The skip link moves focus to the chapter without changing the URL hash (which names the route).
document.querySelector(".skip-link")?.addEventListener("click", (event) => {
  event.preventDefault();
  const main = document.getElementById("main");
  main.focus();
  main.scrollIntoView();
});

startViewToggle();
startThemeToggle();
startGlossary();
startNotation();
startRouter();
