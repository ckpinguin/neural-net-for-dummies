/**
 * Hash-based navigation between the chapters (contracts/ui-contract.md "Routes", research R12).
 *
 * The whole tutorial is one page. With JavaScript on, one chapter is shown at a time and the
 * URL hash names it, e.g. `#/forward-pass`. That gives every chapter a stable link, keeps the
 * browser's back and forward buttons working, and keeps tools such as a running training session
 * alive while the reader moves between chapters.
 *
 * Routes: `#/` (start page), `#/<chapter-id>`, `#/<chapter-id>/<section-anchor>`, `#/glossary`.
 * Anything else that starts with `#/` shows the start page with a "not found" notice. A hash
 * without the slash (such as the skip link's `#main`) is an ordinary in-page link and is left
 * to the browser.
 */

import { readPreference, writePreference, STORAGE_KEYS } from "../util/storage.js";

/** The chapter ids in reading order (data-model.md "Chapter"). */
export const CHAPTER_IDS = [
  "problem",
  "images-as-numbers",
  "neuron",
  "layers",
  "forward-pass",
  "loss",
  "gradient-descent",
  "backpropagation",
  "weight-update",
  "training-loop",
  "evaluation",
  "try-it",
  "next-steps",
];

/**
 * Whether a value is one of the 13 chapter ids.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isChapterId(value) {
  return CHAPTER_IDS.includes(value);
}

/**
 * Reads a location hash.
 *
 * @param {string} hash  e.g. "#/backpropagation/chain-rule"
 * @returns {{kind: "start"} | {kind: "glossary"} | {kind: "anchor"} |
 *           {kind: "chapter", chapterId: string, sectionAnchor: string|null} |
 *           {kind: "unknown", path: string}}
 */
export function parseRoute(hash) {
  if (hash === "" || hash === "#" || hash === "#/") return { kind: "start" };
  if (!hash.startsWith("#/")) return { kind: "anchor" };

  let parts;
  try {
    parts = hash.slice(2).split("/").map(decodeURIComponent);
  } catch {
    return { kind: "unknown", path: hash.slice(1) };
  }
  const [first, second = null, ...rest] = parts;
  if (first === "glossary" && second === null) return { kind: "glossary" };
  if (isChapterId(first) && rest.length === 0) {
    return { kind: "chapter", chapterId: first, sectionAnchor: second || null };
  }
  return { kind: "unknown", path: hash.slice(1) };
}

/** The route that is currently shown, so "anchor" hashes can keep it. */
let currentRoute = null;

/**
 * Starts the router: shows the section for the current hash and follows later hash changes.
 * Sends a `chapterchange` event on `document` whenever a different chapter (or page) is shown,
 * with `detail = { chapterId, previousChapterId }` ("start" and "glossary" for those pages).
 * @returns {void}
 */
export function startRouter() {
  setUpContentsDisclosure();
  window.addEventListener("hashchange", () => showRoute(parseRoute(location.hash)));
  showRoute(parseRoute(location.hash), { initial: true });
}

/**
 * Shows the section for a route and updates the navigation around it.
 * @param {ReturnType<typeof parseRoute>} route
 * @param {{initial?: boolean}} [options]
 */
function showRoute(route, { initial = false } = {}) {
  if (route.kind === "anchor") {
    // An in-page link: keep the current chapter. On first load, show the start page.
    if (currentRoute) return;
    route = { kind: "start" };
  }

  const pageId =
    route.kind === "chapter" ? route.chapterId : route.kind === "glossary" ? "glossary" : "start";
  const previousPageId = currentRoute ? pageIdOf(currentRoute) : null;
  currentRoute = route;

  for (const section of document.querySelectorAll("main > section")) {
    section.classList.toggle("is-active", section.id === pageId);
  }
  updateNotFoundNotice(route);
  updateContentsLinks(pageId);
  updatePager(route.kind === "chapter" ? route.chapterId : null);
  updateContinueLink();
  updateDocumentTitle(pageId);

  if (route.kind === "chapter") writePreference(STORAGE_KEYS.lastChapter, route.chapterId);

  if (pageId !== previousPageId) {
    document.dispatchEvent(
      new CustomEvent("chapterchange", {
        detail: { chapterId: pageId, previousChapterId: previousPageId },
      }),
    );
  }
  revealTarget(route, pageId, { initial, pageChanged: pageId !== previousPageId });
}

/** The section id shown for a route. */
function pageIdOf(route) {
  if (route.kind === "chapter") return route.chapterId;
  if (route.kind === "glossary") return "glossary";
  return "start";
}

