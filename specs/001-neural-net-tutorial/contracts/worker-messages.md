# Contract: Training Worker Message Protocol

**Worker**: `site/js/training/worker.js`, a module worker created with
`new Worker(url, { type: "module" })`.

**Direction**: the page sends **commands** to the worker, and the worker sends **events** back.
All messages are plain objects with a `type` field.

## Commands (page → worker)

| `type` | Payload | Allowed in states | Effect |
| --- | --- | --- | --- |
| `init` | `{ dataset: { trainImages, trainLabels, testImages, testLabels } }` (ArrayBuffers. The page sends **copies**, made with `buffer.slice(0)` and transferred, because it keeps using its own dataset for the inspector, the figures and the drawing tool) | before anything else, once | Stores the dataset. Replies with `ready`. |
| `configure` | `{ settings }` (see [data-model.md](../data-model.md#training-session)) | `idle` | Validates the settings and creates a new session. Replies with `state` or `error`. |
| `start` | none | `idle`, `paused` | Moves to `running` and loops over batches. |
| `pause` | none | `running` | Moves to `paused` after the current batch finishes. |
| `step` | none | `idle`, `paused` | Runs exactly one batch, then is `paused`. Always replies with one `snapshot`. |
| `setSpeed` | `{ speed: "slow" \| "normal" \| "fast" }` | any | Changes only the delay between batches. |
| `reset` | none | any | Throws away the session and moves to `idle`. |
| `exportNetwork` | none | `finished` | Replies with a `network` event. |

A command sent in a state where it is not allowed gets an `error` event with
`code: "invalid-state"`. The state does not change.

## Events (worker → page)

| `type` | Payload |
| --- | --- |
| `ready` | `{}` |
| `state` | `{ state: "idle" \| "running" \| "paused" \| "finished" \| "diverged" }` |
| `snapshot` | `{ step, epoch, batchInEpoch, totalSteps, trainLoss, testAccuracy?, history, hiddenWeightImages?, samplePredictions? }` |
| `diverged` | `{ reason: "non-finite-loss" \| "loss-too-high" \| "loss-rising", suggestion: string, step }` |
| `network` | `{ sizes, W1, b1, W2, b2, classLabels }` (Float64Array buffers, transferred) |
| `error` | `{ code: "invalid-state" \| "invalid-settings" \| "internal", message }` |

**Snapshot fields**:

- `step`, `epoch`, `batchInEpoch`, `trainLoss` and `testAccuracy` describe the latest step that
  the snapshot reports.
- `history`: `[{ step, trainLoss, testAccuracy? }]`, every step since the previous snapshot.
  Snapshots are throttled, so this is how the page receives every step: together, the snapshots
  report each step exactly once, whatever the speed and timing.
- `hiddenWeightImages`: `Float64Array(H·784)`, a copy of `W1`. It is included at most every 200 ms
  and always after a `step`.
- `samplePredictions`: `[{ testIndex, predictedDigit, correct }]` for 16 fixed test examples.
  Included at the same rate.
- `testAccuracy`: included every 50 steps and at the end of each epoch.

## Guarantees

- The worker sends at most about 10 `snapshot` events per second while `running`, so the page
  never gets more updates than it can draw (FR-023).
- A `snapshot` never contains values that are not finite numbers. If the divergence rule
  triggers, the worker sends `diverged` and then `state: "diverged"` instead (FR-021).
- With the same `settings`, the same sequence of commands produces the same sequence of `step`,
  `trainLoss` and `testAccuracy` values, whatever the speed and timing (FR-022).
