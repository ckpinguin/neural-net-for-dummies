# Research: Interactive Neural Network Tutorial

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-11-23

This document records each technical decision behind the plan. Every decision was checked
against the constitution: minimal dependencies (I), standard tooling (II), clarity (III),
test-verified correctness (IV) and simplicity (V).

---

## R1. Language and delivery format

- **Decision**: Plain JavaScript (ES2022 modules), HTML and CSS, served as static files. The
  site has no framework and no build or bundling step. Types are documented in JSDoc comments.
- **Rationale**: Browsers run this code natively, so there is nothing to compile and no
  runtime dependency. Learners can open the code in the browser's developer tools and read
  exactly what runs (Principle III). It is the most widely known web stack (Principle II).
- **Alternatives considered**:
  - TypeScript: needs a compiler and a build step, so it adds a tool and a dependency.
  - React, Vue or Svelte: these are runtime or build dependencies that hide the mechanics and
    are unnecessary for a single tutorial page.
  - WebAssembly: adds a toolchain and makes the code less readable for beginners.

## R2. Neural network implementation

- **Decision**: A hand-written network in plain JavaScript, using `Float64Array` for weights,
  activations and gradients. No machine-learning library.
- **Rationale**: The tutorial's purpose is to show the mechanics, and an ML library would hide
  exactly what we teach (Principle III). The network is small enough for plain loops:
  784×32 + 32×10 ≈ 25k weights. One epoch over 10k images is about 0.75 GFLOP, roughly one
  second in a modern JavaScript engine. Float64 makes gradient checks precise. The same module
  runs unchanged in the browser, in the training worker and in Node (for tests and for the
  pre-training script).
- **Alternatives considered**:
  - TensorFlow.js: large dependency, hides backpropagation, and its GPU path is
    non-deterministic.
  - Float32: faster but makes finite-difference gradient checks noisy. Speed is not a
    bottleneck here.

## R3. Network architecture and learning algorithm

- **Decision**:
  - **Architecture**: 784 inputs → H hidden neurons → 10 outputs. H defaults to 32, and the
    allowed values are 8, 16, 32, 64 and 128.
  - **Hidden activation**: logistic sigmoid.
  - **Output and loss**: softmax output with cross-entropy loss.
  - **Optimizer**: plain mini-batch stochastic gradient descent, with no momentum and no weight
    decay.
  - **Initialization**: Xavier/Glorot uniform weights, zero biases, using a seeded random number
    generator.
- **Lab defaults and ranges**:

  | Setting | Default | Range |
  |---|---|---|
  | Learning rate | 0.5 | 0.001–10, logarithmic slider |
  | Batch size | 32 | 1–256, powers of two |
  | Epochs | 3 | 1–20 |
  | Seed | 42 | any 32-bit unsigned integer |

- **Rationale**:
  - Sigmoid maps to the range 0–1, which beginners can read like "brightness" or
    "how strongly this neuron fires". It is the classic textbook choice.
  - Softmax gives real probabilities, which the spec needs for "confidence" (FR-026). Combined
    with cross-entropy, the output gradient simplifies to `p − y` (prediction minus target).
    That is the clearest backpropagation story available.
  - Plain SGD is the update rule the tutorial explains. Anything more would need its own chapter.
  - With these defaults, a 784-32-10 network on 10k examples typically reaches 92–94% test
    accuracy after 3 epochs, which meets SC-004's 90% target.
