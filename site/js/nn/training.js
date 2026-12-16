/**
 * Training sessions for the training lab (contracts/nn-core.md "training.js"; data-model.md
 * "Training Session"; research R15).
 *
 * A session trains a 784-H-10 network on the bundled training digits with mini-batch gradient
 * descent:
 *
 *   for each epoch:
 *     shuffle the order of the training digits (with the seeded generator)
 *     for each batch of `batchSize` digits in that order:
 *       train on the batch (network.js trainBatch) and record the batch's mean loss
 *       every 50 steps and at the end of the epoch, measure accuracy on the test digits
 *
 * Everything that is random comes from generators seeded with `settings.seed`, so the same
 * settings always give bit-identical weights and history (FR-022). The page never calls these
 * functions directly: they run in the training worker (worker-core.js), so training never blocks
 * the page (FR-023).
 */

import { createNetwork, trainBatch, accuracy } from "./network.js";
import { createRng, shuffleInPlace } from "./random.js";

/** Input size (28 × 28 pixels) and number of classes (digits 0–9). */
const INPUTS = 784;
const CLASSES = 10;

/** Default settings (data-model.md); chosen so that training succeeds (FR-019, SC-004). */
export const DEFAULT_SETTINGS = Object.freeze({
  learningRate: 0.5,
  hidden: 32,
  batchSize: 32,
  epochs: 3,
  seed: 42,
  speed: "normal",
});

/**
 * The allowed values of each setting (data-model.md "Training Session"). A setting has either a
 * list of `values` or a range from `min` to `max` (whole numbers only if `integer`).
 */
export const SETTING_RULES = Object.freeze({
  learningRate: Object.freeze({ min: 0.001, max: 10, integer: false }),
  hidden: Object.freeze({ values: Object.freeze([8, 16, 32, 64, 128]) }),
  batchSize: Object.freeze({ values: Object.freeze([1, 2, 4, 8, 16, 32, 64, 128, 256]) }),
  epochs: Object.freeze({ min: 1, max: 20, integer: true }),
  seed: Object.freeze({ min: 0, max: 2 ** 32 - 1, integer: true }),
  speed: Object.freeze({ values: Object.freeze(["slow", "normal", "fast"]) }),
});

/** Test accuracy is measured every this many steps, and at the end of each epoch. */
export const TEST_EVERY = 50;

/** The divergence rule of research R15. */
export const DIVERGENCE_RULE = Object.freeze({
  /** Number of batches in the moving average of the loss ("loss-rising", and the lab's chart). */
  window: 20,
  /**
   * "loss-too-high" reads the mean loss of the most recent digits: at least this many, in whole
   * batches. With the default batch of 32 that is the last batch alone; with one digit per batch
   * it is the last 32 batches, so a single hard digit cannot trigger it.
   */
  recentDigits: 32,
  /** That mean may not exceed three times the loss of random guessing, 3 · ln(10). */
  maxAverageLoss: 3 * Math.LN10,
  /** Number of batches in a row in which the moving average may rise. */
  risingBatches: 50,
  /** From this learning rate on, the explanation names the learning rate as the likely cause. */
  highLearningRate: 2,
});

/**
 * How many of the most recent batches the "loss-too-high" check averages: enough to cover
 * DIVERGENCE_RULE.recentDigits digits, ⌈32 / batchSize⌉.
 * @param {number} batchSize  digits per batch
 * @returns {number}  a whole number of batches, at least 1
 */
export function recentBatchCount(batchSize) {
  return Math.max(1, Math.ceil(DIVERGENCE_RULE.recentDigits / batchSize));
}

/**
 * @typedef {object} Settings
 * @property {number} learningRate  η, 0.001–10
 * @property {number} hidden  number of hidden neurons H: 8, 16, 32, 64 or 128
 * @property {number} batchSize  digits per batch: 1, 2, 4, …, 256
 * @property {number} epochs  passes over the training digits, 1–20
 * @property {number} seed  uint32 seed for the starting weights and the shuffling
 * @property {"slow"|"normal"|"fast"} speed  only the delay between batches; never the results
 */

/**
 * @typedef {object} HistoryEntry
 * @property {number} step  1 for the first batch
 * @property {number} trainLoss  mean cross-entropy loss of the batch, before its update
 * @property {number} [testAccuracy]  fraction of test digits classified correctly after the step
 */

/**
 * @typedef {object} Session
 * @property {Settings} settings  complete and validated
 * @property {import("./network.js").Network} network  origin "lab"; changed by every step
 * @property {"ongoing"|"finished"|"diverged"} state  whether more batches can be run
 * @property {number} epoch  the epoch of the last batch (1 for the first); 0 before any batch
 * @property {number} batchInEpoch  the last batch's position in its epoch (1 for the first)
 * @property {number} stepsDone  batches run so far
 * @property {number} batchesPerEpoch  ⌈training digits / batch size⌉ (the last batch can be smaller)
 * @property {number} totalSteps  batchesPerEpoch · epochs
 * @property {HistoryEntry[]} history  one entry per step
 * @property {number[]} losses  the trainLoss of every step (input of detectDivergence)
 * @property {null|{reason: string, suggestion: string, step: number}} divergence
 * @property {Int32Array} order  the order of the training digits in the current epoch
 *
 * The remaining fields (`dataset`, `rng`, `batchImages`, `batchTargets`) are internal.
 */

