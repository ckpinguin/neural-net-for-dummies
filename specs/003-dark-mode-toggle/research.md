# Research: Light and Dark Mode Button

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-18

The tutorial already has a light and a dark palette in `site/styles/base.css`. Today the dark
palette is chosen only through `@media (prefers-color-scheme: dark)`, nothing in the page can
override that, and no test runs in dark mode. These decisions describe how the reader's choice
can override the system setting with as little new code as possible.

## D1. Where the active colour scheme is recorded

- **Decision**: A `data-theme` attribute on `<html>` with the value `"light"` or `"dark"`. When
  it is absent, the page follows the system setting.
- **Rationale**: The chosen view already works this way (`data-view` on `<html>`). One attribute
  on the root element is enough for CSS to pick the colours and for scripts to read the current
  state, and it can be set by the inline start-up script before the first paint (D4).
- **Alternatives considered**:
  - A class (`.theme-dark`): works too, but `data-view` already set the pattern for a setting
    with named values.
  - Always setting the attribute, also to the system's value: then the page could no longer tell
    "the reader chose light" from "the system is light", which FR-005 and FR-006 need.

## D2. How CSS selects the palette

- **Decision**: Define each colour token once with the CSS `light-dark()` function, for example
  `--color-bg: light-dark(#fbfaf8, #131518);`, and choose the scheme with the `color-scheme`
  property:
  - `:root { color-scheme: light dark; }` follows the system (unchanged);
  - `:root[data-theme="light"] { color-scheme: light; }`;
  - `:root[data-theme="dark"] { color-scheme: dark; }`.

  The `@media (prefers-color-scheme: dark)` block is removed.
- **Rationale**:
  - Each colour pair is written once, on one line, so the light and dark values of a token can
    never drift apart, and the token list stays as easy to read as now.
  - `color-scheme` also switches the browser's own scroll bars and form fields, which FR-013
    needs; the media query alone never did that for a reader's choice.
  - `light-dark()` is supported in Chrome/Edge 123+, Firefox 120+ and Safari 17.5+, all well
    inside the browser support of spec 001 (research R20: current and previous major versions).
  - No JavaScript is needed to follow the system setting: CSS does it when `data-theme` is absent.
- **Alternatives considered**:
  - Keep the media query and add a second copy of the dark palette for
    `:root[data-theme="dark"]`, plus `:root:not([data-theme="light"])` inside the media query: works
    in older browsers, but the 19 dark colours would be written twice and could drift apart.
  - Always set `data-theme` from JavaScript, also to the system value, and drop the media query:
    needs a script to follow the system setting and breaks D1's distinction.
- **Consequence**: The value of an unregistered custom property is read back as written, so
  `getComputedStyle(element).getPropertyValue("--color-focus")` returns the text
  `light-dark(#b85400, #ffb35c)`, which a canvas cannot use. The inspector reads that variable
  today (`site/js/ui/inspector.js`, `drawCursor`). See D6.

## D3. The control

- **Decision**: A `<button type="button">` in `.header-controls`, before the notation button,
  with `aria-pressed="true"` when dark colours are shown and `"false"` when light colours are
  shown, the accessible name "Dark mode", a moon symbol (inline SVG, `aria-hidden="true"`) and a
  tooltip that names the active scheme and what pressing does. When pressed, it is drawn in the
  accent colour, like the "on" state of the view switch.
- **Rationale**:
  - A toggle button with `aria-pressed` is the standard pattern for a setting that is on or off.
    Screen readers announce "Dark mode, toggle button, pressed" or "not pressed", which tells the
    reader which scheme is active (FR-003).
  - A single symbol saves header width. The header already holds the title, the view switch and,
    in the advanced view, the notation button, and must still fit at phone width (FR-001).
    The button is square, the same 2.75rem height as the other header controls.
  - A fixed label ("Dark mode") with a pressed state avoids the familiar confusion of a sun/moon
    icon that may mean either "now" or "switch to".
- **Alternatives considered**:
  - A second `role="switch"` like the view switch, with "Light" and "Dark" written beside a track:
    clear, but takes about as much width as the view switch and would not fit beside it on a
    phone.
  - Separate "Light" and "Dark" buttons, or a three-way menu with "System": rejected in the spec
    (Assumptions) to keep the control as simple as the view switch.
  - A keyboard shortcut like Alt+V: not requested; the spec leaves it out.

## D4. Applying the stored choice before the first paint

- **Decision**: Extend the existing inline script in `<head>` of `site/index.html`, which already
  applies the stored view, to also read `nnfd.theme` and set `data-theme` when the value is
  `"light"` or `"dark"`, inside the same `try`/`catch`.
- **Rationale**: The script runs before the stylesheets are applied to any content, so the page
  is drawn in the chosen colours from the first frame (FR-008, SC-002). Reusing the existing
  script and its error handling adds no new start-up step.
- **Alternatives considered**: Setting the attribute from the module script: modules are
  deferred, so the first frame would show the system's colours and then flash.

