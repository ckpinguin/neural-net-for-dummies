# Contract: Notation Control and New Glossary Terms

This adds to [spec 001's UI contract](../../001-neural-net-tutorial/contracts/ui-contract.md).
Everything there still holds. The end-to-end tests use only the selectors listed here and there.

## Routes

No new routes. `#/problem/notation-table` (an existing route form) shows the notation table in the
problem chapter; it is the fallback target in browsers without popover support.

## The notation control

- **Control**: `<button type="button" data-testid="notation-button" popovertarget="notation">`
  in the page header, next to the view switch. Its visible text and accessible name is
  "Notation".
- **Shown when**: `document.documentElement.dataset.view === "advanced"` and the shown page's
  `<section>` contains at least one `<math>` element. Otherwise it has the `hidden` attribute.
  That makes it visible on the 12 chapters and the glossary page, and never on the start page or
  in the beginner view.
- **Opens**: `<div id="notation" data-testid="notation" popover role="dialog"
  aria-labelledby="notation-title">`, with a heading `#notation-title` "Notation", a close button
  `[data-testid="notation-close"]` (`popovertarget="notation" popovertargetaction="hide"`) and a
  table with one row per notation entry.
- **Closes with**: the close button, <kbd>Esc</kbd>, or a click or tap outside it. Also when the
  view switches or another page is shown.
- **Keeps**: the route, the scroll position, the view and the progress. Focus returns to the
  control when it closes.
- **Content**: the rows of `#notation-table` in the problem chapter, copied at start up; the
  table itself stays in the chapter.
- **Size**: fits the screen at 360 px wide; scrolls on its own if it is taller than the screen,
  without scrolling the page behind it.
- **Without popover support**: activating the control goes to `#/problem/notation-table`.

## Glossary terms

The rules of spec 001's contract ("Glossary terms") apply unchanged. In addition:

- Every `button.term` has a definition with the id it names, and every definition has at least
  one term button that opens it.
- A term button may sit inside a notation entry. It opens on top of the notation; closing it
  leaves the notation open.
- The ids of the new terms are listed in [research N7](../research.md#n7-which-expressions-get-a-glossary-entry).
