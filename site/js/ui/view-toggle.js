/**
 * The switch between the beginner view and the advanced view (FR-007, FR-008, FR-012;
 * research R12; contracts/ui-contract.md "The view switch").
 *
 * The view is the `data-view` attribute on <html>. Style rules hide `.v-advanced` blocks in the
 * beginner view and `.v-beginner` blocks in the advanced view, so switching is instant and
 * nothing is reloaded. Switching:
 * 1. remembers the heading at the top of the screen and its position;
 * 2. sets `data-view` and sends a `viewchange` event, so figures and tools can show their
 *    numbers with the matching precision (their state is kept);
 * 3. scrolls so that the remembered heading is back at the same position;
 * 4. stores the choice, so the next visit starts in the same view.
 *
 * The control is a button with role="switch" in the page header; Alt+V also switches.
 */

import { isView, writePreference, STORAGE_KEYS } from "../util/storage.js";

/** The view that is shown now. */
function currentView() {
  return document.documentElement.dataset.view === "advanced" ? "advanced" : "beginner";
}

/**
 * Starts the switch: shows the control, follows clicks and Alt+V, and matches the control to
 * the view that the start-up script already applied (from storage, before the first paint).
 * @returns {void}
 */
export function startViewToggle() {
  const toggle = document.querySelector("[data-testid='view-toggle']");
  if (!toggle) return;
  toggle.hidden = false;
  showState(toggle, currentView());
  toggle.addEventListener("click", () =>
    setView(currentView() === "advanced" ? "beginner" : "advanced"),
  );
  document.addEventListener("keydown", (event) => {
    // event.code names the key itself, so this also works where Alt+V types a character.
    if (
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey &&
      event.code === "KeyV"
    ) {
      event.preventDefault();
      setView(currentView() === "advanced" ? "beginner" : "advanced");
    }
  });
}

/**
 * Switches to a view, keeping the reader's place on the page.
 * @param {"beginner"|"advanced"} view
 * @returns {void}
 */
export function setView(view) {
  if (!isView(view)) throw new RangeError(`Unknown view "${view}"`);
  if (view === currentView()) return;

  const anchor = readingAnchor();
  document.documentElement.dataset.view = view;
  const toggle = document.querySelector("[data-testid='view-toggle']");
  if (toggle) showState(toggle, view);
  // Figures re-format their numbers now, before the position is restored, because the new
  // precision can change their size.
  document.dispatchEvent(new CustomEvent("viewchange", { detail: { view } }));
  if (anchor) {
    const moved = anchor.element.getBoundingClientRect().top - anchor.top;
    if (moved !== 0) window.scrollBy({ top: moved, behavior: "instant" });
  }
  writePreference(STORAGE_KEYS.view, view);
}

/** Updates the switch's checked state and its tooltip. */
function showState(toggle, view) {
  toggle.setAttribute("aria-checked", String(view === "advanced"));
  toggle.title = `Now showing the ${view} view. Switch views with Alt+V.`;
}

/**
 * The element that marks the reader's place: the topmost heading on screen that is shown in
 * both views or, if no such heading is on screen, the first block shown in both views that
 * reaches into the screen.
 * @returns {{element: Element, top: number} | null}  top: its distance from the top of the window
 */
function readingAnchor() {
  const section = document.querySelector("main > section.is-active");
  if (!section) return null;
  const headerBottom = document.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
  const onScreen = (rect) =>
    rect.height > 0 && rect.bottom > headerBottom && rect.top < window.innerHeight;

  for (const heading of section.querySelectorAll(":scope > h2, .v-shared h2, .v-shared h3")) {
    const rect = heading.getBoundingClientRect();
    if (onScreen(rect) && rect.top >= headerBottom) return { element: heading, top: rect.top };
  }
  for (const block of section.querySelectorAll(
    ":scope > .v-shared, :scope > .figure-box, :scope > .tool",
  )) {
    const rect = block.getBoundingClientRect();
    if (onScreen(rect)) return { element: block, top: rect.top };
  }
  return null;
}
