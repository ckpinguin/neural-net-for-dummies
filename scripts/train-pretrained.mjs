/**
 * Trains the ready-trained network and writes it to site/data/ (research R6).
 *
 * Network: 784-32-10, the same shape as the training lab's default, so readers can compare the
 * two directly. It uses the same network code as the page (site/js/nn/network.js).
 *
 * Training: all 60,000 official MNIST training images, each shifted by a random amount of up
 * to ±2 pixels every time it is used ("augmentation"), 15 epochs, learning rate 0.5, batch
 * size 32, seed 42. The shifts make the network less sensitive to where a digit sits in the
 * image, which helps with hand-drawn digits (SC-006).
 *
 * Output: site/data/pretrained-784-32-10.f32.gz (little-endian float32 values in the order
 * W1, b1, W2, b2) and the `pretrained` entry of site/data/manifest.json, including the accuracy
 * on the bundled test set.
 *
 * Usage: npm run data:pretrain -- --input ./mnist-raw [--epochs 15]
 * Run `npm run data:prepare` first: the accuracy is measured on the bundled test set.
 */

import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import {
  DATA_DIR,
  readMnist,
  readManifest,
  writeManifest,
  writeGzip,
  sha256,
} from "./prepare-data.mjs";
import {
  createNetwork,
  trainBatch,
  accuracy,
  parameterLengths,
  PARAMETER_NAMES,
} from "../site/js/nn/network.js";
import { createRng, shuffleInPlace } from "../site/js/nn/random.js";
import {
  decodeDataset,
  decodePretrained,
  toUnitRange,
  IMAGE_SIZE,
  IMAGE_WIDTH,
  IMAGE_HEIGHT,
} from "../site/js/data/decode.js";

/** The pretraining settings, recorded in manifest.pretrained.training. */
export const PRETRAINING = {
  sizes: [784, 32, 10],
  epochs: 15,
  learningRate: 0.5,
  batchSize: 32,
  seed: 42,
  maxShift: 2,
};

/**
 * Copies one 28 × 28 image, moved right by `dx` and down by `dy` pixels, into `target` and
 * scales it to 0–1. Pixels moved in from outside the image are background (0).
 *
 * @param {Float64Array} target  destination, values 0–1
 * @param {number} targetOffset  where the image starts in `target`
 * @param {Uint8Array} source  images as bytes 0–255
 * @param {number} sourceOffset  where the image starts in `source`
 * @param {number} dx  horizontal shift in pixels (positive = right)
 * @param {number} dy  vertical shift in pixels (positive = down)
 */
export function shiftImageInto(target, targetOffset, source, sourceOffset, dx, dy) {
  for (let row = 0; row < IMAGE_HEIGHT; row++) {
    for (let col = 0; col < IMAGE_WIDTH; col++) {
      const sourceRow = row - dy;
      const sourceCol = col - dx;
      const inside =
        sourceRow >= 0 && sourceRow < IMAGE_HEIGHT && sourceCol >= 0 && sourceCol < IMAGE_WIDTH;
      target[targetOffset + row * IMAGE_WIDTH + col] = inside
        ? source[sourceOffset + sourceRow * IMAGE_WIDTH + sourceCol] / 255
        : 0;
    }
  }
}

/**
 * Packs the parameters as little-endian float32 values in the order W1, b1, W2, b2.
 * @param {object} net  a Network
 * @returns {Uint8Array}
 */
export function encodeWeights(net) {
  const lengths = parameterLengths(net.sizes);
  const valueCount = PARAMETER_NAMES.reduce((total, name) => total + lengths[name], 0);
  const bytes = new Uint8Array(4 * valueCount);
  const view = new DataView(bytes.buffer);
  let offset = 0;
  for (const name of PARAMETER_NAMES) {
    for (const value of net[name]) {
      view.setFloat32(offset, value, true); // true = little-endian
      offset += 4;
    }
  }
  return bytes;
}

