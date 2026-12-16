/**
 * The loss function: one number that says how wrong the network's answer was.
 */

/**
 * The smallest probability used inside the logarithm. ln(0) would be −Infinity, so a
 * probability that rounds to 0 is treated as 1e-12, which caps the loss at −ln(1e-12) ≈ 27.6.
 */
export const PROBABILITY_FLOOR = 1e-12;

/**
 * Cross-entropy loss for one example whose correct class is `targetIndex`:
 *
 *   L = −ln(p[target])
 *
 * With the correct answer y written as a one-hot vector (1 for the correct class, 0 elsewhere),
 * this is the general formula L = −Σ_k y_k·ln(p_k), in which only the correct class remains.
 * The loss is 0 when the network gives the correct digit probability 1, and grows without bound
 * as that probability approaches 0.
 *
 * @param {Float64Array} p  output probabilities, shape (K)
 * @param {number} targetIndex  index of the correct class, 0 ≤ targetIndex < K
 * @returns {number}  the loss, ≥ 0
 */
export function crossEntropy(p, targetIndex) {
  return -Math.log(Math.max(p[targetIndex], PROBABILITY_FLOOR));
}
