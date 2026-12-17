---

description: "Task list for the Interactive Neural Network Tutorial (Handwritten Digits)"
---

# Tasks: Interactive Neural Network Tutorial (Handwritten Digits)

**Input**: Design documents from `specs/001-neural-net-tutorial/`

**Prerequisites**:

- [plan.md](plan.md) (required)
- [spec.md](spec.md) (required for user stories)
- [research.md](research.md)
- [data-model.md](data-model.md)
- [contracts/](contracts/)
- [quickstart.md](quickstart.md)

**Tests**: Required. Constitution Principle IV ("Test-Verified Correctness") is NON-NEGOTIABLE,
and [quickstart.md](quickstart.md) lists the test files by name. Within each phase, write the test
tasks first and confirm that they **fail** before you implement.

**Organization**: Tasks are grouped by user story, so each story can be built and tested on its
own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: The task can run in parallel with other [P] tasks: it touches different files and does
  not depend on unfinished tasks.
- **[Story]**: The user story the task belongs to (US1–US5).
- **Citations**: entries like `data-model.md: Entity.field` point to the field definitions
  (constraints, enum values, defaults) in [data-model.md](data-model.md). That file is the
  authority for every field rule.
- **Contracts**: `contracts/<file>.md` is the authority for function signatures, message
  formats, file formats, routes and test hooks.

## Path Conventions

