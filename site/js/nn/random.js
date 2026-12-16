/**
 * Seeded random numbers (research R9).
 *
 * Training uses randomness in three places: the starting weights, the order of the training
 * examples and the shifts used for data augmentation. `Math.random` cannot be seeded, so every
 * run would differ. This module provides a tiny generator that always produces the same
 * sequence for the same seed, which makes training reproducible (FR-022).
 */

/**
 * Creates a seeded pseudo-random number generator (the "mulberry32" algorithm).
 *
 * It keeps one 32-bit number as its state. Each call adds a fixed odd constant to the state and
 * scrambles the result with multiplications, shifts and XORs. Its output is uniform enough for
 * initialising weights and shuffling, and the same seed always gives the same sequence.
 *
 * @param {number} seed  any integer; only its lowest 32 bits are used
 * @returns {() => number}  a function returning the next number in [0, 1)
 */
export function createRng(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296; // divide by 2^32 → [0, 1)
  };
}

/**
 * Shuffles an array in place with the Fisher–Yates algorithm: walking backwards, each element
 * is swapped with a randomly chosen element at or before it. Every ordering is equally likely.
 *
 * @param {Array|Int32Array|Uint32Array} array  the array to shuffle (changed in place)
 * @param {() => number} rng  a generator from createRng
 * @returns {void}
 */
export function shuffleInPlace(array, rng) {
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1)); // 0 ≤ j ≤ i
    const temporary = array[i];
    array[i] = array[j];
    array[j] = temporary;
  }
}
