# Feature Specification: Notation at Hand and More Terms Explained

**Feature Branch**: `002-notation-popup`
**Created**: 2026-12-17
**Status**: Draft
**Input**: User description: "Make the notation for the advanced view available as popup on every
page that use them in math formulas etc. Also explain more expressions (i.e. row-major order is
not known to everyone)"

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Look up a symbol without leaving the page (Priority: P1)

A reader in the advanced view meets a formula in a later chapter, for example the
backpropagation chapter, and no longer remembers what H, K or a superscript (2) stands for. The
notation table that defines these symbols is shown only once, in the first chapter. From the
chapter they are reading, the reader opens the notation, finds the symbol, closes the notation
and continues reading at the same place.

**Why this priority**: The advanced view uses the same symbols in every chapter, but explains
them in one place only. A reader who forgets a symbol must leave the chapter, find the table and
find the way back. This is the main request.

**Independent Test**: Open any chapter that shows formulas in the advanced view, open the
notation from that chapter, check that it lists every symbol, and close it; the reading position
is unchanged.

**Acceptance Scenarios**:

1. **Given** the advanced view and a chapter with at least one formula, **When** the reader opens
   the notation from that chapter, **Then** the complete notation is shown on top of the chapter,
   with the same entries as the notation table in the first chapter.
2. **Given** the notation is open, **When** the reader closes it (with a close control, the Escape
   key or by clicking outside it), **Then** it disappears, the chapter is scrolled to the same
   place as before, and keyboard focus returns to the control that opened it.
3. **Given** the beginner view, **When** the reader reads a chapter, **Then** no notation control
   is shown, because the beginner view shows no formulas with this notation.
4. **Given** a chapter whose advanced view shows no formulas, **When** the reader reads it,
   **Then** no notation control is shown there.
5. **Given** a keyboard-only or screen-reader user, **When** they reach the notation control,
   **Then** they can open it, read every entry, and close it without a mouse, and the control
   tells them what it opens.

---

### User Story 2 - Understand terms that only experts know (Priority: P2)

A reader meets an expression such as "row-major order" and does not know it. Today some of these
expressions are written as plain text and have no explanation. The reader can open a short
explanation of each such expression in place, the same way the existing glossary terms work.

**Why this priority**: The tutorial promises that every technical term can be looked up (spec
001, FR-005), but several expressions, mostly in the advanced view, slipped through. This adds
explanations; the notation in Story 1 is the larger gap.

**Independent Test**: Go through the text of every chapter in both views, list each technical
expression, and check that each one opens an explanation in place and has an entry in the
glossary.

**Acceptance Scenarios**:

1. **Given** the text "row-major order" in the layers chapter, **When** the reader activates it,
   **Then** a short explanation opens in place, for example that a table of numbers is stored row
   after row, so the weight in row j and column i is found at position j × N + i.
2. **Given** any technical expression in either view that a reader without a computer science or
   mathematics background would not know, **When** the reader looks for its explanation, **Then**
   it is marked the same way as the existing glossary terms and opens a definition in place.
3. **Given** the glossary page, **When** the reader opens it, **Then** each new explanation is
   listed there as well, in alphabetical order with the existing terms.

---

### User Story 3 - Move from a symbol to the idea behind it (Priority: P3)

While reading the notation, a reader sees an entry whose meaning is itself a technical term, such
as "learning rate" or "batch size". From the notation entry, they can open the explanation of
that term.

**Why this priority**: It ties the two kinds of help together, but each works without it.

**Independent Test**: Open the notation, activate a term in one of its entries and check that
its explanation opens, and that closing it returns to the notation.

**Acceptance Scenarios**:

1. **Given** the notation is open, **When** the reader activates a glossary term in an entry,
   **Then** the term's explanation opens, and closing it leaves the notation open where it was.

---

### Edge Cases

- The reader switches between the beginner and advanced view while the notation is open: the
  notation closes, and the view switch keeps the reading position as before.
- The notation is opened on a narrow phone screen: it fits the screen width and scrolls on its
  own if it is taller than the screen, without the page behind it scrolling.
- The notation is opened while an explanation of a term is open, or the other way round: only
  one of them is on top, and closing it returns to the previous one or to the chapter.
- The same expression appears several times in a chapter: each occurrence opens the same
  explanation.
- A symbol is added to or changed in the first chapter's notation table: the notation shown in
  every chapter shows the change too, because both show the same entries.
- An expression is a technical term in one sentence and plain language in another (for example
  "order"): only the technical use is marked.

