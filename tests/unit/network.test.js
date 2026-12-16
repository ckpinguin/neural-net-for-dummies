// Unit tests for the neural network core in site/js/nn/ (task T012).
//
// Each numbered guarantee from specs/001-neural-net-tutorial/contracts/nn-core.md has its own
// test. All randomness comes from fixed seeds, so every run is identical (Principle IV).

import { test } from "node:test";
import assert from "node:assert/strict";

import { createRng, shuffleInPlace } from "../../site/js/nn/random.js";
import { sigmoid, sigmoidDerivativeFromActivation, softmax } from "../../site/js/nn/activations.js";
import { crossEntropy } from "../../site/js/nn/loss.js";
import {
  createNetwork,
  networkFromParameters,
  cloneNetwork,
  forward,
  backward,
  applyGradients,
  learningStep,
  trainBatch,
  predict,
  accuracy,
} from "../../site/js/nn/network.js";
import { checkGradient } from "../../site/js/nn/gradient-check.js";

/** Tolerance for values that should agree up to floating-point rounding. */
const ROUNDING_TOLERANCE = 1e-12;

/**
 * Tolerance for the exactness guarantees (2 and 3). The contract requires these values to be
 * identical, because they come from repeating the same computation, so the tolerance is zero.
 */
const EXACT = 0;

