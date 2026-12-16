/**
 * Small builders for MathML formulas (research R10).
 *
 * Most formulas are written directly in index.html. This module builds the ones that contain
 * live numbers, such as "the general formula with the actual numbers substituted" in the
 * advanced view of the worked example (US2 scenario 3). Browsers draw MathML themselves, so no
 * library is needed.
 *
 * The builders create elements in the document passed to `mathBuilder`, which lets the unit
 * tests use a tiny fake document instead of a browser.
 */

import { formatNumber } from "./format.js";

/** The namespace every MathML element must be created in. */
export const MATHML_NS = "http://www.w3.org/1998/Math/MathML";

/**
 * Creates the builder functions for a document.
 *
 * @param {Document} doc  the document to create elements in
 * @returns {object} builders: math, mrow, mi, mn, mo, mtext, mfrac, msub, msup, msubsup, aligned,
 *   matrix, num
 */
export function mathBuilder(doc) {
  /** Creates a MathML element with the given children (elements or strings). */
  function element(name, children = [], attributes = {}) {
    const node = doc.createElementNS(MATHML_NS, name);
    for (const [attribute, value] of Object.entries(attributes))
      node.setAttribute(attribute, String(value));
    for (const child of children)
      node.append(typeof child === "string" ? doc.createTextNode(child) : child);
    return node;
  }

  /** Throws a TypeError unless every part of a layout element was given. */
  function requireParts(name, parts) {
    if (parts.some((part) => part === undefined || part === null)) {
      throw new TypeError(`<${name}> needs ${parts.length} parts`);
    }
  }

  /** A token element holding text only. */
  const token = (name, text, attributes) => element(name, [String(text)], attributes);

  /**
   * A number: numbers are formatted with format.js for `view`; strings are used as they are.
   * @param {number|string} value
   * @param {"beginner"|"advanced"} [view]
   */
  const mn = (value, view = "advanced") =>
    token("mn", typeof value === "number" ? formatNumber(value, view).text : value);

  return {
    /**
     * The root element of a formula.
     * @param {Node[]} children
     * @param {{display?: "inline"|"block", label?: string}} [options]  label: an accessible
     *   name for the whole formula (aria-label)
     */
    math(children, { display = "inline", label } = {}) {
      const attributes = display === "block" ? { display: "block" } : {};
      if (label) attributes["aria-label"] = label;
      return element("math", children, attributes);
    },
    /** A group of elements laid out in a row. */
    mrow: (...children) => element("mrow", children),
    /** An identifier, e.g. "x" (single letters are drawn in italics) or "softmax" (upright). */
    mi: (name) => token("mi", name),
    mn,
    /**
     * An operator or delimiter, e.g. "=", "−", "(".
     * @param {string} operator
     * @param {{form?: "prefix"|"infix"|"postfix"}} [options]  form: the browser chooses the
     *   spacing around an operator from its position; an operator that starts a continued line
     *   ("+ …") needs form "infix" to keep the spacing of a binary operator
     */
    mo(operator, { form } = {}) {
      if (form !== undefined && !["prefix", "infix", "postfix"].includes(form)) {
        throw new RangeError(`unknown operator form "${form}"`);
      }
      return token("mo", operator, form ? { form } : {});
    },
    /** Ordinary text inside a formula. */
    mtext: (text) => token("mtext", text),
    /** A fraction. */
    mfrac(numerator, denominator) {
      requireParts("mfrac", [numerator, denominator]);
      return element("mfrac", [numerator, denominator]);
    },
    /** A subscript, e.g. x with subscript i. */
    msub(base, subscript) {
      requireParts("msub", [base, subscript]);
      return element("msub", [base, subscript]);
    },
    /** A superscript, e.g. e with superscript −z. */
    msup(base, superscript) {
      requireParts("msup", [base, superscript]);
      return element("msup", [base, superscript]);
    },
    /** A subscript and a superscript together, e.g. W with subscript kj and superscript (2). */
    msubsup(base, subscript, superscript) {
      requireParts("msubsup", [base, subscript, superscript]);
      return element("msubsup", [base, subscript, superscript]);
    },
    /**
     * A matrix in square brackets.
     * @param {Array<Array<number|string|Node>>} rows  numbers are formatted for `view`
     * @param {"beginner"|"advanced"} [view]
     */
    matrix(rows, view = "advanced") {
      if (rows.length === 0 || rows.some((row) => row.length !== rows[0].length)) {
        throw new RangeError("every matrix row must have the same, non-zero length");
      }
      const cell = (value) =>
        element("mtd", [
          typeof value === "number" || typeof value === "string" ? mn(value, view) : value,
        ]);
      const table = element(
        "mtable",
        rows.map((row) => element("mtr", row.map(cell))),
      );
      return element("mrow", [token("mo", "["), table, token("mo", "]")]);
    },
    /**
     * A formula over several lines, laid out like TeX's "align": every row has the same number
     * of cells, and the style sheet aligns the first column to the right and the others to the
     * left (`mtable.aligned` in tools.css). Browsers do not break long formulas into lines
     * themselves, so a long sum is split into rows by hand.
     * @param {Array<Array<Node|Node[]|null>>} rows  a cell is a node, several nodes (put in one
     *   <mrow>) or null (empty)
     */
    aligned(rows) {
      if (rows.length === 0 || rows.some((row) => row.length !== rows[0].length)) {
        throw new RangeError("every row must have the same, non-zero number of cells");
      }
      const cell = (content) => {
        if (content === null) return element("mtd");
        return element("mtd", [Array.isArray(content) ? element("mrow", content) : content]);
      };
      return element(
        "mtable",
        rows.map((row) => element("mtr", row.map(cell))),
        { class: "aligned" },
      );
    },
    /**
     * A substituted number: like mn, but a negative number is put in parentheses so that
     * "w − η × (−0.2)" stays readable.
     * @param {number} value
     * @param {"beginner"|"advanced"} [view]
     */
    num(value, view = "advanced") {
      return value < 0
        ? element("mrow", [token("mo", "("), mn(value, view), token("mo", ")")])
        : mn(value, view);
    },
  };
}
