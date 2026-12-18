# Implementation Plan: Light and Dark Mode Button

**Branch**: `003-dark-mode-toggle` | **Date**: 2026-12-18 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/003-dark-mode-toggle/spec.md`

## Summary

Add a "Dark mode" toggle button to the page header. It lets readers override the system's colour
scheme, remembers the choice, and applies it before the first paint. Technically, a
`data-theme="light|dark"` attribute on `<html>` sets the CSS `color-scheme` property. Every
colour token in `base.css` is defined once with `light-dark()`, so the palette and the
browser's own controls follow the active scheme. Until the reader presses the button, the
attribute is absent and the page follows the system setting exactly as it does today. The choice
is stored as `nnfd.theme` with the existing storage helpers. A `themechange` event lets
canvas drawings in scheme colours redraw; today that is only the inspector's selected-pixel
frame. Contrast is checked in both schemes by a new dependency-free unit test, and the
accessibility tests run with the system set to light and to dark.

## Technical Context

**Language/Version**: JavaScript (ES2022 modules), HTML, CSS. No build step (spec 001, R1).

**Primary Dependencies**: None at runtime. Dev: Prettier, ESLint, Playwright (unchanged). No new
dependency.

**Storage**: `localStorage` key `nnfd.theme` (`"light"`/`"dark"`), through
`site/js/util/storage.js`.

**Testing**: `node --test` for unit tests (`tests/unit/`), Playwright in Chromium, Firefox and
WebKit for end-to-end tests (`tests/e2e/`).

**Target Platform**: Current and previous major versions of Chrome, Edge, Firefox and Safari,
desktop and mobile (spec 001, R20). `light-dark()` needs Chrome/Edge 123, Firefox 120, Safari
17.5, all inside that window (research D2).

**Project Type**: Static single-page web tutorial (`site/`), no server code.

**Performance Goals**: The whole page shows the new scheme within 0.1 s of pressing (SC-001);
the stored scheme is applied before the first paint (SC-002).

**Constraints**: Works offline, no network requests (spec 001, FR-029/FR-030). WCAG 2.1 AA in
both schemes (FR-010). Header fits at 320 CSS px (FR-001). No transitions (FR-014).

**Scale/Scope**: 1 button, 1 new module of about 80 lines, 19 colour tokens rewritten in place,
1 caller changed (inspector), 1 new unit test file, 1 new end-to-end spec, 1 extended
end-to-end spec.

## Constitution Check

_GATE: Must pass before Phase 0 research. Re-check after Phase 1 design._

| Principle | Check | Pre-design | Post-design |
| --- | --- | --- | --- |
| I. Minimal Dependencies | No new runtime or dev dependency. Contrast is checked with a small WCAG function instead of axe-core (D9). | ✅ | ✅ |
| II. Standard Tooling | Uses only the existing `npm test`, Playwright, ESLint and Prettier commands; CI unchanged. | ✅ | ✅ |
| III. Clarity Over Cleverness | One attribute and one CSS property choose the palette; each token lists its light and dark value side by side. The new module and helpers get doc comments that say why (for example why `schemeColor` uses a probe). | ✅ | ✅ |
| IV. Test-Verified Correctness | Unit tests: `isTheme`, storage key, contrast function against known values, every token pair in both schemes. E2E: button, storage, blocked storage, no flash, system changes, inspector redraw, a11y in both schemes. Tests are written first. No randomness involved. | ✅ | ✅ |
| V. Simplicity & Incremental Delivery | Two-state button (no "system" option), no colour transition, no shortcut. Delivered in three slices matching US1–US3. The `themechange` event mirrors the existing `viewchange` event, not a new abstraction. | ✅ | ✅ |
| Documentation gate | README's feature list and spec 001's stored-settings table are updated in the same change. | ✅ | ✅ |
| Security | Nothing leaves the device; no new dependency to audit. | ✅ | ✅ |

No violations, so there is no Complexity Tracking table.

## Project Structure

### Documentation (this feature)

```text
specs/003-dark-mode-toggle/
├── plan.md              # This file
├── research.md          # Phase 0: decisions D1–D10
├── data-model.md        # Phase 1: the preference and its states
├── quickstart.md        # Phase 1: automated checks and manual walk-through
├── contracts/
│   └── ui-contract.md   # Phase 1: button, attribute, event, stored setting
├── checklists/
│   └── requirements.md  # Spec quality checklist (from /speckit-specify)
└── tasks.md             # Phase 2 output (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
site/
├── index.html                 # CHANGED: button in .header-controls; head script applies nnfd.theme
├── styles/
│   └── base.css               # CHANGED: tokens via light-dark(); color-scheme per data-theme;
│                              #          media query removed; .theme-toggle styles
└── js/
    ├── main.js                # CHANGED: calls startThemeToggle()
    ├── ui/
    │   ├── theme-toggle.js    # NEW: button, setTheme(), system-change listener, themechange
    │   ├── dom.js             # CHANGED: onThemeChange(), schemeColor()
    │   └── inspector.js       # CHANGED: cursor colour via schemeColor(); redraw on themechange
    └── util/
        └── storage.js         # CHANGED: STORAGE_KEYS.theme, isTheme()

tests/
├── unit/
│   ├── storage.test.js        # CHANGED: isTheme(), theme key round trip and fallbacks
│   └── theme-contrast.test.js # NEW: WCAG contrast function; all token pairs, both schemes
└── e2e/
    ├── theme.spec.js          # NEW: button, persistence, first paint, system changes, redraw
    └── a11y.spec.js           # CHANGED: runs with colorScheme "light" and "dark"

specs/001-neural-net-tutorial/contracts/ui-contract.md   # CHANGED: stored-settings row
README.md                                                # CHANGED: feature list mentions the button
```

**Structure Decision**: The existing single static site layout (`site/`, `tests/unit`,
`tests/e2e`) is kept. The new module follows the pattern of `site/js/ui/view-toggle.js`: a
`start…()` function called from `main.js`, and a setter that updates the `<html>` attribute,
the control, storage and an event.

## Delivery Slices

1. **US1, the button (P1)**: CSS token rewrite and `color-scheme` rules, button markup and
   styles, `theme-toggle.js` without storage, E2E for switching, focus, scroll, phone width.
2. **US2, remembering (P2)**: `nnfd.theme` in `storage.js` and in the head script, E2E for
   reload, chapter change, no flash, blocked storage, system change with and without a choice.
3. **US3, readable in both (P3)**: contrast unit test (fix any token that fails), `a11y.spec.js`
   in both schemes, `schemeColor`/`onThemeChange` and the inspector redraw, fixed-colour picture
   check.

## Risks

| Risk | Mitigation |
| --- | --- |
| A token pair fails 4.5:1 once it is checked automatically | The palette comment already claims AA; the new test will show any gap, and the colour is adjusted in that slice. |
| Header overflows at 320 px in the advanced view (three controls) | Square icon button; the E2E test checks visibility at 320 px in both views. `.header-controls` already wraps. |
| Another script reads a colour token with `getPropertyValue` | Only `inspector.js` does today (checked with grep). The contract says to use `schemeColor()`. |
