# Quickstart: Validating the Light and Dark Mode Button

**Feature**: [spec.md](spec.md) | **Contract**: [contracts/ui-contract.md](contracts/ui-contract.md)

## Prerequisites

- Node.js 22 or later, and the project's dev dependencies: `npm ci`
- Playwright browsers for the end-to-end tests: `npx playwright install`

## Automated checks

```sh
npm run format:check
npm run lint
npm test                                        # includes tests/unit/theme-contrast.test.js
npx playwright test tests/e2e/theme.spec.js     # the button, storage, first paint, redraw
npx playwright test tests/e2e/a11y.spec.js      # accessibility checks, light and dark
npm run test:e2e                                # the whole suite, all three browsers
```

All of them must pass.

## Manual walk-through

Start the site with `npm run serve` and open <http://localhost:8080>.

| # | Do | Expect | Covers |
| --- | --- | --- | --- |
| 1 | Set the system to light. Clear the site's data and open the page. | Light colours; the moon button is not pressed. | US1-1, FR-005 |
| 2 | Scroll to the middle of a chapter and press the moon button. | Dark colours at once; the same paragraph stays in view; focus stays on the button. | US1-3, FR-002 |
| 3 | Press it again. | Light colours. | US1-4 |
| 4 | Press it to dark, reload, then go to another chapter. | Dark from the first frame (no light flash), and in the next chapter too. | US2-1–3, FR-008 |
| 5 | With dark chosen, switch the system to light. | Still dark. | Edge case |
| 6 | Clear the site's data, reload, then switch the system between light and dark. | The page and the button's pressed state follow the system each time. | FR-005, D7 |
| 7 | In a private window with storage blocked, press the button. | Colours switch; a reload starts from the system setting. | US2-4, FR-009 |
| 8 | Open a glossary term, then press the button. | The explanation stays open and turns dark. | Edge case |
| 9 | In the lab, start training, then press the button. | Training continues; charts switch colours. | Edge case |
| 10 | Draw a digit in "Try it", then press the button. | The drawing is kept; the drawing pad stays white. | Edge case, FR-011 |
| 11 | In the backpropagation inspector, select a pixel, then press the button. | The frame around the selected pixel changes to the new scheme's focus colour at once. | US3-3, FR-012 |
| 12 | Look at digit images and weight pictures in dark mode. | White paper, dark ink, the same blue and red as in light mode. | US3-2, FR-011 |
| 13 | In dark mode, look at a scroll bar and a form field (lab settings). | They are dark too. | FR-013 |
| 14 | Set the window to 320 px wide, on the start page and in the advanced view of a chapter. | The button is visible and can be pressed. | US1-5, FR-001 |
| 15 | Use only Tab, Enter and Space with a screen reader on. | The button is reached, announced as "Dark mode, toggle button, pressed/not pressed", and works. | US1-6, FR-003, FR-004 |
