/**
 * The glossary (FR-005, research R13).
 *
 * Every definition is written once in index.html, as an element with the `popover` attribute
 * and an id like `g-weight`. A term in the text is a `<button class="term" popovertarget="g-…">`,
 * so the browser opens the definition on top of the page, without any script, without changing
 * the URL and without scrolling. <kbd>Esc</kbd> or a click outside closes it.
 *
 * This module adds two things:
 * - it builds the alphabetical list on the glossary page (#/glossary) from those definitions;
 * - in browsers without popover support, a term button goes to the glossary page instead and
 *   moves keyboard focus to that term's entry.
 */

/** Whether the browser supports the HTML popover attribute. */
function supportsPopover() {
  return typeof HTMLElement.prototype.showPopover === "function";
}

/** The entry id on the glossary page for a definition id: "g-weight" → "entry-weight". */
const entryIdFor = (definitionId) => `entry-${definitionId.replace(/^g-/, "")}`;

/**
 * Builds the glossary page from the definitions and, if needed, turns on the fallback for
 * browsers without popovers.
 * @returns {void}
 */
export function startGlossary() {
  const definitions = [...document.querySelectorAll(".glossary-definitions [popover]")];
  buildGlossaryPage(definitions);
  if (!supportsPopover()) useGlossaryPageInstead(definitions);
}

/**
 * Fills `[data-glossary-list]` with every term, in alphabetical order. Each entry copies the
 * definition's paragraphs, so the view switch shows and hides the same parts there too.
 * @param {HTMLElement[]} definitions
 */
function buildGlossaryPage(definitions) {
  const list = document.querySelector("[data-glossary-list]");
  if (!list) return;
  const sorted = definitions
    .map((definition) => ({
      definition,
      term: definition.querySelector("dfn")?.textContent.trim() ?? definition.id,
    }))
    .sort((a, b) => a.term.localeCompare(b.term, "en", { sensitivity: "base" }));

  const dl = document.createElement("dl");
  dl.className = "glossary-entries";
  for (const { definition, term } of sorted) {
    const dt = document.createElement("dt");
    dt.id = entryIdFor(definition.id);
    dt.tabIndex = -1;
    dt.textContent = term;
    const dd = document.createElement("dd");
    for (const paragraph of definition.querySelectorAll("p")) dd.append(paragraph.cloneNode(true));
    dl.append(dt, dd);
  }
  list.replaceChildren(dl);
}

/**
 * Fallback for browsers without popover support: term buttons open the glossary page and focus
 * the term's entry, and the definitions themselves stay hidden.
 * @param {HTMLElement[]} definitions
 */
function useGlossaryPageInstead(definitions) {
  for (const definition of definitions) definition.hidden = true;

  let pendingEntry = null;
  const focusEntry = (entryId) => {
    const entry = document.getElementById(entryId);
    if (!entry) return;
    entry.scrollIntoView({ block: "center" });
    entry.focus({ preventScroll: true });
  };

  // The router focuses the page heading when the glossary opens; focus the entry after that.
  document.addEventListener("chapterchange", (event) => {
    if (event.detail.chapterId !== "glossary" || !pendingEntry) return;
    const entryId = pendingEntry;
    pendingEntry = null;
    setTimeout(() => focusEntry(entryId), 0);
  });

  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("button.term[popovertarget]");
    if (!button) return;
    event.preventDefault();
    const entryId = entryIdFor(button.getAttribute("popovertarget"));
    if (location.hash === "#/glossary") {
      focusEntry(entryId);
    } else {
      pendingEntry = entryId;
      location.hash = "#/glossary";
    }
  });
}
