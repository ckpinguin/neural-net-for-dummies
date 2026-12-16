/**
 * The worked example: one handwritten 7 followed through one complete learning step of the
 * miniature network, with every intermediate number shown (FR-003, FR-004).
 *
 * buildWorkedExample() turns a learningStep() record into a "view model" without touching the
 * page. Every value in it is a value of that record, and every helper value (such as each
 * weight × input product) is computed from those values, so the page can only show numbers
 * that really came out of the network. mountWorkedExample() displays the view model.
 */

import { createNetwork, forward, learningStep, networkFromParameters } from "../nn/network.js";
import { crossEntropy } from "../nn/loss.js";
import { getExample, IMAGE_WIDTH } from "../data/decode.js";
import { poolTo4x4, MINI_SIZES, MINI_CLASS_LABELS, MINI_GRID } from "../data/preprocess.js";
import { drawPixelImage } from "./pixel-image.js";
import { renderNetworkDiagram, createDiagramSvg } from "./network-diagram.js";
import { element, numberSpan, precisionNote, refreshNumbers, onViewChange } from "./dom.js";
import { formulas, inline, lead, substitutedUpdate, generalUpdateRows } from "./formulas.js";

/** The fixed settings of the worked example. */
export const WORKED_EXAMPLE = {
  /** Seed of the miniature network's random starting weights. */
  seed: 42,
  /** The digit followed through the step: the first 7 in the bundled training set. */
  digit: 7,
  /** Learning rate η, the same as the training lab's default. */
  learningRate: 0.5,
};

/**
 * The miniature network the worked example starts from: random starting weights (seed 42),
 * not trained yet, so its answer is close to a guess.
 * @returns {object} a Network with sizes [16, 3, 3] and origin "mini"
 */
export function createWorkedExampleNetwork() {
  return createNetwork({
    sizes: MINI_SIZES,
    seed: WORKED_EXAMPLE.seed,
    classLabels: MINI_CLASS_LABELS,
    origin: "mini",
  });
}

/**
 * The worked example's input: the first 7 in the training set, shrunk to 4 × 4.
 * @param {object} dataset  from decodeDataset
 * @returns {{x: Float64Array, target: number, example: object}}  x: shape 16; target: class
 *   index of 7 in the miniature network; example: the original 28 × 28 Digit Example
 */
export function workedExampleInput(dataset) {
  const index = dataset.trainLabels.indexOf(WORKED_EXAMPLE.digit);
  const example = getExample(dataset, "train", index);
  return {
    x: poolTo4x4(example.pixels),
    target: MINI_CLASS_LABELS.indexOf(WORKED_EXAMPLE.digit),
    example,
  };
}

/**
 * Builds the view model of one complete learning step. The network is not changed.
 *
 * @param {object} net  a Network (the miniature network)
 * @param {Float64Array} x  input, shape N
 * @param {number} target  index of the correct class
 * @param {number} learningRate  η
 * @returns {object}  { step, learningRate, target, targetDigit, inputs, hidden, outputs, softmax,
 *   loss, hiddenBlame, updates, followedWeight, updatedNetwork, rerun }
 */
