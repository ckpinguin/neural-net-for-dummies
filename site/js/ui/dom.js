/**
 * Small helpers shared by the figures and tools for building page content.
 *
 * Numbers are shown in <span class="num" data-number="…"> elements that keep the exact value.
 * When the reader switches between the beginner view (3 significant digits) and the advanced
 * view (6), refreshNumbers() rewrites just those spans. A tool's other state stays as it is,
 * including which <details> are open (FR-008).
 */

import { formatNumber, precisionLabel } from "../util/format.js";

/**
 * The view currently shown.
 * @returns {"beginner"|"advanced"}
 */
export function currentView() {
  return document.documentElement.dataset.view === "advanced" ? "advanced" : "beginner";
}

/**
 * Calls `callback(view)` every time the reader switches views (the `viewchange` event).
 * @param {(view: "beginner"|"advanced") => void} callback
 */
export function onViewChange(callback) {
  document.addEventListener("viewchange", () => callback(currentView()));
}

/**
 * Calls `callback(theme)` every time the page switches between light and dark colors (the
 * `themechange` event from theme-toggle.js). Drawings on a <canvas> that use scheme colors
 * redraw here; everything styled with CSS switches by itself.
 * @param {(theme: "light"|"dark") => void} callback
 */
export function onThemeChange(callback) {
  document.addEventListener("themechange", (event) => callback(event.detail.theme));
}

/**
 * The color a CSS color token has right now, in the active color scheme.
 *
 * The tokens in base.css are written as light-dark(<light>, <dark>). Reading a token with
 * getPropertyValue() returns that text unchanged, which a canvas cannot use. Giving an element
 * `color: var(token)` makes the browser resolve it to one plain color, so this reads the
 * computed color of a hidden probe element instead.
 *
 * @param {string} name  a custom property from base.css, e.g. "--color-focus"
 * @returns {string}  the resolved color, e.g. "rgb(184, 84, 0)"
 */
export function schemeColor(name) {
  const probe = document.createElement("span");
  probe.hidden = true;
  probe.style.color = `var(${name})`;
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  return color;
}

/**
 * Creates an element.
 *
 * @param {string} tag  e.g. "div"
 * @param {object} [attributes]  attribute name → value; `class` sets the class list, `text`
 *   sets the text content; false/null/undefined values are skipped
 * @param {...(Node|string)} children
 * @returns {HTMLElement}
 */
export function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (name === "text") node.textContent = value;
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  node.append(
    ...children.filter((child) => child !== null && child !== undefined && child !== false),
  );
  return node;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * Creates an SVG element.
 * @param {string} tag  e.g. "line"
 * @param {object} [attributes]  attribute name → value
 * @param {string} [text]  text content
 * @returns {SVGElement}
 */
export function svgElement(tag, attributes = {}, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * A number formatted for the current view, which follows later view changes.
 * @param {number} value
 * @param {object} [attributes]  extra attributes for the span
 * @returns {HTMLSpanElement}
 */
export function numberSpan(value, attributes = {}) {
  const span = element("span", { ...attributes, class: `num ${attributes.class ?? ""}`.trim() });
  span.dataset.number = String(value);
  span.textContent = formatNumber(value, currentView()).text;
  return span;
}

/**
 * Rewrites every number span and precision label inside `root` for the given view.
 * @param {ParentNode} root
 * @param {"beginner"|"advanced"} [view]
 */
export function refreshNumbers(root, view = currentView()) {
  for (const span of root.querySelectorAll(".num[data-number]")) {
    span.textContent = formatNumber(Number(span.dataset.number), view).text;
  }
  for (const label of root.querySelectorAll(".precision-label")) {
    label.textContent = precisionLabel(view);
  }
}

/**
 * The sentence that states how numbers are rounded, e.g. "Numbers are rounded to 3
 * significant digits." It follows view changes through refreshNumbers().
 * @returns {HTMLParagraphElement}
 */
export function precisionNote() {
  return element(
    "p",
    { class: "precision-note" },
    "Numbers are ",
    element("span", { class: "precision-label", text: precisionLabel(currentView()) }),
    ".",
  );
}

/**
 * Shows a short status message in a container while its data loads, then calls `render` with the
 * loaded values. If loading fails, the message explains that instead.
 *
 * `data-ready="true"` is set on the container once `render` has finished (the end-to-end tests
 * wait for it).
 *
 * @param {HTMLElement} container
 * @param {Promise<any>[]} promises  data the figure needs
 * @param {(...values: any[]) => (void|Promise<void>)} render
 * @returns {Promise<void>}
 */
export async function renderWhenLoaded(container, promises, render) {
  const status = element("p", {
    class: "figure-status",
    role: "status",
    text: "Loading the digits…",
  });
  container.replaceChildren(status);
  try {
    const values = await Promise.all(promises);
    container.replaceChildren();
    await render(...values);
    container.dataset.ready = "true";
  } catch (error) {
    console.error(error);
    container.replaceChildren(status);
    status.textContent = `This figure could not be shown: ${error.message}`;
  }
}
