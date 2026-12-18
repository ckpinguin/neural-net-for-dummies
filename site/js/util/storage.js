/**
 * Remembered settings, kept in the browser's localStorage (contracts/ui-contract.md
 * "Stored settings").
 *
 * Only three values are ever stored: the chosen view, the last chapter and the chosen color
 * scheme (spec 003). localStorage can be
 * missing or throw (private browsing, blocked cookies, a full quota), so every access is
 * wrapped and falls back to a default. The page always works without storage.
 */

/** The only keys this site writes. */
export const STORAGE_KEYS = {
  view: "nnfd.view",
  lastChapter: "nnfd.lastChapter",
  theme: "nnfd.theme",
};

/**
 * Whether a value is a valid view name.
 * @param {unknown} value
 * @returns {boolean}  true for "beginner" or "advanced"
 */
export function isView(value) {
  return value === "beginner" || value === "advanced";
}

/**
 * Whether a value is a valid color scheme. Anything else stored under STORAGE_KEYS.theme counts
 * as "no choice", and the page follows the system setting (spec 003 FR-009).
 * @param {unknown} value
 * @returns {boolean}  true for "light" or "dark"
 */
export function isTheme(value) {
  return value === "light" || value === "dark";
}

/** Returns window.localStorage, or null if the browser refuses access to it. */
function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads a stored setting.
 *
 * @param {string} key  one of STORAGE_KEYS
 * @param {(value: string) => boolean} validate  returns true if a stored value may be used
 * @param {*} fallback  returned when the value is missing, invalid or unreadable
 * @param {{getItem: Function}|null} [storage]  defaults to localStorage
 * @returns {*} the stored value or the fallback
 */
export function readPreference(key, validate, fallback, storage = defaultStorage()) {
  if (!storage) return fallback;
  try {
    const value = storage.getItem(key);
    return value !== null && validate(value) ? value : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Stores a setting. Failures are ignored, because a setting that is not remembered is harmless.
 *
 * @param {string} key  one of STORAGE_KEYS
 * @param {string} value
 * @param {{setItem: Function}|null} [storage]  defaults to localStorage
 * @returns {boolean}  true if the value was stored
 */
export function writePreference(key, value, storage = defaultStorage()) {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