export function buildWorkedExample(net, x, target, learningRate) {
  const step = learningStep(net, x, target, learningRate);
  const [N, H, K] = net.sizes;

  const inputs = Array.from(step.x, (value, index) => ({ index, value }));

  const hidden = Array.from({ length: H }, (_, j) => ({
    neuron: j,
    bias: step.before.b1[j],
    terms: Array.from({ length: N }, (_, i) => {
      const weight = step.before.W1[j * N + i];
      return { input: i, x: step.x[i], weight, product: step.x[i] * weight };
    }),
    z: step.z1[j],
    a: step.a1[j],
  }));

  const exponentials = Array.from(step.z2, (z) => Math.exp(z));
  const exponentialSum = exponentials.reduce((total, value) => total + value, 0);

  const outputs = Array.from({ length: K }, (_, k) => ({
    neuron: k,
    digit: net.classLabels[k],
    bias: step.before.b2[k],
    terms: Array.from({ length: H }, (_, j) => {
      const weight = step.before.W2[k * H + j];
      return { hidden: j, a: step.a1[j], weight, product: step.a1[j] * weight };
    }),
    z: step.z2[k],
    exponential: exponentials[k],
    p: step.p[k],
    y: k === target ? 1 : 0,
    delta: step.delta2[k],
  }));

  const hiddenBlame = Array.from({ length: H }, (_, j) => {
    const terms = Array.from({ length: K }, (_, k) => {
      const weight = step.before.W2[k * H + j];
      return {
        output: k,
        digit: net.classLabels[k],
        weight,
        delta: step.delta2[k],
        product: weight * step.delta2[k],
      };
    });
    const blame = terms.reduce((total, term) => total + term.weight * term.delta, 0);
    return {
      neuron: j,
      terms,
      blame,
      a: step.a1[j],
      slope: step.a1[j] * (1 - step.a1[j]),
      delta: step.delta1[j],
    };
  });

  const updates = [];
  const addUpdate = (layer, kind, row, col, index, blame, signal) => {
    const name = `${kind}${layer}`;
    updates.push({
      id: `${name}-${row}-${col}`,
      layer,
      kind,
      row,
      col,
      before: step.before[name][index],
      blame,
      signal,
      gradient: step[`d${name}`][index],
      learningRate,
      after: step.after[name][index],
    });
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < N; i++) addUpdate(1, "W", j, i, j * N + i, step.delta1[j], step.x[i]);
  }
  for (let j = 0; j < H; j++) addUpdate(1, "b", j, 0, j, step.delta1[j], 1);
  for (let k = 0; k < K; k++) {
    for (let j = 0; j < H; j++) addUpdate(2, "W", k, j, k * H + j, step.delta2[k], step.a1[j]);
  }
  for (let k = 0; k < K; k++) addUpdate(2, "b", k, 0, k, step.delta2[k], 1);

  // The weight followed in the text: from the most active hidden neuron to the correct output.
  let mostActive = 0;
  for (let j = 1; j < H; j++) if (step.a1[j] > step.a1[mostActive]) mostActive = j;
  const followedWeight = updates.find((update) => update.id === `W2-${target}-${mostActive}`);

  const updatedNetwork = networkFromParameters({ ...net, ...step.after });
  const again = forward(updatedNetwork, step.x);

  return {
    step,
    learningRate,
    target,
    targetDigit: net.classLabels[target],
    inputs,
    hidden,
    outputs,
    softmax: { exponentials, sum: exponentialSum },
    loss: { p: step.p[target], value: step.loss },
    hiddenBlame,
    updates,
    followedWeight,
    updatedNetwork,
    rerun: { ...again, loss: crossEntropy(again.p, target) },
  };
}

// ---- Display ------------------------------------------------------------------------------------------

/** "h2" for hidden neuron 1 (0-based index), "x5" for input 4. */
const hiddenName = (j) => `h${j + 1}`;
const inputName = (i) => `x${i + 1}`;

/** A number as a factor in a written-out product: negative numbers get parentheses. */
const factor = (value) => (value < 0 ? ["(", numberSpan(value), ")"] : [numberSpan(value)]);

/** A <td> holding a formatted number. */
const numberCell = (value, attributes) => element("td", {}, numberSpan(value, attributes));

/** A small table with a caption, header row and body rows (arrays of cells). */
function table(caption, headers, rows, className = "") {
  return element(
    "div",
    { class: "scroll-box" },
    element(
      "table",
      { class: `data-table ${className}`.trim() },
      element("caption", { text: caption }),
      element(
        "thead",
        {},
        element(
          "tr",
          {},
          ...headers.map((header) => element("th", { scope: "col", text: header })),
        ),
      ),
      element("tbody", {}, ...rows.map((cells) => element("tr", {}, ...cells))),
    ),
  );
}

/** A block shown only in the given view (see views.css). */
const forView = (view, ...children) => element("div", { class: `v-${view}` }, ...children);

/** One numbered step of the example: heading plus content. */
function stepItem(title, ...content) {
  return element("li", { class: "worked-step" }, element("h3", { text: title }), ...content);
}

// ---- Formulas for the advanced view -------------------------------------------------------------------

/*
 * In the advanced view, each step shows its general formula and then the same formula with this
 * example's numbers substituted (US2 scenario 3, FR-011). The numbers are written with 6
 * significant digits, the advanced view's precision. The blocks have class "v-advanced", so the
 * beginner view keeps its plain wording. Indices count from 1, as in the chapters: inputs
 * x1…x16, hidden neurons j = 1…3, outputs k = 1…3.
 */

/** Step 1: how the inputs are numbered in the formulas. */
function inputFormulas() {
  const F = formulas();
  return forView(
    "advanced",
    element(
      "p",
      {},
      "In the formulas below, the inputs are numbered row by row: ",
      inline(F.sym("x", 1), F.mo(","), F.mo("…"), F.mo(","), F.sym("x", 4)),
      " is the top row, and the square in row ",
      inline(F.mi("r")),
      ", column ",
      inline(F.mi("c")),
      " is ",
      inline(
        F.msub(
          F.mi("x"),
          F.mrow(
            F.mn("4"),
            F.mo("("),
            F.mi("r"),
            F.mo("−"),
            F.mn("1"),
            F.mo(")"),
            F.mo("+"),
            F.mi("c"),
          ),
        ),
      ),
      ".",
    ),
  );
}

