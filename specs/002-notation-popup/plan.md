# Implementation Plan: Notation at Hand and More Terms Explained

**Branch**: none (work on `master`; feature id `002-notation-popup`) | **Date**: 2026-12-17 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-notation-popup/spec.md`

## Summary

In the advanced view, a "Notation" button in the sticky page header opens the notation on top of
the page, from every page that shows formulas: the 12 chapters and the glossary page. It uses the
same HTML `popover` mechanism as the glossary terms. The rows are copied at start up from the
existing table in the problem chapter, which stays the only written copy. That table gains rows
for the symbols that recur across chapters but are not explained yet, such as z, a, σ, δ, ∂, ∑
and ⊤. Glossary terms in its rows open on top of it.

A review of all chapters found 35 expressions that are not explained yet (19 during planning, 16 more during implementation), such as "row-major
order", "vector", "one-hot vector" and "outer product". They become glossary terms, marked at
their first use in each chapter, and are listed on the glossary page. The details are in
[research.md](research.md).

## Technical Context

**Language/Version**: JavaScript (ES2022 modules), HTML5, CSS3, as in spec 001. Node.js 22 or
newer for tooling and tests.

**Primary Dependencies**: None added. Runtime: none. Development only, unchanged: `eslint`,
`@eslint/js`, `prettier`, `@playwright/test`.

**Storage**: None. The notation and the terms are content in `site/index.html`. Nothing new is
stored in `localStorage`.

**Testing**: Playwright end-to-end tests in Chromium, Firefox and WebKit
(`tests/e2e/notation.spec.js`, `tests/e2e/glossary-terms.spec.js`, additions to
`tests/e2e/a11y.spec.js`). No new unit tests: the only new script copies table rows and shows or
hides a button, which needs a real page (research N8).

**Target Platform**: As spec 001: the current and previous major versions of Chrome, Edge,
Firefox and Safari, desktop and mobile. The Popover API is already required.

**Project Type**: Static single-page web application (unchanged).

**Performance Goals**: The notation opens at once (no loading). Copying the rows at start up
takes well under 10 ms (about 25 rows). The page download grows by roughly 20 KB of HTML.

**Constraints**: WCAG 2.1 AA (SC-005 here, SC-008 of spec 001); usable from 360 px wide; works
offline; the beginner view shows no notation; the reading position, route, view and progress do
not change when the notation or a term opens or closes.

**Scale/Scope**: 1 header control, 1 popover, 23 notation rows (8 before), 35 new glossary
terms (46 today), 13 pages showing the control.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| # | Rule (constitution v1.0.0) | How this plan complies | Pre-research | Post-design |
| --- | --- | --- | --- | --- |
| I | **Minimal Dependencies** | No new dependency. The browser's Popover API does the opening, closing and focus handling. | PASS | PASS |
| II | **Standard tooling** | Same tools and npm scripts as spec 001; nothing platform-specific; all non-interactive. | PASS | PASS |
| III | **Clarity over cleverness** | One small module `notation.js` with a documentation comment, written like `glossary.js`. Content stays readable HTML. | PASS | PASS |
| IV | **Test-verified correctness** | Every behaviour in [contracts/ui-contract.md](contracts/ui-contract.md) has an end-to-end test (research N8), written before the code; the full suite runs in all three browsers locally and in CI. | PASS | PASS |
| V | **Simplicity and incremental delivery** | One control, not one per formula; no new routes, settings or shortcuts. The three stories can be delivered and tested one by one: notation (P1), terms (P2), terms inside the notation (P3). | PASS | PASS |
| C | **Constraints** | No new data, secrets or dependencies; works offline as before. | PASS | PASS |
| W | **Workflow gates** | `format:check`, `lint`, `test`, `test:e2e` in CI unchanged. The README needs no change: setup, run and test steps are the same. | PASS | PASS |

**Result**: All gates pass. Re-checked after the Phase 1 design; nothing changed.

## Project Structure

### Documentation (this feature)

```text
specs/002-notation-popup/
├── plan.md              # This file (/speckit-plan command output)
├── research.md          # Phase 0 output (/speckit-plan command)
├── data-model.md        # Phase 1 output (/speckit-plan command)
├── quickstart.md        # Phase 1 output (/speckit-plan command)
├── contracts/
│   └── ui-contract.md   # Phase 1 output: the notation control and the new terms
├── checklists/
│   └── requirements.md  # /speckit-specify output
└── tasks.md             # Phase 2 output (/speckit-tasks command - NOT created by /speckit-plan)
```

### Source Code (repository root)

```text
site/
├── index.html             # EDIT: header button; #notation popover; id and new rows for
│                          #   #notation-table; 35 new definitions; new and added term buttons
├── styles/
│   ├── base.css           # EDIT: the header button
│   └── tools.css          # EDIT: the notation popover, next to .glossary-entry (size, scrolling)
└── js/
    ├── main.js            # EDIT: start the notation
    └── ui/
        └── notation.js    # NEW: copies the table rows into the popover; shows the button on
                           #   pages with formulas in the advanced view; closes the popover on
                           #   view or page change; fallback without popover support

tests/e2e/
├── notation.spec.js       # NEW: control visibility, content, closing, position, focus, nesting,
│                          #   view switch, 360 px
├── glossary-terms.spec.js # NEW: terms and definitions match; new terms exist and are listed
└── a11y.spec.js           # EDIT: the notation control in the keyboard and axe checks
```

**Structure Decision**: The existing single-project layout from spec 001 is kept. The notation
gets its own module next to `glossary.js`, because it has its own lifecycle (the button follows
the view and the page) and `glossary.js` only builds the glossary page. Content changes are in
`index.html`, where all the tutorial's text lives.

## Complexity Tracking

No additions beyond the minimum: no new dependency, route, stored setting or mechanism. The
popover and the copying pattern are the ones spec 001 already uses.
