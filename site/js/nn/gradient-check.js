/**
 * Numerical gradient checking: an independent way to verify backpropagation.
 *
 * Backpropagation computes every gradient with the chain rule (the "analytic" gradient). A
 * gradient can also be estimated without any calculus: nudge one parameter up and down by a
 * tiny ε, and see how much the loss changes. If both agree, the backpropagation code is right.
 * The unit tests and the advanced view's live demo both use this check (Principle IV, FR-011).
 */

import { backward, forward, parameterLengths } from "./network.js";
import { crossEntropy } from "./loss.js";

/**
 * Estimates ∂loss/∂θ for one parameter θ with central differences and compares the estimate
 * with the analytic gradient from backward():
 *
 *   numeric = (L(θ + ε) − L(θ − ε)) / 2ε
 *   relativeError = |analytic − numeric| / max(|analytic|, |numeric|)   (0 if both are 0)
 *
 * The parameter is changed temporarily and restored afterwards, so the network is the same
 * when the function returns.
 *
 * @param {import("./network.js").Network} net
 * @param {ArrayLike<number>} x  input, shape (N)
 * @param {number} targetIndex  correct class
 * @param {object} which  the parameter to check
 * @param {1|2} which.layer  1 = hidden layer (W1, b1), 2 = output layer (W2, b2)
 * @param {"W"|"b"} which.kind  weight or bias
 * @param {number} which.row  neuron index in that layer
 * @param {number} [which.col]  for weights: index of the input (layer 1) or hidden neuron (layer 2)
 * @param {number} [which.epsilon]  size of the nudge, default 1e-5
 * @returns {{analytic: number, numeric: number, relativeError: number, lossPlus: number,
 *   lossMinus: number, epsilon: number}}  lossPlus and lossMinus are L(θ + ε) and L(θ − ε)
 */
export function checkGradient(net, x, targetIndex, { layer, kind, row, col = 0, epsilon = 1e-5 }) {
  const name = `${kind}${layer}`; // "W1", "b1", "W2" or "b2"
  const lengths = parameterLengths(net.sizes);
  if (!(name in lengths)) throw new RangeError(`unknown parameter ${name}`);

  const columns = name === "W1" ? net.sizes[0] : name === "W2" ? net.sizes[1] : 1;
  const index = kind === "W" ? row * columns + col : row;
  if (!Number.isInteger(index) || index < 0 || index >= lengths[name] || col >= columns) {
    throw new RangeError(`${name}[${row}][${col}] does not exist`);
  }

  const analytic = backward(net, x, targetIndex)[`d${name}`][index];

  const parameters = net[name];
  const original = parameters[index];
  let lossPlus;
  let lossMinus;
  try {
    parameters[index] = original + epsilon;
    lossPlus = crossEntropy(forward(net, x).p, targetIndex);
    parameters[index] = original - epsilon;
    lossMinus = crossEntropy(forward(net, x).p, targetIndex);
  } finally {
    parameters[index] = original;
  }

  const numeric = (lossPlus - lossMinus) / (2 * epsilon);
  const larger = Math.max(Math.abs(analytic), Math.abs(numeric));
  const relativeError = larger === 0 ? 0 : Math.abs(analytic - numeric) / larger;
  return { analytic, numeric, relativeError, lossPlus, lossMinus, epsilon };
}
