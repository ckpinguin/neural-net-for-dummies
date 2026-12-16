# Implementation Plan: Interactive Neural Network Tutorial (Handwritten Digits)

**Branch**: none (work on `master`; feature id `001-neural-net-tutorial`) | **Date**: 2026-11-23 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-neural-net-tutorial/spec.md`

## Summary

The product is an interactive tutorial on a single static web page. It explains how a neural
network learns to recognise handwritten digits (MNIST). The reader can switch between a beginner
view and an advanced view at any time. There are four tools:

- a **worked example** of one complete learning step;
- a **learning-step inspector**, with a miniature network where every weight is visible and a
  full-size network shown as images;
- a **training lab** that trains in the background so the page stays responsive;
- a **draw-your-digit** tool, backed by a ready-trained network.

Everything runs in the browser using plain JavaScript, HTML, CSS, native MathML, SVG and canvas.
The site has **no runtime dependencies** and no build step. The neural network (sigmoid hidden
layer, softmax output, cross-entropy loss, mini-batch SGD) is written by hand in one module.
That module never touches the page, so the same code runs in the page, in the training worker
and in Node. In Node, the unit tests use it, including numerical gradient checks, and so does the
script that produces the ready-trained network. All details are in [research.md](research.md).

## Technical Context

**Language/Version**: JavaScript (ES2022 modules), HTML5, CSS3, run natively by the browser.
Node.js LTS (version 22 or newer) is used only for tooling, tests and data scripts.

**Primary Dependencies**:

- **Runtime**: none.
- **Development only**:
  - `eslint` and `@eslint/js` (linting);
  - `prettier` (formatting);
  - `@playwright/test` (end-to-end tests in real browsers).

**Storage**:

- Static bundled files in `site/data/`: a gzip MNIST subset and the ready-trained weights (see
  [contracts/data-formats.md](contracts/data-formats.md)).
- The browser's `localStorage` holds only the view preference and the last chapter.

**Testing**:

- Unit tests with Node's built-in runner (`node --test`) and `node:assert`.
- End-to-end tests with Playwright Test in Chromium, Firefox and WebKit.
- Manual checks of accessibility and timing, using Lighthouse in Chrome DevTools (see
  [quickstart.md](quickstart.md)).

**Target Platform**: The current and previous major versions of Chrome, Edge, Firefox and Safari,
on desktop and mobile. Required browser features: module workers, MathML Core,
`DecompressionStream`, the Popover API and Pointer Events.

**Project Type**: A static, single-page web application. Its educational content is written by
hand in HTML.

**Performance Goals**:

| What | Target |
| --- | --- |
| Start page readable | under 3 s on broadband (SC-007) |
| View switch | under 1 s; in practice instantaneous, because it is done in CSS (SC-003) |
| Prediction for a drawing | under 1 s; about 1 ms to compute (SC-006) |
| One lab epoch (10k images, H = 32) | about 1 s at full speed |
| Default lab training reaches ≥ 90% | under 5 min on a mid-range laptop (SC-004) |
| Lab charts and weight images | update at up to ~10 per second |

**Constraints**:

- Works offline once the page shows it has finished loading (FR-029, research R22).
- No accounts, tracking or uploads (FR-030).
- Total download of about 3 MB or less (data about 2 MB plus code and content).
- WCAG 2.1 AA (SC-008).
- Respects the reduced-motion preference (FR-032).
- Usable from 360 px wide (FR-033).
- Deterministic for a given seed on the same browser engine (FR-022).

**Scale/Scope**:

- 13 chapters, each with a beginner and an advanced version.
- About 40 glossary terms and 4 interactive tools.
- 1 page.
- A single reader at a time, with no backend.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| # | Rule (constitution v1.0.0) | How this plan complies | Pre-research | Post-design |
| --- | --- | --- | --- | --- |
| I | **Minimal Dependencies**: standard library first; only justified, widely adopted, pinned dependencies; development and runtime kept separate | No runtime dependencies. 4 development-only packages, all widely adopted, MIT or Apache-2.0 licensed, from npm and pinned in `package-lock.json`. Each one is justified (R16, R17 and Complexity Tracking). MathML, SVG, canvas, `DecompressionStream`, Popover and workers replace KaTeX, Chart.js, an unzip library, a tooltip library and TF.js. | PASS | PASS |
| II | **Standard tooling**: default or most widely used tools; setup needs only the toolchain, its package manager and Git; works on all three operating systems; runs without interaction | Uses Node, npm, ESLint, Prettier, the Node test runner and Playwright. The development server is a ~40-line `node:http` script. Every npm script runs identically on Windows, macOS and Linux and without interaction, which CI relies on. | PASS | PASS |
| III | **Clarity over cleverness**: readable names; the neural network mechanics are explicit; documentation comments state array shapes; performance tricks only when measured | The network is written by hand with explicit loops. JSDoc comments with shapes and formulas are required by [contracts/nn-core.md](contracts/nn-core.md). There are no optimizations such as SIMD, WebGL or SharedArrayBuffer, because none is needed (R2). | PASS | PASS |
| IV | **Test-verified correctness**: tests with every change; gradient checks; seeded randomness; tolerances; the full suite must pass before merge | Gradient checks with central differences (ε = 1e-5, relative error < 1e-6), an exact-update test, a reproducibility test and tolerance-based float assertions. Every guarantee in the contracts maps to a named test (see [quickstart.md](quickstart.md)). CI blocks merges on any failure. | PASS | PASS |
| V | **Simplicity and incremental delivery**: YAGNI; small, independently testable increments; complexity recorded | One page, no framework, no router library, a fixed architecture (one hidden layer). The user stories P1 to P3 are separate increments. The two additions beyond the minimum are recorded below. | PASS | PASS |
| C | **Constraints**: mainstream cross-platform language; seeds; small bundled data; zero configuration; no secrets; dependency audit; OSI license | JavaScript and Node LTS. Seeded mulberry32 (R9). About 2 MB of committed data with no downloads during tests (R5). `npm audit` runs in CI. Code under MIT (confirmed when `LICENSE` is added) and data under CC BY-SA 3.0 with credit (R19). | PASS | PASS |
| W | **Workflow gates**: format check, lint and tests in CI; README kept current; Conventional Commits | GitHub Actions runs `format:check`, `lint`, `test`, `test:e2e` and `npm audit`. The README holds the setup, run and test instructions from the quickstart. | PASS | PASS |

**Result**: All gates pass with no unjustified violations. This was re-checked after the Phase 1
design (data model and contracts), and nothing changed.

## Project Structure

### Documentation (this feature)

```text
specs/001-neural-net-tutorial/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/           # Phase 1 output (/speckit-plan command)
│   ├── nn-core.md
│   ├── worker-messages.md
│   ├── data-formats.md
│   └── ui-contract.md
├── checklists/
│   └── requirements.md  # /speckit-specify output
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
site/                          # the folder that gets deployed; served exactly as stored
├── index.html                 # page shell, 13 chapter sections, glossary, dataset credit
├── styles/
│   ├── base.css               # layout, typography, colors (light and dark), focus, reduced motion
│   ├── views.css              # .v-shared / .v-beginner / .v-advanced visibility
│   └── tools.css              # inspector, lab, draw, diagrams
├── js/
│   ├── main.js                # starts the page: router, view switch, glossary, tools started when needed
│   ├── nn/                    # never touches the page; also runs in the worker and in Node
│   │   ├── random.js
│   │   ├── activations.js
│   │   ├── loss.js
│   │   ├── network.js
│   │   ├── gradient-check.js
│   │   └── training.js        # session logic and divergence rule
│   ├── data/
│   │   ├── decode.js          # turns raw bytes into a Dataset or Network (also used in Node)
│   │   ├── load.js            # fetch + DecompressionStream (browser only)
│   │   └── preprocess.js      # drawing → 28×28, 4×4 pooling for the miniature network
│   ├── training/
│   │   └── worker.js          # module worker implementing contracts/worker-messages.md
│   ├── ui/
│   │   ├── router.js
│   │   ├── view-toggle.js     # switches views and keeps the reading position
│   │   ├── glossary.js
│   │   ├── worked-example.js
│   │   ├── inspector.js       # uses inspector-state.js
│   │   ├── inspector-state.js # pure phase state machine
│   │   ├── lab.js
│   │   ├── draw.js
│   │   ├── network-diagram.js # SVG
│   │   ├── charts.js          # SVG line charts with a table alternative
│   │   ├── pixel-image.js     # canvas heatmaps for digits, weights and gradients
│   │   ├── dom.js             # shared helpers: element builders, numbers that follow the view, loading status
│   │   └── formulas.js        # MathML update formulas shared by the worked example and the inspector
│   └── util/
│       ├── format.js          # rounding to significant digits for each view
│       ├── mathml.js          # builds MathML with substituted numbers
│       └── storage.js         # localStorage access that falls back safely
└── data/
    ├── manifest.json
    ├── train-images.u8.gz, train-labels.u8.gz
    ├── test-images.u8.gz, test-labels.u8.gz
    ├── pretrained-784-32-10.f32.gz
    └── LICENSE-DATA.md

