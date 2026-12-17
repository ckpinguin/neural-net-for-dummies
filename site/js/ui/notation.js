/**
 * The notation of the advanced view, at hand on every page with formulas (spec 002; research
 * N1 to N5; contracts/ui-contract.md "The notation control").
 *
 * The symbols are written once, in the table #notation-table in the problem chapter, where
 * readers first meet them. A reader who forgets a symbol in a later chapter can open the same
 * table from the "Notation" button in the page header. Like the glossary terms, the button uses
 * `popovertarget`, so the browser opens and closes the popover and leaves the page where it was.
 * After Escape or the close button the browser also sends focus back to the button.
 *
 * This module:
 * - copies the rows of #notation-table into the popover, so the two always show the same
 *   entries and an author edits only one;
 * - shows the button only in the advanced view and only on a page with a formula: the beginner
 *   view and the start page show no formulas, so a notation would only distract there;
 * - closes the popover when the view switches or another page is shown, because it belongs to
 *   the formulas of the page it was opened from;
 * - sends focus back to the button after a click or tap outside the popover too, which the
 *   browser does not do (FR-003), unless the reader pressed another control;
 * - in browsers without popover support, makes the button go to the table instead.
 *
 * Without JavaScript the button keeps its `hidden` attribute, and the table is read where it is.
 */

/** The route of the table in the problem chapter (contracts/ui-contract.md "Routes"). */
const TABLE_ROUTE = "#/problem/notation-table";

/**
 * What a reader can press to act or to go somewhere. A press on one of these outside the
 * notation closes it and chooses where to go next, so focus is not taken back to the button.
 */
const CONTROLS =
  "a[href], button, input, select, textarea, summary, label, [contenteditable='true'], " +
  "[tabindex]:not([tabindex='-1'])";

/** Whether the browser supports the HTML popover attribute. */
function supportsPopover() {
  return typeof HTMLElement.prototype.showPopover === "function";
}

/** Whether the page shown now contains a formula. */
function shownPageHasFormula() {
  return document.querySelector("main > section.is-active math") !== null;
}

/**
 * Starts the notation: fills the popover and keeps the header button in step with the view and
 * the page. Call it before the router starts, so the first page change is seen too.
 * @returns {void}
 */
export function startNotation() {
  const button = document.querySelector("[data-testid='notation-button']");
  const notation = document.getElementById("notation");
  const table = document.getElementById("notation-table");
  if (!button || !notation || !table) return;

  const rows = [...table.tBodies].flatMap((body) => [...body.rows]);
  notation
    .querySelector("[data-notation-rows]")
    .replaceChildren(...rows.map((row) => row.cloneNode(true)));

  const popovers = supportsPopover();
  const update = () => {
    const advanced = document.documentElement.dataset.view === "advanced";
    button.hidden = !(advanced && shownPageHasFormula());
    if (popovers && notation.matches(":popover-open")) notation.hidePopover();
  };
  document.addEventListener("chapterchange", update);
  document.addEventListener("viewchange", update);
  update();

  // After a click or tap outside, the browser leaves focus on <body> (or on the closed popover),
  // so a keyboard reader would start again at the top of the page. A press on another control
  // is different: Chromium and Firefox focus that control, but WebKit focuses no button on a
  // click and leaves focus on <body> as well, so the press itself is remembered to tell the two
  // apart. Page changes and view switches close the popover too; by the time the `toggle` event
  // arrives the router has focused the new heading, or the button is hidden in the beginner view.
  let pressedOtherControl = false;
  document.addEventListener(
    "pointerdown",
    (event) => {
      const target = event.target;
      pressedOtherControl =
        !notation.contains(target) && !button.contains(target) && target.closest(CONTROLS) !== null;
    },
    true,
  );
  notation.addEventListener("toggle", (event) => {
    if (event.newState !== "closed" || pressedOtherControl) return;
    const focused = document.activeElement;
    if (focused === null || focused === document.body || notation.contains(focused)) {
      button.focus({ preventScroll: true });
    }
  });

  if (!popovers) {
    notation.hidden = true;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      location.hash = TABLE_ROUTE;
    });
  }
}
