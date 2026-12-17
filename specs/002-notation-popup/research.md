# Research: Notation at Hand and More Terms Explained

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-17

This feature builds on the tutorial of spec 001. Its decisions there still hold, in particular
[R13 "Glossary"](../001-neural-net-tutorial/research.md#r13-glossary) (terms are buttons that open
`popover` definitions) and R12 (hash routes, view switch in CSS).

## What the page has today

Measured on the current `site/index.html` (advanced view):

| Page | Formulas | Page | Formulas |
| --- | --- | --- | --- |
| start | 0 | backpropagation | 37 |
| problem | 26 (holds the notation table) | weight-update | 5 |
| images-as-numbers | 7 | training-loop | 10 |
| neuron | 15 | evaluation | 4 |
| layers | 32 | try-it | 2 |
| forward-pass | 9 | next-steps | 11 |
| loss | 14 | glossary | 119 |
| gradient-descent | 33 | | |

- Every formula is in a `.v-advanced` block; the beginner view shows none.
- The table "Notation used in the advanced view" is in the problem chapter only. It has 8 rows
  (N; H; K; M, B; η; x, t, y; W⁽¹⁾, b⁽¹⁾; W⁽²⁾, b⁽²⁾) and no glossary terms.
- The glossary has 46 terms. A term is marked at its first use in each chapter.
- The page header is sticky and holds the view switch.

## N1. Where the notation control goes

- **Decision**: One button labelled "Notation" in the sticky page header, next to the view
  switch. It is shown only in the advanced view, and only while the shown page contains a
  formula.
- **Rationale**: The header is always on screen, so the notation can be reached from any formula
  without scrolling (FR-006). A single control is easier to find and to test than one per formula
  group, and it adds no clutter to the text. Showing it by page content, not by a fixed list,
  keeps it right when a chapter gains or loses formulas.
- **Alternatives considered**:
  - A button next to each formula group: about 100 buttons, repetitive for screen readers, and
    groups would have to be defined by hand.
  - A link back to the table in the problem chapter: leaves the chapter, which FR-003 rules out.
  - A floating button in a page corner: can cover content on narrow screens (FR-033 of spec 001).

## N2. Which pages show it

- **Decision**: Every page whose `<section>` contains a `<math>` element, so 12 chapters and the
  glossary page. Not the start page; never in the beginner view.
- **Rationale**: The user asked for "every page that uses them in math formulas". The glossary
  page shows 119 formulas in the advanced view, so it qualifies; the spec's FR-001 names chapters
  only, and this reading includes the glossary page as well. The problem chapter shows the
  control too, because its formulas start before the table and continue after it.
- **Alternatives considered**: Chapters only (as FR-001 literally says): readers of the glossary
  meet the same symbols, so they would miss the notation there.

## N3. How the notation opens

- **Decision**: A `popover` element `#notation` (role `dialog`, labelled by its heading), opened
  by the header button through `popovertarget`, the same mechanism as the glossary terms.
