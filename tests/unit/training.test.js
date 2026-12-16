// Unit tests for the training session logic used by the lab's worker (task T073; spec US4,
// SC-004, FR-021, FR-022).
//
// Contract: specs/001-neural-net-tutorial/contracts/nn-core.md "training.js"
// Rules: specs/001-neural-net-tutorial/data-model.md "Training Session", research R15

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { decodeDataset } from "../../site/js/data/decode.js";
import {
  createSession,
  stepSession,
  detectDivergence,
  recentBatchCount,
  DEFAULT_SETTINGS,
  TEST_EVERY,
} from "../../site/js/nn/training.js";

const DATA_DIR = new URL("../../site/data/", import.meta.url);
const readGzip = (fileName) =>
  new Uint8Array(gunzipSync(readFileSync(new URL(fileName, DATA_DIR))));
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DATA_DIR), "utf8"));
const dataset = decodeDataset(manifest, {
  trainImages: readGzip(manifest.train.images),
  trainLabels: readGzip(manifest.train.labels),
  testImages: readGzip(manifest.test.images),
  testLabels: readGzip(manifest.test.labels),
});

/** Steps a session until it has finished or diverged (or `limit` steps). */
function runToEnd(session, limit = Infinity) {
  const results = [];
  while (session.state === "ongoing" && results.length < limit) results.push(stepSession(session));
  return results;
}

/** The default session, run to the end once and shared by the tests that need it. */
let defaultRun = null;
function runDefaults() {
  if (!defaultRun) {
    const session = createSession({}, dataset);
    defaultRun = { session, results: runToEnd(session) };
  }
  return defaultRun;
}

