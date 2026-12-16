/**
 * Draws a grid of numbers as a picture on a <canvas>, one square per number (research R11, R21).
 *
 * Two color scales are used throughout the tutorial:
 * - grayscale for images: 0 = white paper, 1 = black ink;
 * - diverging for weights and gradients: white at 0, increasingly blue for positive values and
 *   increasingly red for negative values. Negative squares are also hatched with a diagonal
 *   line, so the sign never depends on color alone.
 */

const PAPER = [255, 255, 255];
const INK = [17, 17, 17];
const POSITIVE = [31, 95, 168]; // blue
const NEGATIVE = [179, 38, 30]; // red

/** Mixes two RGB colors: t = 0 gives `from`, t = 1 gives `to`. */
function mix(from, to, t) {
  const amount = Math.min(1, Math.max(0, t));
  return from.map((channel, i) => Math.round(channel + (to[i] - channel) * amount));
}

/**
 * The color of one square.
 * @param {number} value
 * @param {boolean} diverging
 * @param {number} maxAbs  the magnitude that gets the full color (diverging only)
 * @returns {number[]}  [r, g, b]
 */
function colorFor(value, diverging, maxAbs) {
  if (!diverging) return mix(PAPER, INK, value);
  if (maxAbs === 0) return PAPER;
  return mix(PAPER, value >= 0 ? POSITIVE : NEGATIVE, Math.abs(value) / maxAbs);
}

/**
 * Draws `values` (height × width, row-major) on `canvas`.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {ArrayLike<number>} values  shape height × width
 * @param {number} width  squares per row
 * @param {number} height  number of rows
 * @param {object} [options]
 * @param {number} [options.scale]  canvas pixels per square, default 8
 * @param {boolean} [options.diverging]  false (default): grayscale for brightness 0–1;
 *   true: blue for positive, red and hatched for negative, white for 0
 * @param {number} [options.maxAbs]  diverging only: the magnitude drawn with the full color
 *   (default: the largest |value|), so several images can share one scale
 * @param {boolean} [options.gridLines]  draw thin lines between the squares
 * @param {string} options.label  accessible name, e.g. "Handwritten 7, 28 by 28 pixels"
 * @returns {void}
 */
export function drawPixelImage(canvas, values, width, height, options = {}) {
  const { scale = 8, diverging = false, gridLines = false, label } = options;
  let { maxAbs } = options;
  if (diverging && maxAbs === undefined) {
    maxAbs = 0;
    for (const value of values) maxAbs = Math.max(maxAbs, Math.abs(value));
  }

  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.classList.add("pixel-image");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label ?? `Image of ${width} by ${height} values`);

  // The squares are written straight into the canvas's pixels, and the hatch lines are collected
  // into one path per shade and drawn with a single stroke each. Drawing every square and every
  // line separately gives the same picture, but the lab redraws 32 or more of these images
  // several times a second while training runs, and that was slow enough in some browsers to
  // delay the reader's clicks (FR-023). Each hatch line stays inside its own square, so drawing
  // them together changes at most how some browsers smooth the lines' edges, by a few shades.
  const context = canvas.getContext("2d");
  const pixels = context.createImageData(canvas.width, canvas.height);
  const { data } = pixels;
  const lightHatch = new Path2D(); // on strongly negative squares
  const darkHatch = new Path2D(); // on the others
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const value = values[row * width + col];
      const [r, g, b] = colorFor(value, diverging, maxAbs);
      for (let y = row * scale; y < (row + 1) * scale; y++) {
        for (let x = col * scale; x < (col + 1) * scale; x++) {
          const at = (y * canvas.width + x) * 4;
          data[at] = r;
          data[at + 1] = g;
          data[at + 2] = b;
          data[at + 3] = 255;
        }
      }

      if (diverging && value < 0 && scale >= 4 && Math.abs(value) > 0.05 * maxAbs) {
        // Hatch negative squares: a diagonal line in a contrasting shade.
        const hatch = Math.abs(value) / maxAbs > 0.5 ? lightHatch : darkHatch;
        hatch.moveTo(col * scale + 1, row * scale + 1);
        hatch.lineTo((col + 1) * scale - 1, (row + 1) * scale - 1);
      }
    }
  }
  context.putImageData(pixels, 0, 0);
  if (diverging && scale >= 4) {
    context.lineWidth = Math.max(1, scale / 8);
    context.strokeStyle = "rgb(255 255 255 / 0.75)";
    context.stroke(lightHatch);
    context.strokeStyle = "rgb(0 0 0 / 0.45)";
    context.stroke(darkHatch);
  }

  if (gridLines && scale >= 6) {
    context.strokeStyle = "rgb(0 0 0 / 0.15)";
    context.lineWidth = 1;
    context.beginPath();
    for (let col = 1; col < width; col++) {
      context.moveTo(col * scale + 0.5, 0);
      context.lineTo(col * scale + 0.5, height * scale);
    }
    for (let row = 1; row < height; row++) {
      context.moveTo(0, row * scale + 0.5);
      context.lineTo(width * scale, row * scale + 0.5);
    }
    context.stroke();
  }
}
