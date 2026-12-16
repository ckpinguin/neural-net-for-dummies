/**
 * The training worker's command handler (contracts/worker-messages.md; data-model.md "Training
 * Session").
 *
 * It holds the dataset and the training session, follows the session's state machine
 *
 *   idle ──start──▶ running ◀──pause / start──▶ paused ──▶ finished or diverged ──reset──▶ idle
 *
 * and reports progress in `snapshot` events. It never touches worker globals: worker.js connects
 * it to the worker's messages, and the unit tests drive it with a fake clock and fake timers.
 *
 * Reporting:
 * - While running, at most one snapshot per 100 ms (about 10 per second, FR-023), with the
 *   weight images and sample predictions at most every 200 ms. A step, a pause and the end of
 *   training always report everything at once.
 * - Each snapshot carries `history`: every step since the previous snapshot. Together the
 *   snapshots report every step exactly once, whatever the speed and timing (FR-022).
 * - A snapshot never contains a number that is not finite. When the divergence rule triggers,
 *   the handler sends `diverged` and `state: "diverged"` (FR-021).
 */

import { createSession, stepSession, validateSettings, DEFAULT_SETTINGS } from "../nn/training.js";
import { predict } from "../nn/network.js";

/** Milliseconds between batches at each speed (data-model.md: speed never changes results). */
export const SPEED_DELAYS = Object.freeze({ slow: 200, normal: 20, fast: 0 });
/** Minimum time between snapshots while running: about 10 per second. */
export const SNAPSHOT_INTERVAL = 100;
/** Minimum time between snapshots that carry weight images and sample predictions. */
export const IMAGE_INTERVAL = 200;
/** At fast speed, batches run back to back for this long before other messages get a turn. */
const FAST_SLICE = 30;
/** Number of fixed test digits whose current answers are shown. */
export const SAMPLE_COUNT = 16;
const INPUTS = 784;

/** The states in which each command is allowed (contracts/worker-messages.md). */
const ALLOWED_IN = Object.freeze({
  configure: ["idle"],
  start: ["idle", "paused"],
  pause: ["running"],
  step: ["idle", "paused"],
  setSpeed: ["idle", "running", "paused", "finished", "diverged"],
  reset: ["idle", "running", "paused", "finished", "diverged"],
  exportNetwork: ["finished"],
});

/**
 * Picks fixed test digits that cover every digit: the first example of each digit, then the
 * second, and so on. The lab uses it too, to show the same digits before training starts.
 * @param {Uint8Array|number[]} testLabels
 * @param {number} [count]
 * @returns {number[]}  test indices
 */
export function chooseSamples(testLabels, count = SAMPLE_COUNT) {
  const byDigit = Array.from({ length: 10 }, () => []);
  testLabels.forEach((label, index) => byDigit[label].push(index));
  const chosen = [];
  for (let round = 0; chosen.length < count; round++) {
    const before = chosen.length;
    for (let digit = 0; digit < 10 && chosen.length < count; digit++) {
      if (round < byDigit[digit].length) chosen.push(byDigit[digit][round]);
    }
    if (chosen.length === before) break; // fewer test digits than samples
  }
  return chosen;
}

/** Wraps an ArrayBuffer (or a view of one) as bytes. */
function asBytes(buffer, name) {
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer);
  if (ArrayBuffer.isView(buffer))
    return new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  throw new TypeError(`init: dataset.${name} must be an ArrayBuffer`);
}

/**
 * Creates the command handler.
 *
 * @param {(message: object, transfer?: Transferable[]) => void} post  sends an event to the page
 * @param {object} [environment]  the clock and timers (replaced by fakes in the unit tests)
 * @param {() => number} [environment.now]  current time in milliseconds
 * @param {(callback: () => void, delay: number) => unknown} [environment.setTimer]
 * @param {(id: unknown) => void} [environment.clearTimer]
 * @returns {{handle: (command: object) => void}}  handle() takes each command from the page
 */