/**
 * Checks settings and fills in the defaults for the ones that are not given.
 * @param {Partial<Settings>} [settings]
 * @returns {Settings}  a new, complete settings object
 * @throws {RangeError} for an unknown setting name or a value outside its allowed range
 */
export function validateSettings(settings = {}) {
  for (const name of Object.keys(settings)) {
    if (!Object.hasOwn(DEFAULT_SETTINGS, name)) throw new RangeError(`unknown setting "${name}"`);
  }
  const complete = { ...DEFAULT_SETTINGS, ...settings };
  for (const [name, rule] of Object.entries(SETTING_RULES)) {
    const value = complete[name];
    if (rule.values) {
      if (!rule.values.includes(value)) {
        throw new RangeError(
          `${name} must be one of ${rule.values.join(", ")}; got ${String(value)}`,
        );
      }
    } else if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < rule.min ||
      value > rule.max ||
      (rule.integer && !Number.isInteger(value))
    ) {
      const kind = rule.integer ? "a whole number" : "a number";
      throw new RangeError(
        `${name} must be ${kind} from ${rule.min} to ${rule.max}; got ${String(value)}`,
      );
    }
  }
  return complete;
}

/**
 * Creates a training session: a new network with seeded starting weights, ready for its first
 * batch.
 *
 * @param {Partial<Settings>} settings  missing settings get their defaults
 * @param {{trainImages: Uint8Array, trainLabels: Uint8Array, testImages: Uint8Array,
 *          testLabels: Uint8Array}} dataset  brightness bytes 0–255 and digit labels
 * @returns {Session}
 * @throws {RangeError} if a setting is invalid or the dataset has no training digits
 */
export function createSession(settings, dataset) {
  const complete = validateSettings(settings);
  const trainCount = dataset.trainLabels.length;
  if (trainCount === 0) throw new RangeError("the dataset has no training digits");
  const batchesPerEpoch = Math.ceil(trainCount / complete.batchSize);
  return {
    settings: complete,
    network: createNetwork({
      sizes: [INPUTS, complete.hidden, CLASSES],
      seed: complete.seed,
      origin: "lab",
    }),
    state: "ongoing",
    epoch: 0,
    batchInEpoch: 0,
    stepsDone: 0,
    batchesPerEpoch,
    totalSteps: batchesPerEpoch * complete.epochs,
    history: [],
    losses: [],
    divergence: null,
    order: Int32Array.from({ length: trainCount }, (_, i) => i),
    dataset,
    // The shuffling has its own generator, so the order does not depend on how many random
    // numbers the starting weights used. Its seed is derived from the session's seed.
    rng: createRng((complete.seed ^ 0x9e3779b9) >>> 0),
    batchImages: new Float64Array(complete.batchSize * INPUTS),
    batchTargets: new Uint8Array(complete.batchSize),
  };
}

/**
 * Runs the session's next batch: shuffles first if a new epoch starts, trains on the batch and
 * records the result. Stops the session when the last epoch ends or the divergence rule
 * triggers.
 *
 * @param {Session} session  changed in place
 * @returns {{step: number, epoch: number, batchInEpoch: number, trainLoss: number,
 *            testAccuracy?: number, state: "ongoing"|"finished"|"diverged"}}
 * @throws {Error} if the session has already finished or diverged
 */
export function stepSession(session) {
  if (session.state !== "ongoing")
    throw new Error(`the session has ${session.state}; reset it to train again`);
  const { settings, network, order } = session;

  if (session.stepsDone === 0 || session.batchInEpoch === session.batchesPerEpoch) {
    // A new epoch visits every training digit once, in a new random order.
    shuffleInPlace(order, session.rng);
    session.epoch += 1;
    session.batchInEpoch = 0;
  }
  const first = session.batchInEpoch * settings.batchSize;
  const count = Math.min(settings.batchSize, order.length - first);
  const { images, targets } = gatherBatch(session, first, count);
  const { loss } = trainBatch(network, images, targets, settings.learningRate);

  session.batchInEpoch += 1;
  session.stepsDone += 1;
  session.losses.push(loss);
  const step = session.stepsDone;
  const entry = { step, trainLoss: loss };
  const divergence =
    detectDivergence(session.losses, settings.learningRate, settings.batchSize) ??
    (parametersAreFinite(network)
      ? null
      : explainDivergence("non-finite-loss", settings.learningRate));
  const endOfEpoch = session.batchInEpoch === session.batchesPerEpoch;

  if (divergence) {
    session.state = "diverged";
    session.divergence = { ...divergence, step };
  } else {
    if (step % TEST_EVERY === 0 || endOfEpoch) entry.testAccuracy = testAccuracy(session);
    if (endOfEpoch && session.epoch === settings.epochs) session.state = "finished";
  }
  session.history.push(entry);
  return {
    ...entry,
    epoch: session.epoch,
    batchInEpoch: session.batchInEpoch,
    state: session.state,
  };
}

