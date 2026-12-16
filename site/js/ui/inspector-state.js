/**
 * The learning-step inspector's phase state machine (data-model.md "Inspector phase state
 * machine"). It has no page access; inspector.js displays it.
 *
 *   input → hidden-forward → output-forward → loss → output-backward → hidden-backward → update → compare
 *
 * The whole learning step is computed once, when an input is chosen. The phases only decide how
 * much of it is shown. The update is applied to the inspector's network when the reader moves
 * forward into "update", and taken back when they move back before it. Choosing a new input
 * starts a new learning step from the network as it is at that moment.
 */

import { forward, learningStep, networkFromParameters, parameterLengths } from "../nn/network.js";
import { crossEntropy } from "../nn/loss.js";
import { sigmoidDerivativeFromActivation } from "../nn/activations.js";

/** The phases of one learning step, in order. */
export const PHASES = Object.freeze([
  "input",
  "hidden-forward",
  "output-forward",
  "loss",
  "output-backward",
  "hidden-backward",
  "update",
  "compare",
]);

const UPDATE_INDEX = PHASES.indexOf("update");

/** Index of the largest value. */
function argmax(values) {
  let best = 0;
  for (let i = 1; i < values.length; i++) if (values[i] > values[best]) best = i;
  return best;
}

/**
 * Creates an inspector for one learning step.
 *
 * @param {import("../nn/network.js").Network} net  the network before the step; never changed
 * @param {ArrayLike<number>} x  input, shape (N)
 * @param {number} target  index of the correct class
 * @param {number} learningRate  η > 0
 * @returns {object}  the inspector:
 *   - `phase`, `phaseIndex`, `canNext`, `canPrevious`, `step` (the Learning Step record);
 *   - `next()`, `previous()`, `goTo(phase)`: move, returning false if the move is not possible;
 *   - `parametersForPhase()`, `networkForPhase()`: the parameters shown in the current phase;
 *   - `detail(layer, kind, row, col)`: one parameter's update, with everything it came from;
 *   - `compare()`: the output and loss for the same input before and after the update;
 *   - `setInput(x, target)`: a new input (or a new label), which starts again at "input".
 */
