// Checks the MathML builder (task T054, research R10).
//
// The builder takes the document to create elements in, so it can be tested here with a tiny
// fake document instead of a browser.

import { test } from "node:test";
import assert from "node:assert/strict";

import { mathBuilder, MATHML_NS } from "../../site/js/util/mathml.js";

/** A minimal stand-in for `document`: just enough of the DOM for the builder. */
function fakeDocument() {
  class FakeText {
    constructor(text) {
      this.nodeType = 3;
      this.textContent = String(text);
    }
  }
  class FakeElement {
    constructor(namespaceURI, localName) {
      this.nodeType = 1;
      this.namespaceURI = namespaceURI;
      this.localName = localName;
      this.childNodes = [];
      this.attributes = new Map();
    }
    setAttribute(name, value) {
      this.attributes.set(name, String(value));
    }
    getAttribute(name) {
      return this.attributes.get(name) ?? null;
    }
    append(...nodes) {
      for (const node of nodes)
        this.childNodes.push(typeof node === "string" ? new FakeText(node) : node);
    }
    get children() {
      return this.childNodes.filter((node) => node.nodeType === 1);
    }
    get textContent() {
      return this.childNodes.map((node) => node.textContent).join("");
    }
  }
  return {
    createElementNS: (namespaceURI, name) => new FakeElement(namespaceURI, name),
    createTextNode: (text) => new FakeText(text),
  };
}

/** Writes a fake element as markup, e.g. `<mfrac><mi>a</mi><mn>2</mn></mfrac>`. */
function serialize(node) {
  if (node.nodeType === 3) return node.textContent;
  const attributes = [...node.attributes].map(([name, value]) => ` ${name}="${value}"`).join("");
  return `<${node.localName}${attributes}>${node.childNodes.map(serialize).join("")}</${node.localName}>`;
}

/** Every element of a tree, depth first. */
function* allElements(node) {
  if (node.nodeType !== 1) return;
  yield node;
  for (const child of node.childNodes) yield* allElements(child);
}

const TOKEN_ELEMENTS = new Set(["mi", "mn", "mo", "mtext"]);

/** Checks the structural rules of MathML Core that the builder must follow. */
function assertValidMathML(root) {
  assert.equal(root.localName, "math");
  for (const element of allElements(root)) {
    assert.equal(
      element.namespaceURI,
      MATHML_NS,
      `<${element.localName}> is not in the MathML namespace`,
    );
    if (TOKEN_ELEMENTS.has(element.localName)) {
      assert.ok(
        element.childNodes.every((node) => node.nodeType === 3),
        `<${element.localName}> may only hold text`,
      );
      assert.ok(element.textContent.length > 0, `<${element.localName}> is empty`);
    }
    const expectedChildren = { mfrac: 2, msub: 2, msup: 2, msubsup: 3 }[element.localName];
    if (expectedChildren !== undefined) {
      assert.equal(
        element.children.length,
        expectedChildren,
        `<${element.localName}> needs ${expectedChildren} children`,
      );
    }
    if (element.localName === "mtable") {
      assert.ok(element.children.every((row) => row.localName === "mtr"));
      const widths = element.children.map((row) => row.children.length);
      assert.ok(
        widths.every((width) => width === widths[0]),
        "every matrix row has the same length",
      );
      for (const row of element.children)
        assert.ok(row.children.every((cell) => cell.localName === "mtd"));
    }
  }
}

const m = mathBuilder(fakeDocument());

test("math() creates the root element, inline by default and block on request", () => {
  const inline = m.math([m.mi("x")]);
  assertValidMathML(inline);
  assert.equal(inline.getAttribute("display"), null);
  const block = m.math([m.mi("x")], { display: "block" });
  assert.equal(block.getAttribute("display"), "block");
});

test("fractions, subscripts and superscripts have the required children", () => {
  const formula = m.math([
    m.mi("σ"),
    m.mo("("),
    m.mi("z"),
    m.mo(")"),
    m.mo("="),
    m.mfrac(
      m.mn("1"),
      m.mrow(m.mn("1"), m.mo("+"), m.msup(m.mi("e"), m.mrow(m.mo("−"), m.mi("z")))),
    ),
  ]);
  assertValidMathML(formula);
  assert.equal(
    serialize(formula.children[5]),
    "<mfrac><mn>1</mn><mrow><mn>1</mn><mo>+</mo><msup><mi>e</mi><mrow><mo>−</mo><mi>z</mi></mrow></msup></mrow></mfrac>",
  );

  const weight = m.math([
    m.msubsup(m.mi("W"), m.mrow(m.mi("k"), m.mi("j")), m.mrow(m.mo("("), m.mn("2"), m.mo(")"))),
  ]);
  assertValidMathML(weight);
  assert.equal(serialize(m.msub(m.mi("x"), m.mi("i"))), "<msub><mi>x</mi><mi>i</mi></msub>");
});

test("builders reject a missing part instead of producing broken MathML", () => {
  assert.throws(() => m.mfrac(m.mn("1")), TypeError);
  assert.throws(() => m.msub(m.mi("x")), TypeError);
  assert.throws(() => m.msup(undefined, m.mn("2")), TypeError);
  assert.throws(() => m.matrix([[1, 2], [3]]), RangeError);
});

test("strings become text and multi-letter identifiers stay upright", () => {
  const softmax = m.mi("softmax");
  assert.equal(softmax.textContent, "softmax");
  assert.equal(softmax.childNodes[0].nodeType, 3);
  assert.equal(m.mtext("for every k").textContent, "for every k");
});

