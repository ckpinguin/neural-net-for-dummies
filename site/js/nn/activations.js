/**
 * Activation functions: how a neuron turns its weighted sum `z` into its output `a`.
 *
 * The tutorial's network uses the sigmoid in the hidden layer and the softmax in the output
 * layer (research R3).
 */

/**
 * The logistic sigmoid, σ(z) = 1 / (1 + e^(−z)).
 *
 * It squashes any number into the range (0, 1): large negative sums give almost 0 ("the neuron
 * is off"), large positive sums give almost 1 ("the neuron fires"), and σ(0) = 0.5.
 *
 * @param {number} z  the neuron's weighted sum
 * @returns {number}  the activation, in (0, 1) (exactly 0 or 1 only for |z| > ~37)
 */
export function sigmoid(z) {
  return 1 / (1 + Math.exp(-z));
}

/**
 * The derivative of the sigmoid, written in terms of its output: σ'(z) = σ(z)·(1 − σ(z)) = a·(1 − a).
 *
 * Backpropagation already knows `a` from the forward pass, so this form needs no extra
 * exponential. The derivative is largest (0.25) at a = 0.5 and close to 0 when the neuron is
 * fully off or fully on.
 *
 * @param {number} a  a sigmoid output σ(z)
 * @returns {number}  dσ/dz at that point
 */
export function sigmoidDerivativeFromActivation(a) {
  return a * (1 - a);
}

/**
 * The softmax function: turns K scores into K probabilities that add up to 1.
 *
 *   p_k = e^(z_k) / Σ_m e^(z_m)
 *
 * The largest score is subtracted from every score first. This does not change the result
 * (the factor e^(−max) cancels between numerator and denominator), but it keeps e^(z) from
 * overflowing to Infinity when a score is large.
 *
 * @param {Float64Array} z  scores, shape (K)
 * @returns {Float64Array}  probabilities, shape (K), each in [0, 1], summing to 1
 */
export function softmax(z) {
  let largest = -Infinity;
  for (const score of z) if (score > largest) largest = score;

  const p = new Float64Array(z.length);
  let total = 0;
  for (let k = 0; k < z.length; k++) {
    p[k] = Math.exp(z[k] - largest);
    total += p[k];
  }
  for (let k = 0; k < z.length; k++) p[k] /= total;
  return p;
}
