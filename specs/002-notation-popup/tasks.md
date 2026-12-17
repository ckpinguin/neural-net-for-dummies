# Tasks: Notation at Hand and More Terms Explained

**Input**: Design documents from `specs/002-notation-popup/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/ui-contract.md](contracts/ui-contract.md),
[quickstart.md](quickstart.md)

**Tests**: Included. Constitution IV requires automated tests with every behaviour change, and
research N8 names the test files. Write each test first and see it fail before the code that
makes it pass.

**Organization**: Tasks are grouped by user story, so each story can be built and tested on its
own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1, US2, US3)

## Path Conventions

Single static site, as in spec 001: page and content in `site/index.html`, styles in
`site/styles/`, scripts in `site/js/`, browser tests in `tests/e2e/`.

---

## Phase 1: Setup

**Purpose**: Confirm the starting point is green, so later failures belong to this feature.

- [X] T001 Run `npm run format:check`, `npm run lint`, `npm test` and `npm run test:e2e` on the
  current `master` and record the result (expected: all pass, 2 skipped) in the task note; no
  file changes

---

## Phase 2: Foundational

**Purpose**: A guard both glossary stories rely on: every term button and every definition
belong together.

- [X] T002 Create `tests/e2e/glossary-terms.spec.js` (all three browser projects) with the
  general rules of [contracts/ui-contract.md](contracts/ui-contract.md) "Glossary terms": every
  `button.term[popovertarget]` names an existing definition; every definition in
  `.glossary-definitions [popover]` is opened by at least one term button
  (data-model.md `Glossary Term.uses`); every definition is listed on `#/glossary` in
  alphabetical order of its `<dfn>` (data-model.md `Glossary Term.term`). It must pass on the
  current page (46 terms, checked in research)

**Checkpoint**: The glossary guard passes; user stories can start.

---

## Phase 3: User Story 1 - Look up a symbol without leaving the page (Priority: P1) 🎯 MVP

**Goal**: In the advanced view, a "Notation" button in the header opens the full notation on top
of any page with formulas and closes without moving the reader.

**Independent Test**: Quickstart "US1" steps 1 to 6 pass: open the notation from
`#/backpropagation` halfway down, check its rows against the table, close it three ways, and the
route, scroll position and focus are as before.

### Tests for User Story 1

- [X] T003 [P] [US1] Create `tests/e2e/notation.spec.js` (all three projects) covering
  [contracts/ui-contract.md](contracts/ui-contract.md) "The notation control":
  - `[data-testid="notation-button"]` is visible on every page in `CHAPTER_IDS` and on
    `#/glossary` in the advanced view, hidden on `#/` and on every page in the beginner view;
  - opening it shows `[data-testid="notation"]` with the same rows, symbol and description text,
    as `#notation-table` (SC-003);
  - <kbd>Esc</kbd>, `[data-testid="notation-close"]` and a click outside each close it, with the
    route unchanged, `scrollY` within one line of where it was (SC-006) and focus on the button;
  - the state changes in data-model.md `Notation Popover state`: a view switch (Alt+V) and a
    page change (`chapter-next`) close it;
  - at a 360 × 640 viewport the open notation lies inside the viewport width and scrolling inside
    it does not move the page;
  - without popover support (an init script that deletes `HTMLElement.prototype.showPopover`
    before the page loads), the button goes to `#/problem/notation-table`.
  Run it and confirm it fails.
- [X] T004 [P] [US1] Extend `tests/e2e/a11y.spec.js`: in the keyboard test, switch to the advanced
  view, Tab to `[data-testid='notation-button']` (use the existing `tabTo`), open it with Enter,
  check the popover is visible and has role `dialog` with the accessible name "Notation", Tab into
  it, close it with Escape and check focus is back on the button; add the open notation to the
  axe scan of one chapter (FR-005, SC-005). Run it and confirm it fails

### Implementation for User Story 1

