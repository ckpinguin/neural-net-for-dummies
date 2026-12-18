# UI Contract: Light and Dark Mode Button

**Feature**: [../spec.md](../spec.md) | **Date**: 2026-12-18

This contract adds to [spec 001's UI contract](../../001-neural-net-tutorial/contracts/ui-contract.md).
End-to-end tests use the selectors and events below.

## The button

| Aspect | Contract |
| --- | --- |
| Selector | `[data-testid="theme-toggle"]` |
| Element | `<button type="button">` in `.header-controls`, before the notation button |
| Present on | every page and route, at every width from 320 CSS px up (FR-001) |
| Accessible name | `Dark mode` (via `aria-label`) |
| State | `aria-pressed="true"` when dark colours are shown, `"false"` when light colours are shown |
| Tooltip (`title`) | `Showing light colors. Press for dark colors.` or `Showing dark colors. Press for light colors.` |
| Visible content | a moon symbol (inline SVG with `aria-hidden="true"`); pressed state drawn with the accent colour |
| Size | at least 2.75rem × 2.75rem (same height as the view switch) |
| Without JavaScript | hidden (`hidden` attribute removed by the module), like the view switch; the system setting still applies |

Pressing it (click, Enter or Space) switches to the other scheme and must keep the scroll
position, keyboard focus (on the button), the view, open popovers, a drawing and a running
training (FR-002).

## The `<html>` element

| Attribute | Values | Set by |
| --- | --- | --- |
| `data-theme` | `"light"`, `"dark"` or absent | the inline start-up script (stored choice, before first paint) and the button |

CSS contract (`site/styles/base.css`): colour tokens are defined once with
`light-dark(<light>, <dark>)`. `:root` has `color-scheme: light dark`;
`:root[data-theme="light"]` has `color-scheme: light`; `:root[data-theme="dark"]` has
`color-scheme: dark`. No other rule chooses the palette.

## Event

| Event | Target | `detail` | Sent when |
| --- | --- | --- | --- |
| `themechange` | `document` | `{ theme: "light" \| "dark" }` (the new active scheme) | the active scheme changes, by the button or by the system setting while no choice is stored |

Code that draws with scheme colours on a canvas subscribes with `onThemeChange(callback)` from
`site/js/ui/dom.js` and reads colours with `schemeColor("--color-…")`, never with
`getPropertyValue()` on the custom property.

## Stored settings (`localStorage`): amendment to spec 001

The table in spec 001's UI contract gains one row:

| Key | Value | Fallback if it is missing or invalid, or if storage is unavailable |
| --- | --- | --- |
| `nnfd.theme` | `"light"` or `"dark"` | none: follow the system setting |

The key is written only when the reader presses the button.

## Fixed colours (not part of the scheme)

These keep the same colours in both schemes (FR-011): pixel images (`canvas.pixel-image`), the
drawing pad (`.draw__canvas`), the preparation stages (`.draw-stage__box`), and the
diverging-scale legend swatches.