/** Reads the bundled test set from the output folder (written by prepare-data.mjs). */
function readBundledTestSet(outputDir, manifest) {
  const read = (fileName) =>
    new Uint8Array(gunzipSync(readFileSync(path.join(outputDir, fileName))));
  const dataset = decodeDataset(manifest, {
    trainImages: read(manifest.train.images),
    trainLabels: read(manifest.train.labels),
    testImages: read(manifest.test.images),
    testLabels: read(manifest.test.labels),
  });
  return { images: toUnitRange(dataset.testImages), labels: dataset.testLabels };
}

/** Runs the script: train, evaluate, write the weights and update the manifest. */
function main() {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      output: { type: "string", default: DATA_DIR },
      epochs: { type: "string", default: String(PRETRAINING.epochs) },
    },
  });
  if (!values.input) {
    console.error("Usage: npm run data:pretrain -- --input <folder with the MNIST .gz files>");
    process.exit(1);
  }
  const manifest = readManifest(values.output);
  if (!manifest) {
    console.error(`No manifest in ${values.output}. Run npm run data:prepare first.`);
    process.exit(1);
  }
  const settings = { ...PRETRAINING, epochs: Number(values.epochs) };
  const testSet = readBundledTestSet(values.output, manifest);
  const mnist = readMnist(values.input);
  const exampleCount = mnist.trainLabels.length;

  const net = createNetwork({ sizes: settings.sizes, seed: settings.seed, origin: "pretrained" });
  // A second generator for the order and the shifts, so they do not reuse the numbers that
  // initialised the weights.
  const rng = createRng(settings.seed + 1);
  const order = Int32Array.from({ length: exampleCount }, (_, i) => i);
  const batchImages = new Float64Array(settings.batchSize * IMAGE_SIZE);
  const batchTargets = new Int32Array(settings.batchSize);
  const shiftChoices = 2 * settings.maxShift + 1; // −2 … +2

  for (let epoch = 1; epoch <= settings.epochs; epoch++) {
    const started = performance.now();
    shuffleInPlace(order, rng);
    let lossSum = 0;
    let batches = 0;
    for (let start = 0; start + settings.batchSize <= exampleCount; start += settings.batchSize) {
      for (let b = 0; b < settings.batchSize; b++) {
        const index = order[start + b];
        const dx = Math.floor(rng() * shiftChoices) - settings.maxShift;
        const dy = Math.floor(rng() * shiftChoices) - settings.maxShift;
        shiftImageInto(batchImages, b * IMAGE_SIZE, mnist.trainImages, index * IMAGE_SIZE, dx, dy);
        batchTargets[b] = mnist.trainLabels[index];
      }
      lossSum += trainBatch(net, batchImages, batchTargets, settings.learningRate).loss;
      batches++;
    }
    const testAccuracy = accuracy(net, testSet.images, testSet.labels);
    const seconds = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
      `epoch ${epoch}/${settings.epochs}: mean loss ${(lossSum / batches).toFixed(4)}, ` +
        `test accuracy ${(100 * testAccuracy).toFixed(2)}% (${seconds} s)`,
    );
  }

  // Measure the accuracy of exactly what is shipped: the weights rounded to float32.
  const weightBytes = encodeWeights(net);
  const pretrained = {
    file: `pretrained-${settings.sizes.join("-")}.f32.gz`,
    sizes: settings.sizes,
    order: PARAMETER_NAMES,
    dtype: "float32-le",
    classLabels: net.classLabels,
    training: {
      examples: exampleCount,
      epochs: settings.epochs,
      learningRate: settings.learningRate,
      batchSize: settings.batchSize,
      seed: settings.seed,
      augmentation: `shift±${settings.maxShift}px`,
    },
    testAccuracy: 0,
    sha256: sha256(weightBytes),
  };
  const shipped = decodePretrained({ ...manifest, pretrained }, weightBytes);
  pretrained.testAccuracy = accuracy(shipped, testSet.images, testSet.labels);

  writeGzip(path.join(values.output, pretrained.file), weightBytes);
  writeManifest(values.output, { ...manifest, pretrained });
  console.log(
    `Wrote ${pretrained.file}: test accuracy ${(100 * pretrained.testAccuracy).toFixed(2)}% ` +
      `on the bundled test set.`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
