// Unit tests for site/js/data/preprocess.js: the miniature network's 4 × 4 input (task T031)
// and, with the drawing tool, the drawing normalization (task T084).

import { test } from "node:test";
import assert from "node:assert/strict";

import {
  poolTo4x4,
  miniSubset,
  normalizeDrawing,
  MINI_SIZES,
  MINI_CLASS_LABELS,
  DRAWING_SIZE,
} from "../../site/js/data/preprocess.js";

const TOLERANCE = 1e-12;

test("poolTo4x4 averages each 7 × 7 block into one of 16 values", () => {
  // Fill block (row 1, column 2) with ink and one pixel of block (3, 3) with half brightness.
  const pixels = new Float64Array(784);
  for (let r = 7; r < 14; r++) for (let c = 14; c < 21; c++) pixels[r * 28 + c] = 1;
  pixels[27 * 28 + 27] = 0.5;
  const pooled = poolTo4x4(pixels);
  assert.equal(pooled.length, 16);
  assert.ok(Math.abs(pooled[1 * 4 + 2] - 1) <= TOLERANCE, "full block");
  assert.ok(Math.abs(pooled[3 * 4 + 3] - 0.5 / 49) <= TOLERANCE, "one pixel of 49");
  const others = [...pooled].filter((_, i) => i !== 6 && i !== 15);
  assert.ok(
    others.every((value) => value === 0),
    "empty blocks stay 0",
  );
});

test("poolTo4x4 keeps the mean brightness of the whole image", () => {
  const pixels = Float64Array.from({ length: 784 }, (_, i) => ((i * 37) % 101) / 100);
  const meanOf = (values) => values.reduce((sum, value) => sum + value, 0) / values.length;
  assert.ok(Math.abs(meanOf(poolTo4x4(pixels)) - meanOf(pixels)) <= TOLERANCE);
});

test("miniSubset keeps only the digits 0, 1 and 7, remapped to classes 0–2", () => {
  // A tiny fake dataset: 5 training and 4 test images, each filled with its own label / 10.
  const trainDigits = [7, 3, 0, 1, 9];
  const testDigits = [1, 2, 7, 0];
  const imagesFor = (digits) => {
    const images = new Uint8Array(digits.length * 784);
    digits.forEach((digit, n) => images.fill(digit * 10, n * 784, (n + 1) * 784));
    return images;
  };
  const dataset = {
    trainImages: imagesFor(trainDigits),
    trainLabels: Uint8Array.from(trainDigits),
    testImages: imagesFor(testDigits),
    testLabels: Uint8Array.from(testDigits),
  };
  const subset = miniSubset(dataset);
  assert.deepEqual(MINI_SIZES, [16, 3, 3]);
  assert.deepEqual(MINI_CLASS_LABELS, [0, 1, 7]);
  assert.deepEqual([...subset.trainIndices], [0, 2, 3]);
  assert.deepEqual([...subset.trainLabels], [2, 0, 1]);
  assert.deepEqual([...subset.testIndices], [0, 2, 3]);
  assert.deepEqual([...subset.testLabels], [1, 2, 0]);
  assert.equal(subset.trainImages.length, 3 * 16);
  // The first kept training image is a 7: every pooled value is 70/255.
  assert.ok(subset.trainImages.subarray(0, 16).every((v) => Math.abs(v - 70 / 255) <= TOLERANCE));
});

// ---- Drawings (task T084; research R7; data-model.md "User Drawing") ---------------------------

/**
 * A 280 × 280 ink raster (0 = paper, 1 = ink) with thick strokes, like the drawing area makes:
 * each stroke is a line between two points with a round brush of the given radius.
 */
function strokeRaster(strokes, radius = 10) {
  const raster = new Float64Array(DRAWING_SIZE * DRAWING_SIZE);
  for (const [[x0, y0], [x1, y1]] of strokes) {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let s = 0; s <= steps; s++) {
      const cx = x0 + ((x1 - x0) * s) / steps;
      const cy = y0 + ((y1 - y0) * s) / steps;
      for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
        for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
          if (x < 0 || y < 0 || x >= DRAWING_SIZE || y >= DRAWING_SIZE) continue;
          if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius ** 2)
            raster[y * DRAWING_SIZE + x] = 1;
        }
      }
    }
  }
  return raster;
}

/** A ring (a "0") of the given centre, radius and stroke radius. */
function ring(cx, cy, r, strokeRadius) {
  const points = Array.from({ length: 41 }, (_, n) => [
    cx + r * Math.cos((n / 40) * 2 * Math.PI),
    cy + r * Math.sin((n / 40) * 2 * Math.PI),
  ]);
  return strokeRaster(
    points.slice(1).map((point, n) => [points[n], point]),
    strokeRadius,
  );
}

