// Tests for the learning-step inspector's phase state machine (task T065; data-model.md
// "Inspector phase state machine"; FR-014, FR-015, FR-017, SC-005).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  createNetwork,
  learningStep,
  forward,
  networkFromParameters,
  PARAMETER_NAMES,
} from "../../site/js/nn/network.js";
import { crossEntropy } from "../../site/js/nn/loss.js";
import { createInspector, PHASES } from "../../site/js/ui/inspector-state.js";

// N, H and K all differ, so a mixed-up row or column index cannot go unnoticed.
const SIZES = [5, 4, 3];
const [N, H, K] = SIZES;
const net = createNetwork({ sizes: SIZES, seed: 3, classLabels: [0, 1, 2], origin: "mini" });
const x = Float64Array.from([0.1, 0.9, 0.4, 0, 0.7]);
const target = 2;
const eta = 0.5;

/** A plain copy of a network's parameters, for comparisons. */
const parametersOf = (source) =>
  Object.fromEntries(PARAMETER_NAMES.map((name) => [name, Array.from(source[name])]));

/** Moves the inspector forward until it reaches `phase`. */
function goForwardTo(inspector, phase) {
  while (inspector.phase !== phase) assert.ok(inspector.next(), `could not reach ${phase}`);
}

test("the phases come in the documented order, forward and backward", () => {
  assert.deepEqual(PHASES, [
    "input",
    "hidden-forward",
    "output-forward",
    "loss",
    "output-backward",
    "hidden-backward",
    "update",
    "compare",
  ]);
  const inspector = createInspector(net, x, target, eta);
  const forwardOrder = [inspector.phase];
  while (inspector.next()) forwardOrder.push(inspector.phase);
  assert.deepEqual(forwardOrder, PHASES);
  const backwardOrder = [inspector.phase];
  while (inspector.previous()) backwardOrder.push(inspector.phase);
  assert.deepEqual(backwardOrder, [...PHASES].reverse());
});

test("previous is unavailable at input, and next is unavailable at compare", () => {
  const inspector = createInspector(net, x, target, eta);
  assert.equal(inspector.phase, "input");
  assert.equal(inspector.phaseIndex, 0);
  assert.equal(inspector.canPrevious, false);
  assert.equal(inspector.canNext, true);
  assert.equal(inspector.previous(), false);
  assert.equal(inspector.phase, "input");

  goForwardTo(inspector, "compare");
  assert.equal(inspector.canNext, false);
  assert.equal(inspector.canPrevious, true);
  assert.equal(inspector.next(), false);
  assert.equal(inspector.phase, "compare");
});

test("goTo() jumps to a phase, and rejects unknown phases", () => {
  const inspector = createInspector(net, x, target, eta);
  assert.equal(inspector.goTo("loss"), true);
  assert.equal(inspector.phase, "loss");
  assert.equal(inspector.goTo("loss"), false);
  assert.throws(() => inspector.goTo("backwards"), RangeError);
});

test("the learning step is computed once, from the given network, which is never changed", () => {
  const original = parametersOf(net);
  const inspector = createInspector(net, x, target, eta);
  const expected = learningStep(net, x, target, eta);
  assert.deepEqual(inspector.step, expected);
  goForwardTo(inspector, "compare");
  inspector.compare();
  inspector.setInput(x, 0);
  assert.deepEqual(parametersOf(net), original);
});

test("parameters are the ones before the update until the update phase, and again after moving back", () => {
  const inspector = createInspector(net, x, target, eta);
  const { before, after } = inspector.step;
  for (const phase of PHASES) {
    goForwardTo(inspector, phase);
    const expected = phase === "update" || phase === "compare" ? after : before;
    assert.deepEqual(inspector.parametersForPhase(), expected, phase);
    assert.deepEqual(parametersOf(inspector.networkForPhase()), parametersOf(expected), phase);
  }
  assert.ok(inspector.previous()); // update
  assert.deepEqual(inspector.parametersForPhase(), after);
  assert.ok(inspector.previous()); // hidden-backward: moving back past the update
  assert.deepEqual(inspector.parametersForPhase(), before);
});

