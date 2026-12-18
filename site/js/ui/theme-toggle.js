/**
 * The button that switches between light and dark colors (spec 003; research D1–D7;
 * contracts/ui-contract.md "The button").
 *
 * Every color in base.css is written as light-dark(<light>, <dark>), and the browser picks one
 * value from the page's `color-scheme`:
 * - Until the reader presses the button, <html> has no `data-theme` attribute and
 *   `color-scheme` is "light dark", so the page follows the system setting. CSS does this by
 *   itself; no script is needed.
 * - Pressing the button sets `data-theme="light"` or `"dark"` on <html>, which fixes
 *   `color-scheme` to that scheme, whatever the system setting is.
 *
 * The button is a toggle button named "Dark mode": `aria-pressed="true"` while dark colors are
 * shown. Whenever the shown scheme changes, a `themechange` event is sent on `document`, so
 * drawings on a <canvas> that use scheme colors can redraw (see onThemeChange in dom.js).
 *
 * The choice is stored as `nnfd.theme`, but only once the reader presses the button. The inline
 * script in index.html applies a stored choice before the page is first drawn, so it never
 * flashes in the other scheme.
 */

import { isTheme, writePreference, STORAGE_KEYS } from "../util/storage.js";

/** Matches when the system setting asks for dark colors. */
const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)");

/** The button's tooltip for each scheme. */
const TOOLTIP = {
  light: "Showing light colors. Press for dark colors.",
  dark: "Showing dark colors. Press for light colors.",
};

/**
 * The color scheme shown now: the reader's choice if there is one, otherwise the system setting
 * (data-model.md "Active colour scheme").
 * @returns {"light"|"dark"}
 */
export function currentTheme() {
  const chosen = document.documentElement.dataset.theme;
  if (isTheme(chosen)) return chosen;
  return systemPrefersDark.matches ? "dark" : "light";
}

/** The button in the page header, or null if the page has none. */
function themeButton() {
  return document.querySelector("[data-testid='theme-toggle']");
}

/** Shows `theme` on the button: its pressed state and its tooltip. */
function showState(button, theme) {
  button.setAttribute("aria-pressed", String(theme === "dark"));
  button.title = TOOLTIP[theme];
}

/** Updates the button and tells drawings that the shown scheme is now `theme`. */
function announce(theme) {
  const button = themeButton();
  if (button) showState(button, theme);
  document.dispatchEvent(new CustomEvent("themechange", { detail: { theme } }));
}

/**
 * Shows the page in a color scheme, regardless of the system setting, and remembers the choice.
 * If storing fails (for example in private browsing), the choice still holds until the page is
 * closed.
 * @param {"light"|"dark"} theme
 * @returns {void}
 */
export function setTheme(theme) {
  if (!isTheme(theme)) throw new RangeError(`Unknown color scheme "${theme}"`);
  if (theme === currentTheme()) return;
  document.documentElement.dataset.theme = theme;
  announce(theme);
  writePreference(STORAGE_KEYS.theme, theme);
}

/**
 * Starts the button: shows it, matches it to the scheme already shown, switches to the other
 * scheme on every press, and follows the system setting while the reader has made no choice.
 * @returns {void}
 */
export function startThemeToggle() {
  const button = themeButton();
  if (!button) return;
  button.hidden = false;
  showState(button, currentTheme());
  button.addEventListener("click", () => setTheme(currentTheme() === "dark" ? "light" : "dark"));

  // CSS already follows the system setting when no scheme is chosen; only the button and the
  // canvas drawings need to be told.
  systemPrefersDark.addEventListener("change", () => {
    if (!isTheme(document.documentElement.dataset.theme)) announce(currentTheme());
  });
}