- [X] T005 [US1] In `site/index.html`, give the notation table in the problem chapter
  `id="notation-table"` (keep its class and place, FR-008) and add the rows from
  [research N6](research.md#n6-missing-symbols-in-the-notation), in the order the symbols appear
  in the chapters. Each row follows data-model.md `Notation Entry.symbols` and
  `Notation Entry.description`. Write the symbols in MathML like the existing rows, with brackets
  built per spec 001 research R10 "Brackets" (`stretchy="false"` around anything but tall
  content). Check each description against the chapter that introduces the symbol
- [X] T006 [US1] In `site/index.html`, add the header control and the popover from
  [contracts/ui-contract.md](contracts/ui-contract.md): the `notation-button` next to the view
  switch with the `hidden` attribute (so it stays hidden without JavaScript, research N4), and
  `<div id="notation" data-testid="notation" popover role="dialog" aria-labelledby="notation-title">`
  with the heading, the `notation-close` button and an empty table body; place the popover next to
  `.glossary-definitions`, outside every chapter section
- [X] T007 [P] [US1] Create `site/js/ui/notation.js` exporting `startNotation()`, with a module
  documentation comment in the style of `site/js/ui/glossary.js` (Constitution III). It:
  - copies every row of `#notation-table` into the popover table (research N4);
  - shows the button only when `data-view` is `advanced` and the shown `main > section` contains a
    `<math>` element, re-checked on `chapterchange` and `viewchange` (research N2);
  - closes the popover on those two events (data-model.md `Notation Popover state`);
  - without popover support, makes the button go to `#/problem/notation-table` (research N5)
- [X] T008 [US1] Call `startNotation()` from `site/js/main.js` after `startGlossary()` (depends on
  T007)
- [X] T009 [P] [US1] Style the control and the popover: the button in `site/styles/base.css` next
  to `.view-toggle`, matching its size and focus ring and wrapping with the header at 360 px; the
  popover in `site/styles/tools.css` next to `.glossary-entry[popover]`, at most the viewport width
  minus the page gutter and the viewport height minus `--header-height`, `overflow: auto` and
  `overscroll-behavior: contain` (research N5), in light and dark colours
- [X] T010 [US1] Run `tests/e2e/notation.spec.js` and `tests/e2e/a11y.spec.js` in all three
  projects and fix until they pass; then run `tests/e2e/math-delimiters.spec.js`, which must still
  pass with the new rows

**Checkpoint**: The notation can be opened from every page with formulas; US1 is shippable on its
own.

---

## Phase 4: User Story 2 - Understand terms that only experts know (Priority: P2)

**Goal**: Every expression a reader without a computer science or mathematics background would not
know opens a short explanation in place and is listed in the glossary.

**Independent Test**: Quickstart "US2" steps 1 to 3 pass: "row-major order" in `#/layers` opens a
definition without scrolling, and the glossary page lists all new terms in order.

### Tests for User Story 2

- [X] T011 [P] [US2] Extend `tests/e2e/glossary-terms.spec.js`: each id in
  [research N7](research.md#n7-which-expressions-get-a-glossary-entry) has a definition, is listed
  on `#/glossary` and is opened by at least one term button; in `#layers`, the text "row-major"
  occurs only inside a `button.term[popovertarget="g-row-major-order"]`; activating it in the
  advanced view opens the definition and leaves `scrollY` and the route unchanged. Run it and
  confirm it fails

### Implementation for User Story 2

- [X] T012 [US2] In `site/index.html`, add the 19 definitions from research N7 to
  `.glossary-definitions`, each as `<div id="g-…" class="glossary-entry" popover>` with a `<dfn>`,
  following data-model.md `Glossary Term.id`, `Glossary Term.term` and `Glossary Term.definition`
  (FR-010, FR-011). Narrowing for this feature: every new term has a `.v-shared` paragraph that
  makes sense without formulas; a `.v-advanced` paragraph is added only where a formula helps.
  For "row-major order", use the example from spec Story 2 scenario 1 (W1[j · N + i])
- [X] T013 [US2] In `site/index.html`, mark the first use of each new term in each chapter as a
  term button, per research N7 "First seen in" and data-model.md `Glossary Term.uses`; in the
  layers chapter, rephrase the sentence with `Float64Array` so that "row-major order" is the term
  and the code names stay as `<code>` (depends on T012). Transpose and element-wise are marked in
  T018, not here
- [X] T014 [US2] In `site/index.html`, mark the first use in each chapter of the existing 46 terms
  where it is still plain text (research N7, last paragraph; data-model.md `Glossary Term.uses`),
  only where the word is used in its technical sense (spec edge case "order")
- [X] T015 [US2] Review every chapter in both views as in quickstart "US2" step 4, against the
  reader of spec 001. For each further expression found, add a definition and its uses as in T012
  and T013, add its id to the list in `tests/e2e/glossary-terms.spec.js`, and add it to the table in
  `specs/002-notation-popup/research.md` N7. Record the review result (chapters read, terms added
  or "none") in the task note (FR-009, SC-004)
- [X] T016 [US2] Run `tests/e2e/glossary-terms.spec.js`, `tests/e2e/navigation.spec.js` and
  `tests/e2e/a11y.spec.js` in all three projects and fix until they pass

**Checkpoint**: US1 and US2 both work on their own.

---

## Phase 5: User Story 3 - Move from a symbol to the idea behind it (Priority: P3)

**Goal**: Glossary terms inside notation entries open on top of the notation.

**Independent Test**: Quickstart "US3" step 1 passes: "learning rate" in the η row opens its
definition above the notation, and Escape leaves the notation open.

### Tests for User Story 3

- [X] T017 [US3] Extend `tests/e2e/notation.spec.js`: open the notation, activate the
  `g-learning-rate` term in the η row; the definition is visible and the notation is still open;
  press Escape: the definition closes and the notation is still open and visible; then check that
  the ⊤ and ⊙ rows open `g-transpose` and `g-element-wise`. Run it and confirm it fails

### Implementation for User Story 3

- [X] T018 [US3] In `site/index.html`, mark glossary terms in the descriptions of `#notation-table`
  (data-model.md `Notation Entry.description`): at least learning rate (η), batch (B), one-hot
  vector (y), weight and bias (W, b), hidden layer and output layer, weighted sum (z), activation
  (a), sigmoid (σ), probability (p), loss (L), error signal (δ), partial derivative (∂), transpose
  (⊤) and element-wise (⊙). These are copied into the popover with the rows (depends on T005,
  T012)
- [X] T019 [US3] Run `tests/e2e/notation.spec.js` and `tests/e2e/glossary-terms.spec.js` in all
  three projects and fix until they pass; if a browser closes the notation when a nested term
  opens, record it in research N3 and fix it in `site/js/ui/notation.js`

**Checkpoint**: All three stories work on their own and together.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [ ] T020 [P] Do the manual steps of [quickstart.md](quickstart.md): US1 step 7 with VoiceOver in
  Safari and with NVDA or Orca in Firefox, and the 360 px check on a real phone or emulator; time
  one symbol lookup (SC-002: under 10 s, two actions). Record the results in the task note
- [X] T021 [P] In `README.md`, extend the feature line "Beginner view and advanced view" to say
  that the advanced view's notation can be opened from every page with formulas (Constitution W:
  user-facing changes update the documentation in the same change)
- [X] T022 Run the full quality gates on macOS: `npm run format:check`, `npm run lint`,
  `npm test`, `npm run test:e2e` (Constitution IV, workflow gates)
- [X] T023 Run the same gates in the Playwright Linux image
  `mcr.microsoft.com/playwright:v1.66.0-noble` (no math font, like CI) in all three projects;
  everything must pass there too (Constitution II, SC-005)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none.
- **Foundational (Phase 2)**: after Setup; blocks US2 and US3, which extend its test file.
- **US1 (Phase 3)**: after Setup. Does not need Phase 2.
- **US2 (Phase 4)**: after Phase 2. Independent of US1.
- **US3 (Phase 5)**: after US1 (the notation and its rows, T005 to T008) and T012 of US2 (the
  transpose and element-wise definitions).
- **Polish (Phase 6)**: after the stories that will ship.

### Within Each User Story

- Tests first, and they must fail before the implementation.
- US1: T005 and T006 (both `index.html`) in sequence; T007 and T009 in parallel with them; T008
  after T007; T010 last.
- US2: T012 → T013 → T014 → T015 (all `index.html`, in sequence); T016 last.
- US3: T017 → T018 → T019.

### Parallel Opportunities

- T003 and T004 (different test files).
- T007 (`notation.js`) and T009 (CSS) alongside T005/T006 (`index.html`).
- T011 can be written while US1 is being implemented.
- T020 and T021 in the polish phase.

---

## Parallel Example: User Story 1

```text
Task: "T003 Create tests/e2e/notation.spec.js"
Task: "T004 Extend tests/e2e/a11y.spec.js with the notation control"

# after the tests fail:
Task: "T005 then T006: notation rows and popover in site/index.html"
Task: "T007 Create site/js/ui/notation.js"
Task: "T009 Style the button and popover in site/styles/base.css and tools.css"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 (T001).
2. Phase 3: US1 (T003 to T010).
3. **Stop and validate**: quickstart US1 steps 1 to 6; the notation is useful on its own.

### Incremental Delivery

1. US1 → the notation from every page (MVP).
2. Phase 2 + US2 → the new terms, independently of US1.
3. US3 → terms inside the notation, which needs both.
4. Polish → manual checks and the gates on macOS and Linux.

---

## Phase 7: Convergence

- [X] T024 [US1] Return keyboard focus to `[data-testid="notation-button"]` when the notation is
  closed by a click or tap outside it, as for Escape and the close button. Today focus ends on
  `<body>` in Chromium, Firefox and WebKit, whether the notation was opened by mouse or keyboard.
  In `site/js/ui/notation.js`, listen for the popover's `toggle` event. When `newState` is
  `"closed"` and focus is on `<body>` or inside `#notation`, focus the button with
  `{ preventScroll: true }`. Leave focus alone when the reader clicked another control. Then
  extend the click-outside case in `tests/e2e/notation.spec.js`, opened by mouse and by keyboard,
  to expect focus on the button and the scroll position unchanged, and see it fail before the fix.
  Done when it passes in all three projects, per US1/AC2, FR-003, contracts/ui-contract.md "The
  notation control" (partial)
- [X] T025 [US2] Explain the four remaining technical expressions that fall outside the exclusions
  recorded in research N7:
  - "To first order" in the gradient-descent chapter (a first-order or linear approximation);
  - "distribution" in its statistical sense, in the try-it chapter ("the distribution the network
    was trained on") and in "Xavier distribution" in the training-loop chapter;
  - "analytic gradient" in the backpropagation chapter;
  - "unit tests" in the backpropagation chapter.
  For each, add a definition or reuse a fitting existing one, following data-model.md
  `Glossary Term.id`, `Glossary Term.term` and `Glossary Term.definition`, and mark its first use
  in each chapter per `Glossary Term.uses`, in `site/index.html`. Add each new id to `NEW_TERMS` in
  `tests/e2e/glossary-terms.spec.js` and to the table in research N7. Done when
  `tests/e2e/glossary-terms.spec.js` and `tests/unit/content.test.js` pass, per FR-009, FR-010,
  SC-004 (partial)