export function createWorkerCore(
  post,
  {
    now = () => performance.now(),
    setTimer = (callback, delay) => setTimeout(callback, delay),
    clearTimer = (id) => clearTimeout(id),
  } = {},
) {
  let dataset = null;
  let samples = null; // [{testIndex, input}]
  let settings = { ...DEFAULT_SETTINGS };
  let session = null;
  let state = "idle";
  let timer = null;
  /** History entries that no snapshot has reported yet. */
  let unreported = [];
  let lastSnapshotAt = -Infinity;
  let lastImagesAt = -Infinity;

  const sendError = (code, message) => post({ type: "error", code, message });

  /** Moves to a new state and tells the page (only if it changed, unless `always`). */
  function setState(next, always = false) {
    if (next === state && !always) return;
    state = next;
    post({ type: "state", state });
  }

  function stopTimer() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  function scheduleBatch() {
    stopTimer();
    timer = setTimer(runScheduledBatches, SPEED_DELAYS[settings.speed]);
  }

  /** Starts a new session if there is none, with the current settings. */
  function ensureSession() {
    if (session) return;
    session = createSession(settings, dataset);
    unreported = [];
    lastSnapshotAt = -Infinity;
    lastImagesAt = -Infinity;
  }

  /** The current answers for the fixed sample of test digits. */
  function samplePredictions() {
    return samples.map(({ testIndex, input }) => {
      const { digit } = predict(session.network, input);
      return { testIndex, predictedDigit: digit, correct: digit === dataset.testLabels[testIndex] };
    });
  }

  /**
   * Reports the unreported steps. Weight images and sample predictions are added if
   * `withImages` is true; they are left out after divergence, when weights can be broken.
   */
  function sendSnapshot(withImages) {
    // A broken loss is never sent (the diverged event reports it instead).
    const entries = unreported.filter((entry) => Number.isFinite(entry.trainLoss));
    unreported = [];
    const last = entries.at(-1);
    if (!last) return;
    const time = now();
    const snapshot = {
      type: "snapshot",
      step: last.step,
      epoch: Math.ceil(last.step / session.batchesPerEpoch),
      batchInEpoch: ((last.step - 1) % session.batchesPerEpoch) + 1,
      totalSteps: session.totalSteps,
      trainLoss: last.trainLoss,
      history: entries,
    };
    if (last.testAccuracy !== undefined) snapshot.testAccuracy = last.testAccuracy;
    const transfer = [];
    if (withImages) {
      snapshot.hiddenWeightImages = Float64Array.from(session.network.W1);
      snapshot.samplePredictions = samplePredictions();
      transfer.push(snapshot.hiddenWeightImages.buffer);
      lastImagesAt = time;
    }
    lastSnapshotAt = time;
    post(snapshot, transfer);
  }

  /** Runs one batch. Returns the session's state afterwards: ongoing, finished or diverged. */
  function runBatch() {
    const result = stepSession(session);
    unreported.push(session.history.at(-1));
    return result.state;
  }

  /** Reports the end of training: everything at once when finished, the reason when diverged. */
  function endTraining(outcome) {
    stopTimer();
    if (outcome === "finished") {
      sendSnapshot(true);
      setState("finished");
      return;
    }
    sendSnapshot(false);
    const { reason, suggestion, step } = session.divergence;
    post({ type: "diverged", reason, suggestion, step });
    setState("diverged");
  }

  /** The timer callback while running: one batch, or at fast speed a slice of batches. */
  function runScheduledBatches() {
    timer = null;
    if (state !== "running") return;
    try {
      const sliceStart = now();
      do {
        const outcome = runBatch();
        if (outcome !== "ongoing") {
          endTraining(outcome);
          return;
        }
        const time = now();
        if (time - lastSnapshotAt >= SNAPSHOT_INTERVAL)
          sendSnapshot(time - lastImagesAt >= IMAGE_INTERVAL);
      } while (settings.speed === "fast" && now() - sliceStart < FAST_SLICE);
      scheduleBatch();
    } catch (error) {
      setState("paused");
      sendError("internal", error.message);
    }
  }

  const commands = {
    init({ dataset: source }) {
      if (dataset) return sendError("invalid-state", "init can only be sent once");
      if (!source) throw new TypeError("init: the dataset is missing");
      const parts = {};
      for (const name of ["trainImages", "trainLabels", "testImages", "testLabels"]) {
        parts[name] = asBytes(source[name], name);
      }
      const sizesFit =
        parts.trainLabels.length > 0 &&
        parts.trainImages.length === parts.trainLabels.length * INPUTS &&
        parts.testImages.length === parts.testLabels.length * INPUTS;
      if (!sizesFit) throw new RangeError("init: the dataset's image and label sizes do not fit");
      dataset = parts;
      samples = chooseSamples(dataset.testLabels, SAMPLE_COUNT).map((testIndex) => ({
        testIndex,
        input: Float64Array.from(
          dataset.testImages.subarray(testIndex * INPUTS, (testIndex + 1) * INPUTS),
          (byte) => byte / 255,
        ),
      }));
      post({ type: "ready" });
    },

    configure({ settings: requested }) {
      let complete;
      try {
        // A missing speed keeps the current one: speed is set with setSpeed.
        complete = validateSettings({ speed: settings.speed, ...requested });
      } catch (error) {
        if (error instanceof RangeError) return sendError("invalid-settings", error.message);
        throw error;
      }
      settings = complete;
      session = null;
      ensureSession();
      setState("idle", true);
    },

    start() {
      ensureSession();
      setState("running");
      scheduleBatch();
    },

    pause() {
      stopTimer();
      sendSnapshot(true);
      setState("paused");
    },

    step() {
      ensureSession();
      const outcome = runBatch();
      if (outcome === "diverged") return endTraining(outcome);
      sendSnapshot(true); // always exactly one snapshot
      setState(outcome === "finished" ? "finished" : "paused");
    },

    setSpeed({ speed }) {
      if (!Object.hasOwn(SPEED_DELAYS, speed)) {
        return sendError(
          "invalid-settings",
          `speed must be one of ${Object.keys(SPEED_DELAYS).join(", ")}; got ${String(speed)}`,
        );
      }
      settings = { ...settings, speed };
      if (state === "running") scheduleBatch(); // the new delay applies at once
    },

    reset() {
      stopTimer();
      session = null;
      unreported = [];
      setState("idle", true);
    },

    exportNetwork() {
      const { sizes, W1, b1, W2, b2, classLabels } = session.network;
      const network = {
        type: "network",
        sizes: [...sizes],
        W1: W1.slice(),
        b1: b1.slice(),
        W2: W2.slice(),
        b2: b2.slice(),
        classLabels: [...classLabels],
      };
      post(network, [network.W1.buffer, network.b1.buffer, network.W2.buffer, network.b2.buffer]);
    },
  };

  /**
   * Handles one command from the page. Problems become `error` events; nothing is thrown.
   * @param {{type: string}} command
   */
  function handle(command) {
    try {
      const type = command?.type;
      if (!Object.hasOwn(commands, type))
        return sendError("internal", `unknown command "${String(type)}"`);
      if (type !== "init") {
        if (!dataset)
          return sendError("invalid-state", `"${type}" needs the dataset: send init first`);
        if (!ALLOWED_IN[type].includes(state)) {
          return sendError(
            "invalid-state",
            `"${type}" is not allowed while the session is ${state}`,
          );
        }
      }
      commands[type](command);
    } catch (error) {
      sendError("internal", error.message);
    }
  }

  return { handle };
}