- **Alternatives considered**:
  - ReLU hidden units: faster training but unbounded and less intuitive. The advanced view will
    mention ReLU as an alternative.
  - Mean squared error loss: works, but its gradient is messier and it learns more slowly with
    sigmoid. Also mentioned in the advanced view.
  - Momentum or Adam: these change the update rule and are out of scope (noted in "Where to go
    next").

## R4. Miniature network (inspector, worked example)

- **Decision**:
  - **Input**: each digit is average-pooled to a 4×4 grid (7×7 pixel blocks), giving 16 inputs.
  - **Hidden layer**: 3 sigmoid neurons.
  - **Output**: softmax over 3 classes, the digits {0, 1, 7}.
  - **Size**: 16×3 + 3×3 = 57 weights plus 6 biases, 63 parameters in total.
  - **Code**: it uses the same network module and learning rules as the full-size network.
- **Rationale**: FR-016 requires every value to be visible and labeled at once. About 60
  parameters fit in a labeled diagram plus two small weight tables. The digits 0 (a ring),
  1 (a vertical bar) and 7 (a top bar plus diagonal) still look different at 4×4.
- **Validation**: A unit test trains the miniature network on the bundled subset of these three
  digits. It must reach at least 85% accuracy on the matching test digits.
- **Fallback** if that target is not met: a 7×7 input (4×4 pixel blocks) with 3 hidden neurons.
  That gives 156 parameters, shown in scrollable tables.
- **Alternatives considered**:
  - All 10 classes in the miniature network: 91 parameters and very poor accuracy with 3 hidden
    neurons, which would confuse beginners.
  - 2 classes: softmax becomes a degenerate case.

## R5. Dataset and bundling

- **Decision**:
  - **Source**: the MNIST handwritten digits (LeCun, Cortes & Burges), licensed CC BY-SA 3.0.
  - **Bundled subset**: 10,000 training images from the official training set and 2,000 test
    images from the official test set. Both are class-balanced, with 1,000 and 200 images per
    digit.
  - **Selection**: deterministic, using seed 42.
  - **Storage**: gzip-compressed raw unsigned bytes (784 bytes per image, plus a separate label
    file) and a JSON manifest.
  - **Decompression**: `DecompressionStream('gzip')` in the browser and `node:zlib` in tests.
- **Expected size**: about 9.4 MB raw, about 1.7–2 MB compressed.
- **Rationale**:
  - Compression is built into both the browser and Node, so no dependency is needed and it does
    not depend on the web server compressing files.
  - Raw bytes are the simplest possible format: pixel `i` of image `n` is byte `n·784 + i`.
  - The size is small enough to commit, as the constitution's data rule requires.
  - Taking the test images from the official test set keeps them disjoint from the full
    training set used for the ready-trained network (R6).
- **Data preparation**: a maintainer script (`scripts/prepare-data.mjs`) is run once. It reads
  the four original MNIST IDX gzip files from a local folder and writes the outputs to
  `site/data/`. The outputs are committed, so tests never download anything.
- **Alternatives considered**:
  - A PNG sprite sheet: needs a PNG decoder in Node, which would be a dependency or about 100
    lines of our own code.
  - JSON: about 4× larger.
  - The full 60k images: about 10 MB compressed, which hurts SC-007's 3-second target. They are
    not needed to reach SC-004.

## R6. Ready-trained network

- **Decision**:
  - **Training**: done offline by `scripts/train-pretrained.mjs`, which uses the same network
    module.
  - **Architecture**: 784-32-10 (the same as the lab default, so learners can compare the
    two directly).
  - **Data**: the full 60k official training set, augmented with random shifts of up to
    ±2 pixels.
  - **Schedule**: 15 epochs, learning rate 0.5, batch size 32, seed 42.
  - **Storage**: weights as little-endian Float32 values, gzip-compressed (about 100 KB), with
    shapes recorded in the manifest.
- **Rationale**:
  - SC-004 requires at least 95% on the bundled test set; this setup was expected to reach about
    97%. Measured with these exact settings (task T103): 95.40%, recorded in
    `manifest.pretrained.testAccuracy`. Training is seeded, so the result is the same on every
    run, but the margin is small; across epochs 5–15 the accuracy varied between 94.95% and
    95.85%.
  - Shift augmentation makes the network more robust to off-centre hand drawings (SC-006).
  - Float32 is accurate enough for inference and halves the file size.
- **Verification**: A unit test loads the committed weights and checks at least 95% accuracy on
  the bundled test set. A second test checks that the manifest's recorded accuracy matches.
- **Alternatives considered**:
  - Training on the bundled 10k subset only: about 93–95%, too close to the target.
  - A larger hidden layer: better accuracy, but the learner could no longer compare it directly
    with the lab default.

## R7. Converting a drawing to network input

- **Decision**: Convert the drawing the same way the original MNIST images were prepared:
  1. Draw on a 280×280 canvas with a thick round brush.
  2. Crop to the bounding box of the ink.
  3. Scale it to fit a 20×20 box, keeping the aspect ratio, with smoothing.
  4. Place it on a 28×28 grid so that its centre of mass lands at the centre.
  5. Turn the pixels into brightness values from 0 (background) to 1 (ink).

  Every step is a pure function that can run without a browser. The tutorial shows each
  intermediate image (FR-025).
- **Rationale**: Without this normalization, a network trained on MNIST fails badly on hand
  drawings, which would break SC-006. Showing the steps also explains *why* the input format
  matters.
- **Alternatives considered**: Plain downscaling. It is well known to perform poorly on drawings
  that are off-centre or a different size.

## R8. Training without freezing the page

- **Decision**:
  - The training lab runs in a module Web Worker, so training happens outside the page's main
    thread.
  - The worker sends progress snapshots to the page: loss, accuracy, hidden-neuron weight images
    and sample predictions. It sends at most about 10 snapshots per second, and always one after
    a "step" command.
  - A "speed" control (slow, normal, fast) adds a delay between batches so learners can watch
    the weights evolve. At full speed one epoch takes about one second.
  - The inspector and the drawing tool compute single examples directly in the page, which is
    cheap.
- **Rationale**: This satisfies FR-023 (the page stays responsive) and the edge case for slow
  devices. Module workers are supported in all target browsers.
- **Alternatives considered**:
  - Running training in short chunks on the main thread: simpler, but it still causes visible
    stutter and makes the code harder to read.
  - `SharedArrayBuffer`: needs special security headers from the server and is not needed here.

## R9. Reproducibility and the random number generator

- **Decision**:
  - A seeded 32-bit random number generator (mulberry32, about 10 lines of our own code) is used
    for initialization, shuffling, dataset selection and augmentation.
  - Shuffling uses Fisher–Yates with that generator.
  - `Math.random` is never used in training code.
- **Rationale**: This meets FR-022 and the constitution's reproducibility rule. Results are
  bit-identical within a JavaScript engine. Across engines, `Math.exp` may differ in the last
  bit, which the constitution allows ("same platform").
- **Alternatives considered**:
  - The `seedrandom` package: a dependency for a 10-line function.
  - `crypto.getRandomValues`: cannot be seeded.

## R10. Math notation (advanced view)

- **Decision**:
  - Formulas are written in native MathML (MathML Core), directly in the HTML.
  - Formulas that include live numbers (substituted values) are built by a small helper module,
    `site/js/util/mathml.js`, which creates MathML elements from simple nested function calls.
- **Rationale**: MathML Core is supported natively in Chrome/Edge 109+, Firefox and Safari, so
  no dependency is needed. It is accessible to screen readers and scales with the font size.
- **Alternatives considered**:
  - KaTeX or MathJax: well-known and good libraries, but they are not needed now that browsers
    render MathML themselves (Principle I).
  - Formulas as images: inaccessible and not dynamic.

### Brackets

- **Decision**:
  - Every bracket pair (`( )`, `[ ]`, `{ }`, `⌈ ⌉`, `| |`, `‖ ‖`) and its content form one `<mrow>`.
    A script belongs on that whole group, never on the closing bracket alone:
    `<msup><mrow><mo>(</mo>…<mo>)</mo></mrow><mn>2</mn></msup>`. In code, `fenced(open, close,
    …content)` in `mathml.js` builds the group.
  - Brackets stretch only around tall content: a fraction, a table or matrix, a root, under or
    over scripts, or a large operator such as `∑`. Every other pair gets `stretchy="false"`, so
    it is drawn at text size, as in printed mathematics. That includes a pair around a single
    number or letter, such as the layer mark (1), so the drawing does not depend on which fonts
    are installed. `keepBracketsAtTextSize` in `mathml.js` implements the rule.
  - `tests/e2e/math-delimiters.spec.js` checks the result in all three engines: both brackets of
    a pair are drawn at the same height, and a pair around content that is not tall is drawn at
    the normal text height.
- **Rationale**: A browser stretches a bracket to the height of everything else in its row. A
  flat row such as `σ′ ( z ) = fraction` therefore draws `(z)` as tall as the fraction. A script
  on the closing bracket alone makes that bracket part of the script element, so the two brackets
  are sized separately (Chrome draws the closing one smaller, Safari draws both too tall).
  Brackets also grow to cover superscripts, subscripts, inner brackets and even tall letters
  (`[k = j]`), which looks oversized. Without a font that has an OpenType MATH table, as on a
  Linux machine with no math font installed, Firefox stretches brackets even around a single
  letter or number, such as `(z)` or `(1)`.
- **Alternatives considered**:
  - Grouping only, without `stretchy="false"`: the brackets then match, but brackets around
    `a⁽¹⁾` or `(1 − σ(z))` are still drawn about one size step too large.
  - Leaving the attribute out around a single number or letter, which needs it only in some
    browsers: Firefox without a math font then draws those brackets one size step too large, and
    the test fails there, which includes the Linux CI runner.
  - Installing a math font on the CI runner only: CI would pass, but a contributor on Linux
    would still see the failure, and so would a reader without a math font.
  - `stretchy="false"` on every bracket, tall content included: brackets around a fraction or a
    matrix would then be too short to enclose it.

## R11. Visuals

- **Decision**:
  - SVG for the network diagrams and the line charts (loss and accuracy).
  - `<canvas>` for pixel images (digit images, weight and gradient heatmaps) and for the drawing
    area.
  - Every visual has a text alternative: SVG `<title>` and `<desc>`, a data table that can be
    expanded, or a live text summary announced to screen readers.
- **Rationale**: Both are built into the browser. SVG gives crisp, accessible structure.
  Canvas is the natural fit for pixel grids. Both are needed for FR-031.
- **Alternatives considered**: Chart or diagram libraries such as Chart.js or D3. They are
  dependencies, and our charts are just two simple line plots.

## R12. Page architecture, navigation and the view switch

- **Decision**:
  - **One page**: a single `site/index.html` contains all 13 chapters as `<section>` elements,
    plus the glossary.
  - **Navigation**: hash-based routes such as `#/forward-pass`. With JavaScript, one chapter is
    shown at a time. Without JavaScript, all chapters are shown one after another.
  - **View switch**: the view is stored as `data-view="beginner|advanced"` on `<html>`. Content
    blocks are marked as shown in both views, beginner-only or advanced-only, and CSS hides the
    inactive ones, so switching views is instantaneous.
  - **Keeping the reading position**: before switching, the code records the topmost shared
    anchor that is visible on screen and its offset. After switching, it scrolls that anchor
    back to the same offset.
  - **Remembered settings**: the view and the last chapter are stored in `localStorage`. Every
    read and write is wrapped so that failures are harmless.
- **Rationale**:
  - A single page keeps the training session and the user-trained network alive across chapters,
    which the spec needs for the "leave and return" edge case and for FR-027.
  - Hash routes work on any static host and give stable links to each chapter (FR-002).
  - Switching through CSS meets SC-003's under-1-second target and FR-008 (the position is kept
    and nothing resets).
