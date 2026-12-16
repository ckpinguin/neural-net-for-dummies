/**
 * Input preparation that does not depend on the page (research R4 and R7).
 *
 * - The miniature network sees each digit as a 4 × 4 grid, so that all of its weights fit on
 *   screen at once (FR-016).
 * - Drawings are converted to the same 28 × 28 format as the MNIST images (normalizeDrawing).
 */

import { IMAGE_WIDTH, getExample } from "./decode.js";

/** Layer sizes of the miniature network: 16 inputs, 3 hidden neurons, 3 outputs. */
export const MINI_SIZES = [16, 3, 3];

/** The three digits the miniature network tells apart, in output order. */
export const MINI_CLASS_LABELS = [0, 1, 7];

/** The miniature input is a 4 × 4 grid; each cell averages a 7 × 7 block of the 28 × 28 image. */
export const MINI_GRID = 4;
const BLOCK = IMAGE_WIDTH / MINI_GRID; // 7

/**
 * Shrinks a 28 × 28 image to 4 × 4 by averaging each 7 × 7 block of pixels.
 *
 *   pooled[r][c] = (1/49) · Σ pixels[7r + dr][7c + dc]   for dr, dc = 0…6
 *
 * @param {ArrayLike<number>} pixels28  shape 784 (28 × 28, row-major), values 0–1
 * @returns {Float64Array}  shape 16 (4 × 4, row-major), values 0–1
 */
export function poolTo4x4(pixels28) {
  const pooled = new Float64Array(MINI_GRID * MINI_GRID);
  for (let blockRow = 0; blockRow < MINI_GRID; blockRow++) {
    for (let blockCol = 0; blockCol < MINI_GRID; blockCol++) {
      let sum = 0;
      for (let dr = 0; dr < BLOCK; dr++) {
        for (let dc = 0; dc < BLOCK; dc++) {
          sum += pixels28[(blockRow * BLOCK + dr) * IMAGE_WIDTH + blockCol * BLOCK + dc];
        }
      }
      pooled[blockRow * MINI_GRID + blockCol] = sum / (BLOCK * BLOCK);
    }
  }
  return pooled;
}

/**
 * Builds the miniature network's data: only the digits 0, 1 and 7, pooled to 4 × 4, with the
 * labels remapped to class indices 0, 1 and 2 (data-model.md "Derived view").
 *
 * @param {object} dataset  from decodeDataset
 * @returns {{trainImages: Float64Array, trainLabels: Int32Array, trainIndices: Int32Array,
 *            testImages: Float64Array, testLabels: Int32Array, testIndices: Int32Array}}
 *   images: shape M × 16; labels: class indices 0–2; indices: position in the full split
 */
export function miniSubset(dataset) {
  const result = {};
  for (const split of ["train", "test"]) {
    const labels = split === "train" ? dataset.trainLabels : dataset.testLabels;
    const indices = [];
    for (let index = 0; index < labels.length; index++) {
      if (MINI_CLASS_LABELS.includes(labels[index])) indices.push(index);
    }
    const images = new Float64Array(indices.length * MINI_SIZES[0]);
    const classIndices = new Int32Array(indices.length);
    indices.forEach((index, m) => {
      const example = getExample(dataset, split, index);
      images.set(poolTo4x4(example.pixels), m * MINI_SIZES[0]);
      classIndices[m] = MINI_CLASS_LABELS.indexOf(example.label);
    });
    result[`${split}Images`] = images;
    result[`${split}Labels`] = classIndices;
    result[`${split}Indices`] = Int32Array.from(indices);
  }
  return result;
}

// ---- Drawings (research R7; data-model.md "User Drawing") ----------------------------------------

/** The drawing area is a square of this many pixels. */
export const DRAWING_SIZE = 280;
/** A drawing is scaled so that its longer side fits this box, as the MNIST digits were. */
const FIT_BOX = 20;
/** Pixels with less ink than this are background (the soft edges of the brush, say). */
const INK_THRESHOLD = 0.1;

/**
 * @typedef {object} Stage
 * @property {number} width
 * @property {number} height
 * @property {Float64Array} values  row-major, 0 = paper, 1 = ink
 */

