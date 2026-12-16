/**
 * Number formatting shared by every figure, panel and tool (research R14).
 *
 * Numbers are rounded to *significant digits*, not to a fixed number of decimal places.
 * Gradients are often around 0.0001, and fixed decimals would turn them into 0. The beginner
 * view shows 3 significant digits and the advanced view 6. Every panel states the precision, so
 * a reader can check any calculation by hand (SC-005).
 */

const SIGNIFICANT_DIGITS = { beginner: 3, advanced: 6 };

/**
 * Below these magnitudes a number is written in scientific notation (a × 10ⁿ). In the beginner
 * view only extremely small numbers switch, because "0.000123" is easier to read for most people.
 */
const SCIENTIFIC_BELOW = { beginner: 1e-6, advanced: 1e-3 };
/** At or above this magnitude a number is written in scientific notation in both views. */
const SCIENTIFIC_FROM = 1e9;

const MINUS = "−"; // "−", the typographic minus sign
const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/**
 * The number of significant digits shown in a view.
 * @param {"beginner"|"advanced"} view
 * @returns {number}
 */
export function significantDigits(view) {
  const digits = SIGNIFICANT_DIGITS[view];
  if (digits === undefined) throw new RangeError(`unknown view "${view}"`);
  return digits;
}

/**
 * The sentence fragment that states the precision of a view, e.g. "rounded to 3 significant digits".
 * @param {"beginner"|"advanced"} view
 * @returns {string}
 */
export function precisionLabel(view) {
  return `rounded to ${significantDigits(view)} significant digits`;
}

/** Writes an integer exponent with superscript characters, e.g. -4 → "⁻⁴". */
function superscript(exponent) {
  const digits = String(Math.abs(exponent))
    .split("")
    .map((digit) => SUPERSCRIPT_DIGITS[Number(digit)])
    .join("");
  return (exponent < 0 ? "⁻" : "") + digits;
}

/** Removes trailing zeros after a decimal point: "2.500" → "2.5", "3.000" → "3". */
function stripTrailingZeros(text) {
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

/**
 * Formats a number for display in the given view.
 *
 * @param {number} value
 * @param {"beginner"|"advanced"} view
 * @returns {{text: string, precisionLabel: string}}  e.g. { text: "−0.000123",
 *   precisionLabel: "rounded to 3 significant digits" } or { text: "1.23457 × 10⁻⁴", … }
 */
export function formatNumber(value, view) {
  const digits = significantDigits(view);
  const label = precisionLabel(view);
  if (Number.isNaN(value)) return { text: "not a number", precisionLabel: label };
  if (!Number.isFinite(value))
    return { text: value > 0 ? "∞" : `${MINUS}∞`, precisionLabel: label };
  if (value === 0) return { text: "0", precisionLabel: label };

  const magnitude = Math.abs(value);
  const sign = value < 0 ? MINUS : "";
  let text;
  if (magnitude < SCIENTIFIC_BELOW[view] || magnitude >= SCIENTIFIC_FROM) {
    // toExponential rounds to the requested digits, e.g. 0.000123456 → "1.23456e-4".
    const [mantissa, exponent] = magnitude.toExponential(digits - 1).split("e");
    text = `${stripTrailingZeros(mantissa)} × 10${superscript(Number(exponent))}`;
  } else {
    // toPrecision rounds; converting back to a number drops trailing zeros ("0.500" → 0.5).
    text = String(Number(magnitude.toPrecision(digits)));
  }
  return { text: sign + text, precisionLabel: label };
}

/**
 * Reads a number written by formatNumber back into a JavaScript number (used by tests that
 * recompute a displayed calculation, and by readers' tools).
 * @param {string} text  e.g. "−0.123" or "1.23457 × 10⁻⁴"
 * @returns {number}
 */
export function parseFormattedNumber(text) {
  const normalized = text.trim().replaceAll(MINUS, "-");
  const scientific = normalized.match(/^(-?[\d.]+) × 10([⁻]?[⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/);
  if (!scientific) return Number(normalized);
  const exponent = Number(
    scientific[2]
      .replace("⁻", "-")
      .split("")
      .map((character) => {
        const digit = SUPERSCRIPT_DIGITS.indexOf(character);
        return digit >= 0 ? String(digit) : character;
      })
      .join(""),
  );
  return Number(`${scientific[1]}e${exponent}`);
}
