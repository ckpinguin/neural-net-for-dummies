/**
 * Decoders for the bundled data files (contracts/data-formats.md).
 *
 * These functions take bytes that are already decompressed, so they are shared by the browser
 * (after DecompressionStream, see load.js) and by Node (after node:zlib, in the tests and data
 * scripts). They never touch the page or the network.
 */

import { networkFromParameters, parameterLengths, PARAMETER_NAMES } from "../nn/network.js";

/** The only manifest layout this code understands. */
export const SUPPORTED_FORMAT_VERSION = 1;

/** Every image is a 28 × 28 grid of brightness values. */
export const IMAGE_WIDTH = 28;
export const IMAGE_HEIGHT = 28;
export const IMAGE_SIZE = IMAGE_WIDTH * IMAGE_HEIGHT; // 784

/**
 * Throws a readable error unless the manifest uses the supported format version.
 * @param {object} manifest  the parsed manifest.json
 */
export function checkFormatVersion(manifest) {
  if (manifest?.formatVersion !== SUPPORTED_FORMAT_VERSION) {
    throw new Error(
      `The data files use format version ${manifest?.formatVersion}, but this page only ` +
        `understands format version ${SUPPORTED_FORMAT_VERSION}. Reload the page to get matching files.`,
    );
  }
}

/** Views an ArrayBuffer or Uint8Array as bytes without copying. */
function asBytes(buffer) {
  return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
}

/** Throws a readable error unless `bytes` has exactly the expected length. */
function expectSize(bytes, expectedLength, description) {
  if (bytes.byteLength !== expectedLength) {
    throw new Error(
      `The ${description} file has the wrong size: expected ${expectedLength} bytes, ` +
        `got ${bytes.byteLength}.`,
    );
  }
}

/** Throws unless every label is a digit 0–9. */
function expectDigits(labels, description) {
  for (const label of labels) {
    if (label > 9) throw new Error(`The ${description} file contains the invalid label ${label}.`);
  }
}

/**
 * Turns the four decompressed MNIST subset files into a Dataset.
 *
 * Pixel `i` of image `n` is byte `n·784 + i` (row-major, 0 = background, 255 = ink).
 *
 * @param {object} manifest  the parsed manifest.json
 * @param {{trainImages, trainLabels, testImages, testLabels}} buffers  decompressed bytes
 *   (ArrayBuffer or Uint8Array)
 * @returns {{trainImages: Uint8Array, trainLabels: Uint8Array, testImages: Uint8Array,
 *            testLabels: Uint8Array, manifest: object}}  shapes: 10000·784, 10000, 2000·784, 2000
 * @throws {Error} if the format version or a file size is wrong
 */
export function decodeDataset(manifest, buffers) {
  checkFormatVersion(manifest);
  const trainImages = asBytes(buffers.trainImages);
  const trainLabels = asBytes(buffers.trainLabels);
  const testImages = asBytes(buffers.testImages);
  const testLabels = asBytes(buffers.testLabels);

  expectSize(trainImages, manifest.train.count * IMAGE_SIZE, "training images");
  expectSize(trainLabels, manifest.train.count, "training labels");
  expectSize(testImages, manifest.test.count * IMAGE_SIZE, "test images");
  expectSize(testLabels, manifest.test.count, "test labels");
  expectDigits(trainLabels, "training labels");
  expectDigits(testLabels, "test labels");

  return { trainImages, trainLabels, testImages, testLabels, manifest };
}

/**
 * Returns one digit example with its pixels scaled to network inputs (brightness / 255).
 *
 * @param {object} dataset  from decodeDataset
 * @param {"train"|"test"} split
 * @param {number} index  position within that split
 * @returns {{pixels: Float64Array, label: number, split: string, index: number}}
 *   pixels: shape 784 (28 × 28, row-major), values 0–1
 */
export function getExample(dataset, split, index) {
  if (split !== "train" && split !== "test") throw new RangeError(`unknown split "${split}"`);
  const images = split === "train" ? dataset.trainImages : dataset.testImages;
  const labels = split === "train" ? dataset.trainLabels : dataset.testLabels;
  if (!Number.isInteger(index) || index < 0 || index >= labels.length) {
    throw new RangeError(`there is no ${split} example ${index}`);
  }
  const pixels = new Float64Array(IMAGE_SIZE);
  const start = index * IMAGE_SIZE;
  for (let i = 0; i < IMAGE_SIZE; i++) pixels[i] = images[start + i] / 255;
  return { pixels, label: labels[index], split, index };
}

/**
 * Converts stored brightness bytes (0–255) to network inputs (0–1), for many images at once.
 * @param {Uint8Array} bytes  shape M·784
 * @returns {Float64Array}  shape M·784
 */
export function toUnitRange(bytes) {
  const values = new Float64Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) values[i] = bytes[i] / 255;
  return values;
}

/**
 * Turns the decompressed weight file into the ready-trained Network.
 *
 * The file holds little-endian float32 values in the order W1, b1, W2, b2 (each matrix
 * row-major), with the shapes given by manifest.pretrained.sizes.
 *
 * @param {object} manifest  the parsed manifest.json
 * @param {ArrayBuffer|Uint8Array} buffer  decompressed weight bytes
 * @returns {import("../nn/network.js").Network}  with origin "pretrained"
 * @throws {Error} if the format version, data type, order or size is wrong
 */
export function decodePretrained(manifest, buffer) {
  checkFormatVersion(manifest);
  const { sizes, order, dtype, classLabels } = manifest.pretrained;
  if (dtype !== "float32-le") throw new Error(`Unsupported weight data type "${dtype}".`);
  if (order.join(",") !== PARAMETER_NAMES.join(",")) {
    throw new Error(`Unsupported weight order "${order}".`);
  }
  const lengths = parameterLengths(sizes);
  const valueCount = PARAMETER_NAMES.reduce((total, name) => total + lengths[name], 0);
  const bytes = asBytes(buffer);
  expectSize(bytes, 4 * valueCount, "pretrained weights");

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parameters = {};
  let offset = 0;
  for (const name of PARAMETER_NAMES) {
    const values = new Float64Array(lengths[name]);
    for (let i = 0; i < values.length; i++) {
      values[i] = view.getFloat32(offset, true); // true = little-endian
      offset += 4;
    }
    parameters[name] = values;
  }
  return networkFromParameters({ sizes, ...parameters, classLabels, origin: "pretrained" });
}
