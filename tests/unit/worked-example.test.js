// Checks the worked example's numbers (task T040, FR-003, FR-004, US1 scenario 4).
//
// Every number the worked example shows must come from the real computation: each value in the
// view model must be the matching value of learningStep(), and every sum written out on the page
// must add up to the value it explains.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { decodeDataset } from "../../site/js/data/decode.js";
import { MINI_CLASS_LABELS } from "../../site/js/data/preprocess.js";
import {
  learningStep,
  forward,
  PARAMETER_NAMES,
  GRADIENT_NAMES,
} from "../../site/js/nn/network.js";
import {
  buildWorkedExample,
  workedExampleInput,
  createWorkedExampleNetwork,
  WORKED_EXAMPLE,
} from "../../site/js/ui/worked-example.js";

const DATA_DIR = new URL("../../site/data/", import.meta.url);
const read = (fileName) => new Uint8Array(gunzipSync(readFileSync(new URL(fileName, DATA_DIR))));
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DATA_DIR), "utf8"));
const dataset = decodeDataset(manifest, {
  trainImages: read(manifest.train.images),
  trainLabels: read(manifest.train.labels),
  testImages: read(manifest.test.images),
  testLabels: read(manifest.test.labels),
});

/** Sums written out on the page may differ from the computed value only by rounding. */
const ROUNDING_TOLERANCE = 1e-12;

const { x, target, example } = workedExampleInput(dataset);
const net = createWorkedExampleNetwork();
const view = buildWorkedExample(net, x, target, WORKED_EXAMPLE.learningRate);
// An independent computation of the same step. learningStep is deterministic, so the values
// must be identical (exact equality is the point of this test).
const step = learningStep(createWorkedExampleNetwork(), x, target, WORKED_EXAMPLE.learningRate);

test("the worked example is a training 7 on the seeded miniature network", () => {
  assert.equal(example.split, "train");
  assert.equal(example.label, 7);
  assert.equal(target, MINI_CLASS_LABELS.indexOf(7));
  assert.equal(x.length, 16);
  assert.deepEqual(net.sizes, [16, 3, 3]);
  assert.equal(net.origin, "mini");
  assert.equal(view.learningRate, WORKED_EXAMPLE.learningRate);
});

test("forward-pass values are the learning step's values", () => {
  view.inputs.forEach((input, i) => assert.equal(input.value, step.x[i], `x[${i}]`));
  view.hidden.forEach((neuron, j) => {
    assert.equal(neuron.z, step.z1[j], `z1[${j}]`);
    assert.equal(neuron.a, step.a1[j], `a1[${j}]`);
    assert.equal(neuron.bias, step.before.b1[j], `b1[${j}]`);
  });
  view.outputs.forEach((output, k) => {
    assert.equal(output.z, step.z2[k], `z2[${k}]`);
    assert.equal(output.p, step.p[k], `p[${k}]`);
    assert.equal(output.digit, MINI_CLASS_LABELS[k]);
  });
  assert.equal(view.loss.value, step.loss);
  assert.equal(view.loss.p, step.p[target]);
});

test("every written-out sum adds up to the value it explains", () => {
  for (const neuron of view.hidden) {
    assert.equal(neuron.terms.length, 16);
    for (const term of neuron.terms) assert.equal(term.product, term.x * term.weight);
    const sum = neuron.terms.reduce((total, term) => total + term.product, neuron.bias);
    assert.ok(Math.abs(sum - neuron.z) <= ROUNDING_TOLERANCE, `hidden ${neuron.neuron}`);
  }
  for (const output of view.outputs) {
    for (const term of output.terms) assert.equal(term.product, term.a * term.weight);
    const sum = output.terms.reduce((total, term) => total + term.product, output.bias);
    assert.ok(Math.abs(sum - output.z) <= ROUNDING_TOLERANCE, `output ${output.neuron}`);
  }
  const expSum = view.softmax.exponentials.reduce((total, value) => total + value, 0);
  assert.ok(Math.abs(expSum - view.softmax.sum) <= ROUNDING_TOLERANCE);
  view.outputs.forEach((output, k) => {
    const pFromDisplay = view.softmax.exponentials[k] / view.softmax.sum;
    assert.ok(Math.abs(pFromDisplay - output.p) <= ROUNDING_TOLERANCE, `p[${k}] from e^z / Σ`);
  });
});

test("backward-pass values are the learning step's values", () => {
  view.outputs.forEach((output, k) => {
    assert.equal(output.delta, step.delta2[k], `delta2[${k}]`);
    assert.equal(output.y, k === target ? 1 : 0);
  });
  view.hiddenBlame.forEach((neuron, j) => {
    assert.equal(neuron.delta, step.delta1[j], `delta1[${j}]`);
    const blame = neuron.terms.reduce((total, term) => total + term.weight * term.delta, 0);
    assert.ok(Math.abs(blame - neuron.blame) <= ROUNDING_TOLERANCE);
    assert.ok(Math.abs(neuron.blame * neuron.slope - neuron.delta) <= ROUNDING_TOLERANCE);
    assert.equal(neuron.slope, step.a1[j] * (1 - step.a1[j]));
  });
});

test("all 63 parameter updates show before, gradient, learning rate and after from the step", () => {
  assert.equal(view.updates.length, 63);
  const seen = new Set();
  for (const update of view.updates) {
    const name = `${update.kind}${update.layer}`;
    assert.ok(PARAMETER_NAMES.includes(name));
    const columns = name === "W1" ? 16 : name === "W2" ? 3 : 1;
    const index = update.kind === "W" ? update.row * columns + update.col : update.row;
    seen.add(`${name}:${index}`);
    assert.equal(update.before, step.before[name][index], `${update.id} before`);
    assert.equal(update.gradient, step[GRADIENT_NAMES[name]][index], `${update.id} gradient`);
    assert.equal(update.after, step.after[name][index], `${update.id} after`);
    assert.equal(update.learningRate, WORKED_EXAMPLE.learningRate);
    // The gradient is "blame × the value that flowed through the weight" (1 for a bias).
    assert.equal(update.gradient, update.blame * update.signal, `${update.id} = δ × input`);
  }
  assert.equal(seen.size, 63, "every parameter appears exactly once");
});

test("running the digit again after the update gives a smaller error and more confidence", () => {
  const again = forward(view.updatedNetwork, x);
  assert.deepEqual(view.rerun.p, again.p);
  assert.ok(view.rerun.loss < step.loss, `loss ${view.rerun.loss} is not below ${step.loss}`);
  assert.ok(view.rerun.p[target] > step.p[target], "the correct digit's probability must rise");
});
