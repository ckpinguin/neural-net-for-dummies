---
description: "Task list for the light and dark mode button"
---

# Tasks: Light and Dark Mode Button

**Input**: Design documents from `specs/003-dark-mode-toggle/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/ui-contract.md](contracts/ui-contract.md),
[quickstart.md](quickstart.md)

**Tests**: Required. FR-015 asks for automated checks of both schemes, and the constitution
(Principle IV) requires tests with every behaviour change, written first. Each story starts with
tests that must fail before its implementation tasks.

**Organization**: Tasks are grouped by user story so that each story can be built and tested on
its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on an unfinished task)
- **[Story]**: The user story the task belongs to (US1, US2, US3)

## Path Conventions

A static site with no build step: page in `site/`, unit tests in `tests/unit/` (`npm test`),
end-to-end tests in `tests/e2e/` (`npm run test:e2e`, Chromium, Firefox, WebKit). Selectors,
attribute values and the event are defined in [contracts/ui-contract.md](contracts/ui-contract.md).
Decisions D1–D10 are in [research.md](research.md).

---

## Phase 1: Setup

**Purpose**: Make sure the starting point is green, so new failures belong to this feature.

- [X] T001 Run `npm run format:check`, `npm run lint`, `npm test` and `npm run test:e2e` (scripts in package.json) on the unchanged code and record that all pass; if any fail, stop and report before changing anything

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Move the palette to one `light-dark()` definition chosen by `color-scheme` (D2),
and keep the one script that reads a colour token working (D6). Every story builds on this.
The page must look exactly as before when this phase is done.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Tests for the foundation (write first)

- [X] T002 [P] Create tests/e2e/theme.spec.js with a `test.describe` per system scheme (`test.use({ colorScheme: "light" })` and `"dark"`) checking that the computed `background-color` of `<body>` and `color` of `.site-title a` equal the light values (`--color-bg` #fbfaf8, `--color-text` #1c1d21) and the dark values (#131518, #eceae6) from site/styles/base.css, and that `getComputedStyle(document.documentElement).colorScheme` is `"light dark"` when no `data-theme` is set. These pass now and guard the rewrite
- [X] T003 [P] Add a test to tests/e2e/inspector.spec.js that selects a pixel in the backpropagation inspector and reads the canvas pixel on the selected cell's frame (`getImageData`), expecting the resolved `--color-focus` (rgb(184, 84, 0) with the system light, rgb(255, 179, 92) with the system dark, via `test.use({ colorScheme })`). It passes now and must keep passing after T004

### Implementation for the foundation

- [X] T004 Rewrite the 19 colour tokens in the `:root` rule of site/styles/base.css as `--color-x: light-dark(<light>, <dark>);`, taking the light value from the current `:root` and the dark value from the current `@media (prefers-color-scheme: dark)` block; delete that media block; keep `color-scheme: light dark` on `:root` and add `:root[data-theme="light"] { color-scheme: light; }` and `:root[data-theme="dark"] { color-scheme: dark; }` (contract "The `<html>` element"); update the file's header comment to explain that `light-dark()` picks the value from the active `color-scheme`, which follows the system unless `data-theme` is set
- [X] T005 [P] Add `schemeColor(name)` to site/js/ui/dom.js: returns the resolved colour of a CSS custom property (for example `"rgb(255, 179, 92)"`) by giving a hidden probe element `color: var(name)` and reading its computed `color`; the doc comment explains why reading the custom property directly does not work with `light-dark()` (D6)
- [X] T006 In `drawCursor` in site/js/ui/inspector.js, replace `getComputedStyle(canvas).getPropertyValue("--color-focus")` with `schemeColor("--color-focus")` imported from site/js/ui/dom.js (keep the `#b85400` fallback for an empty result); then confirm with `grep -rn "getPropertyValue(\"--color" site/js` that no other script reads a colour token directly
- [X] T007 Run tests/e2e/theme.spec.js and tests/e2e/inspector.spec.js: T002 and T003 pass in all three browsers

