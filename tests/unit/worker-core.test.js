// Unit tests for the training worker's command handler (task T074; spec US4, FR-018, FR-021,
// FR-022, FR-023).
//
// Contract: specs/001-neural-net-tutorial/contracts/worker-messages.md
// Rules: specs/001-neural-net-tutorial/data-model.md "Training Session"
//
// The handler is driven with a fake clock and fake timers, so every test is fast and exact.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { decodeDataset } from "../../site/js/data/decode.js";
import { createWorkerCore, SPEED_DELAYS } from "../../site/js/training/worker-core.js";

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

/** Small settings: 40 batches of 256 digits, a few seconds of work at most. */
const SMALL = { hidden: 8, batchSize: 256, epochs: 1, seed: 3 };
const SMALL_STEPS = Math.ceil(dataset.trainLabels.length / 256);
/** Settings that make training diverge on any data: the largest rate, one digit per batch. */
const DIVERGING = { learningRate: 10, hidden: 8, batchSize: 1, epochs: 1, seed: 3 };

/** A clock and timers that only move when the test says so. */
function fakeClock() {
  let time = 0;
  let nextId = 1;
  const timers = new Map();
  return {
    now: () => time,
    setTimer(callback, delay) {
      const id = nextId++;
      timers.set(id, { at: time + Math.max(0, delay), callback });
      return id;
    },
    clearTimer(id) {
      timers.delete(id);
    },
    get pending() {
      return timers.size;
    },
    /** The delay of the only pending timer. */
    get nextDelay() {
      assert.equal(timers.size, 1);
      return [...timers.values()][0].at - time;
    },
    /** Runs the timer that is due first. Returns false if there is none. */
    runNext() {
      let first = null;
      for (const [id, timer] of timers)
        if (!first || timer.at < first.timer.at) first = { id, timer };
      if (!first) return false;
      timers.delete(first.id);
      time = Math.max(time, first.timer.at);
      first.timer.callback();
      return true;
    },
    /** Runs timers until there are none left. */
    runAll() {
      let count = 0;
      while (this.runNext()) assert.ok(++count < 1e6, "the timers never stop");
    },
  };
}

/** A worker core with a fake clock. `events` collects what it posts, with the time. */
function startCore({ init = true } = {}) {
  const clock = fakeClock();
  const events = [];
  const transfers = [];
  const core = createWorkerCore(
    (message, transfer = []) => {
      events.push({ ...message, postedAt: clock.now() });
      transfers.push(transfer);
    },
    { now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer },
  );
  const harness = {
    clock,
    events,
    transfers,
    send: (message) => core.handle(message),
    /** Removes and returns the events posted so far (and forgets their transfer lists). */
    take: () => {
      transfers.splice(0);
      return events.splice(0).map(({ postedAt: _postedAt, ...event }) => event);
    },
  };
  if (init) {
    harness.send(initCommand());
    assert.deepEqual(harness.take(), [{ type: "ready" }]);
  }
  return harness;
}

/** The init command with copies of the dataset's buffers, as the page sends it. */
const initCommand = () => ({
  type: "init",
  dataset: {
    trainImages: dataset.trainImages.slice().buffer,
    trainLabels: dataset.trainLabels.slice().buffer,
    testImages: dataset.testImages.slice().buffer,
    testLabels: dataset.testLabels.slice().buffer,
  },
});

const ofType = (events, type) => events.filter((event) => event.type === type);
const states = (events) => ofType(events, "state").map((event) => event.state);
const errorCodes = (events) => ofType(events, "error").map((event) => event.code);
/** Every history entry in the snapshots, in order. */
const reportedHistory = (events) =>
  ofType(events, "snapshot").flatMap((snapshot) => snapshot.history);

/** Runs a configured core to the end and returns its events. */
function trainToEnd(settings, speed) {
  const harness = startCore();
  harness.send({ type: "configure", settings });
  if (speed) harness.send({ type: "setSpeed", speed });
  harness.send({ type: "start" });
  harness.clock.runAll();
  return harness;
}

