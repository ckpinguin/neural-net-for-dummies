# Contract: User-Facing Page Interface

This contract describes what the tutorial offers to readers, to links from outside, and to the
end-to-end tests. The tests use only the selectors and routes listed here.

## Routes (URL hash)

| Route | Shows |
| --- | --- |
| `#/` or no hash | The start page: tutorial introduction, table of contents and a "Start" button. |
| `#/<chapter-id>` | That chapter. The ids and their order are in [data-model.md](../data-model.md#chapter). |
| `#/<chapter-id>/<section-anchor>` | That chapter, scrolled to the section. |
| `#/glossary` | The full glossary. |
| `#/<unknown>` | The start page, with a notice saying the page was not found. |

**Rules**:

- Routes stay the same between releases. Renaming a chapter id requires keeping the old id as an
  alias that redirects to the new one.
- The browser's back and forward buttons move through chapters visited during the visit.

## The view switch

- A control `[data-testid="view-toggle"]` (a two-option switch, `role="switch"`, with labels
  "Beginner" and "Advanced") is always visible in the page header.
- The keyboard shortcut is <kbd>Alt</kbd>+<kbd>V</kbd>. The control itself is also reachable
  with <kbd>Tab</kbd>.
- The current state is shown by `document.documentElement.dataset.view`, which is either
  `"beginner"` or `"advanced"`.
- **Content authoring**: every content block has a class:
  - `.v-shared`: shown in both views;
  - `.v-beginner`: shown only in the beginner view;
  - `.v-advanced`: shown only in the advanced view.

  Each chapter must contain at least one `.v-beginner` block and at least one `.v-advanced`
  block, or `.v-shared` blocks that work in both views. A unit test that parses `index.html`
  checks this.
- **Guarantees**:
  - Switching does not reload the page.
  - The topmost visible `.v-shared` heading stays within 50 px of its previous position on
    screen.
  - Tools keep their state while the view changes (FR-008).

## Tools (where they are embedded)

| Tool | Container | Chapter |
| --- | --- | --- |
| Worked example | `[data-tool="worked-example"]` | `weight-update` (introduced in `forward-pass`) |
| Learning-step inspector | `[data-tool="inspector"]` | `backpropagation` |
| Training lab | `[data-tool="lab"]` | `training-loop` |
| Draw your digit | `[data-tool="draw"]` | `try-it` |

The test hooks inside each tool are `data-testid` attributes:

- **Inspector**:
  - `inspector-next`, `inspector-prev`, `inspector-phase`;
  - `inspector-mode` (miniature or full-size);
  - `inspector-param-<layer>-<kind>-<row>-<col>`, a selectable parameter;
  - `inspector-detail`, the selected parameter's before value, gradient, η, after value and
    arithmetic.
- **Lab**:
  - `lab-start`, `lab-pause`, `lab-step`, `lab-reset`;
  - `lab-lr`, `lab-hidden`, `lab-batch`, `lab-epochs`, `lab-seed`, `lab-speed`;
  - `lab-state`, `lab-loss-chart`, `lab-accuracy-chart`, `lab-weights`, `lab-samples`;
  - `lab-divergence`.
- **Draw**:
  - `draw-canvas`, `draw-clear`;
  - `draw-stages`, the intermediate images;
  - `draw-probabilities`, with ten rows, one per digit;
  - `draw-network-select`;
  - `draw-label`, `draw-send-to-inspector`.

**Keyboard**: every tool can be operated with <kbd>Tab</kbd>, <kbd>Enter</kbd> and
<kbd>Space</kbd>. Native sliders also respond to the arrow keys. When the inspector has focus,
<kbd>←</kbd> and <kbd>→</kbd> step through the phases.

## Glossary terms

- A term in the text is written `<button type="button" class="term" popovertarget="g-<id>">`,
  styled to look like an inline link. It must be a button: browsers only honour `popovertarget`
  on buttons, and a `#g-<id>` link would change the hash, which the router reads as an unknown
  route.
- Its definition is an element with `id="g-<id>"` and the `popover` attribute.
- Opening a definition does not change the route or the scroll position (FR-005).
- If the browser does not support popovers, `glossary.js` makes the button go to `#/glossary`
  and focus the matching entry.

## Stored settings (`localStorage`)

| Key | Value | Fallback if it is missing or invalid, or if storage is unavailable |
| --- | --- | --- |
| `nnfd.view` | `"beginner"` or `"advanced"` | `"beginner"` |
| `nnfd.lastChapter` | a chapter id | none (the start page is shown) |
| `nnfd.theme` | `"light"` or `"dark"`, written only when the reader presses the color scheme button (spec 003) | none: follow the system setting |

No other data is stored. Drawings and training sessions are never stored or sent anywhere
(FR-030).

## Offline readiness

- A status element `[data-testid="offline-ready"]` in the footer shows "Loading…" until every
  module, the training worker, the dataset and the pretrained network have loaded. Then it shows
  "Ready — works offline".
- From that moment, no feature makes a network request (SC-007, FR-029, FR-030; research R22).

## Accessibility guarantees

- Each chapter has exactly one `<h2>`, with a heading structure that does not skip levels.
- Landmarks: `<header>`, `<nav aria-label="Chapters">`, `<main>` and `<footer>` (which holds the
  dataset credit).
- Every `<canvas>` and SVG visual has an accessible name and a text alternative that can be
  reached (FR-031).
- Changes in the inspector and lab are announced in `aria-live="polite"` regions.
- When `prefers-reduced-motion: reduce` is set, the page runs no transitions or animations
  (FR-032).
