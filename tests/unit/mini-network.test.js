// Checks that the miniature network can really learn (task T039, research R4).
//
// The inspector and the worked example use a network with 16 inputs (each digit shrunk to 4 × 4),
// 3 hidden neurons and 3 outputs for the digits 0, 1 and 7. That is only worth showing if such a
// tiny network can actually tell these digits apart, so it must reach at least 85% accuracy on
// the matching test digits.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

import { decodeDataset } from "../../site/js/data/decode.js";
import { miniSubset, MINI_SIZES, MINI_CLASS_LABELS } from "../../site/js/data/preprocess.js";
import { createNetwork, trainBatch, accuracy } from "../../site/js/nn/network.js";
import { createRng, shuffleInPlace } from "../../site/js/nn/random.js";

const DATA_DIR = new URL("../../site/data/", import.meta.url);
const read = (fileName) => new Uint8Array(gunzipSync(readFileSync(new URL(fileName, DATA_DIR))));
const manifest = JSON.parse(readFileSync(new URL("manifest.json", DATA_DIR), "utf8"));

test("the miniature 16-3-3 network reaches at least 85% on the test digits 0, 1 and 7", () => {
  const dataset = decodeDataset(manifest, {
    trainImages: read(manifest.train.images),
    trainLabels: read(manifest.train.labels),
    testImages: read(manifest.test.images),
    testLabels: read(manifest.test.labels),
  });
  const mini = miniSubset(dataset);
  const net = createNetwork({
    sizes: MINI_SIZES,
    seed: 42,
    classLabels: MINI_CLASS_LABELS,
    origin: "mini",
  });

  const inputs = MINI_SIZES[0];
  const batchSize = 16;
  const learningRate = 2;
  const epochs = 20;
  const rng = createRng(7);
  const order = Int32Array.from(mini.trainLabels, (_, i) => i);
  const images = new Float64Array(batchSize * inputs);
  const targets = new Int32Array(batchSize);
  for (let epoch = 0; epoch < epochs; epoch++) {
    shuffleInPlace(order, rng);
    for (let start = 0; start + batchSize <= order.length; start += batchSize) {
      for (let b = 0; b < batchSize; b++) {
        const m = order[start + b];
        images.set(mini.trainImages.subarray(m * inputs, (m + 1) * inputs), b * inputs);
        targets[b] = mini.trainLabels[m];
      }
      trainBatch(net, images, targets, learningRate);
    }
  }

  const testAccuracy = accuracy(net, mini.testImages, mini.testLabels);
  assert.equal(mini.testLabels.length, 600, "200 test images of each of the three digits");
  assert.ok(testAccuracy >= 0.85, `miniature network test accuracy ${testAccuracy} < 0.85`);
});