/** Step 2, general formulas for the hidden layer. */
function hiddenFormulas(view) {
  const F = formulas();
  return forView(
    "advanced",
    element("p", {}, "In symbols, hidden neuron ", inline(F.mi("j")), " computes"),
    F.block(
      F.aligned([
        [
          F.sym("z", "j", 1),
          [
            lead("="),
            F.sumSign("i", view.inputs.length),
            F.sym("W", "ji", 1),
            F.sym("x", "i"),
            F.mo("+"),
            F.sym("b", "j", 1),
          ],
        ],
        [
          F.sym("a", "j", 1),
          [
            lead("="),
            F.mi("σ"),
            F.mo("("),
            F.sym("z", "j", 1),
            F.mo(")"),
            F.mo("="),
            F.sigmoidOf(F.sym("z", "j", 1)),
          ],
        ],
      ]),
    ),
  );
}

/** Step 2, one hidden neuron with its numbers substituted; the 16 terms are split over 4 lines. */
function hiddenNeuronFormulas(neuron) {
  const F = formulas();
  const j = neuron.neuron + 1;
  const terms = neuron.terms.map((term) => F.product(term.weight, term.x));
  const rows = [];
  for (let start = 0; start < terms.length; start += 4) {
    const line = [lead(start === 0 ? "=" : "+"), ...F.plus(terms.slice(start, start + 4))];
    if (start + 4 >= terms.length) line.push(F.mo("+"), F.num(neuron.bias));
    rows.push([start === 0 ? F.sym("z", j, 1) : null, line]);
  }
  rows.push([null, [lead("="), F.mn(neuron.z)]]);
  return forView(
    "advanced",
    element(
      "p",
      {},
      "With the numbers (weight · input for each of the 16 inputs, one line per row of the 4 × 4 grid, then the bias):",
    ),
    F.dense(F.aligned(rows)),
    F.dense(
      F.sym("a", j, 1),
      F.mo("="),
      F.mi("σ"),
      F.mo("("),
      F.mn(neuron.z),
      F.mo(")"),
      F.mo("="),
      F.sigmoidOf(F.num(neuron.z)),
      F.mo("="),
      F.mn(neuron.a),
    ),
  );
}

/** Step 3: the output scores and the softmax, general and substituted. */
function outputFormulas(view) {
  const F = formulas();
  const H = view.hidden.length;
  const K = view.outputs.length;
  const z = (k) => F.sym("z", k, 2);
  const scoreRows = view.outputs.map((output, k) => [
    z(k + 1),
    [
      lead("="),
      ...F.plus(output.terms.map((term) => F.product(term.weight, term.a))),
      F.mo("+"),
      F.num(output.bias),
      F.mo("="),
      F.mn(output.z),
    ],
  ]);
  const exponentialSum = (exponent) =>
    F.plus(view.outputs.map((_, k) => [F.msup(F.mi("e"), exponent(k))]));
  const softmaxRows = view.outputs.map((output, k) => [
    F.sym("p", k + 1),
    [
      lead("="),
      F.mfrac(
        F.msup(F.mi("e"), F.mn(output.z)),
        F.mrow(...exponentialSum((m) => F.mn(view.outputs[m].z))),
      ),
      F.mo("="),
      F.mfrac(F.mn(view.softmax.exponentials[k]), F.mn(view.softmax.sum)),
      F.mo("="),
      F.mn(output.p),
    ],
  ]);
  const digits = view.outputs.map((output) => `“${output.digit}”`);
  return forView(
    "advanced",
    element(
      "p",
      {},
      "In symbols, with ",
      inline(F.mi("k"), F.mo("="), F.mn("1"), F.mo(","), F.mn("2"), F.mo(","), F.mn("3")),
      ` standing for the outputs ${digits.slice(0, -1).join(", ")} and ${digits.at(-1)}:`,
    ),
    F.block(
      F.aligned([
        [
          z("k"),
          [
            lead("="),
            F.sumSign("j", H),
            F.sym("W", "kj", 2),
            F.sym("a", "j", 1),
            F.mo("+"),
            F.sym("b", "k", 2),
          ],
        ],
        [
          F.sym("p", "k"),
          [
            lead("="),
            F.mfrac(
              F.msup(F.mi("e"), z("k")),
              F.mrow(
                F.msubsup(F.mo("∑"), F.mrow(F.mi("m"), F.mo("="), F.mn("1")), F.mn(String(K))),
                F.msup(F.mi("e"), z("m")),
              ),
            ),
          ],
        ],
      ]),
    ),
    element("p", {}, "With the numbers (weight · activation for h1, h2 and h3, then the bias):"),
    F.dense(F.aligned(scoreRows)),
    F.dense(F.aligned(softmaxRows)),
  );
}