export function createInspector(net, x, target, learningRate) {
  if (!(learningRate > 0)) throw new RangeError("the learning rate must be greater than 0");
  const [N, H, K] = net.sizes;

  let index = 0;
  let step;
  let networks; // { before, after }, built from the step's parameters when first needed
  let comparison = null;

  /** Computes a new learning step from `start` and resets the phase. */
  function begin(start, input, targetIndex) {
    if (input.length !== N)
      throw new RangeError(`the input must have ${N} values, not ${input.length}`);
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= K) {
      throw new RangeError(`the correct class must be an index from 0 to ${K - 1}`);
    }
    step = learningStep(start, input, targetIndex, learningRate);
    networks = {};
    comparison = null;
    index = 0;
  }

  /** The network with the step's parameters from "before" or "after". */
  function networkWith(which) {
    networks[which] ??= networkFromParameters({ ...net, ...step[which] });
    return networks[which];
  }

  const isUpdated = () => index >= UPDATE_INDEX;

  begin(net, x, target);

  return {
    get phase() {
      return PHASES[index];
    },
    get phaseIndex() {
      return index;
    },
    get canNext() {
      return index < PHASES.length - 1;
    },
    get canPrevious() {
      return index > 0;
    },
    /** The Learning Step record (data-model.md "Learning Step"). */
    get step() {
      return step;
    },

    /** Moves one phase forward; returns false at "compare". */
    next() {
      if (index >= PHASES.length - 1) return false;
      index++;
      return true;
    },

    /** Moves one phase back; returns false at "input". */
    previous() {
      if (index === 0) return false;
      index--;
      return true;
    },

    /**
     * Jumps to a phase.
     * @param {string} phase  one of PHASES
     * @returns {boolean}  false if the inspector already was at that phase
     */
    goTo(phase) {
      const target = PHASES.indexOf(phase);
      if (target < 0) throw new RangeError(`unknown phase "${phase}"`);
      if (target === index) return false;
      index = target;
      return true;
    },

    /** The parameters shown now: `step.before` until "update", `step.after` from then on. */
    parametersForPhase() {
      return isUpdated() ? step.after : step.before;
    },

    /** The network with the parameters shown now (for diagrams). */
    networkForPhase() {
      return networkWith(isUpdated() ? "after" : "before");
    },

    /**
     * Everything about one parameter's update (FR-015): the value before, the quantities its
     * gradient is computed from, the gradient, η and the value after. The arithmetic holds
     * exactly for the returned numbers:
     *
     *   gradient = delta · signal   (a bias has signal 1, so gradient = delta)
     *   after    = before − learningRate · gradient
     *   output layer: delta = p − y
     *   hidden layer: delta = blame · slope, blame = Σ_k W2[k][row] · delta2[k], slope = a(1 − a)
     *
     * @param {1|2} layer  1 = hidden layer (W1, b1), 2 = output layer (W2, b2)
     * @param {"W"|"b"} kind  weight or bias
     * @param {number} row  the neuron the parameter feeds
     * @param {number} col  weights: the input (layer 1) or hidden neuron (layer 2) it comes from;
     *   biases: 0
     * @returns {{id: string, layer: number, kind: string, row: number, col: number, before: number,
     *   gradient: number, learningRate: number, after: number, delta: number, signal: number,
     *   output?: {p: number, y: number}, hidden?: {terms: {output: number, weight: number,
     *   delta: number, product: number}[], blame: number, activation: number, slope: number}}}
     */
    detail(layer, kind, row, col) {
      const name = `${kind}${layer}`;
      const lengths = parameterLengths(net.sizes);
      if (!(name in lengths)) throw new RangeError(`unknown parameter ${name}`);
      const rows = layer === 1 ? H : K;
      const columns = kind === "b" ? 1 : layer === 1 ? N : H;
      if (
        !Number.isInteger(row) ||
        !Number.isInteger(col) ||
        row < 0 ||
        row >= rows ||
        col < 0 ||
        col >= columns
      ) {
        throw new RangeError(`${name}[${row}][${col}] does not exist`);
      }
      const index = kind === "W" ? row * columns + col : row;
      const delta = layer === 2 ? step.delta2[row] : step.delta1[row];
      const signal = kind === "b" ? 1 : layer === 2 ? step.a1[col] : step.x[col];
      const result = {
        id: `${name}-${row}-${col}`,
        layer,
        kind,
        row,
        col,
        before: step.before[name][index],
        gradient: step[`d${name}`][index],
        learningRate: step.learningRate,
        after: step.after[name][index],
        delta,
        signal,
      };
      if (layer === 2) {
        result.output = { p: step.p[row], y: row === step.target ? 1 : 0 };
      } else {
        // Recomputed in the same order as backward(), so the numbers agree exactly.
        let blame = 0;
        const terms = [];
        for (let k = 0; k < K; k++) {
          const weight = step.before.W2[k * H + row];
          const product = weight * step.delta2[k];
          terms.push({ output: k, weight, delta: step.delta2[k], product });
          blame += product;
        }
        const activation = step.a1[row];
        result.hidden = {
          terms,
          blame,
          activation,
          slope: sigmoidDerivativeFromActivation(activation),
        };
      }
      return result;
    },

    /**
     * The same input before and after the update (FR-017).
     * @returns {{before: {p: Float64Array, loss: number, prediction: number},
     *            after: {p: Float64Array, loss: number, prediction: number}}}
     */
    compare() {
      if (!comparison) {
        const again = forward(networkWith("after"), step.x);
        comparison = {
          before: { p: step.p, loss: step.loss, prediction: argmax(step.p) },
          after: {
            p: again.p,
            loss: crossEntropy(again.p, step.target),
            prediction: argmax(again.p),
          },
        };
      }
      return comparison;
    },

    /**
     * Chooses a new input, or a new label for the same input. The new learning step starts from
     * the network shown now: if the reader had moved into "update", the update is kept.
     * @param {ArrayLike<number>} input  shape (N)
     * @param {number} targetIndex  index of the correct class
     */
    setInput(input, targetIndex) {
      begin(networkWith(isUpdated() ? "after" : "before"), input, targetIndex);
    },
  };
}
