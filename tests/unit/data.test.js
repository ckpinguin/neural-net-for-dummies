// Unit tests for the bundled MNIST subset in site/data/ (task T013).
//
// The tests read the committed files with node:fs and decompress them with node:zlib, then
// decode them with the same functions the browser uses (site/js/data/decode.js).
// Rules: specs/001-neural-net-tutorial/contracts/data-formats.md#rules

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";

import { decodeDataset, getExample, IMAGE_SIZE } from "../../site/js/data/decode.js";

const DATA_DIR = new URL("../../site/data/", import.meta.url);

/** Reads and decompresses one bundled file. */
function readGzip(fileName) {
  return new Uint8Array(gunzipSync(readFileSync(new URL(fileName, DATA_DIR))));
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

const manifest = JSON.parse(readFileSync(new URL("manifest.json", DATA_DIR), "utf8"));
const buffers = {
  trainImages: readGzip(manifest.train.images),
  trainLabels: readGzip(manifest.train.labels),
  testImages: readGzip(manifest.test.images),
  testLabels: readGzip(manifest.test.labels),
};

/** Counts how often each digit 0–9 occurs in a label array. */
function countPerDigit(labels) {
  const counts = new Array(10).fill(0);
  for (const label of labels) counts[label]++;
  return counts;
}

test("manifest has format version 1 and the documented counts", () => {
  assert.equal(manifest.formatVersion, 1);
  assert.deepEqual(manifest.imageShape, [28, 28]);
  assert.equal(manifest.train.count, 10000);
  assert.equal(manifest.train.perClass, 1000);
  assert.equal(manifest.test.count, 2000);
  assert.equal(manifest.test.perClass, 200);
  assert.equal(manifest.selectionSeed, 42);
  assert.equal(manifest.source.name, "MNIST");
  assert.equal(manifest.source.license, "CC BY-SA 3.0");
});

test("decompressed files have exactly the documented byte sizes", () => {
  assert.equal(IMAGE_SIZE, 784);
  assert.equal(buffers.trainImages.byteLength, 10000 * 784);
  assert.equal(buffers.trainLabels.byteLength, 10000);
  assert.equal(buffers.testImages.byteLength, 2000 * 784);
  assert.equal(buffers.testLabels.byteLength, 2000);
});

test("the subset is class-balanced: 1,000 training and 200 test images per digit", () => {
  assert.deepEqual(countPerDigit(buffers.trainLabels), new Array(10).fill(1000));
  assert.deepEqual(countPerDigit(buffers.testLabels), new Array(10).fill(200));
});

test("the manifest's sha256 values match the decompressed files", () => {
  assert.equal(sha256(buffers.trainImages), manifest.train.sha256.images);
  assert.equal(sha256(buffers.trainLabels), manifest.train.sha256.labels);
  assert.equal(sha256(buffers.testImages), manifest.test.sha256.images);
  assert.equal(sha256(buffers.testLabels), manifest.test.sha256.labels);
});

test("decodeDataset returns the four arrays, and getExample scales pixels to 0–1", () => {
  const dataset = decodeDataset(manifest, buffers);
  assert.equal(dataset.trainImages.length, 10000 * 784);
  assert.equal(dataset.testLabels.length, 2000);
  assert.equal(dataset.manifest, manifest);

  const example = getExample(dataset, "train", 3);
  assert.equal(example.split, "train");
  assert.equal(example.index, 3);
  assert.equal(example.label, buffers.trainLabels[3]);
  assert.equal(example.pixels.length, 784);
  assert.ok(example.pixels instanceof Float64Array);
  for (let i = 0; i < 784; i++) {
    const expected = buffers.trainImages[3 * 784 + i] / 255;
    assert.ok(Math.abs(example.pixels[i] - expected) <= 1e-15, `pixel ${i}`);
    assert.ok(example.pixels[i] >= 0 && example.pixels[i] <= 1);
  }
  const testExample = getExample(dataset, "test", 1999);
  assert.equal(testExample.label, buffers.testLabels[1999]);
  assert.throws(() => getExample(dataset, "test", 2000), RangeError);
  assert.throws(() => getExample(dataset, "validation", 0), RangeError);
});

test("decodeDataset rejects an unknown format version", () => {
  assert.throws(() => decodeDataset({ ...manifest, formatVersion: 2 }, buffers), /format version/i);
  assert.throws(() => decodeDataset({ ...manifest, formatVersion: undefined }, buffers));
});

test("decodeDataset rejects files with the wrong size", () => {
  const truncated = { ...buffers, testLabels: buffers.testLabels.subarray(0, 1999) };
  assert.throws(() => decodeDataset(manifest, truncated), /size/i);
});