The project follows [plan.md → Project Structure](plan.md#source-code-repository-root):

| Folder | Contents |
|---|---|
| `site/` | Everything that gets deployed (static files) |
| `scripts/` | Node scripts for maintainers |
| `tests/unit/` | Unit tests (`node --test`) |
| `tests/e2e/` | Browser tests (Playwright) |

This task list adds a few files that plan.md does not list:

- `site/js/ui/figures.js`
- `site/js/training/worker-core.js`
- `.prettierignore`
- `tests/unit/mathml.test.js`
- `tests/unit/mini-network.test.js`
- `tests/unit/worker-core.test.js`
- `tests/unit/serve.test.js`
- `tests/e2e/figures.spec.js`
- `tests/e2e/offline.spec.js`

Each one splits existing logic out so it can be tested, and none adds a dependency.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Project initialization, tooling and CI. Afterwards, every quality gate in
[quickstart.md](quickstart.md#quality-gates-the-same-as-in-ci) can run, even though the project is still
empty.

- [X] T001 Create the directory tree from plan.md:
  - `site/styles/`
  - `site/js/nn/`, `site/js/data/`, `site/js/training/`, `site/js/ui/`, `site/js/util/`
  - `site/data/`
  - `scripts/`
  - `tests/unit/`, `tests/e2e/`
  - `.github/workflows/`
- [X] T002 Create `package.json` with:
  - `"type": "module"`, `"private": true` and `"engines": { "node": ">=22" }`;
  - the scripts `serve`, `format`, `format:check`, `lint`, `test` (`node --test tests/unit/`),
    `test:e2e` (`playwright test`), `data:prepare` and `data:pretrain`;
  - development dependencies only: `eslint`, `@eslint/js`, `prettier` and `@playwright/test`,
    installed with `npm install --save-dev --save-exact` so that `package-lock.json` pins them
    (research R16, R17).
- [X] T003 [P] Create `.gitignore` with: `node_modules/`, `test-results/`, `playwright-report/`,
  `.claude/settings.local.json`, `mnist-raw/`.
- [X] T004 [P] Create `eslint.config.js`:
  - use a flat config with `@eslint/js` recommended rules;
  - declare browser globals for `site/js/**`, worker globals for `site/js/training/worker.js` and
    Node globals for `scripts/**` and `tests/**`;
  - do not use the `globals` package; declare the needed globals inline.
- [X] T005 [P] Create `.prettierrc.json` (default settings, `printWidth` 100) and `.prettierignore`
  (`site/data/`, `package-lock.json`, `playwright-report/`, `test-results/`).
- [X] T006 [P] Write `tests/unit/serve.test.js` first and confirm it fails. Start the server from
  `scripts/serve.mjs` on a free port and assert:
  - `GET /` returns `index.html` as `text/html`;
  - `.js`, `.css`, `.json` and `.gz` files get the MIME types listed in T007, and `.gz` responses
    have no `Content-Encoding` header;
  - a missing file returns 404;
  - path-traversal attempts (`/../package.json`, `/%2e%2e/package.json`, `/..%2fpackage.json`)
    never return a file from outside `site/`.
- [X] T007 [P] Implement the static development server in `scripts/serve.mjs` using `node:http`
  with no dependencies (research R18):
  - export `startServer({ root, port })`, which returns the `http.Server`, and start the server
    only when the file is run directly, so T006 can test it;
  - serve `site/` on the port given by `PORT`, defaulting to 8080;
  - set correct MIME types for `.html`, `.js`, `.css`, `.json`, `.svg`, `.gz` (as
    `application/octet-stream`, without a `Content-Encoding` header) and `.md`;
  - refuse to serve paths that escape `site/` (path traversal);
  - afterwards, T006 must pass.
- [X] T008 [P] Create `playwright.config.js`:
  - projects for `chromium`, `firefox` and `webkit`;
  - `webServer: { command: "npm run serve", url: "http://localhost:8080" }`;
  - `testDir: "tests/e2e"`.
- [X] T009 [P] Create the CI workflow in `.github/workflows/ci.yml`:
  - triggers: push and pull request;
  - steps: Node LTS → `npm ci` → `npm run format:check` → `npm run lint` → `npm test` →
    `npx playwright install --with-deps` → `npm run test:e2e` → `npm audit --audit-level=high`
    (plan, constitution gates).
- [X] T010 [P] Create `LICENSE` with the MIT license text, using the copyright holder from
  `git config user.name`. Flag in the commit message that the owner must confirm the license
  (research R19).
- [X] T011 [P] Create a first `README.md` with a project summary and the prerequisites, setup,
  run and quality-gate commands from [quickstart.md](quickstart.md).

**Checkpoint**: `npm ci`, `npm run lint`, `npm run format:check` and `npm test` all succeed. At this
point `npm test` runs only the server test from T006.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: The network core, the bundled data and the page shell. Every user story depends on
these.

**⚠️ CRITICAL**: Do not start any user story until this phase is complete.

### Tests for the foundation (write first, confirm they fail)

- [X] T012 [P] Write the network unit tests in `tests/unit/network.test.js`. They cover
  guarantees 1–7 of [contracts/nn-core.md](contracts/nn-core.md#guarantees-each-is-checked-by-a-unit-test):
  1. gradient check on random small networks, relative error < 1e-6;
  2. exact update, `after = before − η·grad`;
  3. a fixed seed gives bit-identical results;
  4. `p` sums to 1;
  5. known-value loss and gradient cases;
  6. the softmax Jacobian matches `p − y`;
  7. B identical examples in a batch equal 1 example.

  Every floating-point assertion uses an explicit tolerance.
- [X] T013 [P] Write the data unit tests in `tests/unit/data.test.js`. They read the committed
  `site/data/*` files with `node:fs` and `node:zlib` and check:
  - byte sizes (`data-model.md: Dataset.trainImages`, `Dataset.trainLabels`,
    `Dataset.testImages`, `Dataset.testLabels`);
  - exactly 1,000 and 200 examples per class;
  - the manifest's `sha256` values match;
  - `formatVersion` is 1, and an unknown version is rejected
    ([contracts/data-formats.md](contracts/data-formats.md#rules)).
- [X] T014 [P] Write the pretrained-network unit tests in `tests/unit/pretrained.test.js`:
  - the committed weights have the size and order given by `manifest.pretrained` (`W1, b1, W2,
    b2`);
  - accuracy on the bundled test set is at least 0.95 (SC-004);
  - the recomputed accuracy matches `manifest.pretrained.testAccuracy` to within 0.001.
- [X] T015 [P] Write the number-formatting unit tests in `tests/unit/format.test.js`:
  - beginner view: 3 significant digits; advanced view: 6 significant digits;
  - small magnitudes switch to scientific notation in the advanced view;
  - negative values and zero are handled;
  - a precision label is returned (research R14).
- [X] T016 [P] Write the storage unit tests in `tests/unit/storage.test.js`. Using a fake storage
  object, check:
  - a value that is read successfully is returned;
  - if storage throws an error on read or write, the default value is returned;
  - an invalid stored value falls back to the default (`data-model.md: View Preference.view`,
    `View Preference.lastChapter`;
    [contracts/ui-contract.md](contracts/ui-contract.md#stored-settings-localstorage)).

### Network core (`site/js/nn/`, pure ES modules)

- [X] T017 [P] Implement `createRng` (mulberry32) and `shuffleInPlace` (Fisher–Yates) in
  `site/js/nn/random.js`, with JSDoc comments (research R9, contracts/nn-core.md `random.js`).
- [X] T018 [P] Implement the activation functions in `site/js/nn/activations.js`:
  - `sigmoid` and `sigmoidDerivativeFromActivation`;
  - `softmax`, which subtracts max(z) for numerical stability.

  Each has JSDoc stating the formula (contracts/nn-core.md).
- [X] T019 [P] Implement `crossEntropy` in `site/js/nn/loss.js`, clamping with `1e-12` (contracts/nn-core.md).
- [X] T020 Implement `site/js/nn/network.js` (depends on T017–T019), with JSDoc on every function
  that states array shapes:
  - the functions `createNetwork` (Xavier-uniform weights, zero biases), `networkFromParameters`,
    `cloneNetwork`, `forward`, `backward`, `applyGradients`, `learningStep`, `trainBatch`
    (gradients averaged over the batch), `predict` and `accuracy`;
  - the network fields, per `data-model.md`:
    - `Network.sizes`, `Network.W1`, `Network.b1`, `Network.W2`, `Network.b2`;
    - `Network.hiddenActivation`, `Network.outputActivation`, `Network.loss`;
    - `Network.classLabels`, `Network.origin`;
  - the learning-step record, per `data-model.md`:
    - `Learning Step.x`, `Learning Step.target`;
    - `Learning Step.z1`, `Learning Step.a1`, `Learning Step.z2`, `Learning Step.p`,
      `Learning Step.loss`;
    - `Learning Step.delta2`, `Learning Step.dW2`, `Learning Step.db2`;
    - `Learning Step.delta1`, `Learning Step.dW1`, `Learning Step.db1`;
    - `Learning Step.learningRate`, `Learning Step.before`, `Learning Step.after`.
- [X] T021 Implement `checkGradient` (central differences, restoring the network afterwards) in
  `site/js/nn/gradient-check.js` (contracts/nn-core.md `gradient-check.js`). Afterwards, T012
  must pass.

### Bundled data (`scripts/`, `site/js/data/`, `site/data/`)

- [X] T022 Implement `site/js/data/decode.js`, the pure decoders shared by the browser and Node:
  - `decodeDataset(manifest, buffers)` returns a Dataset (`data-model.md: Dataset.trainImages`,
    `Dataset.trainLabels`, `Dataset.testImages`, `Dataset.testLabels`, `Dataset.manifest`);
  - `getExample(dataset, split, index)` returns a Digit Example with pixels divided by 255
    (`data-model.md: Digit Example.pixels`, `Digit Example.label`, `Digit Example.split`,
    `Digit Example.index`);
  - `decodePretrained(manifest, buffer)` returns a Network with `origin: "pretrained"`;
  - every decoder validates byte sizes and `formatVersion`
    ([contracts/data-formats.md](contracts/data-formats.md#rules)).
- [X] T023 Implement `scripts/prepare-data.mjs` (depends on T017 and T022):
  - read the four MNIST IDX `.gz` files from the folder given with `--input`;
  - pick a class-balanced subset of 10,000 training and 2,000 test images using seed 42
    (training images from the official training set, test images from the official test set);
  - write `site/data/train-images.u8.gz`, `train-labels.u8.gz`, `test-images.u8.gz`,
    `test-labels.u8.gz` and `manifest.json` (with the `sha256` values) using `node:zlib` and
    `node:crypto`;
  - follow research R5 and [contracts/data-formats.md](contracts/data-formats.md).
- [X] T024 Run `npm run data:prepare -- --input ./mnist-raw` and commit the generated
  `site/data/*.u8.gz` files and `site/data/manifest.json`. T013 must then pass.
- [X] T025 [P] Write `site/data/LICENSE-DATA.md`, the CC BY-SA 3.0 notice with MNIST attribution
  (LeCun, Cortes, Burges). It covers the data subset and the pretrained weights (research R19).
- [X] T026 Implement `scripts/train-pretrained.mjs` (depends on T020, T022, T024):
  - train a 784-32-10 network on all 60,000 official training images with random shifts of up to
    ±2 pixels, for 15 epochs, with learning rate 0.5, batch size 32 and seed 42 (research R6);
  - write `site/data/pretrained-784-32-10.f32.gz` as little-endian Float32 values;
  - update `manifest.pretrained`, including `testAccuracy` and `sha256`.
- [X] T027 Run `npm run data:pretrain -- --input ./mnist-raw` and commit the weights and the
  updated manifest. T014 must then pass. If the accuracy is below 0.95, tune the epochs and record
  the change in research.md R6.
- [X] T028 Implement the browser loader `site/js/data/load.js`:
  - `loadDataset` and `loadPretrained` fetch the files, decompress them with
    `DecompressionStream('gzip')` and pass the bytes to `decode.js`;
  - failures reject with a readable error message.

### Shared utilities

- [X] T029 [P] Implement `site/js/util/format.js`: `formatNumber(value, view)` returns a string
  and a precision label (research R14). Afterwards, T015 must pass.
- [X] T030 [P] Implement `site/js/util/storage.js`: `readPreference(key, validate, fallback)` and
  `writePreference(key, value)`, wrapped in try/catch, with the keys `nnfd.view` and
  `nnfd.lastChapter` (`data-model.md: View Preference.view`, `View Preference.lastChapter`).
  Afterwards, T016 must pass.
- [X] T031 [P] Implement the miniature-network input in `site/js/data/preprocess.js`:
  `poolTo4x4(pixels28)` averages each 7×7 block into a 4×4 grid (16 inputs), and
  `miniSubset(dataset)` keeps only the digits {0, 1, 7}, remapped to class indices 0–2
  (data-model.md "Derived view", research R4).

### Page shell

- [X] T032 Create the shell of `site/index.html`:
  - `lang="en"`, viewport meta, and links to the stylesheets and to `js/main.js`
    (`type="module"`);
  - landmarks: `<header>` (title plus an empty slot for the view switch), `<nav aria-label="Chapters">`
    with the table of contents, `<main>` and `<footer>` (MNIST credit linking to
    `data/LICENSE-DATA.md`, FR-028);
  - 13 empty `<section>` elements with the ids and order from data-model.md, each with one
    `<h2>` title (`data-model.md: Chapter.id`, `Chapter.order`, `Chapter.title`);
  - empty tool containers with `data-tool` attributes in the chapters listed in
    [ui-contract.md](contracts/ui-contract.md#tools-where-they-are-embedded)
    (`data-model.md: Chapter.tools`);
  - a `<section id="glossary">`;
  - a `<noscript>` notice explaining that the interactive parts need a current browser.
- [X] T033 [P] Create `site/styles/base.css`:
  - layout that works from 360 px wide with a 16 px gutter and no horizontal scrolling;
  - typography;
  - light and dark color tokens that meet WCAG AA contrast;
  - a visible `:focus-visible` style;
  - a `@media (prefers-reduced-motion: reduce)` block that turns off all transitions and
    animations (FR-032, FR-033).
- [X] T034 [P] Create `site/styles/views.css`. By default, `.v-advanced` is hidden; when
  `html[data-view="advanced"]` is set, `.v-advanced` is shown and `.v-beginner` is hidden.
  `.v-shared` is always shown (contracts/ui-contract.md "The view switch").
- [X] T035 Implement the hash router in `site/js/ui/router.js`:
  - routes `#/`, `#/<chapter-id>`, `#/<chapter-id>/<section-anchor>` and `#/glossary`; an unknown
    route shows the start page with a notice;
  - shows one chapter at a time, with back and forward working through the browser history;
  - stores and restores `nnfd.lastChapter` through `storage.js`
    (`data-model.md: View Preference.lastChapter`);
  - sends a `chapterchange` event;
  - follows [contracts/ui-contract.md → Routes](contracts/ui-contract.md#routes-url-hash).
- [X] T036 [P] Implement the canvas heatmap helper `site/js/ui/pixel-image.js`:
  `drawPixelImage(canvas, values, width, height, { scale, diverging })`:
  - grayscale for pixels, a diverging scale for weights and gradients;
  - sign markers so that color is not the only cue (research R21);
  - sets an accessible name on the canvas.
- [X] T037 Implement the startup code in `site/js/main.js` (research R22):
  - start the router;
  - import every module statically (no dynamic `import()`), so all code arrives with the page;
  - after the first paint, load the dataset and pretrained network in the background, keeping one
    shared promise for each;
  - add a `[data-testid="offline-ready"]` status element to the footer of `site/index.html`;
  - provide `registerPreload(promise)`. When every registered preload has resolved, switch the
    status from "Loading…" to "Ready — works offline" (contracts/ui-contract.md "Offline
    readiness");
  - start each tool only when its chapter is first shown, using `chapterchange`. Starting a tool
    never fetches anything.

**Checkpoint**: `npm test` passes T012–T016. `npm run serve` shows the shell, every chapter route
opens an empty chapter, and the data loads in the browser with no errors in the console.

---

## Phase 3: User Story 1 — Guided beginner walkthrough (Priority: P1) 🎯 MVP

**Goal**: A complete beginner path through all 13 chapters. It includes a glossary, navigation
with a progress indicator, figures built from real data, and the worked example of one full
learning step on the miniature network.

**Independent Test**: A reader with no prior knowledge reads `#/problem` → `#/next-steps` using
only the beginner view. Afterwards they can explain what a weight is, how a prediction is made and
how a weight changes after an error (spec US1, SC-001, SC-002).

### Tests for User Story 1 (write first, confirm they fail)

- [X] T038 [P] [US1] Write `tests/unit/content.test.js`. Parse `site/index.html` with plain string
  and regex parsing or `node:` built-ins, and assert:
  - all 13 chapter ids are present, in order (`data-model.md: Chapter.id`, `Chapter.order`);
  - each chapter has exactly one `<h2>` (`data-model.md: Chapter.title`);
  - each chapter has at least one `.v-beginner` or `.v-shared` block
    (`data-model.md: Chapter.beginnerContent`);
  - every `button.term[popovertarget]` points to an existing popover id, and every glossary term is
    linked at least once (`data-model.md: Chapter.terms`, `Glossary Term.id`);
  - every glossary entry has a term and a beginner definition
    (`data-model.md: Glossary Term.term`, `Glossary Term.beginnerDefinition`).
- [X] T039 [P] [US1] Write `tests/unit/mini-network.test.js`. Train the miniature network
  `[16, 3, 3]` with `classLabels [0, 1, 7]` on `miniSubset` of the bundled training data and
  assert at least 85% accuracy on the matching test digits (research R4). If it fails, apply the
  7×7 fallback from R4 and update data-model.md.
- [X] T040 [P] [US1] Write `tests/unit/worked-example.test.js`. For the fixed worked-example
  input, every value returned by `buildWorkedExample` must equal the matching field of
  `learningStep` (FR-003, FR-004). Running `forward` again on the updated network must lower the
  loss and raise `p[target]` (US1 scenario 4).
- [X] T041 [P] [US1] Write `tests/e2e/navigation.spec.js`. It covers:
  - every route in [ui-contract.md](contracts/ui-contract.md#routes-url-hash) opens the right
    chapter;
  - previous and next follow `Chapter.order`;
  - the progress indicator updates;
  - the browser's back button works;
  - an unknown route shows the start page with a notice;
  - opening a glossary popover keeps the route and the scroll position (FR-005).
- [X] T042 [P] [US1] Write `tests/e2e/figures.spec.js`, which tests the chapter figures and
  drawing helpers (Principle IV). Values computed in the page are read by importing the modules
  in `page.evaluate`. It checks:
  - **pixel grid** (`images-as-numbers`): focusing or hovering a pixel shows its brightness, and
    that value equals the same pixel of the bundled example from `getExample`;
  - **single-neuron demo** (`neuron`): moving a weight slider updates the output, and the output
    equals `σ(w·x + b)` for the displayed values, within the displayed precision;
  - **gallery** (`evaluation`): every example marked correct or incorrect agrees with `predict`
    of the pretrained network for that example;
  - **network diagram**: the SVG has a `<title>` and `<desc>`; for the miniature network with
    `labelAll`, all 63 parameters have a visible label;
  - **pixel heatmaps**: every canvas drawn by `pixel-image.js` has an accessible name;
  - **glossary fallback**: with popover support removed through `page.addInitScript`, activating
    a term goes to `#/glossary` and focuses that term's entry.

### Implementation for User Story 1

- [X] T043 [US1] Add the table of contents, a progress indicator showing "Chapter n of 13" and
  previous/next buttons in `site/index.html` and `site/js/ui/router.js` (FR-002).
- [X] T044 [P] [US1] Implement the SVG network diagram `site/js/ui/network-diagram.js`:
  `renderNetworkDiagram(svg, net, { highlightLayer, values, labelAll })`:
  - for the full-size network, show a sample of input nodes with a "…" marker;
  - for the miniature network, label every node and edge when `labelAll` is set;
  - include `<title>` and `<desc>` (research R11).
- [X] T045 [P] [US1] Implement the chapter figures in `site/js/ui/figures.js`, all using real
  bundled data and real networks (FR-004):
  - the interactive 28×28 brightness grid for an example digit, where the value of a pixel shows
    on hover or focus (US1 scenario 2);
  - a single-neuron demo with adjustable weights, using native range inputs;
  - a gallery of the pretrained network's correct and incorrect classifications for the
    `evaluation` chapter.
- [X] T046 [US1] Implement `site/js/ui/worked-example.js` (depends on T020 and T031):
  - `buildWorkedExample(net, x, target, learningRate)` builds a view model without touching the
    page: every intermediate value from `learningStep`, labelled;
  - `mountWorkedExample(container, view)` displays it: input → forward pass → error → backward
    pass → update of every weight and bias, with each calculation written out, plus the forward
    pass re-run after the update;
  - the miniature network is created with seed 42, and the example is a fixed training "7";
  - numbers go through `format.js`, with the precision stated (FR-003).
- [X] T047 [US1] Write the beginner content for chapters 1–4 (`problem`, `images-as-numbers`,
  `neuron`, `layers`) in `site/index.html` (`data-model.md: Chapter.beginnerContent`):
  - use plain language, analogies and no symbols before their analogy (FR-006, FR-010);
  - embed the figures from T045 and the diagram from T044.
- [X] T048 [US1] Write the beginner content for chapters 5–9 (`forward-pass`, `loss`,
  `gradient-descent`, `backpropagation`, `weight-update`) in `site/index.html`:
  - explain gradient descent with a valley analogy and the learning rate as step size;
  - explain backpropagation as "passing blame backward";
  - embed the worked example, previewed in `forward-pass` and complete in `weight-update`.
- [X] T049 [US1] Write the beginner content for chapters 10–13 (`training-loop`, `evaluation`,
  `try-it`, `next-steps`) in `site/index.html`:
  - batches, epochs and shuffling;
  - test accuracy and overfitting, with the gallery from T045;
  - "Where to go next": convolutional networks, ReLU, momentum and Adam (spec Assumptions);
  - placeholder notes inside the lab and draw containers, until US4 and US5 replace them.
- [X] T050 [US1] Write the glossary of about 40 terms in `site/index.html`:
  - each term is a `popover` element with `id="g-<term>"` and a beginner definition
    (`data-model.md: Glossary Term.id`, `Glossary Term.term`, `Glossary Term.beginnerDefinition`);
  - mark every technical term in chapters 1–13 as
    `<button type="button" class="term" popovertarget="g-…">` (`data-model.md: Chapter.terms`).
    Use buttons, not links: browsers only honour `popovertarget` on buttons, and a `#g-…` link
    would be read as an unknown route (contracts/ui-contract.md "Glossary terms").
- [X] T051 [US1] Implement `site/js/ui/glossary.js` (research R13):
  - check whether the browser supports popovers; if not, activating a term button goes to
    `#/glossary` and focuses that term's entry;
  - close an open popover with <kbd>Esc</kbd>;
  - make sure opening a popover does not change the route.
- [X] T052 [US1] Wire the figures, the network diagram and the worked example into
  `site/js/main.js` so each starts when its chapter is shown. Add their styles in
  `site/styles/tools.css`.

**Checkpoint**: T038–T042 pass. The full beginner path can be read and navigated, and the worked
example shows real numbers that update. This is the MVP: stop here and validate it against
quickstart.md US1.

---

## Phase 4: User Story 2 — Switching between beginner and advanced views (Priority: P2)

**Goal**: A view switch that works everywhere, keeps the reading position, and is remembered. Every
chapter gets an advanced version: notation, shapes, derivatives, the chain-rule derivation, batch
averaging, initialization, substituted formulas and a live gradient-check demo.

**Independent Test**: On any chapter, switch views. The advanced content appears at the same
position in under 1 s, tool state is unchanged, and after a reload the chosen view is still
applied (spec US2, SC-003).

### Tests for User Story 2 (write first, confirm they fail)

- [X] T053 [P] [US2] Extend `tests/unit/content.test.js`:
  - every chapter has at least one `.v-advanced` block or a `.v-shared` block that works in both
    views (`data-model.md: Chapter.advancedContent`; FR-009);
  - the advanced content of `backpropagation` contains `<math>` elements.
- [X] T054 [P] [US2] Write `tests/unit/mathml.test.js`. It checks that the helper builds valid
  MathML for fractions, subscripts and superscripts, matrices and substituted numbers formatted by
  `format.js`. Use a minimal fake `document` built inside the test file, with no dependency.
- [X] T055 [P] [US2] Write `tests/e2e/view-toggle.spec.js`. On each chapter:
  - switch with `[data-testid="view-toggle"]` and with <kbd>Alt</kbd>+<kbd>V</kbd>;
  - check that `html[data-view]` changes;
  - check that the topmost `.v-shared` heading moves less than 50 px and the switch takes under
    1 s;
  - check that the state of an embedded tool is unchanged (FR-008);
  - after a reload, the view is still applied (FR-012);
  - the page works when `localStorage` throws an error.
- [X] T056 [P] [US2] Extend `tests/e2e/figures.spec.js` to cover the gradient-check demo (T064).
  In the advanced view of `#/backpropagation`, selecting a weight shows an analytic gradient, a
  numerical estimate and a relative error below 1e-6. Selecting another weight updates all three.

### Implementation for User Story 2

- [X] T057 [P] [US2] Implement `site/js/util/mathml.js` (research R10). It provides small builder
  functions (`math`, `mi`, `mn`, `mo`, `mfrac`, `msub`, `msup`, `mrow`, `matrix`) that create
  elements in the MathML namespace from a `document` argument. Afterwards, T054 must pass.
- [X] T058 [US2] Implement `site/js/ui/view-toggle.js` and add its markup to the header in
  `site/index.html`:
  - a `role="switch"` control with `data-testid="view-toggle"` and the shortcut
    <kbd>Alt</kbd>+<kbd>V</kbd>;
  - before switching, record the topmost visible `.v-shared` anchor and its position on screen,
    set `html[data-view]`, then scroll the anchor back to the same position;
  - store the choice with `storage.js` and apply it on startup (`data-model.md: View Preference.view`);
  - send a `viewchange` event that tools listen to, so they re-render their wording without
    resetting their state;
  - follow [ui-contract.md](contracts/ui-contract.md#the-view-switch).
- [X] T059 [US2] Write the advanced content for chapters 1–4 in `site/index.html`
  (`data-model.md: Chapter.advancedContent`):
  - the input as a vector x ∈ ℝ⁷⁸⁴;
  - the neuron as `z = w·x + b` and `a = σ(z)`;
  - the layer in matrix form `W1 (H×784)` with every shape stated, and every symbol defined in
    MathML (FR-011).
- [X] T060 [US2] Write the advanced content for chapters 5–9 in `site/index.html`:
  - the forward-pass equations;
  - the derivation of softmax and cross-entropy, including why the output gradient is `p − y`;
  - gradient descent `θ ← θ − η∇L`;
  - the full chain-rule derivation of `dW2`, `db2`, `delta1`, `dW1` and `db1`, with shapes;
  - batch averaging;
  - Xavier initialization and why it is used (FR-011).
- [X] T061 [US2] Write the advanced content for chapters 10–13 in `site/index.html`:
  - mini-batch SGD as pseudocode in prose;
  - the epoch and shuffling loop;
  - the train/test split and generalization;
  - why ReLU, MSE and momentum are alternatives (spec Assumptions).
- [X] T062 [US2] Add advanced definitions, written in MathML where useful, to the glossary
  entries in `site/index.html` (`data-model.md: Glossary Term.advancedDefinition`).
- [X] T063 [US2] Extend `site/js/ui/worked-example.js` for the advanced view:
  - on `viewchange`, show the general formula, then the same formula with the actual numbers
    substituted (built with `mathml.js`), at 6 significant digits (US2 scenario 3);
  - otherwise keep the beginner wording.
- [X] T064 [US2] Add the live gradient-check demo to the advanced `backpropagation` content,
  rendered from `site/js/ui/figures.js`. For a weight the reader selects, show the analytic
  gradient, the numerical estimate `(L(θ+ε) − L(θ−ε))/2ε` and their relative error, using
  `checkGradient` (FR-011, last bullet).

**Checkpoint**: T053–T056 pass. Every chapter works in both views, and US1 still passes.

---

## Phase 5: User Story 3 — Learning-step inspector (Priority: P2)

**Goal**: Step through one learning step phase by phase, with every value inspectable. A miniature
mode shows all 63 parameters, labelled, at once. A full-size mode shows one hidden neuron's weights
and gradients as 28×28 images.

**Independent Test**: Open `#/backpropagation`, choose a digit, step through all phases, select
several parameters, and recompute their updates by hand from the displayed values. They match
(spec US3, SC-005).

### Tests for User Story 3 (write first, confirm they fail)

- [X] T065 [P] [US3] Write `tests/unit/inspector-state.test.js`, covering the
  [inspector phase state machine](data-model.md#inspector-phase-state-machine):
  - the phase order is `input` → `hidden-forward` → `output-forward` → `loss` → `output-backward`
    → `hidden-backward` → `update` → `compare`;
  - `previous` is unavailable at `input` and `next` is unavailable at `compare`;
  - moving back past `update` shows the parameters from `Learning Step.before`
    (`data-model.md: Learning Step.before`, `Learning Step.after`);
  - `compare` reports both the old and new `p` and `loss` (`data-model.md: Learning Step.p`,
    `Learning Step.loss`);
  - choosing a new input resets the machine to `input`.
- [X] T066 [P] [US3] Write `tests/e2e/inspector.spec.js`:
  - step through all phases with `inspector-next` and `inspector-prev`, and again with
    <kbd>←</kbd>/<kbd>→</kbd> while the inspector has focus;
  - in miniature mode, all 63 `inspector-param-*` elements are visible;
  - selecting a parameter fills `inspector-detail` with the before value, gradient, η, after value
    and the written-out calculation;
  - in full-size mode, selecting a hidden neuron shows two 28×28 canvases;
  - the `compare` phase shows the old and new loss;
  - follow the test hooks in
    [ui-contract.md](contracts/ui-contract.md#tools-where-they-are-embedded).

### Implementation for User Story 3

- [X] T067 [US3] Implement `site/js/ui/inspector-state.js`, a pure state machine with no page
  access:
  - `createInspector(net, x, target, learningRate)` computes a `learningStep` once
    (`data-model.md: Learning Step.x`, `Learning Step.target`, `Learning Step.learningRate`);
  - it provides `next`, `previous`, `phase`, `parametersForPhase`, `detail(layer, kind, row, col)`
    and `compare`;
  - `detail` returns, for one parameter, the before value, the inputs to its gradient
    (`delta` and the activation it multiplies), the gradient, η, the after value and the
    calculation steps (FR-015);
  - afterwards, T065 must pass.
- [X] T068 [US3] Implement the miniature mode of `site/js/ui/inspector.js` (depends on T044 and
  T067):
  - input picker: one of the training digits 0, 1 or 7, pooled to 4×4, with its correct label;
  - the network diagram with `labelAll`, plus the W1 (3×16) and W2 (3×3) tables;
  - every parameter is a focusable `data-testid="inspector-param-<layer>-<kind>-<row>-<col>"`
    element;
  - the current phase is highlighted in the diagram;
  - the explanation of each phase changes with the current view (FR-013, FR-014, FR-016).
- [X] T069 [US3] Add the detail panel to `site/js/ui/inspector.js`:
  - `data-testid="inspector-detail"`, filled from `detail()` and formatted with `format.js`, with
    the precision stated;
  - in the advanced view, the update formula is shown with the actual numbers substituted, using
    `mathml.js`, if US2 is present; otherwise it is shown as text (FR-015);
  - the compare panel shows the old and new output, probabilities and loss side by side (FR-017).
- [X] T070 [US3] Add the full-size mode to `site/js/ui/inspector.js`:
  - it works on `cloneNetwork(pretrained)`, so the shared pretrained network is never changed
    (`data-model.md: Network.origin`);
  - the input is any bundled training digit or an injected drawing, with a label the user can set;
  - a hidden-neuron selector; for the selected neuron, show its W1 row, `dW1` row and updated
    W1 row as 28×28 heatmaps drawn with `pixel-image.js`;
  - the W2 and `dW2` values in a table (US3 scenario 5).
- [X] T071 [US3] Add keyboard support and screen-reader announcements to
  `site/js/ui/inspector.js`:
  - <kbd>←</kbd>/<kbd>→</kbd> step through phases while the inspector has focus;
  - phase changes and the selected parameter's details are announced in an `aria-live="polite"`
    region (FR-031);
  - the inspector exposes `inspector.loadInput(pixels, label)` so US5 can send a drawing to it.
- [X] T072 [US3] Mount the inspector in the `[data-tool="inspector"]` container of the
  `backpropagation` chapter through `site/js/main.js`, with a mode switch
  `data-testid="inspector-mode"`. Add its styles to `site/styles/tools.css`.

**Checkpoint**: T065 and T066 pass. The inspector works on its own, and earlier stories still
pass.

---

## Phase 6: User Story 4 — Training lab (Priority: P3)

**Goal**: Train a 784-H-10 network live in a background worker, with controls for its settings,
live charts, evolving weight images, sample predictions, divergence detection and reproducible
results.

**Independent Test**: In `#/training-loop`, train with the default settings until test accuracy
is at least 90%. Run again with the same seed and settings and get identical results (spec US4,
SC-004, FR-022).

### Tests for User Story 4 (write first, confirm they fail)

- [X] T073 [P] [US4] Write `tests/unit/training.test.js`:
  - `createSession` rejects any setting outside its allowed range or values with a `RangeError`
    (`data-model.md: Training Session.settings.learningRate`, `Training Session.settings.hidden`,
    `Training Session.settings.batchSize`, `Training Session.settings.epochs`,
    `Training Session.settings.seed`);
  - `stepSession` advances the counters (`data-model.md: Training Session.epoch`,
    `Training Session.batchInEpoch`, `Training Session.stepsDone`) and adds to the history, with
    test accuracy every 50 steps and at the end of each epoch (`data-model.md: Training Session.history`);
  - running the default settings to the end reaches test accuracy of at least 0.90 (SC-004);
  - two runs with the same settings produce bit-identical weights and histories (FR-022);
  - `detectDivergence` triggers for a learning rate of 10 and never triggers for the defaults
    (research R15).
- [X] T074 [P] [US4] Write `tests/unit/worker-core.test.js`. Drive the pure command handler with
  the command sequences from [contracts/worker-messages.md](contracts/worker-messages.md) and
  check:
  - the state transitions (`data-model.md: Training Session.state`);
  - an `invalid-state` error when a command is not allowed;
  - `configure` is only accepted while idle;
  - `step` sends exactly one snapshot;
  - no snapshot contains a value that is not finite;
  - `setSpeed` does not change the results (`data-model.md: Training Session.settings.speed`);
  - `exportNetwork` only works when `finished` (`data-model.md: Training Session.network`);
  - divergence produces a `diverged` event followed by `state: "diverged"`
    (`data-model.md: Training Session.divergence`).
- [X] T075 [P] [US4] Write `tests/e2e/lab.spec.js`:
  - `lab-state` goes through start → `running` → pause → `paused` → step (exactly one more step)
    → reset → `idle`;
  - the setting controls are disabled unless the state is idle;
  - while training runs, the page stays responsive: navigating to another chapter and back
    leaves the session `paused`;
  - a learning rate of 10 shows `lab-divergence`;
  - after `init`, the page's own dataset is still usable: in `page.evaluate`, the shared
    dataset's `trainImages.byteLength` is unchanged (contracts/worker-messages.md `init`).

### Implementation for User Story 4

- [X] T076 [US4] Implement `site/js/nn/training.js` (contracts/nn-core.md `training.js`):
  - `createSession` validates every setting and applies its default
    (`data-model.md: Training Session.settings.learningRate`, `Training Session.settings.hidden`,
    `Training Session.settings.batchSize`, `Training Session.settings.epochs`,
    `Training Session.settings.seed`);
  - `stepSession` shuffles at the start of each epoch with the seeded generator, runs `trainBatch`
    and records history (`data-model.md: Training Session.epoch`, `Training Session.batchInEpoch`,
    `Training Session.stepsDone`, `Training Session.history`);
  - `detectDivergence` implements research R15 (`data-model.md: Training Session.divergence`);
  - afterwards, T073 must pass.
- [X] T077 [US4] Implement `site/js/training/worker-core.js`, a pure command handler:
  - `createWorkerCore(post)` implements every command and event in
    [contracts/worker-messages.md](contracts/worker-messages.md);
  - it follows the Training Session state machine (`data-model.md: Training Session.state`);
  - snapshots are throttled to about 10 per second, with weight images and sample predictions at
    most every 200 ms and always after a step;
  - the speed setting controls the delay between batches (`data-model.md: Training Session.settings.speed`);
  - afterwards, T074 must pass.
- [X] T078 [US4] Implement `site/js/training/worker.js`, a thin module-worker wrapper: it connects
  the worker's `message` events and `postMessage` to `worker-core.js`, using transferable
  ArrayBuffers for the dataset copies and the exported network.
- [X] T079 [P] [US4] Implement `site/js/ui/charts.js`: `renderLineChart(svg, series, { yLabel,
  yRange })` draws a line chart in SVG with `<title>` and `<desc>`, plus a table alternative that
  can be expanded (research R11, FR-031).
- [X] T080 [US4] Implement the lab controls and status in `site/js/ui/lab.js`:
  - native inputs `lab-lr` (logarithmic slider), `lab-hidden`, `lab-batch`, `lab-epochs`,
    `lab-seed` and `lab-speed`, with labelled ranges and defaults from data-model.md;
  - the buttons `lab-start`, `lab-pause`, `lab-step` and `lab-reset`;
  - `lab-state` mirrors the state events from the worker;
  - the setting controls are disabled unless the state is idle (FR-018, FR-019).
- [X] T081 [US4] Add the live visuals to `site/js/ui/lab.js`:
  - `lab-loss-chart` and `lab-accuracy-chart` drawn with `charts.js`;
  - `lab-weights`, one 28×28 heatmap per hidden neuron, drawn with `pixel-image.js`;
  - `lab-samples`, 16 fixed test digits marked correct or incorrect;
  - an `aria-live` summary of the current epoch, loss and accuracy (FR-020).
- [X] T082 [US4] Add the divergence panel `lab-divergence` to `site/js/ui/lab.js`:
  - it explains the problem in the wording of the current view and offers a reset (FR-021);
  - if the reader leaves the `training-loop` chapter while training runs, send `pause` (spec edge
    case);
  - when the session is `finished`, request `exportNetwork` and make the result available as the
    lab network (`data-model.md: Network.origin` `"lab"`) for US5.
- [X] T083 [US4] Mount the lab in the `[data-tool="lab"]` container of `training-loop` through
  `site/js/main.js`, replacing the placeholder from T049:
  - create the training worker at startup, not when the chapter opens, and register it with
    `registerPreload` so the offline-ready status waits for it (research R22);
  - once the dataset is loaded, send `init` with **copies** of its buffers (`buffer.slice(0)`,
    transferred), so the page's own dataset stays usable (contracts/worker-messages.md `init`);
  - add the lab's styles to `site/styles/tools.css`.

**Checkpoint**: T073–T075 pass. The lab trains, pauses, steps, resets and recovers from
divergence, and the earlier stories still pass.

---

## Phase 7: User Story 5 — Drawing a digit (Priority: P3)

**Goal**: The reader draws a digit, sees each preprocessing stage and the network's confidence for
every digit, chooses between the pretrained network and their lab network, and can send the
drawing to the inspector.

**Independent Test**: In `#/try-it`, draw each digit 0–9 clearly. At least 8 of 10 top answers
are correct, and each answer appears within 1 s (spec US5, SC-006).

### Tests for User Story 5 (write first, confirm they fail)

- [X] T084 [P] [US5] Write `tests/unit/preprocess.test.js`:
  - for synthetic stroke rasters, the result's centre of mass is within 1 pixel of the centre of
    the 28×28 grid, and the ink's bounding box fits in 20×20
    (`data-model.md: User Drawing.stages`);
  - an empty raster is reported as empty (`data-model.md: User Drawing.isEmpty`);
  - every output value is between 0 and 1 and there are exactly 784
    (`data-model.md: User Drawing.pixels`).
- [X] T085 [P] [US5] Write `tests/e2e/draw.spec.js`:
  - draw a synthetic "1" on `draw-canvas` with simulated pointer input;
  - `draw-probabilities` shows 10 values that sum to 1 within 1 s;
  - `draw-stages` shows three images;
  - `draw-clear` resets the canvas, the stages and the probabilities;
  - with `draw-label` set, `draw-send-to-inspector` navigates to `#/backpropagation` with the
    drawing loaded;
  - the sample-digit buttons (T087) can be activated with the keyboard and produce probabilities,
    just as a drawing does;
  - `draw-network-select` offers only the pretrained network while no lab session has finished.
    After a short lab session finishes (1 epoch, batch size 256, 8 hidden neurons), it also
    offers the lab network, and choosing it changes the probabilities;
  - drawing does not scroll the page in mobile emulation.

### Implementation for User Story 5

- [X] T086 [US5] Add `normalizeDrawing(raster280)` to `site/js/data/preprocess.js` (research R7):
  - crop to the ink's bounding box, scale it to fit 20×20 keeping the aspect ratio with area
    averaging, and centre it by centre of mass in a 28×28 grid;
  - return `{ stages: { cropped, scaled20, centered28 }, pixels, isEmpty }`
    (`data-model.md: User Drawing.stages`, `User Drawing.pixels`, `User Drawing.isEmpty`);
  - afterwards, T084 must pass.
- [X] T087 [US5] Implement the drawing area in `site/js/ui/draw.js`:
  - a 280×280 `draw-canvas` that uses Pointer Events for mouse, touch and pen, with
    `touch-action: none` and a thick round brush;
  - a `draw-clear` button;
  - the drawing stays in memory and is never stored or sent (`data-model.md: User Drawing.strokes`;
    FR-024, FR-030);
  - an alternative for keyboard and screen-reader users: buttons that load sample digits.
- [X] T088 [US5] Add the drawing results to `site/js/ui/draw.js`:
  - when a stroke ends, run `normalizeDrawing` and show `draw-stages`;
  - `draw-probabilities` lists all 10 digits as bars with their numbers;
  - hidden-layer activations are shown with `pixel-image.js`;
  - when the drawing is empty or the network is not confident, show the uncertainty note
    (FR-025, FR-026, US5 scenario 3).
- [X] T089 [US5] Add `draw-network-select` to `site/js/ui/draw.js`. It offers the pretrained
  network and, when US4 has a finished session, the lab network (`data-model.md: Network.origin`;
  FR-027). The lab option is hidden if there is no lab network.
- [X] T090 [US5] Add `draw-label` and `draw-send-to-inspector` to `site/js/ui/draw.js`:
  - the label must be chosen before sending (`data-model.md: User Drawing.assignedLabel`);
  - sending calls `inspector.loadInput(pixels, label)` in full-size mode and navigates to
    `#/backpropagation` (US5 scenario 4);
  - the button is hidden if the inspector (US3) is not present.
- [X] T091 [US5] Mount the draw tool in the `[data-tool="draw"]` container of `try-it` through
  `site/js/main.js`, replacing the placeholder from T049. Add its styles to
  `site/styles/tools.css`.

**Checkpoint**: T084 and T085 pass. All five user stories work, each on its own.

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Accessibility, performance and documentation across the whole tutorial, plus the
final validation.

- [X] T092 [P] Write `tests/e2e/a11y.spec.js`:
  - the whole tutorial can be completed with the keyboard only (<kbd>Tab</kbd>/<kbd>Enter</kbd>/<kbd>Space</kbd>/arrow keys);
  - the landmarks are present, and each chapter has one `<h2>` with no skipped heading levels;
  - every canvas and SVG has an accessible name;
  - with `reducedMotion: "reduce"` emulated, no CSS transitions or animations run (FR-031,
    FR-032).
- [X] T093 [P] Write `tests/e2e/offline.spec.js` (SC-007, FR-029, FR-030):
  - wait until `[data-testid="offline-ready"]` reports ready, then switch the browser context
    offline with `context.setOffline(true)`;
  - step the inspector, run one lab step, draw a digit and switch views: all of them must work;
  - record every network request after the ready state: there must be none.
- [X] T094 Fix every failure found by T092 and T093 in `site/index.html`, `site/styles/*.css` and
  `site/js/ui/*.js`.
- [X] T095 [P] Responsive pass for a 360 px wide viewport in `site/styles/base.css` and
  `site/styles/tools.css`:
  - no horizontal scrolling;
  - large diagrams can be panned or are simplified;
  - the inspector tables scroll inside their own container (FR-033).
- [X] T096 [P] Performance pass in `site/js/main.js`:
  - the start page loads no data;
  - the dataset is fetched after the first paint;
  - check the total download size is about 3 MB or less, and that the start page is readable in
    under 3 s with Fast 4G throttling (SC-007).
- [X] T097 [P] Review JSDoc in every file under `site/js/` against Constitution Principle III:
  - every exported function documents its inputs, outputs, array shapes and the formula it
    implements;
  - rename unclear identifiers.
- [X] T098 [P] Complete `README.md`:
  - setup, run, test and data-rebuild instructions;
  - a description of the project structure;
  - license notes for the code (MIT) and data (CC BY-SA 3.0);
  - deploying `site/` to GitHub Pages.
- [X] T099 Run every quality gate: `npm run format:check`, `npm run lint`, `npm test`,
  `npm run test:e2e` and `npm audit`. Fix all findings.
- [ ] T100 Run the manual checks in [quickstart.md](quickstart.md#validation-scenarios) and record
  the results in `specs/001-neural-net-tutorial/checklists/validation.md`. The checks are:
  - beginner reading time (SC-001);
  - SC-005, by recomputing 20 updates by hand;
  - SC-006, by drawing 0–9;
  - Lighthouse accessibility (SC-008);
  - the lab's time to 90% on a mid-range laptop (SC-004).

---

## Dependencies & Execution Order

### Phase Dependencies

| Phase | Depends on |
|---|---|
| Setup (Phase 1) | nothing; can start immediately |
| Foundational (Phase 2) | Setup. **Blocks every user story.** T024 and T027 need the original MNIST files in `./mnist-raw/`, which a maintainer downloads once. |
| US1 (Phase 3) | Foundational |
| US2 (Phase 4) | Foundational. Its advanced content (T059–T064) adds to the chapters written in US1 (T047–T052), so do US2 after US1. |
| US3 (Phase 5) | Foundational. Independent of US1 and US2. If US2 is present, T069 uses `mathml.js` (T057); otherwise it falls back to text. |
| US4 (Phase 6) | Foundational. Independent of the other stories. |
| US5 (Phase 7) | Foundational. Optional connections: T089 uses the lab network (US4) and T090 uses the inspector (US3), and each is hidden when its story is absent. |
| Polish (Phase 8) | All the user stories you want to ship |

### User Story Dependencies

```text
Setup ─▶ Foundational ─┬─▶ US1 (P1, MVP) ─▶ US2 (P2)
                       ├─▶ US3 (P2) ┄┄┄┄┄┄┄┄┄┄┄┐ (optional: inspector receives drawings)
                       ├─▶ US4 (P3) ┄┄┄┄┄┄┄┄┄┄┄┤ (optional: lab network for drawing)
                       └─▶ US5 (P3) ◀┄┄┄┄┄┄┄┄┄┄┘
                                          └─▶ Polish
```

### Within Each Phase

- Write the tests first and confirm they fail (Principle IV).
- Order within a phase: pure logic modules (`site/js/nn/`, `site/js/data/`, `site/js/util/`,
  `*-state.js`, `worker-core.js`) → page code (`site/js/ui/`) → content in `site/index.html` →
  wiring in `site/js/main.js`.
- Tasks that edit `site/index.html` (T032, T043, T047–T050, T058–T062) must run one after another.
  The same goes for tasks that edit the same `site/js/ui/*.js` file.

### Parallel Opportunities

- **Setup**: T003–T011 run in parallel after T001 and T002.
- **Foundational**:
  - the tests T012–T016 run in parallel;
  - T017–T019 run in parallel;
  - T025 runs in parallel with the data scripts;
  - T029–T031 run in parallel;
  - T033, T034 and T036 run in parallel with T032 and T035.
- **Across stories**: once Foundational is done, US1, US3 and US4 can be built in parallel. US5
  can start in parallel too, and its connections to US3 and US4 can come last.

---

## Parallel Example: User Story 1

```bash
# Write all US1 tests together (they must fail at first):
Task: "T038 content.test.js in tests/unit/content.test.js"
Task: "T039 mini-network.test.js in tests/unit/mini-network.test.js"
Task: "T040 worked-example.test.js in tests/unit/worked-example.test.js"
Task: "T041 navigation.spec.js in tests/e2e/navigation.spec.js"

# Build the independent UI modules together:
Task: "T044 network diagram in site/js/ui/network-diagram.js"
Task: "T045 chapter figures in site/js/ui/figures.js"
```

## Parallel Example: User Story 4

```bash
Task: "T073 training.test.js in tests/unit/training.test.js"
Task: "T074 worker-core.test.js in tests/unit/worker-core.test.js"
Task: "T075 lab.spec.js in tests/e2e/lab.spec.js"
# then T076 → T077 → T078, with T079 (charts.js) in parallel
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1 (Setup).
2. Complete Phase 2 (Foundational), including preparing the data and the pretrained network.
3. Complete Phase 3 (US1): the beginner walkthrough with the worked example.
4. **Stop and validate**: all automated tests pass, and the US1 manual checks in quickstart.md are
   done.
5. Deploy `site/` as the first release.

### Incremental Delivery

1. Setup + Foundational: the foundation is ready.
2. US1: the beginner tutorial (MVP).
3. US2: the advanced view.
4. US3: the inspector. This completes the "very detailed weight updates" requirement.
5. US4: the training lab.
6. US5: drawing your own digit.
7. Polish, then the final validation (T100).

Each increment is tested and can be deployed on its own, without breaking the earlier ones.

---

## Notes

- `[P]` tasks touch different files and do not depend on unfinished tasks.
- Every phase ends at a checkpoint where the full test suite must pass before merging
  (constitution workflow gates).
- Commit after each task or logical group, using Conventional Commits.
- Generated data (`site/data/*`) is committed. Raw MNIST downloads (`mnist-raw/`) are not.
- Do not add a dependency that is not in plan.md without updating plan.md → Complexity Tracking
  (Principle I).

---

## Phase 9: Convergence

- [X] T101 CRITICAL: Declare the development tools with `npm install --save-dev --save-exact eslint
  @eslint/js prettier @playwright/test` and commit the generated `package-lock.json`. Today
  `package.json` has no `devDependencies` and there is no lockfile, so `npm ci` (README setup, CI
  step 1) fails and `eslint.config.js` / `playwright.config.js` cannot resolve their imports, per
  Constitution I, Constitution II, Constitution: Workflow gates, T002 (missing)
- [X] T102 CRITICAL: Replace the synthetic stand-in data in `site/data/` with the real MNIST subset.
  Put the four official MNIST IDX `.gz` files in `./mnist-raw/`, run
  `npm run data:prepare -- --input ./mnist-raw` and keep the regenerated `*.u8.gz` files and
  `manifest.json`. The current files are byte-identical to `.scratch/data-out`, built from
  `.scratch/mnist-synthetic` (noise bars, labels cycling 0–9), while the start page, footer,
  README and `LICENSE-DATA.md` credit them as MNIST. `tests/unit/data.test.js` must pass
  afterwards, per FR-028, FR-004, Constitution IV, T024 (contradicts)
- [X] T103 CRITICAL: Retrain the ready-trained network with the research R6 settings on the real data
  from T102: `npm run data:pretrain -- --input ./mnist-raw` with the default 15 epochs on all
  60,000 official training images. `manifest.pretrained.training` must then record 60000 examples
  and 15 epochs (now 12000 and 2), and `testAccuracy` must be at least 0.95 (now 0.5475), so that
  `tests/unit/pretrained.test.js` passes. If it stays below 0.95, tune the epochs and record the
  change in research.md R6, per SC-004, Constitution IV, T027 (contradicts)
- [X] T104 CRITICAL: Make the lab detect divergence at the maximum learning rate. The unit test "the
  largest learning rate, 10, diverges with the default settings" in `tests/unit/training.test.js`
  fails today (the session stays `ongoing`). After T102, run it again; if the research R15 rule
  still does not trigger at η = 10 with the default settings on the real data, adjust
  `DIVERGENCE_RULE` / `detectDivergence` in `site/js/nn/training.js` so it does while the default
  settings still never trigger it, record the change in research.md R15, and confirm that
  `tests/e2e/lab.spec.js` shows `lab-divergence` for η = 10, per US4/AC3, FR-021,
  Constitution IV (partial)
- [X] T105 CRITICAL: Run every remaining quality gate after T101–T104 and fix all findings:
  `npm run format` and then `npm run format:check` (Prettier has never run; more than 850 lines in
  at least 30 files exceed `printWidth` 100, e.g. 11 in `site/js/main.js`), `npm run lint` with
  0 errors, `npm run test:e2e` in Chromium, Firefox and WebKit (the end-to-end suite cannot run
  without `@playwright/test`), and `npm audit --audit-level=high`, per Constitution: Workflow
  gates, Constitution IV, SC-009, T099 (partial)
- [X] T106 Re-validate the data-dependent learning targets on the real MNIST data from T102: the
  miniature 16-3-3 network on the digits 0, 1 and 7 must reach at least 85% in
  `tests/unit/mini-network.test.js` (if not, apply the 7×7 fallback from research R4 and update
  data-model.md, `site/js/data/preprocess.js`, the inspector tables and the worked example), and
  the default lab settings must reach at least 90% in `tests/unit/training.test.js`. Both pass
  today only on the synthetic stand-in, per plan: R4 miniature network, SC-004, T039 (partial)
- [ ] T107 Perform the manual validation scenarios from quickstart.md on the real data and record the
  results in `specs/001-neural-net-tutorial/checklists/validation.md` (the file does not exist):
  beginner reading time (SC-001), 20 updates recomputed by hand (SC-005), drawing 0–9 with at
  least 8 of 10 correct within 1 s (SC-006), Lighthouse accessibility and contrast on 3 chapters
  (SC-008), the lab's time to 90% at "fast" speed (SC-004), the Fast 4G load time (SC-007) and
  the 360 px phone check (FR-033), per T100 (missing)
- [X] T108 Show the "interactive parts need a current browser" notice in browsers without ES module
  support. The `<script nomodule>` in `site/index.html` reveals every chapter but shows no notice,
  because the existing notice sits in `<noscript>`, which those browsers skip, per spec Edge
  Cases: interactive features unavailable in the browser (partial)
- [X] T109 Review and justify the helper modules `site/js/ui/dom.js` (element builders, number spans,
  view-change listener) and `site/js/ui/formulas.js` (shared MathML update formulas), which
  neither plan.md → Project Structure nor tasks.md's list of added files names: record them in
  plan.md (and in Complexity Tracking if they count as an extra abstraction) or fold them into
  their callers, per Constitution V, plan: Project Structure (unrequested)

## Phase 10: Convergence

- [X] T110 [US2] Add `tests/e2e/math-delimiters.spec.js` (runs in the chromium and webkit
  projects). For every `<math>` in the advanced view and in the formulas built by
  `site/js/ui/worked-example.js` and `site/js/ui/formulas.js`, pair each opening `(`/`[`/`{` `<mo>`
  with its closing one. Assert that both have the same rendered height (within 1 px) and that a
  pair around a single-line argument is no taller than the line height. Run it before T111–T113;
  it must fail on the current markup (e.g. `σ′(z)` next to the fraction in `#sigmoid`, and
  `(1 + e^−z)²`), per FR-011, SC-009, Constitution IV (missing)
- [X] T111 [US2] Fix the 18 places in `site/index.html` that put a superscript or subscript on the
  closing delimiter alone (`<msup><mo>)</mo>…`, `<msup><mo>]</mo>…`, `<msub><mo>)</mo>…`; lines
  around 176, 417, 545, 1361, 1680, 1804, 1822, 1830, 1894, 2111, 2138, 2258, 2894, 2987, 3020,
  3266, 3488, 4045). Wrap the whole bracketed group in `<mrow>` and put the script on that group:
  `<msup><mrow><mo>(</mo>…<mo>)</mo></mrow><mn>2</mn></msup>`. Then both brackets are one matched
  pair and are drawn at the same size in Safari, Brave and Chrome, per FR-011, SC-009,
  plan: research R10 (contradicts)
- [X] T112 [US2] Stop delimiters in `site/index.html` from growing to the height of tall
  neighbors (fractions, `∑` with limits, matrices) in the same row. Wrap each bracketed argument
  in its own `<mrow>` (e.g. `<msup><mi>σ</mi><mo>′</mo></msup><mrow><mo>(</mo><mi>z</mi><mo>)</mo></mrow>`),
  so that MathML Core stretches the brackets only to their own contents. Do this for every
  `<mo>(</mo>`/`<mo>[</mo>` that sits in a row with an `<mfrac>`, `<munderover>`, `<mtable>` or a
  scripted element. Use `stretchy="false"` only where wrapping is not possible, per FR-011,
  SC-009, plan: research R10 (partial)
- [X] T113 [US2] Apply the same grouping to the formula builders. In
  `site/js/ui/worked-example.js` (parens at lines ~252, 291, 327, 419, 468, 476, 493, 500, 616,
  622) and `site/js/ui/formulas.js`, put every `F.mo("(") … F.mo(")")` pair in its own
  `F.mrow(...)` instead of spreading it into the surrounding row or `aligned` cell. Add a
  `fenced(open, content, close)` builder (or equivalent) to `site/js/util/mathml.js` that returns
  `mrow(mo(open), …content, mo(close))`, use it in `num()` and `matrix()`, and cover it in
  `tests/unit/mathml.test.js`. Afterwards T110 must pass in chromium and webkit, per FR-011,
  US2 scenario 3, plan: research R10 (partial)

## Phase 11: Convergence

- [X] T114 CRITICAL: Make `npm run test:e2e` pass on macOS. `tests/e2e/a11y.spec.js` "the whole
  tutorial can be read with the keyboard only" fails in the webkit project with "Could not reach
  [data-testid='start-button'] with the Tab key". WebKit on macOS moves Tab focus only to form
  controls, so the links `start-button`, `chapter-next` and `chapter-prev` (`<a>` elements in
  `site/index.html`) are never reached. CI runs on Linux and does not see this. In `tabTo`, press
  the key a Safari keyboard user presses to reach links (Alt+Tab, i.e. Option+Tab, in WebKit on
  macOS) and keep plain Tab elsewhere. Explain the reason in a comment. Do not skip WebKit: the
  test must still prove that every control can be reached with the keyboard. Done when the test
  passes in chromium, firefox and webkit on macOS and Linux, per Constitution II, Constitution IV,
  SC-008, SC-009 (contradicts)
- [X] T115 Make `keepBracketsAtTextSize` in `site/js/util/mathml.js` private to the module: only
  `fenced()` uses it and nothing imports it. Keep its documentation comment, and check that
  research R10 "Brackets" still describes where the rule lives, per Constitution V (unrequested)

## Phase 12: Convergence

- [X] T116 CRITICAL: Make `tests/e2e/math-delimiters.spec.js` pass in Firefox on Linux, where CI
  runs. In the Playwright Linux image `mcr.microsoft.com/playwright:v1.66.0-noble` (Ubuntu, no
  math font installed, like the CI runner), the test fails in Firefox on 12 of 14 pages: every bad
  pair encloses a single number or letter, such as the layer marks `(1)` and `(2)`, `(z)` or `(m)`,
  and is drawn at 15.1 px instead of 14.0 px. Without a font that has an OpenType MATH table,
  Firefox stretches even those brackets, so the exception "a single number or letter never makes a
  bracket stretch" in research R10 "Brackets" does not hold. Remove that exception so that the
  rule no longer depends on the installed fonts: every bracket pair whose content is not tall gets
  `stretchy="false"`.
  - Change `keepBracketsAtTextSize` in `site/js/util/mathml.js` and its comment.
  - Add the attribute to the single-token pairs in `site/index.html`, including the layer marks
    and those in `<template>` contents.
  - Update the expectations in `tests/unit/mathml.test.js` (the layer mark and `num(-0.5)`).
  - Rewrite R10 "Brackets", including its second alternative, which said that the attribute on
    every bracket gives the same result.

  Do not install a math font only in CI, because a contributor on Linux would still see the
  failure. Do not loosen the test's tolerance. Done when the full suite passes on macOS and in that
  Linux image in chromium, firefox and webkit, per Constitution II, Constitution IV, workflow
  gates, SC-009, research R10 (contradicts)
