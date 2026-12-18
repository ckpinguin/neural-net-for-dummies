# Feature Specification: Light and Dark Mode Button

**Feature Branch**: `003-dark-mode-toggle`

**Created**: 2026-12-18

**Status**: Draft

**Input**: User description: "implement a dark mode button"

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Switch between light and dark with one button (Priority: P1)

Today the tutorial uses light or dark colours depending on the reader's operating system setting,
and the reader cannot change this on the page. A reader who wants dark colours at night on a
computer set to light (or light colours in bright daylight on a computer set to dark) presses a
button in the page header. The whole page switches to the other colour scheme at once, without
reloading and without losing the reading position.

**Why this priority**: This is the request. Without it, the only way to change the colours is to
change a setting of the whole operating system.

**Independent Test**: Open any page, press the button, and check that the page switches to the
other colour scheme, stays at the same place, and that pressing it again switches back.

**Acceptance Scenarios**:

1. **Given** a reader whose system is set to light, **When** they open the tutorial for the
   first time, **Then** it is shown in light colours and the button offers to switch to dark.
2. **Given** a reader whose system is set to dark, **When** they open the tutorial for the
   first time, **Then** it is shown in dark colours and the button offers to switch to light.
3. **Given** the page is shown in light colours, **When** the reader presses the button,
   **Then** the page, including the header, text, controls, diagrams, charts and the open
   pop-ups (glossary explanations, notation), is shown in dark colours, and the scroll position
   and keyboard focus are unchanged.
4. **Given** the page is shown in dark colours, **When** the reader presses the button, **Then**
   it is shown in light colours in the same way.
5. **Given** any page of the tutorial (start page, every chapter, the lab, the glossary) at any
   screen width from phone to desktop, **When** the reader looks at the header, **Then** the
   button is visible and can be reached.
6. **Given** a keyboard-only or screen-reader user, **When** they reach the button, **Then** they
   can press it without a mouse, and it tells them which colour scheme is active or which one it
   switches to.

---

### User Story 2 - The choice is remembered (Priority: P2)

A reader who switched to dark mode closes the tutorial and comes back the next day, or moves to
another chapter. The tutorial opens in the colours they chose, not in the system's colours, and
does not briefly show the other colour scheme while it loads.

**Why this priority**: Without it, the reader must press the button on every visit. The button
alone (Story 1) is still useful.

**Independent Test**: Switch the colour scheme, reload the page and navigate to another chapter;
check that the chosen colours are kept and that no flash of the other scheme appears.

**Acceptance Scenarios**:

1. **Given** the reader chose a colour scheme with the button, **When** they reload the page or
   open the tutorial again later in the same browser, **Then** it opens in the chosen colours.
2. **Given** the reader chose a colour scheme, **When** they move between chapters, **Then** the
   colours stay the same.
3. **Given** the reader chose a colour scheme, **When** the page loads, **Then** the other colour
   scheme is not shown, not even briefly.
4. **Given** the browser refuses to store settings (for example in private browsing), **When**
   the reader presses the button, **Then** the colours still switch for the current visit, and
   the next visit starts from the system setting again.

---

### User Story 3 - Both colour schemes stay readable (Priority: P3)

A reader uses the tutorial in either colour scheme and can read every text, see every control
and tell every value in a picture apart, as well as in the other scheme.

**Why this priority**: The dark colours already exist and were designed to be readable, but until
now no automated check covered them. Once readers can choose dark mode on any computer, more of
them will use it, so it must be checked as carefully as light mode.

**Independent Test**: Run the automated accessibility checks once in light and once in dark mode
on every page; both pass.

**Acceptance Scenarios**:

1. **Given** dark mode, **When** the accessibility checks run on every page, **Then** they report
   no contrast or other violations, the same as in light mode.
2. **Given** dark mode, **When** the reader looks at a digit image or a weight picture, **Then**
   it is shown on light paper with dark ink and the same blue and red scale as in light mode, so
   that a shade always means the same value.
3. **Given** a marker drawn on a picture (for example the selected pixel in the inspector),
   **When** the reader switches the colour scheme, **Then** the marker is redrawn in the colour of
   the new scheme at once.

---

### Edge Cases

- The reader changes the system setting while the tutorial is open and has never pressed the
  button: the tutorial follows the system setting at once, and the button's label updates.
- The reader changes the system setting after choosing a colour scheme with the button: the
  tutorial keeps the reader's choice.
- The reader presses the button while a glossary explanation or the notation is open: it stays
  open and switches colours with the rest of the page.
- The reader presses the button while the network is training in the lab: training continues
  undisturbed and the charts switch colours as they update.
