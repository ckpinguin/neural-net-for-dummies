// End-to-end tests for the light and dark colour schemes and the colour scheme button (spec 003).
// Selectors, attributes and the event: specs/003-dark-mode-toggle/contracts/ui-contract.md

import { test, expect } from "@playwright/test";
import { CHAPTER_IDS } from "../../site/js/ui/router.js";
import { selectInspectorPixel, frameColor, FOCUS_COLOR } from "./inspector-frame.js";

/** Background and text colours of each scheme (site/styles/base.css: --color-bg, --color-text). */
const PALETTE = {
  light: { bg: "rgb(251, 250, 248)", text: "rgb(28, 29, 33)" },
  dark: { bg: "rgb(19, 21, 24)", text: "rgb(236, 234, 230)" },
};

/** The tooltip of the button in each scheme (contract "The button"). */
const TITLE = {
  light: "Showing light colors. Press for dark colors.",
  dark: "Showing dark colors. Press for light colors.",
};

const OTHER = { light: "dark", dark: "light" };

const button = (page) => page.getByTestId("theme-toggle");
const activeSection = (page) => page.locator("main > section.is-active");

/** Checks that the page shows `scheme` and the button says so. */
async function expectScheme(page, scheme) {
  await expect(button(page)).toHaveAttribute("aria-pressed", String(scheme === "dark"));
  await expect(button(page)).toHaveAttribute("title", TITLE[scheme]);
  await expect.poll(() => pageColors(page)).toEqual(PALETTE[scheme]);
}

/** Waits until every figure and tool of the shown page has been drawn (they change its height). */
async function waitForFigures(page) {
  await expect(
    page.locator(
      "main > section.is-active :is([data-figure], [data-tool]):not([data-ready='true'])",
    ),
  ).toHaveCount(0, { timeout: 30_000 });
}

/** Counts the `themechange` events and records their `detail.theme`, from page load on. */
async function recordThemeChanges(page) {
  await page.addInitScript(() => {
    window.themeChanges = [];
    document.addEventListener("themechange", (event) =>
      window.themeChanges.push(event.detail.theme),
    );
  });
}

/** The computed colours of the page body and the site title. */
async function pageColors(page) {
  return page.evaluate(() => ({
    bg: getComputedStyle(document.body).backgroundColor,
    text: getComputedStyle(document.querySelector(".site-title a")).color,
  }));
}

// ---- The palette follows the system setting when nothing is chosen (foundation, D2) ----------

for (const scheme of ["light", "dark"]) {
  test.describe(`with the system set to ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("the page uses that scheme's palette", async ({ page }) => {
      await page.goto("/#/");
      expect(await pageColors(page)).toEqual(PALETTE[scheme]);
      const colorScheme = await page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      );
      expect(colorScheme).toBe("light dark");
    });
  });
}

// ---- User Story 1: the button --------------------------------------------------------------

test("the button is shown on every page (FR-001)", async ({ page }) => {
  await page.goto("/#/");
  await expect(button(page)).toBeVisible();
  for (const id of [...CHAPTER_IDS, "glossary"]) {
    await page.evaluate((route) => (location.hash = route), `#/${id}`);
    await expect(activeSection(page)).toHaveAttribute("id", id);
    await expect(button(page), id).toBeVisible();
  }
});

for (const scheme of ["light", "dark"]) {
  test.describe(`starting with the system set to ${scheme}`, () => {
    test.use({ colorScheme: scheme });

    test("the button shows the scheme and switches to the other one and back (US1 1-4, FR-003)", async ({
      page,
    }) => {
      await page.goto("/#/");
      await expect(button(page)).toHaveAccessibleName("Dark mode");
      await expectScheme(page, scheme);
      await expect(page.locator("html")).not.toHaveAttribute("data-theme");

      await button(page).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", OTHER[scheme]);
      await expectScheme(page, OTHER[scheme]);

      await button(page).click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      await expectScheme(page, scheme);
    });
  });
}

