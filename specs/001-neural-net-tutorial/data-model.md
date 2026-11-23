# Data Model: Interactive Neural Network Tutorial

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-11-23

All data lives in the browser's memory or in bundled static files. Nothing goes to a server.
Shapes are written as `rows × columns`. Unless stated otherwise, matrices are stored row-major in
a `Float64Array`.

**Notation**:

| Symbol | Meaning |
| --- | --- |
| `N` | number of inputs |
| `H` | number of hidden neurons |
| `K` | number of output classes |
| `B` | batch size |

---

## Chapter

One unit of the tutorial, written by hand in `site/index.html`.

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string (kebab-case) | Unique. Used in the route `#/<id>`, e.g. `forward-pass`. |
| `order` | integer 1–13 | Unique, contiguous. Defines previous/next order and progress. |
| `title` | string | Required. |
| `beginnerContent` | HTML blocks marked `beginner` or `shared` | At least one block (FR-009). |
| `advancedContent` | HTML blocks marked `advanced` or `shared` | At least one block (FR-009). |
| `tools` | list of tool ids (`worked-example`, `inspector`, `lab`, `draw`, …) | Each tool appears in exactly one chapter. |
| `terms` | list of Glossary Term ids | Every id must exist in the glossary. |

The required chapter ids, in order, are:

1. `problem`
2. `images-as-numbers`
3. `neuron`
4. `layers`
5. `forward-pass`
6. `loss`
7. `gradient-descent`
8. `backpropagation`
9. `weight-update`
10. `training-loop`
11. `evaluation`
12. `try-it`
13. `next-steps`

Together these cover FR-001.

## Glossary Term

| Field | Type | Rules |
| --- | --- | --- |
| `id` | string | Unique, written as `g-<term>`, e.g. `g-weight`. |
| `term` | string | Required. |
| `beginnerDefinition` | text | Required. Uses only arithmetic-level language (FR-006). |
| `advancedDefinition` | text or MathML | Optional. |

**Integrity rule**: every link to a term in a chapter must point to an existing term, and every
term must be linked at least once. A unit test checks this by parsing `index.html`.

## Digit Example

| Field | Type | Rules |
| --- | --- | --- |
| `pixels` | `Uint8Array(784)` stored; `Float64Array(784)` in use | Stored values 0–255. In use, each value is divided by 255 (0 = background, 1 = ink). Row-major 28×28. |
| `label` | integer 0–9 | Required. |
| `split` | `"train"` or `"test"` | Training and test examples come from different MNIST sources, so they never overlap. |
| `index` | integer | The position within its split. Used to pick an example again in the inspector. |

## Dataset

| Field | Type | Rules |
| --- | --- | --- |
| `trainImages` | `Uint8Array(10000·784)` | Decoded from `train-images.u8.gz`. |
| `trainLabels` | `Uint8Array(10000)` | 1,000 of each digit. |
| `testImages` | `Uint8Array(2000·784)` | Decoded from `test-images.u8.gz`. |
| `testLabels` | `Uint8Array(2000)` | 200 of each digit. |
| `manifest` | object | See [contracts/data-formats.md](contracts/data-formats.md). |

**Derived view (miniature network)**: each image is average-pooled to 4×4 (16 inputs), and only
the digits {0, 1, 7} are kept. Labels are remapped to class indices 0, 1, 2.

## Network

| Field | Type | Rules |
| --- | --- | --- |
| `sizes` | `[N, H, K]` | Full-size network: `[784, H, 10]`, with H one of {8, 16, 32, 64, 128}. Miniature: `[16, 3, 3]`. |
| `W1` | `Float64Array(H·N)`, shape H×N | `W1[j][i]` is the weight from input `i` to hidden neuron `j`. |
| `b1` | `Float64Array(H)` | Hidden-layer biases. |
| `W2` | `Float64Array(K·H)`, shape K×H | `W2[k][j]` is the weight from hidden neuron `j` to output `k`. |
| `b2` | `Float64Array(K)` | Output-layer biases. |
| `hiddenActivation` | `"sigmoid"` | Fixed in v1 (research R3). |
| `outputActivation` | `"softmax"` | Fixed in v1. |
| `loss` | `"cross-entropy"` | Fixed in v1. |
| `classLabels` | `number[K]` | Which digit each output means. Full-size: `[0…9]`. Miniature: `[0, 1, 7]`. |
| `origin` | `"pretrained"`, `"lab"` or `"mini"` | Where the network came from. |

**Rules**:

- Every weight and bias is a finite number. Non-finite values cause the session to be marked
  diverged and are never shown.
- Initialization is Xavier uniform, `U(−√(6/(fan_in+fan_out)), +√(6/(fan_in+fan_out)))`, drawn
  from the seeded random number generator. Biases start at 0.

## Learning Step

A complete record of one example (or one batch) passing forward and backward through the network,
with the resulting update. The inspector and the worked example are built from it.