test("init comes first and only once, and is answered with ready", () => {
  const harness = startCore({ init: false });
  harness.send({ type: "configure", settings: SMALL });
  harness.send({ type: "start" });
  harness.send({ type: "step" });
  assert.deepEqual(errorCodes(harness.take()), ["invalid-state", "invalid-state", "invalid-state"]);
  harness.send(initCommand());
  assert.deepEqual(harness.take(), [{ type: "ready" }]);
  harness.send(initCommand());
  assert.deepEqual(errorCodes(harness.take()), ["invalid-state"]);
  harness.send({ type: "dance" });
  assert.deepEqual(errorCodes(harness.take()), ["internal"]);
});

test("the session follows the state machine in data-model.md", () => {
  const harness = startCore();
  harness.send({ type: "configure", settings: SMALL });
  assert.deepEqual(harness.take(), [{ type: "state", state: "idle" }]);
  harness.send({ type: "pause" });
  assert.deepEqual(
    errorCodes(harness.take()),
    ["invalid-state"],
    "pause is only allowed while running",
  );

  harness.send({ type: "start" });
  assert.deepEqual(harness.take(), [{ type: "state", state: "running" }]);
  for (let i = 0; i < 3; i++) harness.clock.runNext();
  harness.send({ type: "start" });
  harness.send({ type: "step" });
  assert.deepEqual(errorCodes(harness.take()), ["invalid-state", "invalid-state"]);

  harness.send({ type: "pause" });
  let events = harness.take();
  assert.deepEqual(states(events), ["paused"]);
  assert.equal(harness.clock.pending, 0, "nothing runs while paused");
  assert.deepEqual(
    reportedHistory(events)
      .map((entry) => entry.step)
      .at(-1),
    3,
    "pausing reports the steps that were not reported yet",
  );

  harness.send({ type: "start" });
  harness.clock.runAll();
  events = harness.take();
  assert.deepEqual(states(events), ["running", "finished"]);
  assert.equal(ofType(events, "snapshot").at(-1).step, SMALL_STEPS);
  assert.equal(harness.clock.pending, 0);

  for (const type of ["start", "step", "pause", "configure"])
    harness.send({ type, settings: SMALL });
  assert.deepEqual(errorCodes(harness.take()), [
    "invalid-state",
    "invalid-state",
    "invalid-state",
    "invalid-state",
  ]);

  harness.send({ type: "reset" });
  assert.deepEqual(harness.take(), [{ type: "state", state: "idle" }]);
  harness.send({ type: "step" });
  events = harness.take();
  assert.deepEqual(states(events), ["paused"], "step from idle starts a session and pauses it");
  assert.equal(ofType(events, "snapshot")[0].step, 1);
});

test("configure is only accepted while idle and rejects invalid settings", () => {
  const harness = startCore();
  harness.send({ type: "configure", settings: { ...SMALL, hidden: 33 } });
  let events = harness.take();
  assert.deepEqual(errorCodes(events), ["invalid-settings"]);
  assert.match(ofType(events, "error")[0].message, /hidden/i);
  assert.deepEqual(states(events), [], "the state does not change");

  harness.send({ type: "step" });
  harness.take();
  harness.send({ type: "configure", settings: SMALL });
  assert.deepEqual(errorCodes(harness.take()), ["invalid-state"]);
  harness.send({ type: "reset" });
  harness.send({ type: "configure", settings: SMALL });
  assert.deepEqual(harness.take(), [
    { type: "state", state: "idle" },
    { type: "state", state: "idle" },
  ]);
});

test("step runs exactly one batch and sends exactly one snapshot", () => {
  const harness = startCore();
  harness.send({ type: "configure", settings: SMALL });
  harness.take();
  for (const step of [1, 2, 3]) {
    harness.send({ type: "step" });
    const events = harness.take();
    const snapshots = ofType(events, "snapshot");
    assert.equal(snapshots.length, 1, `snapshots after step ${step}`);
    const [snapshot] = snapshots;
    assert.equal(snapshot.step, step);
    assert.equal(snapshot.epoch, 1);
    assert.equal(snapshot.batchInEpoch, step);
    assert.equal(snapshot.totalSteps, SMALL_STEPS);
    assert.deepEqual(
      snapshot.history.map((entry) => entry.step),
      [step],
    );
    assert.equal(snapshot.trainLoss, snapshot.history[0].trainLoss);
    // A step always brings the weight images and the sample predictions.
    assert.ok(snapshot.hiddenWeightImages instanceof Float64Array);
    assert.equal(snapshot.hiddenWeightImages.length, SMALL.hidden * 784);
    assert.equal(snapshot.samplePredictions.length, 16);
    assert.equal(harness.clock.pending, 0, "no further batch is scheduled");
    assert.deepEqual(states(events), step === 1 ? ["paused"] : []);
  }
});

