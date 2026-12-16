/**
 * Builds the bundled MNIST subset in site/data/ (research R5, contracts/data-formats.md).
 *
 * It reads the four original MNIST files (IDX format, gzip-compressed), picks a class-balanced
 * subset with a fixed seed, and writes:
 *
 *   site/data/train-images.u8.gz   10,000 images × 784 bytes (1,000 per digit)
 *   site/data/train-labels.u8.gz   10,000 labels
 *   site/data/test-images.u8.gz     2,000 images × 784 bytes (200 per digit)
 *   site/data/test-labels.u8.gz     2,000 labels
 *   site/data/manifest.json        sizes, file names and sha256 checksums
 *
 * Training images come from the official training set and test images from the official test
 * set, so the two never overlap. Running the script again gives exactly the same files.
 *
 * Usage: npm run data:prepare -- --input ./mnist-raw
 * The input folder must contain train-images-idx3-ubyte.gz, train-labels-idx1-ubyte.gz,
 * t10k-images-idx3-ubyte.gz and t10k-labels-idx1-ubyte.gz.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { createRng, shuffleInPlace } from "../site/js/nn/random.js";
import { decodeDataset, IMAGE_SIZE, IMAGE_WIDTH, IMAGE_HEIGHT } from "../site/js/data/decode.js";

/** Default output folder: <repository>/site/data/ */
export const DATA_DIR = fileURLToPath(new URL("../site/data/", import.meta.url));

/** The original MNIST file names. */
export const MNIST_FILES = {
  trainImages: "train-images-idx3-ubyte.gz",
  trainLabels: "train-labels-idx1-ubyte.gz",
  testImages: "t10k-images-idx3-ubyte.gz",
  testLabels: "t10k-labels-idx1-ubyte.gz",
};

/** Seed for picking the subset (manifest.selectionSeed). */
export const SELECTION_SEED = 42;
const TRAIN_PER_CLASS = 1000;
const TEST_PER_CLASS = 200;

/**
 * Parses an IDX file, the format of the original MNIST files: a 4-byte "magic number" whose
 * third byte is the data type (0x08 = unsigned byte) and whose fourth byte is the number of
 * dimensions, then one big-endian 32-bit size per dimension, then the values.
 *
 * @param {Uint8Array} bytes  decompressed file contents
 * @returns {{dimensions: number[], data: Uint8Array}}
 */
export function readIdx(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint16(0) !== 0 || view.getUint8(2) !== 0x08) {
    throw new Error("Not an IDX file of unsigned bytes.");
  }
  const dimensionCount = view.getUint8(3);
  const dimensions = [];
  for (let d = 0; d < dimensionCount; d++) dimensions.push(view.getUint32(4 + 4 * d)); // big-endian
  const data = bytes.subarray(4 + 4 * dimensionCount);
  const expectedLength = dimensions.reduce((product, size) => product * size, 1);
  if (data.length !== expectedLength) {
    throw new Error(`IDX data has ${data.length} values, expected ${expectedLength}.`);
  }
  return { dimensions, data };
}

/**
 * Reads the four original MNIST files.
 * @param {string} inputDir  folder holding the files named in MNIST_FILES
 * @returns {{trainImages: Uint8Array, trainLabels: Uint8Array, testImages: Uint8Array,
 *            testLabels: Uint8Array}}  shapes 60000·784, 60000, 10000·784, 10000
 */
export function readMnist(inputDir) {
  const result = {};
  for (const [key, fileName] of Object.entries(MNIST_FILES)) {
    const filePath = path.join(inputDir, fileName);
    if (!existsSync(filePath)) throw new Error(`Missing ${filePath}.`);
    const { dimensions, data } = readIdx(new Uint8Array(gunzipSync(readFileSync(filePath))));
    const isImages = key.endsWith("Images");
    const shapeIsValid = isImages
      ? dimensions.length === 3 && dimensions[1] === IMAGE_HEIGHT && dimensions[2] === IMAGE_WIDTH
      : dimensions.length === 1;
    if (!shapeIsValid) throw new Error(`${fileName} has the unexpected shape [${dimensions}].`);
    result[key] = data;
  }
  return result;
}

/**
 * Picks `perClass` examples of every digit, at random but reproducibly: each digit's examples
 * are shuffled and the first `perClass` kept, then the combined list is shuffled again so the
 * digits are mixed.
 *
 * @param {Uint8Array} labels  digit of every example
 * @param {number} perClass
 * @param {() => number} rng  seeded generator
 * @returns {Int32Array}  indices of the chosen examples, length 10 · perClass
 */