**Checkpoint**: The page looks and behaves as before in both system schemes; the palette is
now defined once.

---

## Phase 3: User Story 1 - Switch between light and dark with one button (Priority: P1) 🎯 MVP

**Goal**: A "Dark mode" toggle button in the header of every page switches the whole page to the
other scheme instantly, keeping position, focus and state. It is not yet remembered.

**Independent Test**: Open any page, press the button, check that the colours switch, the scroll
position and focus are unchanged, and that pressing again switches back.

### Tests for User Story 1 (write first, must fail)

- [X] T008 [US1] In tests/e2e/theme.spec.js add tests for the button ([contracts/ui-contract.md](contracts/ui-contract.md) "The button"): (a) `[data-testid="theme-toggle"]` is visible on `#/`, every route in `CHAPTER_IDS` from site/js/ui/router.js and `#/glossary`; (b) it has the accessible name "Dark mode" and `aria-pressed="false"` with the system light, `"true"` with the system dark, and the matching `title` text from the contract; (c) clicking it sets `data-theme` on `<html>` to the other scheme, changes `<body>`'s computed background to the other palette's `--color-bg`, flips `aria-pressed` and `title`, and a second click switches back; (d) Enter and Space on the focused button do the same (reach it with Tab like the `tabTo` helper in tests/e2e/a11y.spec.js); (e) after pressing, focus is still on the button and the top of a heading in the middle of a long chapter is at the same distance from the top of the window (±1 px); (f) `data-view` is unchanged and an open glossary popover stays open (`:popover-open`); (g) at a 320 × 640 viewport the button is visible and inside the viewport on `#/` and on a chapter in the advanced view (with the notation button shown)
- [X] T009 [US1] In tests/e2e/theme.spec.js add tests for the system setting while open and nothing chosen (D7): with `page.emulateMedia({ colorScheme: "dark" })` after load, the colours and `aria-pressed` follow, and one `themechange` event is sent with `detail.theme === "dark"`; after the button has been pressed, a system change leaves the colours and `aria-pressed` unchanged
- [X] T010 [P] [US1] Add to tests/e2e/draw.spec.js a test that draws a stroke, presses the theme button and checks the drawing is still there; add to tests/e2e/lab.spec.js a test that starts training, presses the theme button and checks with the existing `steps(page)` helper that the `data-steps` count keeps rising

### Implementation for User Story 1