/**
 * Scrolls to the right place and moves keyboard focus to the new page's heading, so screen
 * readers announce the change. A section anchor scrolls to that section instead.
 */
function revealTarget(route, pageId, { initial, pageChanged }) {
  const anchor =
    route.kind === "chapter" && route.sectionAnchor
      ? document.getElementById(route.sectionAnchor)
      : null;
  if (anchor && document.getElementById(pageId)?.contains(anchor)) {
    anchor.scrollIntoView({ block: "start" });
    return;
  }
  if (!pageChanged) return;
  window.scrollTo(0, 0);
  if (!initial) {
    const heading = document.querySelector(`#${CSS.escape(pageId)} h2`);
    heading?.focus({ preventScroll: true });
  }
}

/** Shows the "page not found" notice on the start page for unknown routes. */
function updateNotFoundNotice(route) {
  const notice = document.querySelector("[data-testid='route-notice']");
  if (!notice) return;
  notice.hidden = route.kind !== "unknown";
  if (route.kind === "unknown") {
    notice.textContent =
      `There is no page called "${route.path}". You are on the start page; ` +
      "choose a chapter from the table of contents.";
  }
}

/** Marks the current chapter in the table of contents. */
function updateContentsLinks(pageId) {
  for (const link of document.querySelectorAll("nav.toc a[href^='#/']")) {
    const route = parseRoute(link.getAttribute("href"));
    const linkPageId = route.kind === "chapter" ? route.chapterId : route.kind;
    if (linkPageId === pageId) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
}

/** The title (h2 text) of a chapter, read from the page. */
function chapterTitle(chapterId) {
  return document.querySelector(`#${chapterId} h2`)?.textContent.trim() ?? chapterId;
}

/**
 * Updates the previous/next links and the "Chapter n of 13" progress indicator below the
 * chapter (FR-002). They are hidden on the start page and the glossary.
 * @param {string|null} chapterId
 */
function updatePager(chapterId) {
  const pager = document.querySelector("[data-testid='chapter-pager']");
  if (!pager) return;
  pager.hidden = chapterId === null;
  if (chapterId === null) return;

  const position = CHAPTER_IDS.indexOf(chapterId); // 0-based
  const previousId = CHAPTER_IDS[position - 1];
  const nextId = CHAPTER_IDS[position + 1];
  const previousLink = pager.querySelector("[data-testid='chapter-prev']");
  const nextLink = pager.querySelector("[data-testid='chapter-next']");

  previousLink.hidden = !previousId;
  if (previousId) {
    previousLink.href = `#/${previousId}`;
    previousLink.querySelector("[data-title]").textContent = chapterTitle(previousId);
  }
  nextLink.hidden = !nextId;
  if (nextId) {
    nextLink.href = `#/${nextId}`;
    nextLink.querySelector("[data-title]").textContent = chapterTitle(nextId);
  }
  pager.querySelector("[data-testid='chapter-progress']").textContent =
    `Chapter ${position + 1} of ${CHAPTER_IDS.length}`;
  const bar = pager.querySelector("progress");
  bar.max = CHAPTER_IDS.length;
  bar.value = position + 1;
}

/** Offers "continue where you left off" on the start page when a last chapter is stored. */
function updateContinueLink() {
  const link = document.querySelector("[data-testid='continue-reading']");
  if (!link) return;
  const lastChapter = readPreference(STORAGE_KEYS.lastChapter, isChapterId, null);
  link.hidden = lastChapter === null;
  if (lastChapter) {
    link.href = `#/${lastChapter}`;
    link.textContent = `Continue with “${chapterTitle(lastChapter)}”`;
  }
}

/** Puts the current chapter in the browser tab's title. */
function updateDocumentTitle(pageId) {
  const siteName = "Neural Net for Dummies";
  if (pageId === "start") document.title = `${siteName}: how a network learns to read digits`;
  else if (pageId === "glossary") document.title = `Glossary · ${siteName}`;
  else document.title = `${chapterTitle(pageId)} · ${siteName}`;
}

/**
 * The table of contents sits in a <details> element. On narrow screens it starts closed, so
 * it does not push the chapter down; on wide screens it is always open as a sidebar.
 */
function setUpContentsDisclosure() {
  const disclosure = document.querySelector("nav.toc details");
  if (!disclosure) return;
  const wide = window.matchMedia("(min-width: 60rem)");
  const apply = () => {
    disclosure.open = wide.matches;
  };
  apply();
  wide.addEventListener("change", apply);
  // On narrow screens, close the contents again after a chapter was picked.
  disclosure.addEventListener("click", (event) => {
    if (!wide.matches && event.target.closest("a")) disclosure.open = false;
  });
}
