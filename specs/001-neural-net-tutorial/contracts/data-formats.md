# Contract: Bundled Data Formats

**Location**: `site/data/`

**Produced by**: `scripts/prepare-data.mjs` (the dataset) and `scripts/train-pretrained.mjs`
(the ready-trained weights). Both outputs are committed to the repository.

## Files

| File | Content | Approximate size |
| --- | --- | --- |
| `manifest.json` | Metadata for every file below | < 2 KB |
| `train-images.u8.gz` | gzip of 10,000 × 784 unsigned bytes, image after image, each row-major 28×28, 0 = background, 255 = ink | 1.4–1.7 MB |
| `train-labels.u8.gz` | gzip of 10,000 unsigned bytes, one digit 0–9 per image | < 10 KB |
| `test-images.u8.gz` | gzip of 2,000 × 784 unsigned bytes | 0.3–0.4 MB |
| `test-labels.u8.gz` | gzip of 2,000 unsigned bytes | < 2 KB |
| `pretrained-784-32-10.f32.gz` | gzip of little-endian Float32 values, concatenated in the order `W1, b1, W2, b2` | ~ 95 KB |
| `LICENSE-DATA.md` | CC BY-SA 3.0 notice and MNIST attribution | — |

## `manifest.json` schema

```json
{
  "formatVersion": 1,
  "source": {
    "name": "MNIST",
    "authors": "Yann LeCun, Corinna Cortes, Christopher J.C. Burges",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/"
  },
  "imageShape": [28, 28],
  "train": { "count": 10000, "perClass": 1000, "images": "train-images.u8.gz", "labels": "train-labels.u8.gz", "sha256": { "images": "…", "labels": "…" } },
  "test":  { "count": 2000,  "perClass": 200,  "images": "test-images.u8.gz",  "labels": "test-labels.u8.gz",  "sha256": { "images": "…", "labels": "…" } },
  "selectionSeed": 42,
  "pretrained": {
    "file": "pretrained-784-32-10.f32.gz",
    "sizes": [784, 32, 10],
    "order": ["W1", "b1", "W2", "b2"],
    "dtype": "float32-le",
    "classLabels": [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    "training": { "examples": 60000, "epochs": 15, "learningRate": 0.5, "batchSize": 32, "seed": 42, "augmentation": "shift±2px" },
    "testAccuracy": 0.0,
    "sha256": "…"
  }
}
```

The `sha256` values and `testAccuracy` above are placeholders. The scripts fill in the real
values.

## Rules

- **Sizes**: after decompression, the image files must be exactly `count × 784` bytes and the
  label files exactly `count` bytes. Each pretrained file must hold
  `H·N + H + K·H + K` Float32 values.
- **Checksums**: the `sha256` values in the manifest must match the files after decompression.
  A unit test checks this.
- **Recorded accuracy**: `pretrained.testAccuracy` is the accuracy on the bundled test set. A
  unit test recomputes it, and the two must agree to within 0.001. The test also requires an
  accuracy of at least 0.95 (SC-004).
- **Balance**: the per-class counts must hold exactly (1,000 per digit for training and 200 for
  test). A unit test checks this.
- **Versioning**: `formatVersion` changes whenever the layout changes. The loader rejects
  versions it does not know and shows an error message.

## Loader API (`site/js/data/load.js`)

```js
/** Fetches and decompresses all bundled data. Rejects with a readable error if anything fails. */
export async function loadDataset(baseUrl = "data/") /* : Dataset (see data-model.md) */;
export async function loadPretrained(baseUrl = "data/") /* : Network (origin "pretrained") */;
```

In Node, the tests use the same decoding functions, reading the files with `node:fs` and
decompressing them with `node:zlib` instead of using `fetch` and `DecompressionStream`.
