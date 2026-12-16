// Unit tests for the committed ready-trained network (task T014, SC-004).
//
// Rules: specs/001-neural-net-tutorial/contracts/data-formats.md#rules

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";

import { decodeDataset, decodePretrained, toUnitRange } from "../../site/js/data/decode.js";
import { accuracy } from "../../site/js/nn/network.js";

const DATA_DIR = new URL("../../site/data/", import.meta.url);

function readGzip(fileName) {
  return new Uint8Array(gunzipSync(readFileSync(new URL(fileName, DATA_DIR))));
}

const manifest = JSON.parse(readFileSync(new URL("manifest.json", DATA_DIR), "utf8"));
const weightBytes = readGzip(manifest.pretrained.file);

test("the manifest describes a 784-32-10 network stored as W1, b1, W2, b2 in float32", () => {
  const { pretrained } = manifest;
  assert.equal(pretrained.file, "pretrained-784-32-10.f32.gz");
  assert.deepEqual(pretrained.sizes, [784, 32, 10]);
  assert.deepEqual(pretrained.order, ["W1", "b1", "W2", "b2"]);
  assert.equal(pretrained.dtype, "float32-le");
  assert.deepEqual(pretrained.classLabels, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("the weight file holds exactly H·N + H + K·H + K float32 values", () => {
  const [N, H, K] = manifest.pretrained.sizes;
  assert.equal(weightBytes.byteLength, 4 * (H * N + H + K * H + K));
});

test("the manifest's sha256 matches the decompressed weights", () => {
  const digest = createHash("sha256").update(weightBytes).digest("hex");
  assert.equal(digest, manifest.pretrained.sha256);
});

test("decodePretrained builds the network in the documented order", () => {
  const net = decodePretrained(manifest, weightBytes);
  assert.equal(net.origin, "pretrained");
  assert.deepEqual(net.sizes, [784, 32, 10]);
  const view = new DataView(weightBytes.buffer, weightBytes.byteOffset, weightBytes.byteLength);
  const H = 32;
  const N = 784;
  // First value of each block: W1 starts at 0, b1 after H·N values, W2 after H·N + H values.
  assert.equal(net.W1[0], view.getFloat32(0, true));
  assert.equal(net.b1[0], view.getFloat32(4 * H * N, true));
  assert.equal(net.W2[0], view.getFloat32(4 * (H * N + H), true));
  assert.equal(net.b2[9], view.getFloat32(weightBytes.byteLength - 4, true));
  assert.throws(() => decodePretrained(manifest, weightBytes.subarray(4)), /size/i);
  assert.throws(() => decodePretrained({ ...manifest, formatVersion: 7 }, weightBytes));
});

test("the ready-trained network reaches at least 95% on the bundled test set (SC-004)", () => {
  const net = decodePretrained(manifest, weightBytes);
  const dataset = decodeDataset(manifest, {
    trainImages: readGzip(manifest.train.images),
    trainLabels: readGzip(manifest.train.labels),
    testImages: readGzip(manifest.test.images),
    testLabels: readGzip(manifest.test.labels),
  });
  const testAccuracy = accuracy(net, toUnitRange(dataset.testImages), dataset.testLabels);
  assert.ok(testAccuracy >= 0.95, `test accuracy ${testAccuracy} is below 0.95`);
  assert.ok(
    Math.abs(testAccuracy - manifest.pretrained.testAccuracy) <= 0.001,
    `recomputed ${testAccuracy}, manifest says ${manifest.pretrained.testAccuracy}`,
  );
});