/** Step 4: the cross-entropy loss. */
function lossFormulas(view) {
  const F = formulas();
  const t = view.target + 1;
  const minusLog = (argument) => [F.mo("−"), F.mi("log"), F.mo("("), argument, F.mo(")")];
  return forView(
    "advanced",
    element(
      "p",
      {},
      "In symbols, with ",
      inline(F.mi("t"), F.mo("="), F.mn(String(t))),
      ` (the output for “${view.targetDigit}”):`,
    ),
    F.block(
      F.mi("L"),
      F.mo("="),
      ...minusLog(F.sym("p", "t")),
      F.mo("="),
      ...minusLog(F.sym("p", t)),
      F.mo("="),
      ...minusLog(F.mn(view.loss.p)),
      F.mo("="),
      F.mn(view.loss.value),
    ),
  );
}

/** Step 5: the output layer's error signals δ(2) = p − y. */
function outputBlameFormulas(view) {
  const F = formulas();
  const rows = view.outputs.map((output, k) => [
    F.sym("δ", k + 1, 2),
    [lead("="), F.mn(output.p), F.mo("−"), F.mn(output.y), F.mo("="), F.mn(output.delta)],
  ]);
  return forView(
    "advanced",
    element("p", {}, "In symbols (chapter 6 derives this):"),
    F.block(F.sym("δ", "k", 2), F.mo("="), F.sym("p", "k"), F.mo("−"), F.sym("y", "k")),
    F.dense(F.aligned(rows)),
  );
}

/** Step 6, general formula for the hidden layer's error signals. */
function hiddenBlameFormulas(view) {
  const F = formulas();
  const a = F.sym("a", "j", 1);
  return forView(
    "advanced",
    element("p", {}, "In symbols:"),
    F.block(
      F.sym("δ", "j", 1),
      F.mo("="),
      F.mo("("),
      F.sumSign("k", view.outputs.length),
      F.sym("W", "kj", 2),
      F.sym("δ", "k", 2),
      F.mo(")"),
      F.mo("·"),
      a,
      F.mo("·"),
      F.mo("("),
      F.mn("1"),
      F.mo("−"),
      F.sym("a", "j", 1),
      F.mo(")"),
    ),
  );
}

/** Step 6, one hidden neuron with its numbers substituted. */
function hiddenNeuronBlameFormulas(neuron) {
  const F = formulas();
  const sum = F.plus(neuron.terms.map((term) => F.product(term.weight, term.delta)));
  return forView(
    "advanced",
    F.dense(
      F.aligned([
        [F.sym("δ", neuron.neuron + 1, 1), [lead("="), F.mo("("), ...sum, F.mo(")")]],
        [
          null,
          [
            lead("·"),
            F.mn(neuron.a),
            F.mo("·"),
            F.mo("("),
            F.mn("1"),
            F.mo("−"),
            F.mn(neuron.a),
            F.mo(")"),
          ],
        ],
        [null, [lead("="), F.num(neuron.blame), F.mo("·"), F.mn(neuron.slope)]],
        [null, [lead("="), F.mn(neuron.delta)]],
      ]),
    ),
  );
}

/** Step 7: the update rules, four substituted examples and the output layer in matrix form. */
function updateFormulas(view) {
  const F = formulas();
  const [, H, K] = view.updatedNetwork.sizes;
  const find = (id) => view.updates.find((update) => update.id === id);
  const largestHidden = view.updates
    .filter((update) => update.layer === 1 && update.kind === "W")
    .reduce((best, update) =>
      Math.abs(update.gradient) > Math.abs(best.gradient) ? update : best,
    );
  const examples = [
    view.followedWeight,
    find(`b2-${view.target}-0`),
    largestHidden,
    find(`b1-${largestHidden.row}-0`),
  ];
  /** The K × H matrix of one field ("before", "gradient", "after") of the output weights. */
  const outputMatrix = (field) =>
    Array.from({ length: K }, (_, k) =>
      Array.from({ length: H }, (_, j) => find(`W2-${k}-${j}`)[field]),
    );
  const outerProduct = () =>
    F.mrow(
      F.sym("δ", undefined, 2),
      F.msup(F.mrow(F.mo("("), F.sym("a", undefined, 1), F.mo(")")), F.mi("⊤")),
    );
  return forView(
    "advanced",
    element(
      "p",
      {},
      "In symbols, with learning rate ",
      inline(F.mi("η"), F.mo("="), F.mn(view.learningRate)),
      ":",
    ),
    F.block(F.aligned(generalUpdateRows())),
    element(
      "p",
      {},
      "Four of the 63 updates with the numbers substituted: the weight followed in this chapter, the bias of the correct output, the hidden weight with the largest gradient and the bias of that hidden neuron.",
    ),
    F.dense(
      F.aligned(examples.map((update) => substitutedUpdate({ ...update, delta: update.blame }))),
    ),
    element(
      "p",
      {},
      "All 9 weights of the output layer at once, in matrix form. Their gradients are the outer product ",
      inline(outerProduct()),
      ", and the update is ",
      inline(
        F.sym("W", undefined, 2),
        F.mo("←"),
        F.sym("W", undefined, 2),
        F.mo("−"),
        F.mi("η"),
        outerProduct(),
      ),
      ":",
    ),
    F.dense(
      F.aligned([
        [
          outerProduct(),
          [
            lead("="),
            F.matrix(view.outputs.map((output) => [output.delta])),
            F.matrix([view.hidden.map((neuron) => neuron.a)]),
            F.mo("="),
            F.matrix(outputMatrix("gradient")),
          ],
        ],
        [
          F.sym("W", undefined, 2),
          [
            lead("←"),
            F.matrix(outputMatrix("before")),
            F.mo("−"),
            F.mn(view.learningRate),
            F.mo("·"),
            F.matrix(outputMatrix("gradient")),
          ],
        ],
        [null, [lead("="), F.matrix(outputMatrix("after"))]],
      ]),
    ),
  );
}

