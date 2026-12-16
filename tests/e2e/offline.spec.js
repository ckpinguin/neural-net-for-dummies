// End-to-end test for working offline after loading (task T093; SC-007, FR-029, FR-030; research
// R22). Once the footer reports "Ready — works offline", every tool must work without the network
// and the page must not make a single request.

import { test, expect } from "@playwright/test";

test("every tool works offline once the page reports that it is ready (SC-007)", async ({
  page,
  context,
}) => {
  await page.goto("/#/");
  await expect(page.getByTestId("offline-ready")).toHaveAttribute("data-state", "ready", {
    timeout: 30_000,
  });
  await context.setOffline(true);
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));

  // The inspector steps forward.
  await page.evaluate(() => (location.hash = "#/backpropagation"));
  await expect(page.locator("[data-tool='inspector']")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("inspector-next").click();
  await expect(page.getByTestId("inspector-phase")).toHaveAttribute("data-phase", "hidden-forward");

  // The lab trains one batch.
  await page.evaluate(() => (location.hash = "#/training-loop"));
  await expect(page.locator("[data-tool='lab']")).toHaveAttribute("data-ready", "true");
  await page.getByTestId("lab-step").click();
  await expect(page.getByTestId("lab-state")).toHaveAttribute("data-steps", "1");

  // A drawing is read.
  await page.evaluate(() => (location.hash = "#/try-it"));
  await expect(page.locator("[data-tool='draw']")).toHaveAttribute("data-ready", "true");
  // Scrolled into view first: Firefox's automation sends no mouse events outside the window.
  await page.getByTestId("draw-canvas").scrollIntoViewIfNeeded();
  const box = await page.getByTestId("draw-canvas").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 40, { steps: 10 });
  await page.mouse.up();
  await expect(page.getByTestId("draw-probabilities")).toHaveAttribute("data-input", "drawing");

  // The view switches, which also shows the advanced view's formulas.
  await page.getByTestId("view-toggle").click();
  await expect(page.locator("html")).toHaveAttribute("data-view", "advanced");

  expect(requests).toEqual([]);
});