test("snapshots are throttled while running, and together they report every step", () => {
  const { events, transfers } = trainToEnd(SMALL);
  const snapshots = ofType(events, "snapshot");
  // Normal speed waits 20 ms between batches, so about every fifth batch is reported.
  assert.ok(snapshots.length <= Math.ceil(SMALL_STEPS / 4), `${snapshots.length} snapshots`);
  for (let i = 1; i < snapshots.length - 1; i++) {
    assert.ok(
      snapshots[i].postedAt - snapshots[i - 1].postedAt >= 100,
      "at most about 10 per second",
    );
  }
  assert.deepEqual(
    reportedHistory(events).map((entry) => entry.step),
    Array.from({ length: SMALL_STEPS }, (_, n) => n + 1),
  );
  const withImages = snapshots.filter((snapshot) => snapshot.hiddenWeightImages);
  for (let i = 1; i < withImages.length - 1; i++) {
    assert.ok(
      withImages[i].postedAt - withImages[i - 1].postedAt >= 200,
      "images at most every 200 ms",
    );
  }
  assert.ok(snapshots.at(-1).hiddenWeightImages, "the last snapshot has the final weights");
  assert.ok(
    snapshots.every(
      (snapshot) => Boolean(snapshot.hiddenWeightImages) === Boolean(snapshot.samplePredictions),
    ),
  );
  // The weight images travel as transferred buffers.
  const imageEvents = events
    .map((event, n) => [event, transfers[n]])
    .filter(([event]) => event.hiddenWeightImages);
  for (const [event, transfer] of imageEvents)
    assert.ok(transfer.includes(event.hiddenWeightImages.buffer));

  // The 16 sample predictions are fixed test digits that cover every digit.
  const samples = snapshots.at(-1).samplePredictions;
  assert.equal(new Set(samples.map((sample) => sample.testIndex)).size, 16);
  assert.deepEqual(
    [...new Set(samples.map((sample) => dataset.testLabels[sample.testIndex]))].sort(),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
  for (const sample of samples) {
    assert.ok(
      Number.isInteger(sample.predictedDigit) &&
        sample.predictedDigit >= 0 &&
        sample.predictedDigit <= 9,
    );
    assert.equal(sample.correct, sample.predictedDigit === dataset.testLabels[sample.testIndex]);
  }
  for (const snapshot of withImages) {
    assert.deepEqual(
      snapshot.samplePredictions.map((sample) => sample.testIndex),
      samples.map((sample) => sample.testIndex),
    );
  }

  // Test accuracy arrives every 50 steps and at the end of each epoch.
  const tested = reportedHistory(events).filter((entry) => entry.testAccuracy !== undefined);
  assert.deepEqual(
    tested.map((entry) => entry.step),
    [SMALL_STEPS],
  );
});

/** Asserts that every number in a value is finite. */
function assertAllFinite(value, path) {
  if (typeof value === "number") {
    assert.ok(Number.isFinite(value), `${path} is ${value}`);
  } else if (ArrayBuffer.isView(value)) {
    let finite = true;
    for (const number of value) finite &&= Number.isFinite(number);
    assert.ok(finite, `${path} has a value that is not finite`);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) assertAllFinite(item, `${path}.${key}`);
  }
}

test("no snapshot contains a value that is not finite, even when training diverges", () => {
  for (const settings of [SMALL, DIVERGING]) {
    const { events } = trainToEnd(settings, "fast");
    const snapshots = ofType(events, "snapshot");
    assert.ok(snapshots.length > 0);
    snapshots.forEach((snapshot, n) => assertAllFinite(snapshot, `snapshot ${n}`));
  }
});

