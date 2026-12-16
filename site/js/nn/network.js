/**
 * A fully connected neural network with one hidden layer, written out by hand.
 *
 *   input x ──(W1, b1)──▶ hidden layer ──(W2, b2)──▶ output layer
 *     (N)                  z1, a1 = σ(z1)  (H)         z2, p = softmax(z2)  (K)
 *
 * For the digits, N = 784 pixels, H is the number of hidden neurons and K = 10 digits.
 *
 * Storage (all Float64Array, matrices row-major, shapes written rows × columns):
 *   W1: H × N, so W1[j][i] = W1[j·N + i] is the weight from input i to hidden neuron j
 *   b1: H
 *   W2: K × H, so W2[k][j] = W2[k·H + j] is the weight from hidden neuron j to output k
 *   b2: K
 *
 * This module never touches the page, so the same code runs in the page, in the training
 * worker and in Node (tests and the pretraining script). Specification:
 * specs/001-neural-net-tutorial/contracts/nn-core.md
 */

import { createRng } from "./random.js";
import { sigmoid, sigmoidDerivativeFromActivation, softmax } from "./activations.js";
import { crossEntropy } from "./loss.js";

/**
 * @typedef {object} Network
 * @property {number[]} sizes  [N inputs, H hidden neurons, K outputs]
 * @property {Float64Array} W1  hidden weights, shape H × N
 * @property {Float64Array} b1  hidden biases, shape H
 * @property {Float64Array} W2  output weights, shape K × H
 * @property {Float64Array} b2  output biases, shape K
 * @property {"sigmoid"} hiddenActivation
 * @property {"softmax"} outputActivation
 * @property {"cross-entropy"} loss
 * @property {number[]} classLabels  the digit each output stands for, length K
 * @property {"pretrained"|"lab"|"mini"} origin  where the network came from
 *
 * @typedef {object} Gradients  ∂loss/∂parameter for every parameter, same shapes as the parameters
 * @property {Float64Array} dW1
 * @property {Float64Array} db1
 * @property {Float64Array} dW2
 * @property {Float64Array} db2
 */

/** The four parameter arrays of a network, in storage order. */
export const PARAMETER_NAMES = ["W1", "b1", "W2", "b2"];

/** The gradient that belongs to each parameter array. */
export const GRADIENT_NAMES = { W1: "dW1", b1: "db1", W2: "dW2", b2: "db2" };

const ORIGINS = ["pretrained", "lab", "mini"];

/**
 * Returns the expected length of each parameter array for the given sizes.
 * @param {number[]} sizes  [N, H, K]
 * @returns {{W1: number, b1: number, W2: number, b2: number}}
 */
export function parameterLengths([N, H, K]) {
  return { W1: H * N, b1: H, W2: K * H, b2: K };
}

/**
 * Draws Xavier/Glorot-uniform starting weights: U(−limit, +limit) with
 * limit = √(6 / (fan_in + fan_out)).
 *
 * Why: if the starting weights are too large, the sigmoid neurons saturate (outputs stuck near
 * 0 or 1, where their slope is almost 0) and learning stalls. If they are too small, every
 * neuron computes nearly the same thing. This limit keeps the spread of the signals roughly the
 * same from layer to layer.
 *
 * @param {() => number} rng  seeded generator
 * @param {number} count  number of weights to draw
 * @param {number} fanIn  inputs per neuron in this layer
 * @param {number} fanOut  neurons in this layer
 * @returns {Float64Array}  shape (count)
 */
function xavierUniform(rng, count, fanIn, fanOut) {
  const limit = Math.sqrt(6 / (fanIn + fanOut));
  const weights = new Float64Array(count);
  for (let i = 0; i < count; i++) weights[i] = (2 * rng() - 1) * limit;
  return weights;
}

/**
 * Creates a network with Xavier-uniform weights and zero biases.
 *
 * The weights are drawn from a generator seeded with `seed`: first all of W1 (row by row),
 * then all of W2. The same seed therefore always gives the same network.
 *
 * @param {object} options
 * @param {number[]} options.sizes  [N, H, K]
 * @param {number} options.seed  random seed (uint32)
 * @param {number[]} [options.classLabels]  digit for each output; default [0, 1, …, K − 1]
 * @param {"pretrained"|"lab"|"mini"} [options.origin]  default "lab"
 * @returns {Network}
 */