/** Fails with a readable message unless |actual − expected| ≤ tolerance. */
function assertClose(actual, expected, tolerance, message) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, got ${actual} (tolerance ${tolerance})`,
  );
}

/** Element-wise assertClose for two arrays of the same length. */
function assertArrayClose(actual, expected, tolerance, message) {
  assert.equal(actual.length, expected.length, `${message}: length`);
  for (let i = 0; i < actual.length; i++) {
    assertClose(actual[i], expected[i], tolerance, `${message}[${i}]`);
  }
}

/**
 * Returns a random input vector with values in [0.2, 1]. Keeping inputs away from 0 keeps
 * every gradient large enough for a precise finite-difference estimate. Inputs that are exactly
 * 0 are tested separately.
 */
function randomInput(rng, length) {
  const x = new Float64Array(length);
  for (let i = 0; i < length; i++) x[i] = 0.2 + 0.8 * rng();
  return x;
}

/** Lists every parameter of a network as checkGradient options. */
function allParameters([inputs, hidden, outputs]) {
  const parameters = [];
  for (let row = 0; row < hidden; row++) {
    for (let col = 0; col < inputs; col++) parameters.push({ layer: 1, kind: "W", row, col });
    parameters.push({ layer: 1, kind: "b", row });
  }
  for (let row = 0; row < outputs; row++) {
    for (let col = 0; col < hidden; col++) parameters.push({ layer: 2, kind: "W", row, col });
    parameters.push({ layer: 2, kind: "b", row });
  }
  return parameters;
}

/** A tiny network whose every intermediate value is known by hand (used by guarantee 5). */
function handCheckedNetwork() {
  // z1 = 0 → a1 = σ(0) = 0.5; z2 = W2·a1 + b2 = [2·0.5 − 1, −2·0.5 + 1 + ln 3] = [0, ln 3]
  // → p = softmax([0, ln 3]) = [1/4, 3/4].
  return networkFromParameters({
    sizes: [2, 1, 2],
    W1: [0, 0],
    b1: [0],
    W2: [2, -2],
    b2: [-1, 1 + Math.log(3)],
    classLabels: [0, 1],
    origin: "mini",
  });
}

// --- random.js -------------------------------------------------------------------------------

test("createRng: the same seed gives the same sequence, in [0, 1)", () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const sequenceA = Array.from({ length: 1000 }, () => a());
  const sequenceB = Array.from({ length: 1000 }, () => b());
  const sequenceC = Array.from({ length: 1000 }, () => c());
  assert.deepEqual(sequenceA, sequenceB);
  assert.notDeepEqual(sequenceA, sequenceC);
  for (const value of sequenceA) assert.ok(value >= 0 && value < 1, `out of range: ${value}`);
  const mean = sequenceA.reduce((sum, value) => sum + value, 0) / sequenceA.length;
  assertClose(mean, 0.5, 0.05, "mean of 1000 uniform draws");
});

test("shuffleInPlace: is a seeded permutation", () => {
  const first = Array.from({ length: 50 }, (_, i) => i);
  const second = Array.from({ length: 50 }, (_, i) => i);
  shuffleInPlace(first, createRng(7));
  shuffleInPlace(second, createRng(7));
  assert.deepEqual(first, second);
  assert.notDeepEqual(
    first,
    Array.from({ length: 50 }, (_, i) => i),
  );
  assert.deepEqual(
    [...first].sort((x, y) => x - y),
    Array.from({ length: 50 }, (_, i) => i),
  );
});

// --- activations.js and loss.js ----------------------------------------------------------------

test("sigmoid and its derivative match known values", () => {
  assertClose(sigmoid(0), 0.5, ROUNDING_TOLERANCE, "σ(0)");
  assertClose(sigmoid(Math.log(3)), 0.75, ROUNDING_TOLERANCE, "σ(ln 3)");
  assertClose(sigmoid(-Math.log(3)), 0.25, ROUNDING_TOLERANCE, "σ(−ln 3)");
  assertClose(sigmoid(1000), 1, ROUNDING_TOLERANCE, "σ(1000)");
  assertClose(sigmoid(-1000), 0, ROUNDING_TOLERANCE, "σ(−1000)");
  assertClose(sigmoidDerivativeFromActivation(0.5), 0.25, ROUNDING_TOLERANCE, "σ'(0)");
  assertClose(sigmoidDerivativeFromActivation(0.75), 0.1875, ROUNDING_TOLERANCE, "σ'(ln 3)");
});

test("softmax is numerically stable for large inputs", () => {
  assertArrayClose(softmax(new Float64Array([1000, 1000])), [0.5, 0.5], ROUNDING_TOLERANCE, "p");
  assertArrayClose(
    softmax(new Float64Array([0, Math.log(3)])),
    [0.25, 0.75],
    ROUNDING_TOLERANCE,
    "p",
  );
});

test("crossEntropy is −ln p[target], clamped at 1e-12", () => {
  const p = new Float64Array([0.25, 0.75]);
  assertClose(crossEntropy(p, 1), -Math.log(0.75), ROUNDING_TOLERANCE, "loss");
  assertClose(crossEntropy(new Float64Array([1, 0]), 1), -Math.log(1e-12), 1e-9, "clamped loss");
});

// --- Guarantee 1: gradients are correct ----------------------------------------------------------

test("guarantee 1: analytic gradients match central finite differences (relative error < 1e-6)", () => {
  const configurations = [
    { sizes: [5, 4, 3], seed: 1 },
    { sizes: [5, 4, 3], seed: 2 },
    { sizes: [6, 3, 4], seed: 3 },
  ];
  for (const { sizes, seed } of configurations) {
    const net = createNetwork({ sizes, seed });
    const rng = createRng(seed + 100);
    const x = randomInput(rng, sizes[0]);
    const target = seed % sizes[2];
    const parametersBefore = cloneNetwork(net);
    for (const parameter of allParameters(sizes)) {
      const { analytic, numeric, relativeError } = checkGradient(net, x, target, parameter);
      assert.ok(
        relativeError < 1e-6,
        `sizes ${sizes}, seed ${seed}, ${JSON.stringify(parameter)}: analytic ${analytic}, ` +
          `numeric ${numeric}, relative error ${relativeError}`,
      );
    }
    // checkGradient must restore every parameter it perturbed.
    for (const name of ["W1", "b1", "W2", "b2"]) {
      assertArrayClose(net[name], parametersBefore[name], EXACT, `restored ${name}`);
    }
  }
});

test("guarantee 1: a zero input gives a zero gradient for its weights, with relative error 0", () => {
  const net = createNetwork({ sizes: [3, 2, 2], seed: 5 });
  const x = new Float64Array([0, 0.6, 0.9]);
  for (let row = 0; row < 2; row++) {
    const result = checkGradient(net, x, 1, { layer: 1, kind: "W", row, col: 0 });
    // `===` on purpose: delta1·0 may be −0, which assert.equal (Object.is) would reject.
    assert.ok(result.analytic === 0, `analytic ${result.analytic}`);
    assertClose(result.numeric, 0, ROUNDING_TOLERANCE, "numeric");
    assert.equal(result.relativeError, 0);
  }
});

// --- Guarantee 2: updates are exact ------------------------------------------------------------

test("guarantee 2: learningStep.after equals before − η·grad for every parameter", () => {
  const net = createNetwork({ sizes: [5, 4, 3], seed: 11 });
  const untouched = cloneNetwork(net);
  const x = randomInput(createRng(12), 5);
  const learningRate = 0.37;
  const step = learningStep(net, x, 2, learningRate);

  const gradientOf = { W1: step.dW1, b1: step.db1, W2: step.dW2, b2: step.db2 };
  for (const name of ["W1", "b1", "W2", "b2"]) {
    const expected = step.before[name].map(
      (value, i) => value - learningRate * gradientOf[name][i],
    );
    assertArrayClose(step.after[name], expected, EXACT, `after.${name}`);
    assertArrayClose(step.before[name], untouched[name], EXACT, `before.${name}`);
    // "The given network is not changed."
    assertArrayClose(net[name], untouched[name], EXACT, `net.${name}`);
  }
  assert.equal(step.learningRate, learningRate);
  assert.equal(step.target, 2);
});

test("guarantee 2: applyGradients applies θ ← θ − η·g in place", () => {
  const net = createNetwork({ sizes: [4, 3, 2], seed: 21 });
  const before = cloneNetwork(net);
  const grads = backward(net, randomInput(createRng(22), 4), 0);
  applyGradients(net, grads, 0.5);
  assertArrayClose(
    net.W1,
    before.W1.map((value, i) => value - 0.5 * grads.dW1[i]),
    EXACT,
    "W1",
  );
  assertArrayClose(
    net.b2,
    before.b2.map((value, i) => value - 0.5 * grads.db2[i]),
    EXACT,
    "b2",
  );
});

// --- Guarantee 3: training is reproducible ---------------------------------------------------------

test("guarantee 3: the same seed and data give bit-identical parameters", () => {
  /** Trains a fresh network for a fixed number of random batches and returns it. */
  function run(seed) {
    const net = createNetwork({ sizes: [8, 5, 4], seed });
    const dataRng = createRng(1234);
    for (let step = 0; step < 30; step++) {
      const batchSize = 4;
      const images = new Float64Array(batchSize * 8);
      const targets = new Int32Array(batchSize);
      for (let i = 0; i < images.length; i++) images[i] = dataRng();
      for (let b = 0; b < batchSize; b++) targets[b] = Math.floor(dataRng() * 4);
      trainBatch(net, images, targets, 0.8);
    }
    return net;
  }
  const first = run(99);
  const second = run(99);
  const other = run(100);
  for (const name of ["W1", "b1", "W2", "b2"]) {
    assert.deepStrictEqual(first[name], second[name], `${name} must be bit-identical`);
  }
  assert.notDeepStrictEqual(first.W1, other.W1);
});

test("createNetwork: Xavier-uniform weights within ±√(6/(fan_in+fan_out)) and zero biases", () => {
  const net = createNetwork({ sizes: [784, 32, 10], seed: 42 });
  const limit1 = Math.sqrt(6 / (784 + 32));
  const limit2 = Math.sqrt(6 / (32 + 10));
  assert.equal(net.W1.length, 32 * 784);
  assert.equal(net.W2.length, 10 * 32);
  assert.ok(net.W1.every((w) => Math.abs(w) <= limit1));
  assert.ok(net.W2.every((w) => Math.abs(w) <= limit2));
  assert.ok(net.b1.every((b) => b === 0) && net.b2.every((b) => b === 0));
  // The weights fill the whole range: their spread is close to that of U(−limit, limit).
  const variance = net.W1.reduce((sum, w) => sum + w * w, 0) / net.W1.length;
  assertClose(variance, (limit1 * limit1) / 3, 0.05 * ((limit1 * limit1) / 3), "variance of W1");
  assert.deepEqual(net.classLabels, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(net.hiddenActivation, "sigmoid");
  assert.equal(net.outputActivation, "softmax");
  assert.equal(net.loss, "cross-entropy");
});

// --- Guarantee 4: probabilities are valid ---------------------------------------------------------

test("guarantee 4: p sums to 1 ± 1e-12 and every probability lies in (0, 1)", () => {
  const rng = createRng(31);
  for (let trial = 0; trial < 50; trial++) {
    const net = createNetwork({ sizes: [10, 6, 5], seed: trial });
    const { p } = forward(net, randomInput(rng, 10));
    const sum = p.reduce((total, value) => total + value, 0);
    assertClose(sum, 1, 1e-12, `sum of p (trial ${trial})`);
    for (const value of p) assert.ok(value > 0 && value < 1, `p out of (0, 1): ${value}`);
  }
});

// --- Guarantee 5: loss and gradients behave on known cases ------------------------------------------

test("guarantee 5: every value of a hand-checked example matches", () => {
  const net = handCheckedNetwork();
  const x = new Float64Array([1, 0.5]);
  const { z1, a1, z2, p } = forward(net, x);
  assertArrayClose(z1, [0], ROUNDING_TOLERANCE, "z1");
  assertArrayClose(a1, [0.5], ROUNDING_TOLERANCE, "a1");
  assertArrayClose(z2, [0, Math.log(3)], ROUNDING_TOLERANCE, "z2");
  assertArrayClose(p, [0.25, 0.75], ROUNDING_TOLERANCE, "p");

  const grads = backward(net, x, 1);
  assertClose(grads.loss, -Math.log(0.75), ROUNDING_TOLERANCE, "loss");
  assertArrayClose(grads.delta2, [0.25, -0.25], ROUNDING_TOLERANCE, "delta2 = p − y");
  assertArrayClose(grads.dW2, [0.125, -0.125], ROUNDING_TOLERANCE, "dW2 = delta2 · a1ᵀ");
  assertArrayClose(grads.db2, [0.25, -0.25], ROUNDING_TOLERANCE, "db2 = delta2");
  // delta1 = (W2ᵀ·delta2) ⊙ a1 ⊙ (1 − a1) = (2·0.25 + (−2)·(−0.25)) · 0.25 = 0.25
  assertArrayClose(grads.delta1, [0.25], ROUNDING_TOLERANCE, "delta1");
  assertArrayClose(grads.dW1, [0.25, 0.125], ROUNDING_TOLERANCE, "dW1 = delta1 · xᵀ");
  assertArrayClose(grads.db1, [0.25], ROUNDING_TOLERANCE, "db1 = delta1");
});

test("guarantee 5: loss ≈ 0 when p[target] ≈ 1", () => {
  const net = networkFromParameters({
    sizes: [2, 1, 3],
    W1: [0, 0],
    b1: [0],
    W2: [0, 0, 0],
    b2: [0, 40, 0],
    origin: "mini",
  });
  const grads = backward(net, new Float64Array([0.3, 0.7]), 1);
  assertClose(grads.loss, 0, 1e-12, "loss");
});

test("guarantee 5: with z2 = 0, p = 1/K, loss = ln K and the output gradient is p − y", () => {
  const K = 4;
  const net = networkFromParameters({
    sizes: [3, 2, K],
    W1: [0.1, -0.2, 0.3, 0.4, 0.5, -0.6],
    b1: [0.1, -0.1],
    W2: new Float64Array(K * 2),
    b2: new Float64Array(K),
    origin: "mini",
  });
  const x = new Float64Array([0.2, 0.4, 0.6]);
  const target = 2;
  const { p } = forward(net, x);
  assertArrayClose(p, [0.25, 0.25, 0.25, 0.25], ROUNDING_TOLERANCE, "p");
  const grads = backward(net, x, target);
  assertClose(grads.loss, Math.log(K), ROUNDING_TOLERANCE, "loss");
  assertArrayClose(grads.delta2, [0.25, 0.25, -0.75, 0.25], ROUNDING_TOLERANCE, "delta2");
  // With W2 = 0, no blame reaches the hidden layer.
  assertArrayClose(grads.delta1, [0, 0], ROUNDING_TOLERANCE, "delta1");
});

// --- Guarantee 6: the softmax shortcut is correct --------------------------------------------------

test("guarantee 6: delta2 equals the softmax Jacobian times the cross-entropy gradient", () => {
  const rng = createRng(61);
  for (let trial = 0; trial < 10; trial++) {
    const net = createNetwork({ sizes: [6, 4, 5], seed: 600 + trial });
    const x = randomInput(rng, 6);
    const target = trial % 5;
    const { p } = forward(net, x);
    // ∂L/∂p_m = −y_m / p_m, and the softmax Jacobian is J[k][m] = p_k (δ_km − p_m).
    const lossGradientByP = Array.from(p, (pm, m) => (m === target ? -1 / pm : 0));
    const chainRule = Array.from(p, (pk, k) => {
      let sum = 0;
      for (let m = 0; m < p.length; m++) {
        const jacobian = pk * ((k === m ? 1 : 0) - p[m]);
        sum += jacobian * lossGradientByP[m];
      }
      return sum;
    });
    const { delta2 } = backward(net, x, target);
    assertArrayClose(delta2, chainRule, ROUNDING_TOLERANCE, `delta2 (trial ${trial})`);
  }
});

// --- Guarantee 7: batches average correctly -------------------------------------------------------

test("guarantee 7: a batch of B identical examples gives the same update as one example", () => {
  const x = randomInput(createRng(71), 5);
  const target = 1;
  const learningRate = 0.6;
  const single = learningStep(createNetwork({ sizes: [5, 4, 3], seed: 70 }), x, target, 0.6);

  for (const batchSize of [2, 3, 8]) {
    const net = createNetwork({ sizes: [5, 4, 3], seed: 70 });
    const images = new Float64Array(batchSize * 5);
    const targets = new Int32Array(batchSize).fill(target);
    for (let b = 0; b < batchSize; b++) images.set(x, b * 5);
    const { loss } = trainBatch(net, images, targets, learningRate);
    assertClose(loss, single.loss, ROUNDING_TOLERANCE, `mean loss (B = ${batchSize})`);
    for (const name of ["W1", "b1", "W2", "b2"]) {
      assertArrayClose(
        net[name],
        single.after[name],
        ROUNDING_TOLERANCE,
        `${name} (B = ${batchSize})`,
      );
    }
  }
});

test("trainBatch averages the gradients of different examples and returns the mean loss", () => {
  const net = createNetwork({ sizes: [4, 3, 3], seed: 80 });
  const rng = createRng(81);
  const xA = randomInput(rng, 4);
  const xB = randomInput(rng, 4);
  const gradsA = backward(net, xA, 0);
  const gradsB = backward(net, xB, 2);
  const expected = cloneNetwork(net);
  applyGradients(
    expected,
    {
      dW1: gradsA.dW1.map((g, i) => (g + gradsB.dW1[i]) / 2),
      db1: gradsA.db1.map((g, i) => (g + gradsB.db1[i]) / 2),
      dW2: gradsA.dW2.map((g, i) => (g + gradsB.dW2[i]) / 2),
      db2: gradsA.db2.map((g, i) => (g + gradsB.db2[i]) / 2),
    },
    0.9,
  );
  const images = new Float64Array(8);
  images.set(xA, 0);
  images.set(xB, 4);
  const { loss } = trainBatch(net, images, new Int32Array([0, 2]), 0.9);
  assertClose(loss, (gradsA.loss + gradsB.loss) / 2, ROUNDING_TOLERANCE, "mean loss");
  for (const name of ["W1", "b1", "W2", "b2"]) {
    assertArrayClose(net[name], expected[name], ROUNDING_TOLERANCE, name);
  }
});

// --- Other network functions -----------------------------------------------------------------------

test("networkFromParameters validates sizes and copies the arrays", () => {
  const W1 = new Float32Array([0.5, -0.25]);
  const net = networkFromParameters({
    sizes: [2, 1, 2],
    W1,
    b1: [0],
    W2: [1, -1],
    b2: [0, 0],
    classLabels: [3, 8],
    origin: "pretrained",
  });
  assert.ok(net.W1 instanceof Float64Array);
  W1[0] = 99;
  assert.equal(net.W1[0], 0.5, "the network must not share the caller's array");
  assert.deepEqual(net.classLabels, [3, 8]);
  assert.equal(net.origin, "pretrained");
  assert.throws(
    () => networkFromParameters({ sizes: [2, 1, 2], W1: [1], b1: [0], W2: [1, 1], b2: [0, 0] }),
    RangeError,
  );
});

test("cloneNetwork returns an independent deep copy", () => {
  const net = createNetwork({ sizes: [3, 2, 2], seed: 90 });
  const copy = cloneNetwork(net);
  copy.W1[0] += 1;
  copy.b2[1] += 1;
  assert.notEqual(copy.W1[0], net.W1[0]);
  assert.notEqual(copy.b2[1], net.b2[1]);
  assert.deepEqual(copy.sizes, net.sizes);
  assert.equal(copy.origin, net.origin);
});

test("predict returns the most likely class, its digit and all probabilities", () => {
  const net = handCheckedNetwork();
  const result = predict(net, new Float64Array([1, 0.5]));
  assert.equal(result.classIndex, 1);
  assert.equal(result.digit, 1);
  assertArrayClose(result.p, [0.25, 0.75], ROUNDING_TOLERANCE, "p");

  const relabelled = networkFromParameters({ ...cloneNetwork(net), classLabels: [0, 7] });
  assert.equal(predict(relabelled, new Float64Array([1, 0.5])).digit, 7);
});

test("accuracy is the fraction of correctly classified examples", () => {
  const net = handCheckedNetwork(); // always predicts class 1
  const images = new Float64Array([1, 0.5, 0.2, 0.1, 0.9, 0.9, 0, 0]);
  assertClose(accuracy(net, images, [1, 1, 0, 1]), 0.75, ROUNDING_TOLERANCE, "accuracy");
  assertClose(accuracy(net, images, new Uint8Array([0, 0, 0, 0])), 0, ROUNDING_TOLERANCE, "0");
});