/**
 * The divergence rule of research R15, a pure function of the loss history. Training has gone
 * wrong if:
 * - the last loss is NaN or infinite ("non-finite-loss");
 * - the mean loss of the most recent 32 digits, that is of the last ⌈32 / batchSize⌉ batches,
 *   exceeds 3 · ln(10), three times the loss of random guessing ("loss-too-high"). A loss that
 *   high over 32 digits means the network is confidently wrong about almost all of them: a step
 *   jumped far past the minimum. Normal training, at any batch size, stays well below it;
 * - the moving average of 20 losses has risen for 50 batches in a row ("loss-rising").
 *
 * At most the last 70 losses are read (32 with one digit per batch, for "loss-too-high"), so
 * the check costs the same at every step.
 *
 * @param {ArrayLike<number>} lossHistory  the mean loss of every batch so far, oldest first
 * @param {number} learningRate  the session's learning rate, for the suggestion
 * @param {number} batchSize  digits per batch, which sets how many batches make 32 digits
 * @returns {null|{reason: "non-finite-loss"|"loss-too-high"|"loss-rising", suggestion: string}}
 */
export function detectDivergence(lossHistory, learningRate, batchSize) {
  const count = lossHistory.length;
  if (count === 0) return null;
  if (!Number.isFinite(lossHistory[count - 1]))
    return explainDivergence("non-finite-loss", learningRate);

  const { window, maxAverageLoss, risingBatches } = DIVERGENCE_RULE;
  /** The mean of the `length` losses that end just before position `end`. */
  const meanLoss = (end, length) => {
    let sum = 0;
    for (let i = end - length; i < end; i++) sum += lossHistory[i];
    return sum / length;
  };
  const recent = recentBatchCount(batchSize);
  if (count >= recent && meanLoss(count, recent) > maxAverageLoss)
    return explainDivergence("loss-too-high", learningRate);

  if (count < window + risingBatches) return null;
  const movingAverage = (end) => meanLoss(end, window);
  let previous = movingAverage(count - risingBatches);
  for (let end = count - risingBatches + 1; end <= count; end++) {
    const current = movingAverage(end);
    if (!(current > previous)) return null;
    previous = current;
  }
  return explainDivergence("loss-rising", learningRate);
}

/**
 * The result of the divergence rule, with a suggestion for the reader. From a learning rate of
 * 2 on, the suggestion names the learning rate as the likely cause (research R15).
 * @param {"non-finite-loss"|"loss-too-high"|"loss-rising"} reason
 * @param {number} learningRate
 * @returns {{reason: string, suggestion: string}}
 */
function explainDivergence(reason, learningRate) {
  const suggestion =
    learningRate >= DIVERGENCE_RULE.highLearningRate
      ? `The learning rate of ${learningRate} is probably too high: every step jumps so far that ` +
        `the error grows instead of shrinking. Reset and try a smaller learning rate, such as ` +
        `${DEFAULT_SETTINGS.learningRate}.`
      : "Reset and try again, for example with a smaller learning rate or a larger batch.";
  return { reason, suggestion };
}

/**
 * Copies the batch's digits into the session's reusable buffers, scaled to 0–1.
 * @param {Session} session
 * @param {number} first  position in `order` of the batch's first digit
 * @param {number} count  digits in the batch
 * @returns {{images: Float64Array, targets: Uint8Array}}  views of `count` digits
 */
function gatherBatch(session, first, count) {
  const { trainImages, trainLabels } = session.dataset;
  const images = session.batchImages.subarray(0, count * INPUTS);
  const targets = session.batchTargets.subarray(0, count);
  for (let b = 0; b < count; b++) {
    const index = session.order[first + b];
    const source = index * INPUTS;
    const target = b * INPUTS;
    for (let i = 0; i < INPUTS; i++) images[target + i] = trainImages[source + i] / 255;
    targets[b] = trainLabels[index]; // the lab network's classes are the digits 0–9
  }
  return { images, targets };
}

/** True if every weight and bias is a finite number. */
function parametersAreFinite(network) {
  for (const name of ["W1", "b1", "W2", "b2"]) {
    for (const value of network[name]) if (!Number.isFinite(value)) return false;
  }
  return true;
}

/** The test digits scaled to 0–1, computed once per dataset. */
const testInputsByDataset = new WeakMap();

/**
 * The fraction of test digits the session's network classifies correctly.
 * @param {Session} session
 * @returns {number}
 */
function testAccuracy(session) {
  const { dataset } = session;
  let inputs = testInputsByDataset.get(dataset);
  if (!inputs) {
    inputs = Float64Array.from(dataset.testImages, (byte) => byte / 255);
    testInputsByDataset.set(dataset, inputs);
  }
  return accuracy(session.network, inputs, dataset.testLabels);
}