test("the button works with Enter and Space, reached with Tab (FR-004)", async ({ page }) => {
  await page.goto("/#/");
  for (let i = 0; i < 20; i++) {
    if (await button(page).evaluate((element) => element === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(button(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expectScheme(page, "dark");
  await page.keyboard.press("Space");
  await expectScheme(page, "light");
});

test("switching keeps the reading position, focus, the view and an open explanation (FR-002)", async ({
  page,
}) => {
  await page.goto("/#/backpropagation");
  await waitForFigures(page);
  // Open a glossary explanation in the text, then press the button with the keyboard. (A mouse
  // click outside an explanation closes it, as for any popover; that is the browser's behaviour.)
  const term = activeSection(page).locator("button.term[popovertarget]").first();
  await term.click();
  await expect(page.locator("[popover]:popover-open")).toHaveCount(1);

  // The reading position: a heading halfway down the chapter, measured just before the press.
  const headings = activeSection(page).locator("h3").filter({ visible: true });
  const heading = headings.nth(Math.floor((await headings.count()) / 2));
  await heading.scrollIntoViewIfNeeded();
  await button(page).focus();
  const before = await heading.evaluate((element) => element.getBoundingClientRect().top);
  await page.keyboard.press("Enter");

  await expectScheme(page, "dark");
  await expect(button(page)).toBeFocused();
  await expect(page.locator("[popover]:popover-open")).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("data-view", "beginner");
  const after = await heading.evaluate((element) => element.getBoundingClientRect().top);
  expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
});

test.describe("on a phone-sized screen", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("the button is visible and inside the screen in both views (FR-001)", async ({ page }) => {
    await page.goto("/#/");
    await expect(button(page)).toBeInViewport({ ratio: 1 });
    // A returning reader who chose the advanced view (the view is applied when the page loads).
    await page.evaluate(() => localStorage.setItem("nnfd.view", "advanced"));
    await page.goto("/#/backpropagation");
    await page.reload();
    await expect(page.getByTestId("notation-button")).toBeVisible();
    await expect(button(page)).toBeInViewport({ ratio: 1 });
    await button(page).click();
    await expectScheme(page, "dark");
  });
});

test.describe("the system setting changes while the page is open (FR-005)", () => {
  test.use({ colorScheme: "light" });

  test("with no choice made, the page and the button follow it", async ({ page }) => {
    await recordThemeChanges(page);
    await page.goto("/#/");
    await expectScheme(page, "light");
    await page.emulateMedia({ colorScheme: "dark" });
    await expectScheme(page, "dark");
    expect(await page.evaluate(() => window.themeChanges)).toEqual(["dark"]);
  });

  test("after a choice, the page keeps the reader's choice", async ({ page }) => {
    await recordThemeChanges(page);
    await page.goto("/#/");
    await button(page).click();
    await expectScheme(page, "dark");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    await expectScheme(page, "dark");
    expect(await page.evaluate(() => window.themeChanges)).toEqual(["dark"]);
  });
});

// ---- User Story 2: the choice is remembered ------------------------------------------------

test.describe("remembering the choice (system set to light)", () => {
  test.use({ colorScheme: "light" });

  /** What `nnfd.theme` holds in the page's storage, or null. */
  const stored = (page) => page.evaluate(() => localStorage.getItem("nnfd.theme"));

  test("the choice is stored only when the button is pressed (FR-006)", async ({ page }) => {
    await page.goto("/#/");
    await expectScheme(page, "light");
    expect(await stored(page)).toBeNull();
    await button(page).click();
    expect(await stored(page)).toBe("dark");
    await button(page).click();
    expect(await stored(page)).toBe("light");
  });

  test("the choice is kept after a reload and on other chapters (US2 1-2)", async ({ page }) => {
    await page.goto("/#/");
    await button(page).click();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expectScheme(page, "dark");
    await page.evaluate(() => (location.hash = "#/loss"));
    await expect(activeSection(page)).toHaveAttribute("id", "loss");
    await expectScheme(page, "dark");
  });

  test("a stored choice is applied before the page is first drawn (FR-008)", async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("nnfd.theme", "dark");
      // Record the scheme at the moment the parser inserts <body>, before anything is drawn.
      new MutationObserver((records, observer) => {
        if (!document.body) return;
        window.schemeAtBody = {
          theme: document.documentElement.dataset.theme ?? null,
          colorScheme: getComputedStyle(document.documentElement).colorScheme,
        };
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto("/#/");
    expect(await page.evaluate(() => window.schemeAtBody)).toEqual({
      theme: "dark",
      colorScheme: "dark",
    });
    await expectScheme(page, "dark");
  });

  test("an invalid stored value means no choice (FR-009)", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("nnfd.theme", "purple"));
    await page.goto("/#/");
    await expect(page.locator("html")).not.toHaveAttribute("data-theme");
    await expectScheme(page, "light");
  });

  test("with storage blocked, the button still works for this visit (US2 4, FR-009)", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new Error("SecurityError: storage is blocked");
        },
      });
    });
    await page.goto("/#/");
    await button(page).click();
    await expectScheme(page, "dark");
    await page.reload();
    await expectScheme(page, "light");
  });

  test("a stored choice wins over a later change of the system setting", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("nnfd.theme", "dark"));
    await page.goto("/#/");
    await expectScheme(page, "dark");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.emulateMedia({ colorScheme: "light" });
    await expectScheme(page, "dark");
  });
});

// ---- User Story 3: drawings follow the scheme; value pictures do not -----------------------

test("the inspector redraws its selected-pixel frame in the new scheme's color (FR-012)", async ({
  page,
}) => {
  const pixel = await selectInspectorPixel(page);
  await expect.poll(() => frameColor(page, pixel)).toBe(FOCUS_COLOR.light);
  await button(page).click();
  await expect.poll(() => frameColor(page, pixel)).toBe(FOCUS_COLOR.dark);
  await button(page).click();
  await expect.poll(() => frameColor(page, pixel)).toBe(FOCUS_COLOR.light);
});

test("digit images keep white paper and the same shades in dark mode (FR-011)", async ({
  page,
}) => {
  const digit = page.locator("[data-figure='digit-samples'] canvas.pixel-image").first();
  /** The canvas's computed background and the colors of a row of its pixels. */
  const look = () =>
    digit.evaluate((canvas) => {
      const row = Math.floor(canvas.height / 2);
      const { data } = canvas.getContext("2d").getImageData(0, row, canvas.width, 1);
      return { background: getComputedStyle(canvas).backgroundColor, pixels: [...data] };
    });

  await page.goto("/#/problem");
  await expect(page.locator("[data-figure='digit-samples']")).toHaveAttribute("data-ready", "true");
  const light = await look();
  expect(light.background).toBe("rgb(255, 255, 255)");
  await button(page).click();
  await expectScheme(page, "dark");
  expect(await look()).toEqual(light);
});