/** Step 8: the loss for the same digit after the update. */
function rerunFormulas(view) {
  const F = formulas();
  const t = view.target + 1;
  const prime = (name, sub) => F.msubsup(F.mi(name), F.mn(String(sub)), F.mo("′"));
  return forView(
    "advanced",
    element("p", {}, "With the updated parameters, the same forward pass gives the new loss"),
    F.block(
      F.msup(F.mi("L"), F.mo("′")),
      F.mo("="),
      F.mo("−"),
      F.mi("log"),
      F.mo("("),
      prime("p", t),
      F.mo(")"),
      F.mo("="),
      F.mo("−"),
      F.mi("log"),
      F.mo("("),
      F.mn(view.rerun.p[view.target]),
      F.mo(")"),
      F.mo("="),
      F.mn(view.rerun.loss),
      F.mo(view.rerun.loss < view.loss.value ? "<" : "≥"),
      F.mn(view.loss.value),
      F.mo("="),
      F.mi("L"),
    ),
  );
}

/** Step 1: the digit, shrunk to 4 × 4, as an image and as 16 numbers. */
function inputStep(view, example) {
  const original = element("canvas");
  drawPixelImage(original, example.pixels, IMAGE_WIDTH, IMAGE_WIDTH, {
    scale: 4,
    label: `The handwritten ${example.label} used in this example, 28 by 28 pixels`,
  });
  const pooled = element("canvas");
  drawPixelImage(pooled, view.step.x, MINI_GRID, MINI_GRID, {
    scale: 28,
    gridLines: true,
    label: `The same digit shrunk to 4 by 4 squares: ${Array.from(view.step.x, (v) => v.toFixed(2)).join(", ")}`,
  });
  const rows = [];
  for (let r = 0; r < MINI_GRID; r++) {
    rows.push([
      element("th", { scope: "row", text: `row ${r + 1}` }),
      ...view.inputs
        .slice(r * MINI_GRID, (r + 1) * MINI_GRID)
        .map(({ value }) => numberCell(value)),
    ]);
  }
  return stepItem(
    "Step 1: The input",
    element(
      "p",
      { class: "v-shared" },
      `We take a handwritten ${view.targetDigit} from the training set. The miniature network only sees a 4 × 4 version of it: each square is the average brightness of a 7 × 7 block of pixels. These 16 numbers are the network's input.`,
    ),
    element(
      "div",
      { class: "figure-row" },
      element("figure", {}, original, element("figcaption", { text: "Original: 28 × 28 pixels" })),
      element("span", { class: "figure-arrow", "aria-hidden": "true", text: "→" }),
      element("figure", {}, pooled, element("figcaption", { text: "Shrunk: 4 × 4 squares" })),
    ),
    table(
      "The 16 input values (0 = white, 1 = black)",
      ["", "column 1", "column 2", "column 3", "column 4"],
      rows,
      "input-table",
    ),
    inputFormulas(),
  );
}

/** Step 2: each hidden neuron's weighted sum and activation, written out term by term. */
function hiddenStep(view) {
  const details = view.hidden.map((neuron) => {
    const rows = neuron.terms.map((term) => [
      element("th", { scope: "row", text: inputName(term.input) }),
      numberCell(term.x),
      numberCell(term.weight),
      numberCell(term.product),
    ]);
    rows.push([
      element("th", { scope: "row", text: "bias" }),
      element("td"),
      element("td"),
      numberCell(neuron.bias),
    ]);
    rows.push([
      element("th", { scope: "row", text: "weighted sum" }),
      element("td"),
      element("td"),
      numberCell(neuron.z, { class: "emphasis" }),
    ]);
    return element(
      "details",
      { class: "worked-details" },
      element(
        "summary",
        {},
        `Hidden neuron ${hiddenName(neuron.neuron)}: weighted sum `,
        numberSpan(neuron.z),
        ", after squashing ",
        numberSpan(neuron.a),
      ),
      table(
        `How ${hiddenName(neuron.neuron)} adds up its 16 inputs`,
        ["input", "input value", "weight", "input × weight"],
        rows,
      ),
      element(
        "p",
        {},
        "The weighted sum ",
        numberSpan(neuron.z),
        " is squashed by the sigmoid curve into ",
        numberSpan(neuron.a),
        ". This is how strongly the neuron fires.",
      ),
      hiddenNeuronFormulas(neuron),
    );
  });
  return stepItem(
    "Step 2: The hidden layer",
    element(
      "p",
      { class: "v-shared" },
      "Each of the 3 hidden neurons multiplies every input by its own weight, adds the 16 results and its bias, and squashes the total into a number between 0 and 1. Open a neuron to see every multiplication.",
    ),
    hiddenFormulas(view),
    ...details,
  );
}