- **Rationale**: The browser handles opening, light dismiss (Escape, click outside), focus return
  to the invoker and the tab order from the invoker into the popover, with no script, as for the
  46 glossary terms. Glossary terms inside the notation open as nested popovers: the notation
  stays open below the term and is back on top when the term closes (Story 3, edge case "only one
  on top"). The page does not scroll, so the reading position is kept (FR-003).
- **Alternatives considered**:
  - `<dialog>` with `showModal()`: also accessible, but needs script to open and close, and a
    glossary term opened from inside a modal dialog would need extra handling to show above it.
  - Custom overlay code: rejected in spec 001 R13 for the same reasons.

## N4. One source for the entries

- **Decision**: The table in the problem chapter stays the only written copy (FR-008). At start
  up, a small module `site/js/ui/notation.js` copies its rows into the popover, the same way
  `glossary.js` copies the definitions onto the glossary page.
- **Rationale**: FR-002 and SC-003 require that both show the same entries. Copying at start up
  makes a difference impossible, with no build step. Without JavaScript the text must stay
  readable (spec 001 R12): there the control keeps its `hidden` attribute from the HTML, all
  chapters are shown one after another, and the table is in the problem chapter as before.
- **Alternatives considered**:
  - Writing the entries twice and testing that they match: the test catches drift but the author
    still has to edit two places.
  - Moving the table into the popover and copying it back into the chapter: the same amount of
    code, but the chapter would show nothing without the copy.

## N5. Behaviour around the edges

- **Decision**:
  - When the view changes to beginner, or the reader goes to another page, the notation closes
    (`viewchange` and `chapterchange` events, which already exist).
  - The popover is at most the screen width minus the page margins, at most the screen height
    minus the header, scrolls on its own, and has `overscroll-behavior: contain`, so the page
    behind does not scroll (edge case "narrow phone screen").
  - In browsers without popover support, the header button goes to the table instead:
    `#/problem/notation-table` (an existing route form), the same fallback idea as for the glossary.
- **Rationale**: Covers the spec's edge cases with the events and routes the page already has.

## N6. Missing symbols in the notation

- **Decision**: Add rows for the symbols that formulas in two or more chapters use but the table
  does not explain:
  - indices i, j, k and the example index m (and the superscript (m));
  - z and a (weighted sum and activation of a neuron), σ (sigmoid), p (the predicted
    probabilities) and L (loss);
  - θ (all weights and biases together), δ (error signal), ∂ (partial derivative), ∑ (sum),
    ← (update the value on the left), ⊤ (transpose), ⊙ (multiply element by element),
    ∈ ℝ (is a real number, with the shape as exponent), ℬ (the examples of one batch) and
    argmax.
  Symbols used in a single chapter (such as μ, λ, ε, ℓ, ReLU) stay explained where they are used.
- **Rationale**: The table currently covers 11 of the ~30 symbols that recur across chapters, so
  the notation on its own would not answer the reader's question in Story 1. The spec's
  assumptions allow adding missing symbols to the table.
- **Alternatives considered**: Leaving the table as is: the popover would fail Story 1 for most
  formulas after the layers chapter.

## N7. Which expressions get a glossary entry

- **Decision**: Review result (all chapters, both views, text outside formulas). New glossary
  terms, each marked at its first use in each chapter:

  | Term (id `g-…`) | First seen in |
  | --- | --- |
  | row-major order (`row-major-order`) | layers |
  | vector (`vector`) | problem |
  | matrix (`matrix`) | layers |
  | one-hot vector (`one-hot-vector`) | problem |
  | index (`index`) | problem |
  | class-balanced (`class-balanced`) | problem |
  | transpose (`transpose`) | notation row for ⊤ (used in backpropagation) |
  | element-wise (`element-wise`) | notation row for ⊙ (used in backpropagation) |
  | outer product (`outer-product`) | backpropagation |
  | linear map (`linear-map`) | layers |
  | exponential function (`exponential`) | forward-pass |
  | logarithm (`logarithm`) | loss |
  | derivative (`derivative`) | neuron |
  | partial derivative (`partial-derivative`) | gradient-descent |
  | variance (`variance`) | gradient-descent |
  | uniform distribution (`uniform-distribution`) | gradient-descent |
  | stochastic gradient descent (`stochastic-gradient-descent`) | gradient-descent |
  | gradient check (`gradient-check`) | backpropagation |
  | validation set (`validation-set`) | evaluation |
  | classification (`classification`) | problem (“supervised classification”) |
  | byte (`byte`) | images-as-numbers |
  | saturation (`saturation`) | neuron, gradient-descent (“saturated”) |
  | hyperplane (`hyperplane`) | neuron |
  | overflow (`overflow`) | forward-pass (“overflowing”) |
  | curvature (`curvature`) | gradient-descent |
  | unbiased estimate (`unbiased-estimate`) | gradient-descent |
  | standard error (`standard-error`) | evaluation |
  | bounding box (`bounding-box`) | try-it |
  | center of mass (`center-of-mass`) | try-it |
  | regularization (`regularization`) | next-steps |
  | fully connected (`fully-connected`) | next-steps |
  | first-order approximation (`first-order-approximation`), as "to first order" | gradient-descent |
  | distribution (`distribution`) | training-loop |
  | analytic gradient (`analytic-gradient`) | backpropagation |
  | unit test (`unit-test`) | backpropagation |

  Rows 20 to 31 were added by the review of all chapters in both views during implementation
  (task T015), and the last 4 by the convergence review (task T025); "distribution" is marked
  in the training-loop chapter ("the Xavier distribution") and the try-it chapter ("the
  distribution the network was trained on"). The review also marked “Xavier (Glorot)” in the gradient-descent chapter as
  initialization and “fixed seed” in the problem chapter as random seed, both existing terms. It
  left out school mathematics (interval, parabola), code names (`Float64Array`, `mulberry32`) and
  expressions the text explains where it uses them (vanishing-gradient problem, mean squared
  error, weight decay, dropout).

  Transpose and element-wise appear only as the symbols ⊤ and ⊙, so they are marked in those
  notation rows. Scientific notation (1.2 × 10⁻⁴) is not added: it is school mathematics and is
  not named in the text.

  Repeat uses of the existing 46 terms that are not yet marked at their first use in a chapter are
  marked too. Code names such as `Float64Array` and `W1[j * N + i]` stay as code; the sentence
  around them uses the new terms.
- **Rationale**: These are the expressions found in the text that a reader without a computer
  science or mathematics background is unlikely to know and that are not yet explained. The list
  is a starting point for FR-009; the implementation review (see [quickstart.md](quickstart.md))
  may add terms, and every addition follows the same rules (FR-010).
- **Alternatives considered**: Explaining the expressions inline in the text: it lengthens the
  beginner-friendly text for readers who know them, and the glossary already exists for this.

## N8. Tests

- **Decision**: Two new end-to-end test files, run in all three browser projects:
  - `tests/e2e/notation.spec.js`: on every page, the control is visible exactly when the advanced
    view is on and the page has a formula; the popover shows the same rows as the table; Escape,
    the close button and a click outside close it; scroll position and route are unchanged; focus
    returns to the control; a glossary term inside it opens above it and closing the term leaves
    the notation open; a view switch closes it; at 360 px it fits the screen.
  - `tests/e2e/glossary-terms.spec.js`: every `button.term` points to an existing definition; every
    definition is used at least once and is listed on the glossary page; each term in N7 is
    defined; the text "row-major" occurs only inside a term button.
  The keyboard and accessibility tests in `tests/e2e/a11y.spec.js` gain the notation control.
- **Rationale**: Constitution IV (tests with every change). The behaviour is in the page, so
  browser tests are the right level; the only script, `notation.js`, is a few lines of copying
  and showing that the e2e tests cover.