## D5. Storing the choice

- **Decision**: Add the key `nnfd.theme` with the values `"light"` or `"dark"` to `STORAGE_KEYS`
  in `site/js/util/storage.js`, with a validator `isTheme()` next to `isView()`, and store it with
  the existing `writePreference()`. Nothing is stored until the reader presses the button.
- **Rationale**: The existing helpers already handle missing, invalid and blocked storage
  (FR-009). The value stays in the browser (FR-007). Spec 001's "Stored settings" table grows by
  one row (see [contracts/ui-contract.md](contracts/ui-contract.md)).
- **Alternatives considered**: A cookie: would be sent to the server with every request,
  contrary to FR-007, and needs more code.

## D6. Colours drawn by scripts follow the scheme

- **Decision**:
  1. Add a helper `schemeColor(name)` to `site/js/ui/dom.js` that returns the resolved colour of
     a token (for example `"rgb(255, 179, 92)"`), by setting `color: var(name)` on a hidden probe
     element and reading its computed `color`. The inspector uses it instead of reading the
     custom property directly.
  2. Whenever the active scheme changes, the page sends a `themechange` event on `document`
     (from the button and when the system setting changes while no choice is stored). A helper
     `onThemeChange(callback)` in `dom.js`, next to `onViewChange`, subscribes to it. The
     inspector redraws its images when it fires (FR-012).
- **Rationale**:
  - Resolving through `color` turns `light-dark()` and `var()` into a plain colour in every
    browser, without registering custom properties.
  - An event mirrors the existing `viewchange` event, so figures that draw with scheme colours
    have one familiar way to react.
  - Only the inspector's selected-pixel frame is drawn on a canvas in a scheme colour today.
    Diagrams and charts are SVG elements styled through CSS classes and the tokens, so they
    switch without any script; the network diagram's empty nodes already use the `is-empty`
    class for this.
- **Alternatives considered**:
  - Register each token with `@property { syntax: "<color>" }` so that the computed value is a
    colour: 19 extra rules, and the computed value of `light-dark()` in registered properties has
    differed between browsers.
  - Redraw every figure on every change: unnecessary, since only canvas drawings with scheme
    colours need it.

## D7. Following the system setting while the page is open

- **Decision**: The theme module listens to
  `matchMedia("(prefers-color-scheme: dark)")` for `change` events. When no choice is stored
  (no `data-theme`), it updates the button's pressed state and sends `themechange`. CSS itself
  already switches the colours.
- **Rationale**: Needed for the first edge case in the spec and for FR-005; the button must not
  show a stale state.

## D8. Pictures whose shades are values

- **Decision**: Keep digit images, weight pictures, the drawing pad, the preparation stages and
  the diverging-scale legend on fixed colours (white paper, dark ink, fixed blue and red), as
  they are today. Keep the few fixed colours that sit on those white surfaces
  (`.draw-stage__empty` text, the selected-cell outline in the pixel table).
- **Rationale**: FR-011. Their colours are a scale for values and must not depend on the scheme.
  The fixed text colours were chosen for a white background, which these boxes always have.

## D9. Checking contrast in both schemes

- **Decision**: Two kinds of automated checks, no new dependency:
  1. **Unit test** (`tests/unit/theme-contrast.test.js`, Node's test runner): reads
     `site/styles/base.css`, takes the light and the dark value of every `light-dark()` token,
     and checks a documented list of foreground/background pairs with the WCAG 2.1 contrast
     formula: 4.5:1 for text (for example `--color-text` and `--color-text-muted` on `--color-bg`,
     `--color-surface` and `--color-surface-2`; `--color-accent-contrast` on `--color-accent`),
     3:1 for borders and focus outlines that matter for using a control. The contrast function
     itself is checked against known values (black on white = 21:1, equal colours = 1:1).
  2. **End-to-end tests**: the existing accessibility tests in `tests/e2e/a11y.spec.js` run once
     with the system set to light and once set to dark (`test.use({ colorScheme })` in a loop),
     and a new `tests/e2e/theme.spec.js` covers the button, storage, the first paint and the
     redrawn inspector frame.
- **Rationale**: The project has no automated contrast check yet; the claim in `base.css` was
  checked by hand. The palette is a short list of tokens, so checking token pairs covers every
  text that uses them in a deterministic, fast unit test (constitution, Principle IV). An
  accessibility engine such as axe-core would also scan rendered pages, but would be the
  project's first new test dependency for a check that a 30-line test can do (Principle I).
- **Alternatives considered**:
  - `@axe-core/playwright`: widely used, but adds a dependency and runs slowly across every page
    and three browsers; it can be added later if hand-picked pairs miss real problems.
  - Running the whole end-to-end suite twice (a dark project per browser): doubles CI time for
    tests that do not depend on colours.

## D10. Reduced motion

- **Decision**: Add no colour transition. The switch is instant in every case.
- **Rationale**: FR-014 is met without code, and the existing reduced-motion rule in `base.css`
  stays the only motion rule.