- The reader presses the button while drawing a digit: the drawing is kept.
- The stored choice is missing or not a valid value: the tutorial follows the system setting.
- The reader has asked the system for reduced motion: the switch happens without a transition
  animation.
- Built-in parts of the browser shown on the page (scroll bars, form fields, checkboxes) also
  switch to the chosen scheme.

## Requirements _(mandatory)_

### Functional Requirements

#### The button (Story 1)

- **FR-001**: Every page of the tutorial MUST show a button in the header that switches between
  the light and the dark colour scheme. It MUST be visible at every supported screen width, from
  phone to large desktop (spec 001, FR-033).
- **FR-002**: Pressing the button MUST switch the whole page to the other colour scheme
  immediately, without reloading, and MUST NOT change the scroll position, keyboard focus, the
  chosen beginner or advanced view, open pop-ups, a drawing in progress or a running training.
- **FR-003**: The button MUST show which colour scheme is active, or which one it switches to,
  with a visible label or symbol, and MUST tell screen readers the same in text.
- **FR-004**: The button MUST be operable with a keyboard and MUST have a visible focus outline in
  both colour schemes (spec 001, FR-031).

#### Starting colours and remembering the choice (Story 2)

- **FR-005**: Until the reader presses the button, the tutorial MUST use the colour scheme of the
  reader's system setting, as it does today, and MUST follow changes to that setting while open.
- **FR-006**: Once the reader presses the button, the chosen colour scheme MUST be remembered in
  the reader's browser and used on every later page and visit, regardless of the system setting.
- **FR-007**: The remembered choice MUST stay on the reader's device and MUST NOT be sent anywhere
  (spec 001, FR-030).
- **FR-008**: When a remembered choice exists, the page MUST be shown in that scheme from the
  first moment it appears, without briefly showing the other scheme.
- **FR-009**: If the browser cannot store or read settings, or the stored value is not valid, the
  button MUST still work for the current visit and the tutorial MUST otherwise follow the system
  setting.

#### Both schemes readable (Story 3)

- **FR-010**: Every text and every control MUST meet WCAG 2.1 AA contrast in both colour schemes,
  whether the scheme comes from the system setting or from the button.
- **FR-011**: Digit images, weight pictures and their colour legends MUST look the same in both
  colour schemes (light paper, dark ink, the same blue and red scale), because their shades
  represent values.
- **FR-012**: Everything drawn by the tutorial in a scheme colour (diagrams, charts, markers on
  pictures) MUST switch to the new scheme's colours when the scheme changes, without waiting for
  another action of the reader.
- **FR-013**: Built-in browser elements on the page (scroll bars, form fields) MUST follow the
  active colour scheme.
- **FR-014**: The switch MUST NOT animate when the reader has asked for reduced motion (spec 001,
  FR-032).
- **FR-015**: The automated test suite MUST check both colour schemes, including the
  accessibility checks on every page.

### Key Entities

- **Colour scheme preference**: The reader's choice: light, dark, or no choice yet (follow the
  system setting). Stored on the reader's device in the same way as the remembered view and last
  chapter; "no choice yet" is the state when nothing is stored.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: A reader can switch the colour scheme from any page with a single press, and the
  whole page shows the new scheme within 0.1 seconds.
- **SC-002**: After choosing a colour scheme, 100% of later page loads and chapter changes in the
  same browser show the chosen scheme, with no frame of the other scheme visible.
- **SC-003**: Automated accessibility checks report zero violations on every page in both colour
  schemes.
- **SC-004**: Switching the colour scheme leaves the reading position unchanged (the same
  paragraph stays in view) on every page.
- **SC-005**: Keyboard-only and screen-reader users can find and operate the button on every page
  without a mouse.

## Assumptions

- The button switches between two states, light and dark. There is no third "follow the system"
  option on the button: readers who never press it follow the system setting, and readers who
  pressed it can return to that by clearing the site's stored data. This keeps the control as
  simple as the existing beginner/advanced switch (constitution, Principle V). If readers need a
  "follow the system" option, it can be added later.
- The existing dark colour palette is kept as it is; this feature makes it selectable and tests
  it, but does not redesign it. Colours are changed only where the new checks find a contrast
  problem.
- Digit images and weight pictures intentionally stay light in dark mode (FR-011). Inverting them
  would change what a shade means and break the comparison with the training data.
- No keyboard shortcut is added for the button; it is reachable with Tab like every other control.
- The remembered choice is stored like the existing settings (the chosen view and the last
  chapter). Spec 001's list of stored settings, which today names only those two values, will be
  extended by one value.
- The tutorial keeps working offline and with no network requests; this feature adds none.
