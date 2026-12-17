# Quickstart & Validation Guide: Interactive Neural Network Tutorial

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

This guide shows how to set up, run and test the tutorial, and how to check that each user story
and success criterion is met. Interfaces are defined in [contracts/](contracts/), and entities
and rules in [data-model.md](data-model.md).

## Prerequisites

- Node.js LTS, version 22 or newer, with npm.
- Git.
- One of Chrome, Edge, Firefox or Safari.
- Optional, for maintainers only: the four original MNIST IDX `.gz` files, needed only to rebuild
  the bundled data. See [Rebuilding the bundled data](#rebuilding-the-bundled-data).

All commands are identical on Windows, macOS and Linux.

## Setup

```sh
git clone <repo-url> neural-net-for-dummies
cd neural-net-for-dummies
npm ci                       # installs only the development tools: ESLint, Prettier, Playwright
npx playwright install       # one-time download of the browsers the end-to-end tests run in
```

The site itself has **no** runtime dependencies. `site/` is served exactly as it is stored.

## Run

```sh
npm run serve                # starts a static server for site/ at http://localhost:8080
```

Open <http://localhost:8080>. To deploy, publish the `site/` folder to any static host.

## Quality gates (the same as in CI)

```sh
npm run format:check         # Prettier
npm run lint                 # ESLint, 0 errors required
npm test                     # node --test tests/unit
npm run test:e2e             # Playwright: Chromium, Firefox and WebKit
```

Expected result: all four commands finish with exit code 0.

## Validation scenarios

Each scenario is either **[auto]** (covered by a named automated test) or **[manual]** (checked
by hand). Paths are relative to the repository root.

### US1: Guided beginner walkthrough

1. **[auto]** `tests/e2e/navigation.spec.js`:
   - every chapter route `#/<id>` from [ui-contract.md](contracts/ui-contract.md) opens;
   - previous/next follow the chapter order;
   - the progress indicator updates.
2. **[auto]** `tests/unit/content.test.js`:
   - `index.html` contains all 13 chapter ids in order (FR-001);
   - every glossary link resolves and every term is used (FR-005);
   - every chapter has content for both views (FR-009).
3. **[auto]** `tests/unit/worked-example.test.js`:
   - every value in the worked example comes from `learningStep` (FR-003, FR-004);
   - re-running the same digit afterwards gives a lower loss (US1 scenario 4).
4. **[manual]** Read the beginner path from `#/problem` to `#/next-steps`. Check:
   - no symbols appear before their analogy (FR-006);
   - the reading time is under 60 minutes (SC-001).
5. **[manual]** Run the SC-002 comprehension check: give at least 5 beginners the 5 questions
   listed in the spec. The target is that at least 80% answer at least 4 of 5 correctly.

### US2: Switching between views

1. **[auto]** `tests/e2e/view-toggle.spec.js`. On each chapter:
   - toggle with `[data-testid="view-toggle"]` and with <kbd>Alt</kbd>+<kbd>V</kbd>;
   - check `html[data-view]`;
   - check that the topmost shared heading moves less than 50 px;
   - check that the switch takes under 1 s (SC-003);
   - check that the inspector or lab state is unchanged (FR-008).
2. **[auto]** The same spec reloads the page and checks that the view is remembered (FR-012).
   It also checks that the page still works when `localStorage` throws an error.
3. **[auto]** `tests/e2e/math-delimiters.spec.js`. In the advanced view of every chapter and the
   glossary, the two brackets of each pair are drawn at the same height, and a pair around
   content that is not tall is drawn at text size (FR-011, SC-009, research R10 "Brackets").
4. **[manual]** In the advanced view of `#/backpropagation`, check that:
   - every symbol is defined;
   - matrix dimensions are shown;
   - the chain-rule derivation for both layers is present (FR-011).

### US3: Learning-step inspector

1. **[auto]** `tests/unit/network.test.js`:
   - the gradient check gives a relative error below 1e-6;
   - the update is exact, `after = before − η·grad`;
   - the softmax simplification holds.

   These are the guarantees 1–7 in [nn-core.md](contracts/nn-core.md).
2. **[auto]** `tests/unit/inspector-state.test.js`: the phase state machine from
   [data-model.md](data-model.md#inspector-phase-state-machine) works, including that moving
   back past `update` shows the `before` values.
3. **[auto]** `tests/e2e/inspector.spec.js`:
   - step through all phases with the buttons and with the arrow keys;
   - select a parameter;
   - check that `inspector-detail` contains the before value, gradient, η, after value and the
     arithmetic.
4. **[manual]** Check SC-005: recompute at least 20 displayed updates by hand from the displayed
   values. Each must match within the stated precision.

### US4: Training lab

1. **[auto]** `tests/unit/training.test.js`:
   - running the default settings to the end on the bundled data in Node reaches a test
     accuracy of at least 0.90 (SC-004);
   - the same seed gives bit-identical results twice (FR-022);
   - the divergence rule triggers for a learning rate of 10 and does not trigger for the
     defaults (FR-021).
2. **[auto]** `tests/e2e/lab.spec.js`:
   - the state shown follows start → pause → step (exactly one more step) → reset;
   - the controls stay responsive while training runs;
   - a learning rate of 10 shows `lab-divergence`.
3. **[manual]** On a mid-range laptop, train with the default settings at "fast" speed. Check
   that accuracy is at least 90% in under 5 minutes (SC-004).

### US5: Drawing a digit

1. **[auto]** `tests/unit/preprocess.test.js`:
   - after cropping, scaling and centring, the centre of mass lies within 1 pixel of the
     centre of the 28×28 grid;
   - an empty drawing is reported as empty;
   - the output values lie between 0 and 1.
2. **[auto]** `tests/unit/pretrained.test.js`:
   - the pretrained network reaches at least 0.95 on the bundled test set (SC-004);
   - the manifest checksums match.
3. **[auto]** `tests/e2e/draw.spec.js`:
   - draw a synthetic "1" stroke with simulated pointer input;
   - ten probabilities appear within 1 s and add up to 1;
   - "clear" resets the drawing;
   - "send to inspector" opens the inspector with that input.
4. **[manual]** Check SC-006: draw each digit 0–9 clearly. The top answer should be correct for
   at least 8 of the 10 digits.

### Cross-cutting checks

- **[auto]** `tests/e2e/a11y.spec.js`:
  - the whole tutorial can be completed with the keyboard;
  - landmarks are present and each chapter has exactly one heading per level;
  - with reduced motion emulated, no animations run (FR-031, FR-032).
- **[auto]** `tests/unit/serve.test.js`: the development server serves the right file types and
  never serves files from outside `site/`.
- **[auto]** `tests/e2e/figures.spec.js`: the chapter figures, network diagram, heatmaps,
  gradient-check demo and glossary fallback show values that match the real computation.
- **[manual]** Run Chrome DevTools → Lighthouse → Accessibility on 3 representative chapters.
  There must be no contrast failures (SC-008).
- **[auto]** `tests/e2e/offline.spec.js`: after the offline-ready status appears, with the network
  switched off, the inspector, lab, draw tool and view switch all work, and no network requests
  are made (SC-007, FR-029, FR-030).
- **[manual]** Check load time: with Fast 4G throttling in DevTools, the start page should be
  readable in under 3 s (SC-007).
- **[manual]** Check phone width: at a 360 px viewport, there must be no horizontal scrolling,
  and drawing must not scroll the page (FR-033).

## Rebuilding the bundled data

Only needed when the data format or the pretraining settings change. The outputs are committed.

```sh
# Put the original files in a local folder, e.g. ./mnist-raw/:
# train-images-idx3-ubyte.gz, train-labels-idx1-ubyte.gz,
# t10k-images-idx3-ubyte.gz, t10k-labels-idx1-ubyte.gz
npm run data:prepare -- --input ./mnist-raw      # writes site/data/*.u8.gz and manifest.json
npm run data:pretrain -- --input ./mnist-raw     # writes site/data/pretrained-*.f32.gz and updates the manifest
npm test                                         # checksums, balance and accuracy must pass
```
