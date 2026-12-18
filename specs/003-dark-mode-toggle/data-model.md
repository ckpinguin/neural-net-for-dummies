# Data Model: Light and Dark Mode Button

**Feature**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md) | **Date**: 2026-12-18

This feature has one piece of state. It lives in two places: the reader's browser storage (to
remember it) and the `<html>` element (to apply it).

## Colour scheme preference

| Where | Name | Values | Meaning |
| --- | --- | --- | --- |
| `localStorage` | `nnfd.theme` | `"light"` or `"dark"` | The reader's choice. Missing = no choice yet. |
| `<html>` attribute | `data-theme` | `"light"` or `"dark"`, or absent | The scheme forced by the choice. Absent = follow the system setting. |

**Validation** (`isTheme()` in `site/js/util/storage.js`): only the exact strings `"light"` and
`"dark"` are valid. Any other stored value, or storage that cannot be read, counts as "no choice"
(FR-009). The inline start-up script applies the same rule.

## Active colour scheme (derived, never stored)

```text
active = data-theme             if data-theme is present
       = "dark"                 if absent and the system prefers dark
       = "light"                otherwise
```

The button's `aria-pressed` is `"true"` exactly when `active` is `"dark"`.

## State transitions

```text
                    press button                     press button
 ┌─────────────────┐ ─────────────▶ ┌─────────────┐ ─────────────▶ ┌──────────────┐
 │ No choice       │                │ Chose dark  │                │ Chose light  │
 │ (follow system) │                │ data-theme= │ ◀───────────── │ data-theme=  │
 └─────────────────┘                │ "dark"      │  press button  │ "light"      │
      ▲   │ system setting changes  └─────────────┘                └──────────────┘
      └───┘ → colours and button follow       system setting changes: no effect on either
```

- Pressing the button in "No choice" stores the **opposite of the active scheme**: on a light
  system it stores `"dark"`, on a dark system `"light"`.
- Every transition that changes `active` sends one `themechange` event on `document`.
- There is no transition back to "No choice" in the page (spec, Assumptions); clearing the site's
  stored data returns to it on the next visit.
- If storing fails, the attribute is still set, so the choice holds until the page is closed.