/** Centre of mass of a 28 × 28 image, in pixel units (pixel centres at +0.5). */
function centreOfMass(pixels) {
  let total = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < 784; i++) {
    total += pixels[i];
    x += pixels[i] * ((i % 28) + 0.5);
    y += pixels[i] * (Math.floor(i / 28) + 0.5);
  }
  return [x / total, y / total];
}

/** Width and height of the box around every pixel with ink. */
function inkBox(pixels) {
  let [left, right, top, bottom] = [28, -1, 28, -1];
  for (let i = 0; i < 784; i++) {
    if (pixels[i] <= 0) continue;
    left = Math.min(left, i % 28);
    right = Math.max(right, i % 28);
    top = Math.min(top, Math.floor(i / 28));
    bottom = Math.max(bottom, Math.floor(i / 28));
  }
  return [right - left + 1, bottom - top + 1];
}

const DRAWINGS = {
  "a 1 near the left edge": strokeRaster([
    [
      [60, 40],
      [60, 240],
    ],
  ]),
  "a small 0 in the bottom-right corner": ring(225, 225, 30, 8),
  "a 7": strokeRaster([
    [
      [40, 50],
      [200, 50],
    ],
    [
      [200, 50],
      [100, 250],
    ],
  ]),
  "a wide dash": strokeRaster(
    [
      [
        [20, 140],
        [260, 140],
      ],
    ],
    6,
  ),
  "a dot": strokeRaster(
    [
      [
        [140, 140],
        [140, 140],
      ],
    ],
    11,
  ),
};

test("normalizeDrawing centres every drawing by its centre of mass and fits its ink into 20 × 20", () => {
  for (const [name, raster] of Object.entries(DRAWINGS)) {
    const result = normalizeDrawing(raster);
    assert.equal(result.isEmpty, false, name);
    const [cx, cy] = centreOfMass(result.pixels);
    assert.ok(
      Math.abs(cx - 14) <= 1 && Math.abs(cy - 14) <= 1,
      `${name}: centre of mass (${cx}, ${cy})`,
    );
    const [width, height] = inkBox(result.pixels);
    assert.ok(width <= 20 && height <= 20, `${name}: ink box ${width} × ${height}`);
    assert.equal(Math.max(width, height), 20, `${name}: the longer side is scaled to 20`);
  }
});

test("normalizeDrawing keeps the stages: cropped ink, scaled to fit 20 × 20, centred in 28 × 28", () => {
  const { stages, pixels } = normalizeDrawing(DRAWINGS["a 1 near the left edge"]);
  // The stroke covers x 50–70 and y 30–250 of the raster.
  assert.deepEqual([stages.cropped.width, stages.cropped.height], [20, 220]);
  assert.equal(stages.cropped.values.length, 20 * 220);
  // Scaled with its aspect ratio kept: 220 → 20, so 20 → 2.
  assert.deepEqual([stages.scaled20.width, stages.scaled20.height], [2, 20]);
  assert.deepEqual([stages.centered28.width, stages.centered28.height], [28, 28]);
  assert.equal(stages.centered28.values, pixels);

  const dash = normalizeDrawing(DRAWINGS["a wide dash"]).stages.scaled20;
  assert.equal(dash.width, 20);
  assert.ok(dash.height >= 1 && dash.height <= 2, `dash height ${dash.height}`);
});

test("normalizeDrawing returns exactly 784 values between 0 and 1", () => {
  for (const [name, raster] of Object.entries(DRAWINGS)) {
    const { pixels } = normalizeDrawing(raster);
    assert.ok(pixels instanceof Float64Array, name);
    assert.equal(pixels.length, 784, name);
    assert.ok(
      pixels.every((value) => value >= 0 && value <= 1),
      name,
    );
  }
  // Area averaging keeps the solid core of a thick stroke at full ink.
  assert.ok(Math.max(...normalizeDrawing(DRAWINGS["a 7"]).pixels) > 0.99);
});

test("an empty drawing is reported as empty, with 784 zeros", () => {
  for (const raster of [
    new Float64Array(DRAWING_SIZE * DRAWING_SIZE),
    new Float64Array(DRAWING_SIZE * DRAWING_SIZE).fill(0.02),
  ]) {
    const result = normalizeDrawing(raster);
    assert.equal(result.isEmpty, true);
    assert.equal(result.pixels.length, 784);
    assert.ok(result.pixels.every((value) => value === 0));
    assert.deepEqual([result.stages.cropped.width, result.stages.cropped.height], [0, 0]);
  }
  assert.throws(() => normalizeDrawing(new Float64Array(100)), RangeError);
});