/** Step 3: the outputs' scores and how softmax turns them into probabilities. */
function outputStep(view) {
  const scoreRows = view.outputs.map((output) => [
    element("th", { scope: "row", text: `“${output.digit}”` }),
    element(
      "td",
      { class: "text-cell" },
      ...output.terms.flatMap((term, j) => [
        j > 0 ? " + " : "",
        numberSpan(term.a),
        " × ",
        ...factor(term.weight),
      ]),
      " + bias ",
      ...factor(output.bias),
    ),
    numberCell(output.z),
  ]);
  const probabilityRows = view.outputs.map((output, k) => [
    element("th", { scope: "row", text: `“${output.digit}”` }),
    numberCell(output.z),
    numberCell(view.softmax.exponentials[k]),
    numberCell(output.p, { class: output.y === 1 ? "emphasis" : "" }),
  ]);
  probabilityRows.push([
    element("th", { scope: "row", text: "total" }),
    element("td"),
    numberCell(view.softmax.sum),
    numberCell(1),
  ]);
  return stepItem(
    "Step 3: The outputs",
    element(
      "p",
      { class: "v-shared" },
      "Each output neuron adds up the 3 hidden activations, each multiplied by its weight, plus its bias. The result is the output's score.",
    ),
    table(
      "Scores of the three outputs (activation × weight, for h1, h2 and h3)",
      ["output", "calculation", "score"],
      scoreRows,
    ),
    element(
      "p",
      { class: "v-beginner" },
      "Scores can be any number, so the softmax step turns them into probabilities: each score becomes a positive “strength” (a bigger score gives a much bigger strength), and each strength is divided by the total of all strengths. The probabilities add up to 1.",
    ),
    table(
      "From scores to probabilities",
      ["output", "score", "strength (e^score)", "probability"],
      probabilityRows,
    ),
    outputFormulas(view),
  );
}

/** Step 4: the error for this example. */
function lossStep(view) {
  return stepItem(
    "Step 4: The error",
    element(
      "p",
      { class: "v-shared" },
      `The correct answer is ${view.targetDigit}. The network gave it a probability of `,
      numberSpan(view.loss.p),
      ". The error measure from chapter 6 turns that into an error of ",
      numberSpan(view.loss.value, { class: "emphasis" }),
      ". A perfect answer (probability 1) would give an error of 0.",
    ),
    lossFormulas(view),
  );
}

/** Steps 5 and 6: blame for the outputs, then for the hidden neurons. */
function blameSteps(view) {
  const outputRows = view.outputs.map((output) => [
    element("th", { scope: "row", text: `“${output.digit}”` }),
    numberCell(output.p),
    numberCell(output.y),
    numberCell(output.delta, { class: "emphasis" }),
  ]);
  const hiddenDetails = view.hiddenBlame.map((neuron) =>
    element(
      "details",
      { class: "worked-details" },
      element(
        "summary",
        {},
        `Hidden neuron ${hiddenName(neuron.neuron)}: blame `,
        numberSpan(neuron.delta),
      ),
      table(
        `Blame that reaches ${hiddenName(neuron.neuron)} from each output`,
        ["from output", "weight", "output's blame", "weight × blame"],
        neuron.terms.map((term) => [
          element("th", { scope: "row", text: `“${term.digit}”` }),
          numberCell(term.weight),
          numberCell(term.delta),
          numberCell(term.product),
        ]),
      ),
      element(
        "p",
        {},
        "Together: ",
        numberSpan(neuron.blame),
        ". The neuron's activation was ",
        numberSpan(neuron.a),
        ", so its sensitivity (the slope of the sigmoid curve, activation × (1 − activation)) is ",
        numberSpan(neuron.slope),
        ". Its blame is ",
        ...factor(neuron.blame),
        " × ",
        numberSpan(neuron.slope),
        " = ",
        numberSpan(neuron.delta, { class: "emphasis" }),
        ".",
      ),
      hiddenNeuronBlameFormulas(neuron),
    ),
  );
  return [
    stepItem(
      "Step 5: Blame for each output",
      element(
        "p",
        { class: "v-shared" },
        "Each output's blame is simply its probability minus what it should have been (1 for the correct digit, 0 for the others). A negative blame means “should have been higher”, a positive blame “should have been lower”.",
      ),
      table(
        "Blame of each output = probability − target",
        ["output", "probability", "target", "blame"],
        outputRows,
      ),
      outputBlameFormulas(view),
    ),
    stepItem(
      "Step 6: Blame for each hidden neuron",
      element(
        "p",
        { class: "v-shared" },
        "A hidden neuron is to blame through every output it feeds. Each output's blame is multiplied by the weight that connects them, the results are added, and the total is scaled by how sensitive the neuron was.",
      ),
      hiddenBlameFormulas(view),
      ...hiddenDetails,
    ),
  ];
}