export function selectBalancedSubset(labels, perClass, rng) {
  const indicesByDigit = Array.from({ length: 10 }, () => []);
  labels.forEach((label, index) => indicesByDigit[label].push(index));
  const chosen = [];
  indicesByDigit.forEach((indices, digit) => {
    if (indices.length < perClass) throw new Error(`Only ${indices.length} examples of ${digit}.`);
    shuffleInPlace(indices, rng);
    chosen.push(...indices.slice(0, perClass));
  });
  shuffleInPlace(chosen, rng);
  return Int32Array.from(chosen);
}

/**
 * Copies the chosen images, one after another.
 * @param {Uint8Array} images  shape M·784
 * @param {Int32Array} indices  which images to copy
 * @returns {Uint8Array}  shape indices.length·784
 */
function gatherImages(images, indices) {
  const subset = new Uint8Array(indices.length * IMAGE_SIZE);
  indices.forEach((index, position) => {
    subset.set(
      images.subarray(index * IMAGE_SIZE, (index + 1) * IMAGE_SIZE),
      position * IMAGE_SIZE,
    );
  });
  return subset;
}

/**
 * The SHA-256 checksum of some bytes, as lowercase hexadecimal.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * Writes bytes gzip-compressed (maximum compression).
 * @param {string} filePath
 * @param {Uint8Array} bytes
 */
export function writeGzip(filePath, bytes) {
  writeFileSync(filePath, gzipSync(bytes, { level: 9 }));
}

/** Reads the existing manifest, or returns null if there is none yet. */
export function readManifest(outputDir) {
  const manifestPath = path.join(outputDir, "manifest.json");
  return existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : null;
}

/** Writes the manifest as readable JSON. */
export function writeManifest(outputDir, manifest) {
  writeFileSync(path.join(outputDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

/** Runs the script: read MNIST, choose the subset, write the files and the manifest. */
function main() {
  const { values } = parseArgs({
    options: { input: { type: "string" }, output: { type: "string", default: DATA_DIR } },
  });
  if (!values.input) {
    console.error("Usage: npm run data:prepare -- --input <folder with the MNIST .gz files>");
    process.exit(1);
  }
  mkdirSync(values.output, { recursive: true });

  const mnist = readMnist(values.input);
  const rng = createRng(SELECTION_SEED);
  const trainIndices = selectBalancedSubset(mnist.trainLabels, TRAIN_PER_CLASS, rng);
  const testIndices = selectBalancedSubset(mnist.testLabels, TEST_PER_CLASS, rng);

  const buffers = {
    trainImages: gatherImages(mnist.trainImages, trainIndices),
    trainLabels: Uint8Array.from(trainIndices, (index) => mnist.trainLabels[index]),
    testImages: gatherImages(mnist.testImages, testIndices),
    testLabels: Uint8Array.from(testIndices, (index) => mnist.testLabels[index]),
  };
  const fileNames = {
    trainImages: "train-images.u8.gz",
    trainLabels: "train-labels.u8.gz",
    testImages: "test-images.u8.gz",
    testLabels: "test-labels.u8.gz",
  };
  for (const [key, fileName] of Object.entries(fileNames)) {
    writeGzip(path.join(values.output, fileName), buffers[key]);
  }

  const previous = readManifest(values.output);
  const manifest = {
    formatVersion: 1,
    source: {
      name: "MNIST",
      authors: "Yann LeCun, Corinna Cortes, Christopher J.C. Burges",
      license: "CC BY-SA 3.0",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/3.0/",
    },
    imageShape: [IMAGE_HEIGHT, IMAGE_WIDTH],
    train: {
      count: trainIndices.length,
      perClass: TRAIN_PER_CLASS,
      images: fileNames.trainImages,
      labels: fileNames.trainLabels,
      sha256: { images: sha256(buffers.trainImages), labels: sha256(buffers.trainLabels) },
    },
    test: {
      count: testIndices.length,
      perClass: TEST_PER_CLASS,
      images: fileNames.testImages,
      labels: fileNames.testLabels,
      sha256: { images: sha256(buffers.testImages), labels: sha256(buffers.testLabels) },
    },
    selectionSeed: SELECTION_SEED,
    // Keep the ready-trained network's entry, which train-pretrained.mjs maintains.
    ...(previous?.pretrained ? { pretrained: previous.pretrained } : {}),
  };
  decodeDataset(manifest, buffers); // self-check: throws if anything does not fit
  writeManifest(values.output, manifest);
  console.log(
    `Wrote ${trainIndices.length} training and ${testIndices.length} test images to ${values.output}`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