test("createSession applies the defaults from data-model.md", () => {
  assert.deepEqual(DEFAULT_SETTINGS, {
    learningRate: 0.5,
    hidden: 32,
    batchSize: 32,
    epochs: 3,
    seed: 42,
    speed: "normal",
  });
  const session = createSession({}, dataset);
  assert.deepEqual(session.settings, DEFAULT_SETTINGS);
  assert.deepEqual(session.network.sizes, [784, 32, 10]);
  assert.equal(session.network.origin, "lab");
  assert.deepEqual(session.network.classLabels, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(session.state, "ongoing");
  assert.equal(session.epoch, 0);
  assert.equal(session.batchInEpoch, 0);
  assert.equal(session.stepsDone, 0);
  assert.deepEqual(session.history, []);
  assert.equal(session.divergence, null);
  const batchesPerEpoch = Math.ceil(dataset.trainLabels.length / 32);
  assert.equal(session.batchesPerEpoch, batchesPerEpoch);
  assert.equal(session.totalSteps, 3 * batchesPerEpoch);
  // Settings that are given replace the defaults one by one.
  assert.deepEqual(createSession({ hidden: 8, seed: 7 }, dataset).settings, {
    ...DEFAULT_SETTINGS,
    hidden: 8,
    seed: 7,
  });
});

test("createSession rejects every setting outside its allowed range or values with a RangeError", () => {
  const invalid = [
    { learningRate: 0 },
    { learningRate: 0.0009 },
    { learningRate: 10.01 },
    { learningRate: Number.NaN },
    { learningRate: "0.5" },
    { hidden: 0 },
    { hidden: 33 },
    { hidden: 256 },
    { hidden: 32.5 },
    { batchSize: 0 },
    { batchSize: 3 },
    { batchSize: 512 },
    { epochs: 0 },
    { epochs: 21 },
    { epochs: 1.5 },
    { seed: -1 },
    { seed: 2 ** 32 },
    { seed: 1.5 },
    { seed: "42" },
    { speed: "warp" },
    { learningrate: 0.5 }, // a misspelt setting would otherwise be ignored without a word
  ];
  for (const settings of invalid) {
    assert.throws(
      () => createSession(settings, dataset),
      RangeError,
      `accepted ${String(Object.entries(settings))}`,
    );
  }
  const limits = [
    { learningRate: 0.001 },
    { learningRate: 10 },
    { hidden: 8 },
    { hidden: 128 },
    { batchSize: 1 },
    { batchSize: 256 },
    { epochs: 1 },
    { epochs: 20 },
    { seed: 0 },
    { seed: 2 ** 32 - 1 },
    { speed: "slow" },
    { speed: "fast" },
  ];
  for (const settings of limits)
    assert.doesNotThrow(() => createSession(settings, dataset), String(Object.entries(settings)));
});

test("stepSession advances the counters and records the history, with test accuracy every 50 steps and at each epoch's end", () => {
  const session = createSession({ hidden: 8, batchSize: 256, epochs: 2 }, dataset);
  const batchesPerEpoch = Math.ceil(dataset.trainLabels.length / 256);
  assert.equal(TEST_EVERY, 50);

  const results = [stepSession(session)];
  const firstOrder = Int32Array.from(session.order);
  results.push(...runToEnd(session));
  assert.equal(results.length, 2 * batchesPerEpoch);
  results.forEach((result, n) => {
    const step = n + 1;
    assert.equal(result.step, step);
    assert.equal(result.epoch, Math.ceil(step / batchesPerEpoch));
    assert.equal(result.batchInEpoch, ((step - 1) % batchesPerEpoch) + 1);
    assert.ok(Number.isFinite(result.trainLoss) && result.trainLoss > 0, `loss at step ${step}`);
    const tested = step % TEST_EVERY === 0 || step % batchesPerEpoch === 0;
    assert.equal(result.testAccuracy !== undefined, tested, `test accuracy at step ${step}`);
    if (tested) assert.ok(result.testAccuracy >= 0 && result.testAccuracy <= 1);
    assert.equal(result.state, step === results.length ? "finished" : "ongoing");
  });

  assert.equal(session.state, "finished");
  assert.equal(session.stepsDone, 2 * batchesPerEpoch);
  assert.equal(session.epoch, 2);
  assert.equal(session.batchInEpoch, batchesPerEpoch);
  assert.deepEqual(
    session.history,
    results.map(({ step, trainLoss, testAccuracy }) =>
      testAccuracy === undefined ? { step, trainLoss } : { step, trainLoss, testAccuracy },
    ),
  );
  assert.throws(() => stepSession(session), /finished/);

  // Each epoch visits every training example once, in a new shuffled order.
  const sorted = (order) => Array.from(order).sort((a, b) => a - b);
  const everyIndex = Array.from({ length: dataset.trainLabels.length }, (_, i) => i);
  assert.deepEqual(sorted(firstOrder), everyIndex);
  assert.notDeepEqual(Array.from(firstOrder), everyIndex, "the first epoch is shuffled too");
  assert.deepEqual(sorted(session.order), everyIndex);
  assert.notDeepEqual(Array.from(session.order), Array.from(firstOrder));
});

test("running the default settings to the end reaches at least 90% test accuracy (SC-004)", () => {
  const { session, results } = runDefaults();
  assert.equal(session.state, "finished");
  assert.equal(results.length, session.totalSteps);
  const last = session.history.at(-1);
  assert.ok(last.testAccuracy !== undefined, "the last step ends an epoch, so it is tested");
  assert.ok(last.testAccuracy >= 0.9, `test accuracy ${last.testAccuracy}`);
});

test("two runs with the same settings produce bit-identical weights and histories (FR-022)", () => {
  const settings = { hidden: 16, batchSize: 64, epochs: 1, seed: 7 };
  const first = createSession(settings, dataset);
  const second = createSession({ ...settings, speed: "fast" }, dataset); // speed never matters
  runToEnd(first);
  runToEnd(second);
  for (const name of ["W1", "b1", "W2", "b2"]) {
    assert.ok(
      Buffer.from(first.network[name].buffer).equals(Buffer.from(second.network[name].buffer)),
      name,
    );
  }
  assert.deepStrictEqual(second.history, first.history);

  const otherSeed = createSession({ ...settings, seed: 8 }, dataset);
  runToEnd(otherSeed, 5);
  assert.notDeepEqual(otherSeed.history, first.history.slice(0, 5));
});

test("detectDivergence follows research R15", () => {
  const tooHigh = 3 * Math.log(10);
  assert.equal(detectDivergence([], 0.5, 32), null);
  assert.equal(detectDivergence([2.3, 2.1, 1.9], 0.5, 32), null);
  assert.equal(detectDivergence([2.3, Number.NaN], 0.5, 32).reason, "non-finite-loss");
  assert.equal(
    detectDivergence([2.3, Number.POSITIVE_INFINITY], 0.5, 32).reason,
    "non-finite-loss",
  );

  // The mean loss of the most recent 32 digits is above 3·ln(10). With 32 digits per batch,
  // that is the last batch alone.
  assert.equal(detectDivergence([2.3, tooHigh + 0.01], 0.5, 32).reason, "loss-too-high");
  assert.equal(detectDivergence([2.3, tooHigh - 0.01], 0.5, 32), null);
  assert.equal(detectDivergence([tooHigh + 0.01, 2.3], 0.5, 32), null, "an earlier batch");
  // With 8 digits per batch, it is the mean of the last 4 batches.
  assert.equal(detectDivergence(new Array(4).fill(tooHigh + 0.01), 0.5, 8).reason, "loss-too-high");
  assert.equal(detectDivergence(new Array(3).fill(tooHigh + 0.01), 0.5, 8), null, "only 24 digits");
  assert.equal(detectDivergence([1, 1, 1, 20], 0.5, 8), null, "one high batch, mean 5.75");
  // With 1 digit per batch, it is the mean of the last 32: one badly wrong digit is not enough.
  assert.equal(
    detectDivergence(new Array(32).fill(tooHigh + 0.01), 0.5, 1).reason,
    "loss-too-high",
  );
  assert.equal(detectDivergence([...new Array(31).fill(1), 40], 0.5, 1), null, "one digit");

  // The 20-batch moving average rises for 50 batches in a row.
  const rising = (count) => Array.from({ length: count }, (_, n) => 0.5 + 0.001 * n);
  assert.equal(detectDivergence(rising(70), 0.5, 32).reason, "loss-rising");
  assert.equal(detectDivergence(rising(69), 0.5, 32), null, "only 49 rises");
  const noisyFalling = Array.from(
    { length: 300 },
    (_, n) => 2.3 * Math.exp(-n / 100) + (0.3 * ((n * 7919) % 13)) / 13,
  );
  assert.equal(detectDivergence(noisyFalling, 0.5, 32), null);
  assert.equal(detectDivergence(noisyFalling, 0.5, 1), null);

  // The explanation names the learning rate as the likely cause when it is 2 or higher.
  const high = detectDivergence([50], 10, 32);
  assert.match(high.suggestion, /learning rate/i);
  assert.match(high.suggestion, /too (high|large)/i);
  assert.match(high.suggestion, /reset/i);
  const low = detectDivergence([50], 0.5, 32);
  assert.doesNotMatch(low.suggestion, /too (high|large)/i);
  assert.match(low.suggestion, /reset/i);
});

test("the divergence check reads the most recent 32 digits, however many batches that is", () => {
  assert.equal(recentBatchCount(1), 32);
  assert.equal(recentBatchCount(8), 4);
  assert.equal(recentBatchCount(32), 1);
  assert.equal(recentBatchCount(256), 1);
});

test("with the default network, learning rates up to 2 never trigger the divergence rule, whatever the batch size (research R15)", () => {
  // The first 300 batches are where unstable training shows; normal training must stay clear of
  // the rule there for every batch size, including one digit per batch. (With 128 hidden
  // neurons, η = 2 can already make whole batches confidently wrong; R15 counts that as
  // unstable.)
  for (const learningRate of [0.001, 0.5, 2]) {
    for (const batchSize of [1, 32, 256]) {
      const session = createSession({ learningRate, batchSize }, dataset);
      runToEnd(session, 300);
      assert.equal(session.divergence, null, `η = ${learningRate}, batch size ${batchSize}`);
    }
  }
});

test("the largest learning rate, 10, diverges with the default settings (spec US4 scenario 3, research R15)", () => {
  const session = createSession({ learningRate: 10 }, dataset);
  const results = runToEnd(session, 400);
  assert.equal(session.state, "diverged");
  assert.equal(results.at(-1).state, "diverged");
  assert.ok(
    ["non-finite-loss", "loss-too-high", "loss-rising"].includes(session.divergence.reason),
  );
  assert.equal(session.divergence.step, session.stepsDone);
  assert.match(session.divergence.suggestion, /learning rate/i);
  assert.throws(() => stepSession(session), /diverged/);
});

test("a diverging session stops and records why (research R15)", () => {
  // One digit per batch makes every step jump: this diverges on any data.
  const session = createSession({ learningRate: 10, batchSize: 1, hidden: 8 }, dataset);
  const results = runToEnd(session, 2000);
  assert.equal(session.state, "diverged");
  assert.equal(results.at(-1).state, "diverged");
  assert.equal(session.divergence.step, session.stepsDone);
  assert.equal(session.history.length, session.stepsDone);
  assert.throws(() => stepSession(session), /diverged/);
});

test("the default settings never trigger the divergence rule (research R15)", () => {
  const { session } = runDefaults();
  assert.equal(session.divergence, null);
  assert.equal(session.state, "finished");
});
