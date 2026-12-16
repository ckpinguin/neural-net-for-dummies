// Unit tests for number formatting in site/js/util/format.js (task T015, research R14).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  formatNumber,
  significantDigits,
  precisionLabel,
  parseFormattedNumber,
} from "../../site/js/util/format.js";

test("the beginner view rounds to 3 significant digits", () => {
  assert.equal(formatNumber(0.123456789, "beginner").text, "0.123");
  assert.equal(formatNumber(1.98765, "beginner").text, "1.99");
  assert.equal(formatNumber(123.456, "beginner").text, "123");
  assert.equal(formatNumber(0.5, "beginner").text, "0.5");
  // Small values keep their significant digits instead of being rounded to 0.
  assert.equal(formatNumber(0.000123456, "beginner").text, "0.000123");
});

test("the advanced view rounds to 6 significant digits", () => {
  assert.equal(formatNumber(0.123456789, "advanced").text, "0.123457");
  assert.equal(formatNumber(1.98765432, "advanced").text, "1.98765");
  assert.equal(formatNumber(0.25, "advanced").text, "0.25");
});

test("the advanced view switches small magnitudes to scientific notation", () => {
  assert.equal(formatNumber(0.000123456789, "advanced").text, "1.23457 × 10⁻⁴");
  assert.equal(formatNumber(-0.0000250001, "advanced").text, "−2.50001 × 10⁻⁵");
  // Trailing zeros of the mantissa are dropped: 2.50000 → 2.5.
  assert.equal(formatNumber(-0.0000250000001, "advanced").text, "−2.5 × 10⁻⁵");
  assert.equal(formatNumber(0.00099999999, "advanced").text, "1 × 10⁻³");
  assert.equal(formatNumber(0.001, "advanced").text, "0.001");
});

test("extremely small values use scientific notation in the beginner view too", () => {
  assert.equal(formatNumber(2.5e-9, "beginner").text, "2.5 × 10⁻⁹");
});

test("negative values use a real minus sign, and zero is plain 0", () => {
  assert.equal(formatNumber(-0.123456, "beginner").text, "−0.123");
  assert.equal(formatNumber(-3, "advanced").text, "−3");
  assert.equal(formatNumber(0, "beginner").text, "0");
  assert.equal(formatNumber(-0, "advanced").text, "0");
});

test("a precision label is returned with every number", () => {
  assert.equal(formatNumber(1, "beginner").precisionLabel, "rounded to 3 significant digits");
  assert.equal(formatNumber(1, "advanced").precisionLabel, "rounded to 6 significant digits");
  assert.equal(precisionLabel("beginner"), "rounded to 3 significant digits");
  assert.equal(significantDigits("beginner"), 3);
  assert.equal(significantDigits("advanced"), 6);
});

test("an unknown view is rejected", () => {
  assert.throws(() => formatNumber(1, "expert"), RangeError);
});

test("non-finite values are shown as text and never as a broken number", () => {
  assert.equal(formatNumber(Number.NaN, "beginner").text, "not a number");
  assert.equal(formatNumber(Number.POSITIVE_INFINITY, "advanced").text, "∞");
  assert.equal(formatNumber(Number.NEGATIVE_INFINITY, "advanced").text, "−∞");
});

test("parseFormattedNumber reads a displayed number back, within its precision", () => {
  const values = [0.123456789, -0.000123456789, 42.4242, -7.5e-7, 0, 1e-12, 98765.4321];
  for (const view of ["beginner", "advanced"]) {
    for (const value of values) {
      const parsed = parseFormattedNumber(formatNumber(value, view).text);
      // Rounding to d significant digits changes a value by at most half a unit in the last
      // place: |parsed − value| ≤ 0.5 · 10^(exponent − d + 1).
      const exponent = value === 0 ? 0 : Math.floor(Math.log10(Math.abs(value)));
      const tolerance = 0.5 * 10 ** (exponent - significantDigits(view) + 1) * (1 + 1e-9);
      assert.ok(
        Math.abs(parsed - value) <= tolerance,
        `${view}: ${value} → ${formatNumber(value, view).text} → ${parsed}`,
      );
    }
  }
});
