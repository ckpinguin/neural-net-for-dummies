# Quickstart: Notation at Hand and More Terms Explained

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

Setup, running and the quality gates are the same as in
[spec 001's quickstart](../001-neural-net-tutorial/quickstart.md): `npm ci`, `npm run serve`,
then `npm run format:check`, `npm run lint`, `npm test` and `npm run test:e2e`.

Steps marked **[auto]** are covered by the end-to-end tests; run them with
`npx playwright test tests/e2e/notation.spec.js tests/e2e/glossary-terms.spec.js`. The other
steps are manual.

## US1: Look up a symbol without leaving the page

1. **[auto]** Switch to the advanced view and open `#/backpropagation`. Scroll to a formula
   halfway down. The header shows a "Notation" button.
2. **[auto]** Activate it. The notation opens on top of the chapter. It has the same rows as the
   table in `#/problem/notation-table`, including the added rows for z, a, σ, δ, ∂, ∑ and ⊤.
3. **[auto]** Press <kbd>Esc</kbd>. The notation closes, the chapter is at the same place, the
   URL is unchanged and focus is on the "Notation" button. Repeat with the close button and with
   a click outside the notation.
4. **[auto]** Visit every chapter and the glossary page: the button is there on each. On `#/` it
   is not. Switch to the beginner view: it is gone everywhere.
5. **[auto]** With the notation open, press <kbd>Alt</kbd>+<kbd>V</kbd>: the view switches and
   the notation closes. Open it again and click "Next": it closes and the next chapter shows.
6. **[auto]** Set the window to 360 px wide and open the notation: it fits the width and scrolls
   on its own; the page behind does not move.
7. Keyboard and screen reader (VoiceOver or NVDA): <kbd>Tab</kbd> to the button, open it with
   <kbd>Enter</kbd>, <kbd>Tab</kbd> into the notation and through its terms, close it with
   <kbd>Esc</kbd>. The screen reader announces a "Notation" dialog and reads each row.
   **[auto]** for the keyboard part, in `tests/e2e/a11y.spec.js`.

## US2: Understand terms that only experts know

1. **[auto]** Open `#/layers` in the advanced view. "row-major order" is a term; activating it
   opens a short explanation, and the page does not scroll.
2. **[auto]** Open `#/glossary`: the new terms from [research N7](research.md#n7-which-expressions-get-a-glossary-entry)
   are listed in alphabetical order with the others.
3. **[auto]** Every term button opens an existing definition, and every definition is used by at
   least one term button.
4. Read every chapter in both views and note any expression a reader without a computer science
   or mathematics background would not know. Each one must be a term (SC-004). Add any that are
   missing, following the rules in [data-model.md](data-model.md#glossary-term-extended).

## US3: From a symbol to the idea behind it

1. **[auto]** Open the notation and activate "learning rate" in the η row. Its definition opens
   on top. Press <kbd>Esc</kbd>: the definition closes and the notation is still open.
