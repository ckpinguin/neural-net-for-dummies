// End-to-end accessibility tests (task T092; FR-031, FR-032; spec 003 FR-015).
// Selectors and routes: specs/001-neural-net-tutorial/contracts/ui-contract.md

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";

/** The section that is currently shown. */
const activeSection = (page) => page.locator("main > section.is-active");

/**
 * Presses Tab until the element matching `selector` has focus, so a test only reaches controls
 * the way a keyboard user would. Fails after `limit` presses.
 *
 * In WebKit, plain Tab skips links, as Safari does unless "Press Tab to highlight each item on a
 * webpage" is turned on; Safari keyboard users press Option+Tab to reach every item instead.
 * Playwright has no setting for this, so in WebKit the helper presses Alt+Tab (Option+Tab),
 * which visits the same elements in the same order as Tab does in Chromium and Firefox.
 */
async function tabTo(page, selector, limit = 400) {
  const key = page.context().browser()?.browserType().name() === "webkit" ? "Alt+Tab" : "Tab";
  for (let i = 0; i < limit; i++) {
    const focused = await page.evaluate(
      (s) => document.activeElement?.matches(s) ?? false,
      selector,
    );
    if (focused) return;
    await page.keyboard.press(key);
  }
  throw new Error(`Could not reach ${selector} with the ${key} key`);
}