## Requirements _(mandatory)_

### Functional Requirements

**Notation (Story 1, Story 3)**

- **FR-001**: In the advanced view, every chapter that shows at least one formula MUST offer a
  control that opens the notation. Chapters without formulas in the advanced view, the start page,
  and the beginner view MUST NOT show it.
- **FR-002**: The notation shown from a chapter MUST contain every entry of the notation table in
  the first chapter, with the same symbols and descriptions. There MUST be only one source for
  these entries, so that they cannot drift apart.
- **FR-003**: The notation MUST open on top of the chapter without navigating away. Closing it
  MUST restore the scroll position and return keyboard focus to the control that opened it.
- **FR-004**: The notation MUST be closable with a visible close control, the Escape key, and a
  click or tap outside it.
- **FR-005**: The control MUST be reachable and usable by keyboard, MUST have an accessible name
  that says it opens the notation, and the open notation MUST be announced to screen readers as a
  labelled dialog or popup, meeting the accessibility level of spec 001.
- **FR-006**: The control MUST be placed so a reader can reach it from the formulas, without
  scrolling to the top of the chapter (for example, a control that stays visible while the
  chapter scrolls, or one next to each group of formulas).
- **FR-007**: Glossary terms inside the notation entries MUST open their explanations as they do
  elsewhere (Story 3).
- **FR-008**: The notation table in the first chapter MUST stay where it is, so that readers still
  meet the notation when it is first introduced.

**More terms explained (Story 2)**

- **FR-009**: Every technical expression in the text of either view that a reader without a
  computer science or mathematics background would not know MUST open an explanation in place,
  marked and behaving like the existing glossary terms. This includes at least "row-major order";
  the full list is the result of a review of all chapters (see Assumptions).
- **FR-010**: Each new explanation MUST be added to the glossary page, in alphabetical order with
  the existing entries, and MUST be written in plain language, at most three sentences, with an
  example where one helps.
- **FR-011**: Explanations of expressions that appear only in the advanced view MAY use the
  notation, but MUST still be understandable without it.

**Both**

- **FR-012**: Opening the notation or an explanation MUST NOT change the reader's progress,
  current chapter or chosen view.
- **FR-013**: The feature MUST work in the browsers and on the devices that spec 001 supports, and
  MUST NOT add a dependency that needs a network connection at run time.

### Key Entities

- **Notation entry**: a symbol used in the advanced view's formulas and its plain-language
  description, such as "H: number of hidden neurons: 32 (3 in the miniature network)". Shown in
  the first chapter's table and in the notation opened from each chapter.
- **Glossary term**: an expression with a short plain-language explanation. It can be opened in
  place wherever the expression is marked in the text, and is listed on the glossary page.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: In the advanced view, a reader can open the notation from 100% of the chapters that
  contain formulas, and from none of the others.
- **SC-002**: A reader can look up a symbol and be back at the same place in the chapter in under
  10 seconds, using no more than 2 actions (open, close).
- **SC-003**: The notation shown in every chapter matches the first chapter's notation table entry
  for entry, with no differences.
- **SC-004**: A review of every chapter in both views finds no technical expression without an
  explanation, and every explanation is listed in the glossary.
- **SC-005**: The notation and the explanations can be opened, read and closed with the keyboard
  only and with a screen reader, in every supported browser.
- **SC-006**: Opening and closing the notation changes neither the scroll position (within one
  line of text) nor the reader's progress.

## Assumptions

- "Every page that uses them in math formulas" means every chapter that shows formulas with the
  notation's symbols in the advanced view. The beginner view keeps its no-formula promise (spec
  001, FR-006), so it gets no notation control.
- "Popup" is satisfied by any overlay that opens in place and can be closed again, as long as it
  meets FR-003 to FR-005; the existing glossary popups set the expected look and behaviour.
- The notation needs no new entries: it shows the existing table. Symbols that turn out to be
  missing from the table may be added to it, and then appear everywhere.
- Which expressions count as "not known to everyone" is decided by a review of all chapters
  against the reader of spec 001 (a curious adult without a computer science or mathematics
  background). Candidates beyond "row-major order" include terms used only in passing, such as
  "transpose", "one-hot", "vector", "matrix", "scalar" and "element-wise", where they are not
  already explained.
- Code names shown in the text, such as `W1[j * N + i]`, stay as they are, but the expressions
  around them are explained.
- No change is made to the tutorial's chapters, exercises, network or data.
