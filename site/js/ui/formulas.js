/**
 * MathML for the advanced view, shared by the worked example and the inspector (FR-011, FR-015;
 * research R10). It builds on the mathml.js builders and adds the tutorial's notation:
 * W with subscript ji and superscript (1), δ with superscript (2), and so on. Indices count from
 * 1, as in the chapters: inputs x1…xN, hidden neurons j = 1…H, outputs k = 1…K.
 *
 * Numbers are written with 6 significant digits, the advanced view's precision. Callers put the
 * formulas in blocks with class "v-advanced", so the beginner view keeps its plain wording.
 */

import { mathBuilder } from "../util/mathml.js";

let formulaKit = null;

/** The mathml.js builders plus helpers for the tutorial's notation (created once). */
export function formulas() {
  if (formulaKit) return formulaKit;
  const M = mathBuilder(document);
  const layerMark = (layer) => M.mrow(M.mo("("), M.mn(String(layer)), M.mo(")"));
  /** A subscript: letters ("ji"), a number ("3") or numbers separated by commas ("3,2"). */
  const subscript = (text) => {
    const parts = String(text)
      .split(",")
      .flatMap((part, n) => [
        ...(n > 0 ? [M.mo(",")] : []),
        ...(/^\d+$/.test(part) ? [M.mn(part)] : [...part].map((letter) => M.mi(letter))),
      ]);
    return parts.length === 1 ? parts[0] : M.mrow(...parts);
  };
  /**
   * A symbol of the notation, e.g. sym("W", "ji", 1) for W with subscript ji and superscript (1).
   * @param {string} name
   * @param {string|number} [sub]
   * @param {1|2} [layer]
   */
  const sym = (name, sub, layer) => {
    const base = M.mi(name);
    if (sub !== undefined && layer !== undefined)
      return M.msubsup(base, subscript(sub), layerMark(layer));
    if (sub !== undefined) return M.msub(base, subscript(sub));
    if (layer !== undefined) return M.msup(base, layerMark(layer));
    return base;
  };
  /** A sum sign with limits, e.g. ∑ from i = 1 to 16. */
  const sumSign = (index, last) =>
    M.msubsup(M.mo("∑"), M.mrow(M.mi(index), M.mo("="), M.mn("1")), M.mn(String(last)));
  /** Substituted numbers multiplied together, e.g. (−0.2) · 0.5. */
  const product = (...values) =>
    values.flatMap((value, n) => (n > 0 ? [M.mo("·"), M.num(value)] : [M.num(value)]));
  /** Terms (arrays of nodes) joined by "+". */
  const plus = (terms) => terms.flatMap((term, n) => (n > 0 ? [M.mo("+"), ...term] : term));
  /**
   * A formula on its own line, in a box that scrolls sideways when the formula is wider than the
   * column (.math-block in base.css; not every browser applies overflow to <math> itself).
   */
  const scrollable = (math) => {
    const box = document.createElement("div");
    box.className = "math-block";
    box.append(math);
    return box;
  };
  const block = (...children) => scrollable(M.math(children, { display: "block" }));
  /**
   * A formula with substituted numbers on its own line, set a little smaller than the general
   * formulas (math.formula-dense in tools.css) so that long sums fit the column.
   */
  const dense = (...children) => {
    const math = M.math(children, { display: "block" });
    math.setAttribute("class", "formula-dense");
    return scrollable(math);
  };
  /** The sigmoid of z written out: 1 / (1 + e^−z). */
  const sigmoidOf = (z) =>
    M.mfrac(M.mn("1"), M.mrow(M.mn("1"), M.mo("+"), M.msup(M.mi("e"), M.mrow(M.mo("−"), z))));
  formulaKit = { ...M, sym, sumSign, product, plus, block, dense, sigmoidOf };
  return formulaKit;
}

/**
 * Inline formula inside a sentence.
 * @param {...Element} children  MathML elements, in reading order
 * @returns {Element} a <math> element in inline mode
 */
export const inline = (...children) => formulas().math(children);

/**
 * The operator that starts the right-hand side of a line in aligned(), e.g. "=", "←" or the "+"
 * of a continued sum. Its form is set to "infix" so it keeps the spacing of a binary operator.
 * @param {string} operator  the operator text, e.g. "="
 * @returns {Element} an <mo> element
 */
export const lead = (operator) => formulas().mo(operator, { form: "infix" });

/**
 * The symbol of an updated parameter with its indices, e.g. W(2) with subscript 3,2. Indices are
 * shown counting from 1, as in the text.
 * @param {{layer: number, kind: string, row: number, col: number}} update  0-based row and column
 * @returns {Element} the MathML symbol
 */
export function parameterSymbol(update) {
  const F = formulas();
  const sub = update.kind === "W" ? `${update.row + 1},${update.col + 1}` : update.row + 1;
  return F.sym(update.kind, sub, update.layer);
}

/**
 * One substituted update, as a row for aligned(): parameter ← old − η · δ · signal = new (for a
 * bias the signal is 1 and is left out).
 * @param {{layer: number, kind: string, row: number, col: number, before: number,
 *   learningRate: number, delta: number, signal: number, after: number}} update
 */
export function substitutedUpdate(update) {
  const F = formulas();
  const factors = update.kind === "W" ? [update.delta, update.signal] : [update.delta];
  return [
    parameterSymbol(update),
    [
      lead("←"),
      F.mn(update.before),
      F.mo("−"),
      F.mn(update.learningRate),
      ...factors.flatMap((value) => [F.mo("·"), F.num(value)]),
      F.mo("="),
      F.mn(update.after),
    ],
  ];
}

/** The general update rules of both layers, as rows for aligned(): W(2), b(2), W(1), b(1). */
export function generalUpdateRows() {
  const F = formulas();
  const eta = () => F.mi("η");
  return [
    [
      F.sym("W", "kj", 2),
      [lead("←"), F.sym("W", "kj", 2), F.mo("−"), eta(), F.sym("δ", "k", 2), F.sym("a", "j", 1)],
    ],
    [F.sym("b", "k", 2), [lead("←"), F.sym("b", "k", 2), F.mo("−"), eta(), F.sym("δ", "k", 2)]],
    [
      F.sym("W", "ji", 1),
      [lead("←"), F.sym("W", "ji", 1), F.mo("−"), eta(), F.sym("δ", "j", 1), F.sym("x", "i")],
    ],
    [F.sym("b", "j", 1), [lead("←"), F.sym("b", "j", 1), F.mo("−"), eta(), F.sym("δ", "j", 1)]],
  ];
}

/**
 * The general update rule for one kind of parameter, as a row for aligned().
 * @param {1|2} layer
 * @param {"W"|"b"} kind
 */
export function generalUpdateRow(layer, kind) {
  const order = { W2: 0, b2: 1, W1: 2, b1: 3 };
  return generalUpdateRows()[order[`${kind}${layer}`]];
}