scripts/
├── serve.mjs                  # static file server with no dependencies (node:http)
├── prepare-data.mjs           # MNIST IDX → balanced subset + manifest
└── train-pretrained.mjs       # trains 784-32-10 on 60k images with shift augmentation → weights

tests/
├── unit/                      # node --test
│   ├── network.test.js        # contract guarantees 1–7 from nn-core.md
│   ├── training.test.js       # sessions, reproducibility, divergence, SC-004 (90%)
│   ├── pretrained.test.js     # ≥ 95%, checksums, manifest
│   ├── data.test.js           # decoding, sizes, class balance
│   ├── preprocess.test.js
│   ├── inspector-state.test.js
│   ├── format.test.js
│   ├── storage.test.js
│   ├── worked-example.test.js
│   └── content.test.js        # parses index.html: chapters, views, glossary integrity
└── e2e/                       # Playwright
    ├── navigation.spec.js
    ├── view-toggle.spec.js
    ├── inspector.spec.js
    ├── lab.spec.js
    ├── draw.spec.js
    └── a11y.spec.js

package.json                   # scripts: serve, format, format:check, lint, test, test:e2e, data:prepare, data:pretrain
package-lock.json
eslint.config.js
.prettierrc.json
playwright.config.js           # webServer: npm run serve
.github/workflows/ci.yml
README.md
LICENSE
.gitignore                     # node_modules/, test-results/, playwright-report/, .claude/settings.local.json
```

**Structure Decision**: The repository is a single project with three parts:

- `site/` is the folder that gets deployed. It contains the page, the chapter content and all
  browser code.
- `scripts/` holds the Node maintainer and development scripts.
- `tests/` holds the unit and end-to-end tests.

Everything under `site/js/nn/`, `site/js/data/decode.js`, `site/js/data/preprocess.js`,
`site/js/ui/inspector-state.js` and `site/js/util/` is pure logic that never touches the page, so
the unit tests can run it directly in Node without a test double. The code under `site/js/ui/`
only connects that logic to the page, and the end-to-end tests cover it.

The chapter content lives in `index.html`. A single page keeps the training session alive across
chapters, and the text stays readable without JavaScript (research R12).

## Complexity Tracking

Principle V requires recording every addition beyond the minimum. None of these is a constitution
violation, but each is an extra dependency or mechanism, so they are listed here.

| Addition | Why needed | Simpler alternative rejected because |
| --- | --- | --- |
| Training in a Web Worker | FR-023 requires controls to stay responsive during training, and an epoch takes about 1 s | Chunking the work on the main thread still stutters and spreads training logic across timer callbacks, which makes it harder to read |
| `@playwright/test` (development only) | Principle IV requires automated tests for UI behaviors that only exist in a real browser: switching views while keeping the position, pointer drawing, workers, popovers. It also covers SC-009 across browsers | jsdom has no layout, canvas or worker support, and testing only by hand violates Principle IV |
| `eslint` + `@eslint/js` + `prettier` (development only) | The constitution's workflow gates require a linter and a formatter | Biome is a single tool, but it is less widely known (Principle II) |
| Miniature network (a second network configuration) | FR-016 requires every weight to be visible at once, which is impossible with ~25k weights | Showing only a few weights of the full network hides how the whole update works |
| Our own static server (`scripts/serve.mjs`) | ES modules and workers do not load over `file://` | `npx serve` adds a dependency for about 40 lines, and `python -m http.server` adds a second toolchain |