/** One row of the update table: parameter, before, gradient, η, after. */
function updateRow(update, label) {
  return [
    element("th", { scope: "row", text: label }),
    numberCell(update.before),
    numberCell(update.blame),
    numberCell(update.signal),
    numberCell(update.gradient),
    numberCell(update.after, { class: "emphasis" }),
  ];
}

/** Step 7: every parameter's gradient and update. */
function updateStep(view) {
  const [, H, K] = view.updatedNetwork.sizes;
  const headers = ["parameter", "before", "blame", "× input", "= gradient", "after"];
  const label = (update) => {
    if (update.layer === 2 && update.kind === "W")
      return `${hiddenName(update.col)} → “${view.outputs[update.row].digit}”`;
    if (update.layer === 2) return `bias of “${view.outputs[update.row].digit}”`;
    if (update.kind === "W") return `${inputName(update.col)} → ${hiddenName(update.row)}`;
    return `bias of ${hiddenName(update.row)}`;
  };
  const outputUpdates = view.updates.filter((update) => update.layer === 2);
  const hiddenUpdates = view.updates.filter((update) => update.layer === 1);
  return stepItem(
    "Step 7: Update every weight and bias",
    element(
      "p",
      { class: "v-shared" },
      "Every parameter's gradient is the blame of the neuron it feeds times the value that flowed through it (for a bias, that value is 1). Each parameter then moves against its gradient: new value = old value − learning rate × gradient, with learning rate ",
      numberSpan(view.learningRate),
      ".",
    ),
    table(
      `The ${H * K + K} parameters of the output layer`,
      headers,
      outputUpdates.map((update) => updateRow(update, label(update))),
    ),
    element(
      "details",
      { class: "worked-details" },
      element("summary", {
        text: `Show the ${hiddenUpdates.length} parameters of the hidden layer`,
      }),
      table(
        `The ${hiddenUpdates.length} parameters of the hidden layer`,
        headers,
        hiddenUpdates.map((update) => updateRow(update, label(update))),
      ),
    ),
    updateFormulas(view),
  );
}

/** Step 8: the same digit again, after the update. */
function rerunStep(view) {
  const rows = view.outputs.map((output, k) => [
    element("th", { scope: "row", text: `“${output.digit}”` }),
    numberCell(output.p),
    numberCell(view.rerun.p[k], { class: output.y === 1 ? "emphasis" : "" }),
  ]);
  rows.push([
    element("th", { scope: "row", text: "error" }),
    numberCell(view.loss.value),
    numberCell(view.rerun.loss, { class: "emphasis" }),
  ]);
  return stepItem(
    "Step 8: Try the same digit again",
    element(
      "p",
      { class: "v-shared" },
      `With the updated weights, the network looks at the same ${view.targetDigit} again. Its probability for ${view.targetDigit} went from `,
      numberSpan(view.loss.p),
      " to ",
      numberSpan(view.rerun.p[view.target]),
      ", and the error went down from ",
      numberSpan(view.loss.value),
      " to ",
      numberSpan(view.rerun.loss),
      ". One small step in the right direction. Training repeats this thousands of times.",
    ),
    table(
      "Before and after one learning step",
      ["output", "probability before", "probability after"],
      rows,
    ),
    rerunFormulas(view),
  );
}

/** The diagram of the miniature network with every parameter and value labelled. */
function diagramFigure(view, net, { after = false } = {}) {
  const svg = createDiagramSvg();
  const values = after
    ? { input: view.step.x, hidden: view.rerun.a1, output: view.rerun.p }
    : { input: view.step.x, hidden: view.step.a1, output: view.step.p };
  renderNetworkDiagram(svg, net, { labelAll: true, values });
  return element(
    "figure",
    { class: "diagram-figure" },
    element("div", { class: "scroll-box" }, svg),
    element("figcaption", {
      text: after
        ? "The miniature network after the update, looking at the same digit."
        : "The miniature network looking at the digit: every input, weight, bias, activation and probability is labelled (rounded to 3 significant digits).",
    }),
  );
}