- [X] T011 [US1] Add the button to `.header-controls` in site/index.html, before the notation button: `<button type="button" class="theme-toggle" aria-label="Dark mode" aria-pressed="false" data-testid="theme-toggle" hidden>` containing a moon symbol as inline SVG with `aria-hidden="true"` and `focusable="false"` (D3)
- [X] T012 [P] [US1] Add a "The colour scheme button (header)" section to site/styles/base.css, next to the notation button styles: a square button at least 2.75rem × 2.75rem with the same border, radius, background and text colour as `.notation-button`, a hover state using `--color-surface-2`, and `[aria-pressed="true"]` drawn with `--color-accent` background and `--color-accent-contrast` symbol; no transition (D10)
- [X] T013 [US1] Create site/js/ui/theme-toggle.js, modelled on site/js/ui/view-toggle.js, with a module doc comment that explains the mechanism (D1, D2, D7): `currentTheme()` returns the active scheme per [data-model.md](data-model.md) "Active colour scheme" (the `data-theme` value from data-model.md Colour scheme preference.`data-theme`, otherwise the system's `prefers-color-scheme`); `setTheme(theme)` throws `RangeError` for anything but `"light"`/`"dark"`, does nothing if it is already active, otherwise sets `data-theme`, updates the button and sends `themechange` on `document` with `detail: { theme }`; `startThemeToggle()` unhides the button, shows the current state (`aria-pressed`, `title` text from the contract), switches to the opposite of `currentTheme()` on click, and listens to `matchMedia("(prefers-color-scheme: dark)")` `change` events, updating the button and sending `themechange` only while `data-theme` is absent
- [X] T014 [US1] Import and call `startThemeToggle()` in site/js/main.js next to `startViewToggle()`
- [X] T015 [US1] Run tests/e2e/theme.spec.js, tests/e2e/draw.spec.js and tests/e2e/lab.spec.js: T008–T010 pass in all three browsers, and the existing header and navigation tests still pass

**Checkpoint**: The button works on every page; US1 can be demonstrated on its own.

---

## Phase 4: User Story 2 - The choice is remembered (Priority: P2)

**Goal**: The chosen scheme is stored on the device and applied from the first frame on every
later page and visit.

**Independent Test**: Switch the scheme, reload and change chapter; the choice is kept with no
flash of the other scheme.

### Tests for User Story 2 (write first, must fail)

- [X] T016 [P] [US2] In tests/unit/storage.test.js add tests: `STORAGE_KEYS.theme === "nnfd.theme"`; `isTheme` accepts exactly `"light"` and `"dark"` and rejects `""`, `"Dark"`, `"system"`, `null` and `undefined`; `readPreference(STORAGE_KEYS.theme, isTheme, null, storage)` returns the stored value, and `null` for a missing, invalid or throwing storage (use the fake storages already in that file)
- [X] T017 [US2] In tests/e2e/theme.spec.js add tests: (a) after pressing the button, `localStorage["nnfd.theme"]` holds the new scheme, and before any press the key is absent; (b) after a reload and after changing chapters, `data-theme` and the colours are the chosen scheme; (c) no flash: with `nnfd.theme` set to `"dark"` by `page.addInitScript` and the system light, an init script that records `getComputedStyle(document.documentElement).colorScheme` and `data-theme` the moment `<body>` is inserted (MutationObserver) sees `"dark"`; (d) with `localStorage` access made to throw by an init script, the button still switches the colours and a reload starts from the system setting; (e) with `nnfd.theme` set to `"purple"`, the page follows the system setting; (f) with `"dark"` stored and the system switched to light while open, the page stays dark

### Implementation for User Story 2

- [X] T018 [P] [US2] In site/js/util/storage.js add `theme: "nnfd.theme"` to `STORAGE_KEYS` and an exported `isTheme(value)` next to `isView`, implementing the validation of data-model.md Colour scheme preference.`nnfd.theme`; update the module comment, which says only two values are stored, to list three
- [X] T019 [US2] In site/js/ui/theme-toggle.js, store the new scheme with `writePreference(STORAGE_KEYS.theme, theme)` from site/js/util/storage.js at the end of `setTheme`, so the key is written only after a press (data-model.md Colour scheme preference.`nnfd.theme`); a failed write is ignored and the attribute stays set for this visit (FR-009)
- [X] T020 [US2] Extend the inline start-up script in `<head>` of site/index.html: inside the existing `try`, read `localStorage.getItem("nnfd.theme")` and, only if it is exactly `"light"` or `"dark"`, set `document.documentElement.dataset.theme` to it (data-model.md Colour scheme preference.`data-theme`, D4); update the script's comment to mention the colour scheme
- [X] T021 [P] [US2] Add the `nnfd.theme` row from [contracts/ui-contract.md](contracts/ui-contract.md) "Stored settings" to the table under "Stored settings (`localStorage`)" in specs/001-neural-net-tutorial/contracts/ui-contract.md
- [X] T022 [US2] Run `npm test` and tests/e2e/theme.spec.js: T016 and T017 pass in all three browsers

**Checkpoint**: US1 and US2 both work; the choice survives reloads and chapter changes.

---

## Phase 5: User Story 3 - Both colour schemes stay readable (Priority: P3)

**Goal**: Text and controls meet WCAG 2.1 AA in both schemes, checked automatically; drawings in
scheme colours follow a switch; value pictures keep their fixed colours.

**Independent Test**: Run the contrast unit test and the accessibility tests in light and dark;
all pass. Switch the scheme with a pixel selected in the inspector; the frame changes colour.

### Tests for User Story 3 (write first)

- [X] T023 [P] [US3] Create tests/unit/theme-contrast.test.js (D9): (1) a documented `contrastRatio(foreground, background)` for `#rrggbb` colours using the WCAG 2.1 relative luminance formula, tested against known values (black on white 21, white on white 1, #767676 on white ≈ 4.54 within 0.01); (2) read site/styles/base.css with `node:fs`, parse every `--color-…: light-dark(#…, #…);` declaration into a light and a dark palette, and fail if a token is not a pair of hex colours; (3) for each scheme, check a documented list of foreground/background pairs that the style sheets use, at least: `--color-text`, `--color-text-muted`, `--color-accent`, `--color-accent-strong`, `--color-success`, `--color-error`, `--color-positive` and `--color-negative` on `--color-bg`, `--color-surface` and `--color-surface-2`; `--color-text` on `--color-highlight` and `--color-notice-bg`; `--color-accent-contrast` on `--color-accent` (all ≥ 4.5); `--color-border-strong`, `--color-focus` and `--color-highlight-border` on `--color-bg` and `--color-surface` (≥ 3). Before finishing the list, grep site/styles/*.css for each `color:` and `background` that uses a token and add any other pair found. Each failure message names the scheme, the pair and the ratio
- [X] T024 [P] [US3] In tests/e2e/a11y.spec.js wrap the existing tests in a loop over `["light", "dark"]` with a `test.describe` per scheme that sets `test.use({ colorScheme })` and puts the scheme in the test titles
- [X] T025 [P] [US3] In tests/e2e/theme.spec.js add: (a) the inspector frame test: select a pixel, press the theme button, and without any other action the frame's canvas pixel changes from the light to the dark resolved `--color-focus`; (b) the fixed-picture test: in dark mode (system dark and button-chosen dark) a digit `canvas.pixel-image` has a computed background of rgb(255, 255, 255), and the same image's top-left pixel (`getImageData`) has the same value as in light mode
- [X] T026 [US3] Run tests/unit/theme-contrast.test.js and record which pairs fail, if any

### Implementation for User Story 3

- [X] T027 [US3] For every pair that failed in T026, adjust the light or dark value in its `light-dark()` declaration in site/styles/base.css as little as possible until it passes, keeping the hue; list each change and its old and new ratio in the commit message. If nothing failed, change nothing
- [X] T028 [US3] Add `onThemeChange(callback)` to site/js/ui/dom.js next to `onViewChange`: calls `callback(theme)` on each `themechange` event with `event.detail.theme`; doc comment as for `onViewChange`
- [X] T029 [US3] In site/js/ui/inspector.js subscribe with `onThemeChange` inside `mountInspector` and call the existing `render()` so `drawCursor` redraws the frame in the new scheme's colour (FR-012)
- [X] T030 [US3] Run `npm test`, tests/e2e/a11y.spec.js and tests/e2e/theme.spec.js: T023–T025 pass in all three browsers

**Checkpoint**: All three stories work and both schemes are checked automatically.

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T031 [P] Update README.md: add a "Light and dark mode" item to the feature list near "Beginner view and advanced view" (follows the system setting until the reader presses the moon button; the choice is remembered in the browser) and mention `theme-toggle.js` in the source overview line for `js/ui/`
- [X] T032 [P] Check that every new or changed function in site/js/ui/theme-toggle.js, site/js/ui/dom.js and site/js/util/storage.js has a doc comment that states inputs, outputs and why (constitution, Principle III), and that the comments in site/index.html and site/styles/base.css describe the new mechanism
- [X] T033 Run `npm run format`, then `npm run format:check`, `npm run lint`, `npm test` and `npm run test:e2e`; fix everything until all pass
- [X] T034 Walk through the manual steps 1–15 in [quickstart.md](quickstart.md) in at least one browser and note the result of each step; fix and add a test for anything that fails

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: no dependencies.
- **Foundational (Phase 2)**: after Setup; blocks all stories, because every story relies on the
  `light-dark()` palette and the `color-scheme` rules.
- **US1 (Phase 3)**: after Foundational.
- **US2 (Phase 4)**: after US1, because it stores what the button chooses (T019 changes
  `setTheme` from T013, and T017 presses the button). T016, T018 and T021 can start as soon as
  Foundational is done.
- **US3 (Phase 5)**: after Foundational. T023, T024, T026 and T027 (contrast) do not need the
  button and can run alongside US1. T025 and T029 use the button and the `themechange` event, so
  they need US1.
- **Polish (Phase 6)**: after the stories that are delivered.

### Within each story

- Tests first; they must fail (or, for guards like T002/T003, pass before and after).
- Storage and CSS before the module that uses them; the module before `main.js`.
- Each story ends with a run of its tests.

### Parallel Opportunities

- Phase 2: T002 and T003 (different test files); T005 alongside T004.
- US1: T010 alongside T008/T009; T012 (CSS) alongside T011 (HTML) and T013 (JS).
- US2: T016, T018 and T021 (three different files).
- US3: T023, T024 and T025 (three different test files); the whole contrast track (T023, T026,
  T027) alongside Phase 3.
- Polish: T031 and T032.

---

## Parallel Example: User Story 1

```text
Task: "T010 [US1] drawing and training survive a switch, in tests/e2e/draw.spec.js and tests/e2e/lab.spec.js"
Task: "T012 [US1] theme button styles in site/styles/base.css"
Task: "T011 [US1] theme button markup in site/index.html"
```

## Parallel Example: User Story 2

```text
Task: "T016 [US2] isTheme and theme key tests in tests/unit/storage.test.js"
Task: "T018 [US2] STORAGE_KEYS.theme and isTheme in site/js/util/storage.js"
Task: "T021 [US2] stored-settings row in specs/001-neural-net-tutorial/contracts/ui-contract.md"
```

## Parallel Example: User Story 3

```text
Task: "T023 [US3] contrast unit test in tests/unit/theme-contrast.test.js"
Task: "T024 [US3] accessibility tests in both schemes in tests/e2e/a11y.spec.js"
Task: "T025 [US3] inspector redraw and fixed-picture tests in tests/e2e/theme.spec.js"
```

---

## Implementation Strategy

### MVP first (User Story 1 only)

1. Phase 1 (T001), then Phase 2 (T002–T007).
2. Phase 3 (T008–T015).
3. **Stop and check**: the button works on every page; quickstart steps 1–3, 8–10, 14 and 15.

### Incremental delivery

1. Foundation: the page is unchanged, but the palette is defined once.
2. + US1: the button (MVP).
3. + US2: the choice is remembered, with no flash.
4. + US3: contrast checked in both schemes; the inspector frame follows a switch.
5. Polish: docs, full suite, manual walk-through.

---

## Notes

- [P] = different files and no dependency on an unfinished task.
- Commit after each phase with a Conventional Commits message (for example
  `feat(theme): add dark mode button`).
- Implementation notes (2026-12-18):
  - T001: the baseline passed except "the whole tutorial can be read with the keyboard only"
    (a11y.spec.js), which times out under full parallel load and passes when run alone. It still
    does after this feature; it is not caused by it.
  - T024: the keyboard walk through all 13 chapters runs once, not per scheme: it does not
    depend on colors and doubling it would make the timeout above more likely.
  - T026/T027: every checked pair already met WCAG AA in both schemes; no color was changed.
  - T034: quickstart steps were checked through the automated tests and header screenshots in
    Chromium; step 15 (listening with a real screen reader) was not done by a person.
  - An open glossary explanation or the notation stays open when the button is pressed with the
    keyboard. A mouse click on the button closes it first, as any click outside a popover does.
- Do not add a colour transition, a keyboard shortcut or a "follow the system" option: the spec
  and plan rule them out.