export function createNetwork({ sizes, seed, classLabels, origin = "lab" }) {
  const [N, H, K] = sizes;
  const rng = createRng(seed);
  const W1 = xavierUniform(rng, H * N, N, H);
  const W2 = xavierUniform(rng, K * H, H, K);
  return networkFromParameters({
    sizes,
    W1,
    b1: new Float64Array(H),
    W2,
    b2: new Float64Array(K),
    classLabels,
    origin,
  });
}

/**
 * Builds a network from stored parameters (the pretrained file, a worker snapshot or a copy).
 * Every array is copied into a new Float64Array, so the network never shares memory with the
 * caller.
 *
 * @param {object} parameters
 * @param {number[]} parameters.sizes  [N, H, K]
 * @param {ArrayLike<number>} parameters.W1  shape H × N
 * @param {ArrayLike<number>} parameters.b1  shape H
 * @param {ArrayLike<number>} parameters.W2  shape K × H
 * @param {ArrayLike<number>} parameters.b2  shape K
 * @param {number[]} [parameters.classLabels]  default [0, 1, …, K − 1]
 * @param {"pretrained"|"lab"|"mini"} parameters.origin
 * @returns {Network}
 * @throws {RangeError} if a size or array length does not fit
 */
export function networkFromParameters({ sizes, W1, b1, W2, b2, classLabels, origin }) {
  if (
    !Array.isArray(sizes) ||
    sizes.length !== 3 ||
    !sizes.every((n) => Number.isInteger(n) && n > 0)
  ) {
    throw new RangeError(`sizes must be three positive integers [N, H, K], got ${sizes}`);
  }
  const [, , K] = sizes;
  const expected = parameterLengths(sizes);
  const given = { W1, b1, W2, b2 };
  for (const name of PARAMETER_NAMES) {
    if (!given[name] || given[name].length !== expected[name]) {
      throw new RangeError(
        `${name} must hold ${expected[name]} values for sizes [${sizes}], got ${given[name]?.length}`,
      );
    }
  }
  const labels = classLabels ? Array.from(classLabels) : Array.from({ length: K }, (_, k) => k);
  if (labels.length !== K) {
    throw new RangeError(`classLabels must have ${K} entries, got ${labels.length}`);
  }
  if (!ORIGINS.includes(origin)) {
    throw new RangeError(`origin must be one of ${ORIGINS.join(", ")}, got ${origin}`);
  }
  return {
    sizes: [...sizes],
    W1: Float64Array.from(W1),
    b1: Float64Array.from(b1),
    W2: Float64Array.from(W2),
    b2: Float64Array.from(b2),
    hiddenActivation: "sigmoid",
    outputActivation: "softmax",
    loss: "cross-entropy",
    classLabels: labels,
    origin,
  };
}

/**
 * Returns a deep copy of a network: changing the copy never changes the original.
 * @param {Network} net
 * @returns {Network}
 */
export function cloneNetwork(net) {
  return networkFromParameters(net);
}

/**
 * The forward pass: runs one input through the network and returns every intermediate value.
 *
 *   z1 = W1·x + b1      (H)   weighted sum of each hidden neuron
 *   a1 = σ(z1)          (H)   hidden activations
 *   z2 = W2·a1 + b2     (K)   score of each output
 *   p  = softmax(z2)    (K)   probability of each class
 *
 * @param {Network} net
 * @param {ArrayLike<number>} x  input, shape (N), values 0–1
 * @returns {{z1: Float64Array, a1: Float64Array, z2: Float64Array, p: Float64Array}}
 */
export function forward(net, x) {
  const [N, H, K] = net.sizes;

  const z1 = new Float64Array(H);
  const a1 = new Float64Array(H);
  for (let j = 0; j < H; j++) {
    let weightedSum = net.b1[j];
    const rowStart = j * N;
    for (let i = 0; i < N; i++) weightedSum += net.W1[rowStart + i] * x[i];
    z1[j] = weightedSum;
    a1[j] = sigmoid(weightedSum);
  }

  const z2 = new Float64Array(K);
  for (let k = 0; k < K; k++) {
    let weightedSum = net.b2[k];
    const rowStart = k * H;
    for (let j = 0; j < H; j++) weightedSum += net.W2[rowStart + j] * a1[j];
    z2[k] = weightedSum;
  }

  return { z1, a1, z2, p: softmax(z2) };
}