/**
 * Shows the worked example in a container.
 *
 * @param {HTMLElement} container
 * @param {object} view  from buildWorkedExample
 * @param {object} example  the 28 × 28 Digit Example the input came from
 * @param {object} [options]
 * @param {"full"|"forward"} [options.mode]  "forward" shows only the input and the forward pass
 *   (the preview in the forward-pass chapter); "full" shows the complete learning step
 */
export function mountWorkedExample(container, view, example, { mode = "full" } = {}) {
  const net = networkFromParameters({ ...view.updatedNetwork, ...view.step.before });
  const steps = [inputStep(view, example), hiddenStep(view), outputStep(view)];
  if (mode === "full") {
    steps.push(lossStep(view), ...blameSteps(view), updateStep(view), rerunStep(view));
  }
  container.replaceChildren(
    element(
      "div",
      { class: "worked-example" },
      precisionNote(),
      diagramFigure(view, net),
      element("ol", { class: "worked-steps" }, ...steps),
    ),
  );
  if (mode === "full") container.append(diagramFigure(view, view.updatedNetwork, { after: true }));
  onViewChange(() => refreshNumbers(container));
}

/**
 * The blame of each output of the miniature network for the worked example, written out as
 * "probability − target = blame" (backpropagation chapter, step 1).
 * @param {HTMLElement} container  [data-figure="output-blame"]
 * @param {object} view  from buildWorkedExample
 */
export function mountOutputBlame(container, view) {
  const rows = view.outputs.map((output) =>
    element(
      "tr",
      {},
      element("th", { scope: "row", text: `“${output.digit}”` }),
      element("td", {}, numberSpan(output.p)),
      element("td", {}, numberSpan(output.y)),
      element(
        "td",
        {},
        numberSpan(output.p),
        " − ",
        numberSpan(output.y),
        " = ",
        numberSpan(output.delta, { class: "emphasis" }),
      ),
      element("td", {
        class: "text-cell",
        text: output.delta < 0 ? "should have been higher" : "should have been lower",
      }),
    ),
  );
  container.replaceChildren(
    element(
      "p",
      {},
      `In the worked example, the untrained miniature network read a handwritten ${view.targetDigit}. These are its outputs and their blame:`,
    ),
    element(
      "div",
      { class: "scroll-box" },
      element(
        "table",
        { class: "data-table" },
        element("caption", {
          text: `Blame of each output for the handwritten ${view.targetDigit}`,
        }),
        element(
          "thead",
          {},
          element(
            "tr",
            {},
            ...["output", "probability", "target", "probability − target", "meaning"].map((h) =>
              element("th", { scope: "col", text: h }),
            ),
          ),
        ),
        element("tbody", {}, ...rows),
      ),
    ),
    precisionNote(),
  );
  onViewChange(() => refreshNumbers(container));
}

/**
 * Fills the "follow one weight" paragraph with the real numbers of the followed weight.
 * @param {HTMLElement} container  [data-figure="one-weight"]
 * @param {object} view  from buildWorkedExample
 */
export function mountFollowedWeight(container, view) {
  const update = view.followedWeight;
  const hidden = hiddenName(update.col);
  const digit = view.outputs[update.row].digit;
  const sign = update.after > update.before ? "grew" : "shrank";
  container.replaceChildren(
    element(
      "p",
      { class: "v-shared" },
      `Take the weight that connects hidden neuron ${hidden} to the output for “${digit}”. Before the update its value was `,
      numberSpan(update.before),
      `. The output for “${digit}” should have been more confident, so its blame is `,
      numberSpan(update.blame),
      ` (probability `,
      numberSpan(view.outputs[update.row].p),
      " minus 1). The value that flowed through this weight was the activation of ",
      `${hidden}, `,
      numberSpan(update.signal),
      ". So the gradient is ",
      ...factor(update.blame),
      " × ",
      numberSpan(update.signal),
      " = ",
      numberSpan(update.gradient),
      ".",
    ),
    element(
      "p",
      { class: "formula v-beginner" },
      "new weight = old weight − learning rate × gradient = ",
      numberSpan(update.before),
      " − ",
      numberSpan(update.learningRate),
      " × (",
      numberSpan(update.gradient),
      ") = ",
      numberSpan(update.after, { class: "emphasis" }),
    ),
    // The followed weight is always an output-layer weight: the first general rule.
    forView(
      "advanced",
      formulas().block(
        formulas().aligned([
          generalUpdateRows()[0],
          substitutedUpdate({ ...update, delta: update.blame }),
        ]),
      ),
    ),
    element(
      "p",
      { class: "v-shared" },
      `The weight ${sign}: next time ${hidden} fires, it pushes the output for “${digit}” ${sign === "grew" ? "up" : "down"} a little more.`,
    ),
  );
  container.dataset.ready = "true";
  onViewChange(() => refreshNumbers(container));
}