- **Alternatives considered**:
  - One HTML file per chapter: training state would be lost on every chapter change.
  - Loading chapters as fragments: content would be unreadable without JavaScript, and loading
    becomes more complex.
  - A client-side router library: unnecessary.

## R13. Glossary

- **Decision**: Terms in the text are buttons styled as inline links
  (`<button type="button" class="term" popovertarget="g-weight">`). They open the definition in
  a popover (the HTML `popover` attribute), with no page navigation. Without popover support, a
  few lines in `glossary.js` make the button go to the glossary section instead.
- **Why not links**: browsers only honour `popovertarget` on buttons. A link to `#g-weight` would
  also change the URL hash, which the router (R12) would treat as an unknown route.
- **Rationale**: This meets FR-005 (the reading position is kept). The Popover API works in all
  target browsers and needs no JavaScript to show the definition.
- **Alternatives considered**: Custom tooltip code, which means more code and is harder to make
  accessible.

## R14. Number display

- **Decision**:
  - One shared formatting function (`site/js/util/format.js`) formats every number shown.
  - The beginner view shows 3 significant digits and the advanced view shows 6.
  - Every inspector and worked-example panel states the precision shown ("values rounded to
    3 significant digits").
  - Very small magnitudes are shown in scientific notation in the advanced view.
- **Rationale**: Gradients of the full-size network are often around 10⁻⁴. Fixed decimal places
  would round them to 0. Using significant digits keeps every value meaningful and makes SC-005
  ("within the stated display precision") testable.

## R15. Detecting training that has gone wrong

- **Decision**: A training session is marked **diverged** and stops if any of these happens:
  - the loss of a batch is `NaN` or infinite;
  - the mean loss of the most recent 32 digits exceeds 3 × ln(10) (about 6.9, three times the
    loss of random guessing). That is the last ⌈32 / batch size⌉ batches: the last batch alone
    at the default batch size of 32, the last 32 batches with one digit per batch;
  - the moving average of the loss over the last 20 batches rises for 50 consecutive batches.

  The rule is a pure function (`detectDivergence(lossHistory, learningRate, batchSize)`) and is
  unit-tested. When it triggers, the explanation names the learning rate as the likely cause if
  the rate is 2 or higher, and suggests a reset.
- **Rationale**: This meets FR-021 and keeps broken values out of the charts. A mean loss above
  3 × ln(10) over 32 digits means the network is confidently wrong about almost all of them,
  which normal noisy training never produces. Averaging over 32 digits, not a fixed number of
  batches, makes the check mean the same at every batch size: one badly misread digit cannot
  trigger it when there is one digit per batch.
- **Change after implementation (task T104)**: The first version compared the 20-batch moving
  average with 3 × ln(10). On the real MNIST data, the largest learning rate (10) with the
  default settings never triggered it: single batches reached a loss of 12, but the 20-batch
  average peaked at about 3.2 and training then settled at about 80% accuracy, so US4 scenario 3
  failed. The moving average could not separate that run from normal ones: η = 0.5 with one digit
  per batch and 128 hidden neurons peaks at 3.8, and η = 0.001 at 2.7. Measured on the bundled
  data (first epoch, seed 42, every batch size and H ∈ {8, 32, 128}), the 32-digit mean:
  - triggers within 3 batches at η = 10 with the default settings, for all 12 seeds tried;
  - never triggers at η ≤ 1 (highest value 6.6) and stays at or below 4.5 at the default η = 0.5;
  - also triggers at η = 2 with 128 hidden neurons, where whole batches are confidently wrong
    (losses of 7–9); this counts as unstable training;
  - does not trigger at η = 10 with few hidden neurons and large batches (for example H = 8 with
    32 digits per batch, or H = 32 with 128 or more): there the loss stays near the level of
    random guessing instead of jumping, and the network learns slowly rather than diverging.

## R16. Testing strategy

- **Decision**:
  - **Unit tests**: Node's built-in test runner (`node --test`) and `node:assert`. They cover:
    - the network module;
    - gradient checks (central finite differences, ε = 1e-5, relative error < 1e-6);
    - reproducibility (the same seed gives bit-identical weights);
    - the softmax and cross-entropy equations;
    - data decoding;
    - drawing preprocessing;
    - divergence detection;
    - number formatting;
    - the session and inspector state machines;
    - the accuracy of the ready-trained and miniature networks.
  - **End-to-end tests**: Playwright Test, in Chromium, Firefox and WebKit, as a small smoke
    suite. It covers:
    - chapter navigation and links to chapters;
    - switching views while keeping the reading position;
    - the glossary popover;
    - keyboard-only navigation;
    - stepping through the inspector;
    - lab start, pause and step;
    - drawing a digit and getting a prediction;
    - reduced motion.
  - **Manual checks**: accessibility contrast and screen reader checks, using the Lighthouse
    tool built into Chrome DevTools, per [quickstart.md](quickstart.md).
- **Rationale**:
  - Principle IV requires automated tests for every behavior change.
  - All logic lives in pure modules that do not touch the page, so it can be tested in Node with
    no dependencies.
  - The parts that only exist in a real browser (switching views while keeping the position,
    pointer drawing, workers, popovers) need a real-browser tool. Playwright is the most widely
    adopted option that runs all three browser engines, which also covers SC-009.
- **Alternatives considered**:
  - Jest or Vitest: dependencies that duplicate Node's built-in runner.
  - jsdom: has no canvas, worker or layout support, so it cannot test the behaviors that matter.
  - Manual-only UI testing: violates Principle IV.

## R17. Linting and formatting

- **Decision**: ESLint with a flat config and the recommended rules from `@eslint/js`, plus
  Prettier for formatting. Both run as npm scripts and in CI.
- **Rationale**: These are the most widely used JavaScript linter and formatter (Principle II),
  and the constitution's quality gates require both.
- **Alternatives considered**: Biome, a single tool that does both. It is less widely known than
  ESLint plus Prettier.

## R18. Development server, hosting and CI

- **Decision**:
  - **Development server**: `npm run serve` runs `scripts/serve.mjs`, a static file server of
    about 40 lines with no dependencies, built on `node:http`. A server is needed because ES
    modules and workers do not load from `file://` URLs.
  - **Hosting**: any static host, with `site/` as the folder that gets deployed. GitHub Pages is
    the documented example.
  - **CI**: GitHub Actions runs format check → lint → unit tests → end-to-end tests.
  - **Node.js**: the current LTS release (version 22 or newer required, set in the `engines`
    field of `package.json`).
- **Rationale**: Everything runs with only Node.js, npm and Git, as Principle II requires.
- **Alternatives considered**:
  - `npx serve` or `http-server`: an extra dependency for 40 lines of code.
  - `python -m http.server`: adds Python as a second required toolchain.

## R19. Licensing

- **Decision**: The code is under the MIT license (to be confirmed by the owner when the
  `LICENSE` file is added). The bundled MNIST subset and the ready-trained weights, which are
  derived from MNIST, are distributed under CC BY-SA 3.0. They have their own notice in
  `site/data/LICENSE-DATA.md` and visible credit on the page (FR-028).
- **Rationale**: MIT is the most common OSI license for small educational projects. The data
  files are separate works, so the ShareAlike term applies to them and not to the code, and the
  two licenses are compatible.

## R20. Browser support

- **Decision**: The current and previous major versions of Chrome, Edge, Firefox and Safari, on
  desktop and mobile (SC-009). The web features we rely on are:
  - ES modules and module workers;
  - MathML Core;
  - `DecompressionStream`;
  - Pointer Events;
  - the Popover API;
  - `localStorage`;
  - the CSS `prefers-reduced-motion` media query.

  Every one of them is supported by all four browsers in those versions.
- **Rationale**: Each of these replaces a dependency we would otherwise need.

## R21. Accessibility approach

- **Decision**:
  - **Markup**: semantic HTML landmarks and headings.
  - **Keyboard**: every tool can be operated with standard controls. Sliders and buttons use
    native elements, and the inspector can be stepped with the arrow keys.
  - **Focus**: a visible focus indicator.
  - **Screen readers**: changes in the inspector and lab are announced through ARIA live
    regions.
  - **Color**: color-coded positive and negative weights also differ by sign or pattern, so
    color is never the only cue.
  - **Contrast**: colors meet WCAG 2.1 AA in both light and dark color schemes.
  - **Motion**: animations are turned off when `prefers-reduced-motion` is set (FR-031, FR-032,
    SC-008).
- **Rationale**: Native elements are accessible by default, so no accessibility library is
  needed.

## R22. Working offline after loading

- **Decision**:
  - `main.js` imports every tool module statically, so all code loads with the page. There are
    no dynamic `import()` calls.
  - After the first paint, the page fetches the dataset and the pretrained network and creates
    the training worker. From then on, each tool runs without the network.
  - A status element `[data-testid="offline-ready"]` shows "Loading…" and changes to
    "Ready — works offline" when all of these have finished.
- **Rationale**: SC-007 and FR-029 require every feature to work offline once the page has
  loaded. Fetching when a tool is first opened would fail if the connection had dropped by then.
  The status element makes "loaded" visible to readers and testable.
- **Alternatives considered**:
  - A service worker cache: it would also survive reloads while offline, but it adds a caching
    layer with its own update and invalidation logic, which the spec does not need.
  - Fetching data only when a tool opens: less work at startup, but it breaks SC-007.