// The checks run once with the system set to light and once set to dark, so both color schemes
// are covered (spec 003 FR-015). The walk through all chapters with the keyboard below does not
// depend on colors and takes over a thousand key presses, so it runs once.
for (const scheme of ["light", "dark"]) {
  test.describe(`${scheme} color scheme`, () => {
    test.use({ colorScheme: scheme });

    test("the page has the expected landmarks", async ({ page }) => {
      await page.goto("/#/");
      await expect(page.locator("header")).toHaveCount(1);
      await expect(page.locator("nav[aria-label='Chapters']")).toHaveCount(1);
      await expect(page.locator("main")).toHaveCount(1);
      await expect(page.locator("footer")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveCount(1);
    });

    test("each chapter has one <h2> and no skipped heading levels", async ({ page }) => {
      await page.goto("/#/");
      for (const id of [...CHAPTER_IDS, "glossary"]) {
        const levels = await page
          .locator(`#${id}`)
          .evaluate((section) =>
            [...section.querySelectorAll("h1, h2, h3, h4, h5, h6")].map((h) =>
              Number(h.tagName[1]),
            ),
          );
        expect(
          levels.filter((level) => level === 2),
          `#${id} has one <h2>`,
        ).toHaveLength(1);
        expect(levels[0], `#${id} starts with its <h2>`).toBe(2);
        for (let i = 1; i < levels.length; i++) {
          expect(
            levels[i] - levels[i - 1],
            `#${id}: heading level jumps from h${levels[i - 1]} to h${levels[i]}`,
          ).toBeLessThanOrEqual(1);
        }
      }
    });

    test("every canvas and SVG in every chapter has an accessible name", async ({ page }) => {
      await page.goto("/#/");
      await expect(page.getByTestId("offline-ready")).toHaveAttribute("data-state", "ready", {
        timeout: 30_000,
      });
      for (const id of CHAPTER_IDS) {
        await page.evaluate((chapter) => (location.hash = `#/${chapter}`), id);
        await expect(activeSection(page)).toHaveAttribute("id", id);
        for (const tool of await page.locator(`#${id} [data-tool]`).all()) {
          await expect(tool).toHaveAttribute("data-ready", "true");
        }
        const unnamed = await page.locator(`#${id}`).evaluate((section) =>
          [...section.querySelectorAll("canvas, svg")]
            .filter((element) => !element.closest("[aria-hidden='true']"))
            .filter((element) => {
              if (element.getAttribute("aria-label")?.trim()) return false;
              const labelledBy = element.getAttribute("aria-labelledby");
              if (labelledBy) {
                return !labelledBy
                  .split(/\s+/)
                  .some((ref) => document.getElementById(ref)?.textContent.trim());
              }
              if (element.tagName.toLowerCase() === "svg") {
                return !element.querySelector(":scope > title")?.textContent.trim();
              }
              return true;
            })
            .map((element) => element.outerHTML.slice(0, 120)),
        );
        expect(unnamed, `unnamed canvas or SVG in #${id}`).toEqual([]);
      }
    });

    test("the view switch, a glossary term and the tools work with the keyboard only", async ({
      page,
    }) => {
      await page.goto("/#/");
      await expect(page.getByTestId("offline-ready")).toHaveAttribute("data-state", "ready", {
        timeout: 30_000,
      });

      // View switch: Space toggles it.
      await tabTo(page, "[data-testid='view-toggle']");
      await page.keyboard.press("Space");
      await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");
      await page.keyboard.press("Space");
      await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");

      // Glossary term: Enter opens it, Escape closes it.
      await page.evaluate(() => (location.hash = "#/neuron"));
      await expect(activeSection(page)).toHaveAttribute("id", "neuron");
      await tabTo(page, "#neuron button.term");
      const target = await page.evaluate(() =>
        document.activeElement.getAttribute("popovertarget"),
      );
      await page.keyboard.press("Enter");
      await expect(page.locator(`#${target}`)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.locator(`#${target}`)).toBeHidden();

      // Inspector: the arrow keys step through the phases.
      await page.evaluate(() => (location.hash = "#/backpropagation"));
      await expect(page.locator("[data-tool='inspector']")).toHaveAttribute("data-ready", "true");
      await tabTo(page, "[data-testid='inspector-next']");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("inspector-phase")).toHaveAttribute(
        "data-phase",
        "hidden-forward",
      );
      await page.keyboard.press("ArrowRight");
      await expect(page.getByTestId("inspector-phase")).toHaveAttribute(
        "data-phase",
        "output-forward",
      );
      await page.keyboard.press("ArrowLeft");
      await expect(page.getByTestId("inspector-phase")).toHaveAttribute(
        "data-phase",
        "hidden-forward",
      );

      // Lab: one training step with the keyboard.
      await page.evaluate(() => (location.hash = "#/training-loop"));
      await expect(page.locator("[data-tool='lab']")).toHaveAttribute("data-ready", "true");
      await tabTo(page, "[data-testid='lab-step']");
      await page.keyboard.press("Space");
      await expect(page.getByTestId("lab-state")).toHaveAttribute("data-steps", "1");

      // Drawing: a sample digit button replaces drawing for keyboard users.
      await page.evaluate(() => (location.hash = "#/try-it"));
      await expect(page.locator("[data-tool='draw']")).toHaveAttribute("data-ready", "true");
      await tabTo(page, "[data-testid^='draw-sample-']");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("draw-probabilities")).toHaveAttribute("data-input", "drawing");
    });

    test("the notation opens, can be read and closes with the keyboard only (spec 002 FR-005)", async ({
      page,
    }) => {
      await page.addInitScript(() => localStorage.setItem("nnfd.view", "advanced"));
      await page.goto("/#/neuron");
      await expect(activeSection(page)).toHaveAttribute("id", "neuron");

      const button = page.getByTestId("notation-button");
      const notation = page.getByTestId("notation");
      await tabTo(page, "[data-testid='notation-button']");
      await page.keyboard.press("Enter");
      await expect(notation).toBeVisible();
      await expect(notation).toHaveAttribute("role", "dialog");
      await expect(notation).toHaveAccessibleName("Notation");

      // Tab moves from the control into the notation, to its close button.
      await tabTo(page, "[data-testid='notation-close']", 5);
      await page.keyboard.press("Escape");
      await expect(notation).toBeHidden();
      await expect(button).toBeFocused();
    });

    test.describe("with reduced motion", () => {
      test.use({ reducedMotion: "reduce" });

      test("no CSS transition or animation runs anywhere (FR-032)", async ({ page }) => {
        await page.goto("/#/");
        for (const id of ["start", ...CHAPTER_IDS, "glossary"]) {
          await page.evaluate(
            (chapter) => (location.hash = chapter === "start" ? "#/" : `#/${chapter}`),
            id,
          );
          await expect(activeSection(page)).toHaveAttribute("id", id);
          const moving = await page.evaluate(() => {
            const seconds = (value) =>
              Math.max(
                ...value
                  .split(",")
                  .map((part) => parseFloat(part) * (part.trim().endsWith("ms") ? 0.001 : 1)),
              );
            return [...document.querySelectorAll("*")]
              .filter((element) => {
                const style = getComputedStyle(element);
                return (
                  seconds(style.transitionDuration) > 0 ||
                  (style.animationName !== "none" && seconds(style.animationDuration) > 0)
                );
              })
              .map(
                (element) => element.tagName + (element.className ? `.${element.className}` : ""),
              );
          });
          expect(moving, `elements with motion on ${id}`).toEqual([]);
          expect(
            await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior),
          ).not.toBe("smooth");
        }
      });
    });
  });
}

test("the whole tutorial can be read with the keyboard only", async ({ page }) => {
  // Tabbing through all 13 chapters takes over a thousand key presses, about 25 s on its own.
  test.slow();
  await page.goto("/#/");
  await tabTo(page, "[data-testid='start-button']");
  await page.keyboard.press("Enter");
  await expect(activeSection(page)).toHaveAttribute("id", CHAPTER_IDS[0]);

  for (let position = 1; position < CHAPTER_IDS.length; position++) {
    await tabTo(page, "[data-testid='chapter-next']");
    await page.keyboard.press("Enter");
    await expect(activeSection(page)).toHaveAttribute("id", CHAPTER_IDS[position]);
  }
  await tabTo(page, "[data-testid='chapter-prev']");
  await page.keyboard.press("Enter");
  await expect(activeSection(page)).toHaveAttribute("id", CHAPTER_IDS[CHAPTER_IDS.length - 2]);
});