test("numbers are formatted by format.js for the given view", () => {
  assert.equal(m.mn(0.123456789, "beginner").textContent, "0.123");
  assert.equal(m.mn(0.123456789, "advanced").textContent, "0.123457");
  assert.equal(m.mn(-0.000123456789, "advanced").textContent, "−1.23457 × 10⁻⁴");
  assert.equal(m.mn("2").textContent, "2", "strings are used as they are");
});

test("substituted negative numbers get parentheses, positive ones do not", () => {
  assert.equal(
    serialize(m.num(-0.5, "advanced")),
    '<mrow><mo stretchy="false">(</mo><mn>−0.5</mn><mo stretchy="false">)</mo></mrow>',
  );
  assert.equal(serialize(m.num(0.25, "advanced")), "<mn>0.25</mn>");
});

test("matrix() builds a bracketed table of formatted numbers", () => {
  const matrix = m.matrix(
    [
      [1, -0.5],
      [0.000001234567, 2],
    ],
    "advanced",
  );
  const formula = m.math([matrix], { display: "block" });
  assertValidMathML(formula);
  const table = [...allElements(matrix)].find((element) => element.localName === "mtable");
  assert.equal(table.children.length, 2);
  assert.deepEqual(
    table.children.map((row) => row.children.map((cell) => cell.textContent)),
    [
      ["1", "−0.5"],
      ["1.23457 × 10⁻⁶", "2"],
    ],
  );
  assert.equal(matrix.children[0].textContent, "[");
  assert.equal(matrix.children.at(-1).textContent, "]");
});

test("aligned() lays out a multi-line formula as rows of cells", () => {
  const formula = m.math(
    [
      m.aligned([
        [m.mi("z"), m.mo("="), [m.num(-0.5), m.mo("+"), m.mn(2)]],
        [null, m.mo("="), m.mn(1.5)],
      ]),
    ],
    { display: "block" },
  );
  assertValidMathML(formula);
  const table = formula.children[0];
  assert.equal(table.localName, "mtable");
  assert.equal(table.getAttribute("class"), "aligned");
  assert.deepEqual(
    table.children.map((row) => row.children.map((cell) => cell.textContent)),
    [
      ["z", "=", "(−0.5)+2"],
      ["", "=", "1.5"],
    ],
  );
  // A cell with several parts is wrapped in one <mrow>.
  assert.equal(table.children[0].children[2].children[0].localName, "mrow");
  assert.throws(() => m.aligned([[m.mi("a"), m.mi("b")], [m.mi("c")]]), RangeError);
  assert.throws(() => m.aligned([]), RangeError);
});

test("mo() can force the infix form, for an operator that starts a continued line", () => {
  assert.equal(m.mo("+").getAttribute("form"), null);
  const plus = m.mo("+", { form: "infix" });
  assert.equal(plus.getAttribute("form"), "infix");
  assert.equal(plus.textContent, "+");
  assert.throws(() => m.mo("+", { form: "sideways" }), RangeError);
});

test("fenced() groups both brackets and their content in one <mrow> (research R10)", () => {
  const group = m.fenced("(", ")", m.mn("1"), m.mo("−"), m.mi("a"));
  assert.equal(
    serialize(group),
    '<mrow><mo stretchy="false">(</mo><mn>1</mn><mo>−</mo><mi>a</mi><mo stretchy="false">)</mo></mrow>',
  );
  // A superscript belongs on the whole group, not on the closing bracket.
  const squared = m.msup(m.fenced("(", ")", m.mi("x")), m.mn("2"));
  assertValidMathML(m.math([squared]));
  assert.equal(squared.children[0].localName, "mrow");
  assert.equal(squared.children[0].children.at(-1).textContent, ")");
  assert.throws(() => m.fenced("(", ")"), TypeError, "a group needs content");
});

test("fenced() keeps brackets at text size around anything but tall content", () => {
  const transposed = m.fenced("(", ")", m.msup(m.mi("a"), m.fenced("(", ")", m.mn("1"))));
  const [open, , close] = transposed.children;
  assert.equal(open.getAttribute("stretchy"), "false");
  assert.equal(close.getAttribute("stretchy"), "false");
  const indicator = m.fenced("[", "]", m.mi("k"), m.mo("="), m.mi("j"));
  assert.equal(indicator.children[0].getAttribute("stretchy"), "false", "plain content too");
  // A single number or letter too: without a math font, Firefox stretches the layer mark (1).
  const layer = transposed.children[1].children[1];
  assert.equal(layer.children[0].getAttribute("stretchy"), "false");
  assert.equal(layer.children.at(-1).getAttribute("stretchy"), "false");
});

test("fenced() lets brackets stretch around tall content", () => {
  const tall = [
    m.mfrac(m.mn("1"), m.msup(m.mi("e"), m.mi("z"))),
    m.matrix([[1], [2]]),
    m.msubsup(m.mo("∑"), m.mi("k"), m.mi("K")),
  ];
  for (const content of tall) {
    const group = m.fenced("(", ")", content, m.msub(m.mi("x"), m.mi("k")));
    assert.equal(group.children[0].getAttribute("stretchy"), null);
    assert.equal(group.children.at(-1).getAttribute("stretchy"), null);
  }
});

test("matrix() and num() build their brackets with fenced()", () => {
  const matrix = m.matrix([[m.msup(m.mi("x"), m.mn("2"))]]);
  assert.equal(matrix.children[0].getAttribute("stretchy"), null, "a matrix bracket stretches");
  assert.equal(serialize(m.num(-0.5)), serialize(m.fenced("(", ")", m.mn("−0.5"))));
});