test("detail() gives everything needed to recompute any update by hand (FR-015, SC-005)", () => {
  const inspector = createInspector(net, x, target, eta);
  const { step } = inspector;
  const shapes = [
    [1, "W", H, N],
    [1, "b", H, 1],
    [2, "W", K, H],
    [2, "b", K, 1],
  ];
  let checked = 0;
  for (const [layer, kind, rows, cols] of shapes) {
    const name = `${kind}${layer}`;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const detail = inspector.detail(layer, kind, row, col);
        const index = kind === "W" ? row * cols + col : row;
        assert.equal(detail.id, `${name}-${row}-${col}`);
        assert.equal(detail.before, step.before[name][index]);
        assert.equal(detail.gradient, step[`d${name}`][index]);
        assert.equal(detail.after, step.after[name][index]);
        assert.equal(detail.learningRate, eta);

        // Every written-out calculation holds exactly, as the page shows it.
        assert.equal(detail.after, detail.before - detail.learningRate * detail.gradient);
        const expectedSignal = kind === "b" ? 1 : layer === 2 ? step.a1[col] : step.x[col];
        assert.equal(detail.signal, expectedSignal);
        assert.equal(detail.gradient, kind === "W" ? detail.delta * detail.signal : detail.delta);

        if (layer === 2) {
          assert.equal(detail.delta, step.delta2[row]);
          assert.equal(detail.output.p, step.p[row]);
          assert.equal(detail.output.y, row === target ? 1 : 0);
          assert.equal(detail.delta, detail.output.p - detail.output.y);
          assert.equal(detail.hidden, undefined);
        } else {
          const { terms, blame, activation, slope } = detail.hidden;
          assert.equal(detail.delta, step.delta1[row]);
          assert.equal(terms.length, K);
          let sum = 0;
          terms.forEach((term, k) => {
            assert.equal(term.output, k);
            assert.equal(term.weight, step.before.W2[k * H + row]);
            assert.equal(term.delta, step.delta2[k]);
            assert.equal(term.product, term.weight * term.delta);
            sum += term.product;
          });
          assert.equal(blame, sum);
          assert.equal(activation, step.a1[row]);
          assert.equal(slope, activation * (1 - activation));
          assert.equal(detail.delta, blame * slope);
          assert.equal(detail.output, undefined);
        }
        checked++;
      }
    }
  }
  assert.equal(checked, H * N + H + K * H + K);
  assert.throws(() => inspector.detail(2, "W", K, 0), RangeError);
  assert.throws(() => inspector.detail(1, "W", 0, N), RangeError);
  assert.throws(() => inspector.detail(3, "W", 0, 0), RangeError);
});

test("compare() reports the old and new probabilities and loss for the same input (FR-017)", () => {
  const inspector = createInspector(net, x, target, eta);
  const { step } = inspector;
  const comparison = inspector.compare();
  assert.deepEqual(comparison.before.p, step.p);
  assert.equal(comparison.before.loss, step.loss);

  const updated = networkFromParameters({ ...net, ...step.after });
  const again = forward(updated, x);
  assert.deepEqual(comparison.after.p, again.p);
  assert.equal(comparison.after.loss, crossEntropy(again.p, target));
  assert.ok(
    comparison.after.loss < comparison.before.loss,
    "one step lowers the loss of this example",
  );
  assert.equal(comparison.before.prediction, step.p.indexOf(Math.max(...step.p)));
  assert.equal(comparison.after.prediction, again.p.indexOf(Math.max(...again.p)));
});

test("choosing a new input resets the machine to input", () => {
  const inspector = createInspector(net, x, target, eta);
  goForwardTo(inspector, "output-backward");
  const other = Float64Array.from([0.5, 0.5, 0, 1, 0.2]);
  inspector.setInput(other, 1);
  assert.equal(inspector.phase, "input");
  assert.deepEqual(inspector.step.x, other);
  assert.equal(inspector.step.target, 1);
  // The update had not been applied yet, so the new step starts from the same parameters.
  assert.deepEqual(parametersOf(inspector.step.before), parametersOf(net));
});

test("after the update phase, a new input starts from the updated network", () => {
  const inspector = createInspector(net, x, target, eta);
  const firstAfter = parametersOf(inspector.step.after);
  goForwardTo(inspector, "update");
  inspector.setInput(x, target);
  assert.equal(inspector.phase, "input");
  assert.deepEqual(parametersOf(inspector.step.before), firstAfter);
  // A second step on the same digit lowers its loss again.
  assert.ok(inspector.step.loss < learningStep(net, x, target, eta).loss);
});

test("the inputs are checked", () => {
  assert.throws(() => createInspector(net, new Float64Array(4), target, eta), RangeError);
  assert.throws(() => createInspector(net, x, K, eta), RangeError);
  assert.throws(() => createInspector(net, x, target, 0), RangeError);
});