test("setSpeed changes only the delay between batches, never the results (FR-022)", () => {
  const harness = startCore();
  harness.send({ type: "configure", settings: SMALL });
  harness.send({ type: "setSpeed", speed: "slow" });
  harness.send({ type: "start" });
  assert.equal(harness.clock.nextDelay, SPEED_DELAYS.slow);
  harness.clock.runNext();
  harness.send({ type: "setSpeed", speed: "normal" });
  harness.clock.runNext();
  assert.equal(harness.clock.nextDelay, SPEED_DELAYS.normal);
  harness.send({ type: "setSpeed", speed: "fast" });
  harness.clock.runAll();
  harness.send({ type: "exportNetwork" });
  harness.send({ type: "setSpeed", speed: "warp" });
  const mixed = harness.take();
  assert.deepEqual(errorCodes(mixed), ["invalid-settings"]);
  assert.ok(SPEED_DELAYS.slow > SPEED_DELAYS.normal && SPEED_DELAYS.normal > SPEED_DELAYS.fast);

  for (const speed of ["slow", "fast"]) {
    const other = trainToEnd(SMALL, speed);
    other.send({ type: "exportNetwork" });
    const events = other.take();
    assert.deepEqual(reportedHistory(events), reportedHistory(mixed), `history at speed ${speed}`);
    const [a, b] = [ofType(events, "network")[0], ofType(mixed, "network")[0]];
    for (const name of ["W1", "b1", "W2", "b2"])
      assert.deepStrictEqual(a[name], b[name], `${name} at speed ${speed}`);
  }

  // Reset and run again with the same settings: the same results once more.
  harness.send({ type: "reset" });
  harness.send({ type: "start" });
  harness.clock.runAll();
  assert.deepEqual(reportedHistory(harness.take()), reportedHistory(mixed));
});

test("exportNetwork only works when the session has finished", () => {
  const harness = startCore();
  harness.send({ type: "configure", settings: SMALL });
  harness.send({ type: "exportNetwork" });
  harness.send({ type: "start" });
  harness.clock.runNext();
  harness.send({ type: "exportNetwork" });
  harness.send({ type: "pause" });
  harness.send({ type: "exportNetwork" });
  assert.deepEqual(errorCodes(harness.take()), ["invalid-state", "invalid-state", "invalid-state"]);

  harness.send({ type: "start" });
  harness.clock.runAll();
  harness.take();
  harness.send({ type: "exportNetwork" });
  const transfer = harness.transfers.at(-1);
  const [network] = harness.take();
  assert.equal(network.type, "network");
  assert.deepEqual(network.sizes, [784, SMALL.hidden, 10]);
  assert.deepEqual(network.classLabels, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const lengths = { W1: SMALL.hidden * 784, b1: SMALL.hidden, W2: 10 * SMALL.hidden, b2: 10 };
  for (const [name, length] of Object.entries(lengths)) {
    assert.ok(network[name] instanceof Float64Array, name);
    assert.equal(network[name].length, length, name);
    assert.ok(transfer.includes(network[name].buffer), `${name} is transferred`);
  }
  // The worker keeps its own copy: a second export gives the same values.
  harness.send({ type: "exportNetwork" });
  assert.deepStrictEqual(harness.take()[0].W2, network.W2);
});

test("divergence sends a diverged event followed by state diverged", () => {
  const harness = trainToEnd(DIVERGING);
  const events = harness.take();
  const index = events.findIndex((event) => event.type === "diverged");
  assert.ok(index >= 0, "training diverged");
  const diverged = events[index];
  assert.ok(["non-finite-loss", "loss-too-high", "loss-rising"].includes(diverged.reason));
  assert.match(diverged.suggestion, /learning rate/i);
  assert.ok(Number.isInteger(diverged.step) && diverged.step > 0);
  assert.deepEqual(events[index + 1], { type: "state", state: "diverged" });
  assert.equal(events.length, index + 2, "nothing follows");
  assert.equal(harness.clock.pending, 0);

  for (const type of ["start", "step", "exportNetwork", "configure"])
    harness.send({ type, settings: SMALL });
  assert.deepEqual(errorCodes(harness.take()), [
    "invalid-state",
    "invalid-state",
    "invalid-state",
    "invalid-state",
  ]);
  harness.send({ type: "reset" });
  assert.deepEqual(harness.take(), [{ type: "state", state: "idle" }]);
});
