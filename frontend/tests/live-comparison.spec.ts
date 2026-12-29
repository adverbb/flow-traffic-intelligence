import { expect, test } from "@playwright/test";

test("signal comparison is opt-in and plays matched traffic in lockstep", async ({
  page,
  request,
}) => {
  const load = await request.post("/api/catalog", {
    data: {
      id: "mcbean-valencia-am",
      config: {
        seed: 42,
        demand: 5851 / 3600,
        autonomy: 0.3,
        strategy: "FIXED",
        latency: 0.1,
        communication: true,
        platoonSize: 4,
      },
    },
  });
  expect(load.ok()).toBeTruthy();
  const original = await load.json();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "Run simulation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Live signal comparison" }),
  ).toHaveCount(0);
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/live-comparisons") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Compare signals" }).click();
  const { frame } = await (await started).json();
  const path = "/api/live-comparisons/" + frame.id;
  expect(frame.running).toBe(false);
  expect(frame.fixed.tick).toBe(0);
  expect(frame.optimized.tick).toBe(0);
  await expect(page.locator(".live-map canvas.maplibregl-canvas")).toHaveCount(
    2,
  );
  const queueHistory = page.getByRole("slider", {
    name: "Vehicles queued history",
  });
  const waitHistory = page.getByRole("slider", {
    name: "Mean stopped wait per entrant history",
  });
  await expect(queueHistory).toHaveCount(0);
  await page.getByLabel("Comparison speed").selectOption("16");
  await page.getByRole("button", { name: "Play both" }).click();
  await expect
    .poll(async () => (await (await request.get(path)).json()).fixed.time, {
      timeout: 15000,
    })
    .toBeGreaterThan(50);
  await page.getByRole("button", { name: "Pause both" }).click();
  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  const paused = await (await request.get(path)).json();
  expect(paused.fixed.tick).toBe(paused.optimized.tick);
  expect(paused.fixed.metrics.requested).toBe(
    paused.optimized.metrics.requested,
  );
  const waits = page
    .locator(".live-outcome")
    .filter({ hasText: "Mean stopped wait" });
  await expect(waits.locator("b").first()).not.toHaveText("—");
  await expect(
    page.getByRole("heading", { name: /Approach comparison/ }),
  ).toBeVisible();
  const plots = page.locator(".live-trend-plot path");
  await expect(plots).toHaveCount(4);
  for (const line of await plots.all())
    await expect(line).toHaveAttribute("d", /L/);
  const latest = await queueHistory.getAttribute("aria-valuetext");
  await queueHistory.press("Home");
  await expect(queueHistory).toHaveAttribute(
    "aria-valuetext",
    "0.00 seconds. Fixed 0 veh. Adaptive 0 veh",
  );
  await expect(waitHistory).toHaveAttribute(
    "aria-valuetext",
    "0.00 seconds. Fixed —. Adaptive —",
  );
  await queueHistory.press("End");
  await expect(queueHistory).toHaveAttribute("aria-valuetext", latest!);

  await page.getByRole("button", { name: "Restart both" }).click();
  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  await expect(queueHistory).toHaveCount(0);
  await page.getByRole("button", { name: "Turn comparison off" }).click();
  await expect(
    page.getByRole("heading", { name: "Live signal comparison" }),
  ).toHaveCount(0);
  await expect.poll(async () => (await request.get(path)).ok()).toBe(false);
  const current = await (await request.get("/api/state")).json();
  expect(current.snapshot.tick).toBe(original.snapshot.tick);
  expect(current.config).toEqual(original.config);
  expect(errors).toEqual([]);
});