/**
 * Computes how much each neuron is "to blame" for the error: the error signals δ.
 *
 *   delta2 = p − y                              (K)  y is the one-hot correct answer
 *   delta1 = (W2ᵀ·delta2) ⊙ a1 ⊙ (1 − a1)       (H)  ⊙ multiplies element by element
 *
 * delta2 = ∂L/∂z2: for softmax with cross-entropy, the chain rule collapses to "prediction
 * minus target". delta1 = ∂L/∂z1: each hidden neuron collects the blame of every output it feeds,
 * weighted by the connecting weight, then scales it by the slope of its sigmoid.
 *
 * @param {Network} net
 * @param {number} targetIndex  correct class
 * @param {{a1: Float64Array, p: Float64Array}} forwardResult  from forward(net, x)
 * @returns {{delta2: Float64Array, delta1: Float64Array}}
 */
function errorSignals(net, targetIndex, { a1, p }) {
  const [, H, K] = net.sizes;

  const delta2 = new Float64Array(K);
  for (let k = 0; k < K; k++) delta2[k] = p[k] - (k === targetIndex ? 1 : 0);

  const delta1 = new Float64Array(H);
  for (let j = 0; j < H; j++) {
    let blameFromOutputs = 0;
    for (let k = 0; k < K; k++) blameFromOutputs += net.W2[k * H + j] * delta2[k];
    delta1[j] = blameFromOutputs * sigmoidDerivativeFromActivation(a1[j]);
  }
  return { delta2, delta1 };
}

/**
 * The backward pass (backpropagation) for one example: the gradient of the loss with respect
 * to every weight and bias. Nothing is changed.
 *
 *   dW2 = delta2 · a1ᵀ   (K × H)   dW2[k][j] = delta2[k]·a1[j]
 *   db2 = delta2         (K)
 *   dW1 = delta1 · xᵀ    (H × N)   dW1[j][i] = delta1[j]·x[i]
 *   db1 = delta1         (H)
 *
 * A weight's gradient is "blame of the neuron it feeds" times "the value that flowed through
 * it": a weight that carried a large value into a neuron that was much to blame needs to change
 * the most.
 *
 * @param {Network} net
 * @param {ArrayLike<number>} x  input, shape (N)
 * @param {number} targetIndex  correct class
 * @param {{z1, a1, z2, p}} [forwardResult]  reuse a forward pass already computed for x
 * @returns {{loss: number, delta2: Float64Array, dW2: Float64Array, db2: Float64Array,
 *            delta1: Float64Array, dW1: Float64Array, db1: Float64Array}}
 */
export function backward(net, x, targetIndex, forwardResult = forward(net, x)) {
  const [N, H, K] = net.sizes;
  const { a1, p } = forwardResult;
  const { delta2, delta1 } = errorSignals(net, targetIndex, forwardResult);

  const dW2 = new Float64Array(K * H);
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < H; j++) dW2[k * H + j] = delta2[k] * a1[j];
  }
  const dW1 = new Float64Array(H * N);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < N; i++) dW1[j * N + i] = delta1[j] * x[i];
  }

  return {
    loss: crossEntropy(p, targetIndex),
    delta2,
    dW2,
    db2: Float64Array.from(delta2),
    delta1,
    dW1,
    db1: Float64Array.from(delta1),
  };
}

/**
 * Gradient descent: moves every parameter a small step against its gradient, in place.
 *
 *   θ ← θ − η·g
 *
 * The gradient points in the direction in which the loss grows fastest, so stepping the other
 * way makes the loss smaller. The learning rate η sets the step size.
 *
 * @param {Network} net  changed in place
 * @param {Gradients} grads  same shapes as the parameters
 * @param {number} learningRate  η > 0
 * @returns {void}
 */
export function applyGradients(net, grads, learningRate) {
  for (const name of PARAMETER_NAMES) {
    const parameters = net[name];
    const gradient = grads[GRADIENT_NAMES[name]];
    for (let i = 0; i < parameters.length; i++) {
      parameters[i] = parameters[i] - learningRate * gradient[i];
    }
  }
}

/**
 * Copies the four parameter arrays of a network.
 * @param {Network} net
 * @returns {{W1: Float64Array, b1: Float64Array, W2: Float64Array, b2: Float64Array}}
 */
function copyParameters(net) {
  return {
    W1: Float64Array.from(net.W1),
    b1: Float64Array.from(net.b1),
    W2: Float64Array.from(net.W2),
    b2: Float64Array.from(net.b2),
  };
}