| Field | Type | Meaning |
| --- | --- | --- |
| `x` | `Float64Array(N)` | The input. |
| `target` | integer class index | The correct answer `y`. Stored as an index; used as a one-hot vector. |
| `z1` | `Float64Array(H)` | Hidden weighted sums: `W1·x + b1`. |
| `a1` | `Float64Array(H)` | Hidden activations: `σ(z1)`. |
| `z2` | `Float64Array(K)` | Output weighted sums: `W2·a1 + b2`. |
| `p` | `Float64Array(K)` | Output probabilities: `softmax(z2)`. They add up to 1. |
| `loss` | number | The error: `−ln p[target]`. |
| `delta2` | `Float64Array(K)` | Output error signal: `p − y`. |
| `dW2` | `Float64Array(K·H)` | Output weight gradients: `delta2 · a1ᵀ`. |
| `db2` | `Float64Array(K)` | Output bias gradients: `delta2`. |
| `delta1` | `Float64Array(H)` | Hidden error signal: `(W2ᵀ·delta2) ⊙ a1 ⊙ (1 − a1)`. |
| `dW1` | `Float64Array(H·N)` | Hidden weight gradients: `delta1 · xᵀ`. |
| `db1` | `Float64Array(H)` | Hidden bias gradients: `delta1`. |
| `learningRate` | number > 0 | The learning rate η. |
| `before` | copy of `W1, b1, W2, b2` | Parameters before the update. |
| `after` | copy of `W1, b1, W2, b2` | Parameters after the update: `θ − η·∇θ`. |

**Rules**:

- For a batch, every gradient is the **average** over the B examples (written out in FR-011).
- The `after` values are exactly `before − learningRate × gradient` for every parameter. A unit
  test checks this, which also verifies SC-005.
- `dW1`, `db1`, `dW2` and `db2` must match central finite differences within a relative error of
  1e-6 (Principle IV). A unit test checks this.

### Inspector phase state machine

```text
input ─▶ hidden-forward ─▶ output-forward ─▶ loss ─▶ output-backward ─▶ hidden-backward ─▶ update ─▶ compare
  ▲                                                                                                    │
  └───────────────────────────────────── choose new input / reset ─────────────────────────────────────┘
```

- `next` and `previous` move one phase. `previous` is not available at `input`, and `next` is not
  available at `compare`.
- Moving backward past `update` shows the parameters from `before`. The update is only applied
  to the inspector's network when the user moves forward into `update`.
- `compare` runs the same input through the network again and shows the old and new `p` and
  `loss` side by side (FR-017).

## Training Session

| Field | Type | Rules |
| --- | --- | --- |
| `settings.learningRate` | number | 0.001–10. Default 0.5. |
| `settings.hidden` | integer | One of {8, 16, 32, 64, 128}. Default 32. |
| `settings.batchSize` | integer | One of {1, 2, 4, …, 256}. Default 32. |
| `settings.epochs` | integer | 1–20. Default 3. |
| `settings.seed` | uint32 | Default 42. |
| `settings.speed` | `"slow"`, `"normal"` or `"fast"` | Affects only the delay between batches, never the results. |
| `state` | see the state machine below | |
| `epoch`, `batchInEpoch`, `stepsDone` | integers | Progress counters. |
| `history` | list of `{ step, trainLoss, testAccuracy? }` | `testAccuracy` is computed every 50 steps and at the end of each epoch. |
| `network` | Network (`origin: "lab"`) | Owned by the worker. Copies of it travel to the page in snapshots. |
| `divergence` | `{ reason, suggestion }` or `null` | Set by the detection rule in research R15. |

**Rules**:

- Settings can only be changed while the session is `idle`. Changing them is rejected in any
  other state, and the controls are disabled.
- With the same settings (ignoring `speed`) and the same number of `stepsDone`, two sessions have
  bit-identical networks and histories (FR-022).

### Training Session state machine

```text
          start                  pause
 idle ───────────▶ running ◀──────────────▶ paused
  ▲                  │  │        resume       │ │
  │                  │  │                     │ │ step (one batch, stays paused)
  │                  │  └──── epochs done ────┼─┼──▶ finished
  │                  └─── divergence rule ────┴─┴──▶ diverged
  │                                                     │
  └──────────────── reset (from any state) ─────────────┘
```

- `step` is allowed when the session is `idle` (it then initializes and moves to `paused`) or
  `paused`.
- If the lab chapter is left while `running`, the session moves to `paused`. Coming back leaves
  it `paused`, and the user resumes it (spec edge case).
- When the session is `finished` or `diverged`, its network stays available for the drawing tool
  only if it is `finished` (FR-027).

## User Drawing

| Field | Type | Rules |
| --- | --- | --- |
| `strokes` | raster on a 280×280 canvas | Only exists in memory and is never uploaded (FR-030). |
| `stages` | `{ cropped, scaled20, centered28 }` | Intermediate images shown in `try-it` (FR-025). |
| `pixels` | `Float64Array(784)` | Final network input, values 0–1. |
| `isEmpty` | boolean | True if there is no ink. A prediction is still shown, with the uncertainty note. |
| `assignedLabel` | integer 0–9 or `null` | Required before the drawing can be sent to the inspector. |

## View Preference

| Field | Type | Rules |
| --- | --- | --- |
| `view` | `"beginner"` or `"advanced"` | Default `"beginner"`. Stored under `nnfd.view`. |
| `lastChapter` | chapter id | Stored under `nnfd.lastChapter`. Ignored if it is not a valid chapter id. |

Storage is the device's `localStorage`. Every access is wrapped so that a failure falls back to
the defaults (see [contracts/ui-contract.md](contracts/ui-contract.md)).