/**
 * Prepares a drawing the way the MNIST digits were prepared, so the network sees what it was
 * trained on (research R7; FR-025):
 *
 * 1. crop to the box around the ink;
 * 2. scale it so that its longer side is 20 pixels, keeping its shape: each new pixel is the
 *    average of the area of the drawing it covers;
 * 3. place it in a 28 × 28 grid so that its centre of mass lands in the middle, moving it by
 *    whole pixels (and never so far that ink falls off the grid).
 *
 * @param {ArrayLike<number>} raster  280 × 280 ink values, row-major, 0 = paper, 1 = ink
 * @returns {{stages: {cropped: Stage, scaled20: Stage, centered28: Stage}, pixels: Float64Array,
 *            isEmpty: boolean}}  pixels: the network input, shape 784, values 0–1 (the same array
 *   as stages.centered28.values); isEmpty: true if there is no ink at all
 * @throws {RangeError} if the raster does not have 280 × 280 values
 */
export function normalizeDrawing(raster) {
  const size = DRAWING_SIZE;
  if (raster.length !== size * size) {
    throw new RangeError(
      `expected ${size} × ${size} = ${size * size} values, got ${raster.length}`,
    );
  }
  const grid = IMAGE_WIDTH; // 28
  const pixels = new Float64Array(grid * grid);
  const centered28 = { width: grid, height: grid, values: pixels };

  // 1. The box around the ink.
  let [left, right, top, bottom] = [size, -1, size, -1];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (raster[y * size + x] < INK_THRESHOLD) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  if (right < 0) {
    const nothing = { width: 0, height: 0, values: new Float64Array(0) };
    return { stages: { cropped: nothing, scaled20: nothing, centered28 }, pixels, isEmpty: true };
  }
  const width = right - left + 1;
  const height = bottom - top + 1;
  const cropped = { width, height, values: new Float64Array(width * height) };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      cropped.values[y * width + x] = Math.min(1, Math.max(0, raster[(top + y) * size + left + x]));
    }
  }

  // 2. Longer side to 20 pixels, the other in proportion (at least 1 pixel).
  const scale = FIT_BOX / Math.max(width, height);
  const scaled20 = resizeByArea(
    cropped,
    Math.max(1, Math.round(width * scale)),
    Math.max(1, Math.round(height * scale)),
  );

  // 3. Move the centre of mass to the middle of the 28 × 28 grid.
  let mass = 0;
  let massX = 0;
  let massY = 0;
  for (let y = 0; y < scaled20.height; y++) {
    for (let x = 0; x < scaled20.width; x++) {
      const value = scaled20.values[y * scaled20.width + x];
      mass += value;
      massX += value * (x + 0.5);
      massY += value * (y + 0.5);
    }
  }
  const clamp = (value, max) => Math.min(max, Math.max(0, value));
  const offsetX = clamp(Math.round(grid / 2 - massX / mass), grid - scaled20.width);
  const offsetY = clamp(Math.round(grid / 2 - massY / mass), grid - scaled20.height);
  for (let y = 0; y < scaled20.height; y++) {
    for (let x = 0; x < scaled20.width; x++) {
      pixels[(offsetY + y) * grid + offsetX + x] = scaled20.values[y * scaled20.width + x];
    }
  }
  return { stages: { cropped, scaled20, centered28 }, pixels, isEmpty: false };
}

/**
 * Resizes an image by area averaging: each new pixel is the average of the old pixels it
 * covers, weighted by how much of each it covers.
 * @param {Stage} image
 * @param {number} width  new width
 * @param {number} height  new height
 * @returns {Stage}
 */
function resizeByArea(image, width, height) {
  const values = new Float64Array(width * height);
  const stepX = image.width / width;
  const stepY = image.height / height;
  for (let ty = 0; ty < height; ty++) {
    const y0 = ty * stepY;
    const y1 = y0 + stepY;
    for (let tx = 0; tx < width; tx++) {
      const x0 = tx * stepX;
      const x1 = x0 + stepX;
      let sum = 0;
      for (let y = Math.floor(y0); y < Math.min(image.height, Math.ceil(y1)); y++) {
        const coverY = Math.min(y + 1, y1) - Math.max(y, y0);
        for (let x = Math.floor(x0); x < Math.min(image.width, Math.ceil(x1)); x++) {
          const coverX = Math.min(x + 1, x1) - Math.max(x, x0);
          sum += image.values[y * image.width + x] * coverX * coverY;
        }
      }
      values[ty * width + tx] = Math.min(1, sum / (stepX * stepY));
    }
  }
  return { width, height, values };
}