/**
 * The complete record of one learning step on one example: forward pass, loss, backward pass
 * and the updated parameters. The given network is not changed. The inspector and the worked
 * example are built from this record (data-model.md "Learning Step").
 *
 * @param {Network} net
 * @param {ArrayLike<number>} x  input, shape (N)
 * @param {number} targetIndex  correct class
 * @param {number} learningRate  η
 * @returns {object}  { x, target, z1, a1, z2, p, loss, delta2, dW2, db2, delta1, dW1, db1,
 *   learningRate, before, after }, where before/after hold W1, b1, W2, b2 and
 *   after = before − η·gradient for every parameter
 */
export function learningStep(net, x, targetIndex, learningRate) {
  const forwardResult = forward(net, x);
  const gradients = backward(net, x, targetIndex, forwardResult);
  const updated = cloneNetwork(net);
  applyGradients(updated, gradients, learningRate);
  return {
    x: Float64Array.from(x),
    target: targetIndex,
    ...forwardResult,
    ...gradients,
    learningRate,
    before: copyParameters(net),
    after: copyParameters(updated),
  };
}

/**
 * One mini-batch step of stochastic gradient descent, in place.
 *
 * Each example's gradients are computed as in backward() and added up. The sums are divided by
 * the batch size B, so the update uses the *average* gradient:
 *
 *   θ ← θ − η · (1/B) · Σ_b ∇θ L_b
 *
 * Averaging keeps the step size independent of the batch size.
 *
 * @param {Network} net  changed in place
 * @param {Float64Array} images  B inputs one after another, shape B × N, values 0–1
 * @param {ArrayLike<number>} targets  correct class of each input, shape (B)
 * @param {number} learningRate  η
 * @returns {{loss: number}}  the mean loss over the batch, measured before the update
 */
export function trainBatch(net, images, targets, learningRate) {
  const [N, H, K] = net.sizes;
  const batchSize = targets.length;
  if (batchSize === 0 || images.length !== batchSize * N) {
    throw new RangeError(
      `expected ${batchSize} images of ${N} values, got ${images.length} values`,
    );
  }

  const sums = {
    dW1: new Float64Array(H * N),
    db1: new Float64Array(H),
    dW2: new Float64Array(K * H),
    db2: new Float64Array(K),
  };
  let totalLoss = 0;

  for (let b = 0; b < batchSize; b++) {
    const x = images.subarray(b * N, (b + 1) * N);
    const forwardResult = forward(net, x);
    const { delta2, delta1 } = errorSignals(net, targets[b], forwardResult);
    totalLoss += crossEntropy(forwardResult.p, targets[b]);

    const { a1 } = forwardResult;
    for (let k = 0; k < K; k++) {
      sums.db2[k] += delta2[k];
      for (let j = 0; j < H; j++) sums.dW2[k * H + j] += delta2[k] * a1[j];
    }
    for (let j = 0; j < H; j++) {
      sums.db1[j] += delta1[j];
      for (let i = 0; i < N; i++) sums.dW1[j * N + i] += delta1[j] * x[i];
    }
  }

  for (const gradient of Object.values(sums)) {
    for (let i = 0; i < gradient.length; i++) gradient[i] /= batchSize;
  }
  applyGradients(net, sums, learningRate);
  return { loss: totalLoss / batchSize };
}

/**
 * Classifies one input.
 * @param {Network} net
 * @param {ArrayLike<number>} x  input, shape (N)
 * @returns {{classIndex: number, digit: number, p: Float64Array}}  the most likely class, the
 *   digit it stands for (net.classLabels) and the probability of every class
 */
export function predict(net, x) {
  const { p } = forward(net, x);
  let classIndex = 0;
  for (let k = 1; k < p.length; k++) if (p[k] > p[classIndex]) classIndex = k;
  return { classIndex, digit: net.classLabels[classIndex], p };
}

/**
 * The fraction of examples whose predicted class matches the correct class.
 * @param {Network} net
 * @param {Float64Array} images  M inputs one after another, shape M × N, values 0–1
 * @param {ArrayLike<number>} labels  correct class index of each input, shape (M)
 * @returns {number}  accuracy in [0, 1]
 */
export function accuracy(net, images, labels) {
  const N = net.sizes[0];
  let correct = 0;
  for (let m = 0; m < labels.length; m++) {
    const x = images.subarray(m * N, (m + 1) * N);
    if (predict(net, x).classIndex === labels[m]) correct++;
  }
  return labels.length === 0 ? 0 : correct / labels.length;
}
