import { test, expect } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  const result = await request.post("/api/reset", {
    data: {
      size: 3,
      config: {
        seed: 42,
        demand: 1.5,
        autonomy: 0,
        strategy: "FIXED",
        latency: 0.1,
        communication: true,
        platoonSize: 4,
      },
    },
  });
  expect(result.ok()).toBeTruthy();
});

test("selects a real scenario, changes live demand, inspects congestion, optimizes, compares and exports", async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("dialog", (dialog) => dialog.accept());
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Scenario library" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Four-way signalized/ }).click();
  await page.getByRole("button", { name: "Load scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  await expect(
    page.getByLabel("Map legend").getByText("Lane divider"),
  ).toBeVisible();
  await expect(
    page.getByLabel("Map legend").getByText("Cooperative AV"),
  ).toBeVisible();
  const playback = page.getByRole("combobox", { name: "Playback speed" });
  await playback.selectOption("0.5");
  await expect(playback).toHaveValue("0.5");
  await playback.selectOption("8");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(
    page.getByRole("button", { name: "Pause simulation" }),
  ).toBeVisible();
  await page.getByLabel("Traffic volume value").fill("18000");
  await page.getByRole("button", { name: "Apply demand live" }).click();
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/state");
      return (await r.json()).config.demand;
    })
    .toBe(5);
  await expect
    .poll(
      async () => {
        const r = await page.request.get("/api/state");
        const s = await r.json();
        return Math.max(
          ...s.snapshot.roads.map((road: { queue: number }) => road.queue),
        );
      },
      { timeout: 15000 },
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await page.locator("tbody tr").first().click();
  await expect(page.getByText("CONGESTION EVIDENCE")).toBeVisible();
  await page.getByRole("button", { name: "Optimization", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Traffic optimization" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Smart intersections", exact: true })
    .click();
  await page
    .getByRole("combobox", { name: "Signal controller" })
    .selectOption("MAX_PRESSURE");
  await page
    .getByLabel("Autonomous adoption value", { exact: true })
    .fill("50");
  await page
    .getByRole("switch", { name: "Cooperative adaptive cruise control" })
    .check();
  await page
    .getByRole("button", { name: "Apply algorithms & restart" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/state");
      return (await r.json()).config.optimization.signalMode;
    })
    .toBe("MAX_PRESSURE");
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page.getByRole("button", { name: "Run ring experiment" }).click();
  await expect(
    page.getByRole("heading", { name: "Human baseline" }),
  ).toBeVisible({ timeout: 15000 });
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page.getByRole("button", { name: "Run paired comparison" }).click();
  await expect(
    page.getByText("4 completed trials", { exact: false }),
  ).toBeVisible({ timeout: 25000 });
  await expect(
    page.getByText("Measured outcome", { exact: true }),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.csv$/);
  await page.getByRole("button", { name: "Scenarios", exact: true }).click();
  await page.getByRole("button", { name: /Single-lane roundabout/ }).click();
  await page.getByRole("button", { name: "Load scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  const scenarioDownload = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Save scenario", exact: true })
    .click();
  const saved = await scenarioDownload;
  const path = await saved.path();
  expect(path).not.toBeNull();
  await page
    .locator('input[type=file][accept=".json"]')
    .first()
    .setInputFiles(path!);
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/state");
      return (await r.json()).source;
    })
    .toBe("Saved scenario");
  expect(errors).toEqual([]);
});

test("locks historical demand and compares a modified strategy", async ({
  page,
}) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("dialog", (dialog) => dialog.accept());
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Scenarios", exact: true }).click();
  await page
    .getByRole("button", { name: /McBean Parkway.*Valencia Boulevard.*AM/ })
    .click();
  await expect(page.getByText("Historical measured traffic")).toBeVisible();
  await page.getByRole("button", { name: "Load scenario" }).click();
  await page.getByRole("heading", { name: "Network operations" }).waitFor();
  const state = await (await page.request.get("/api/state")).json();
  expect(state.config.demand * 3600).toBeCloseTo(5851);
  await expect(
    page
      .locator(".traffic-terminal-label")
      .getByText("McBean North", { exact: true }),
  ).toBeVisible();
  await page.getByLabel("Paths", { exact: true }).check();
  await page
    .getByRole("combobox", { name: "Playback speed" })
    .selectOption("8");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect
    .poll(
      async () => {
        const s = await (await page.request.get("/api/state")).json();
        return s.snapshot.vehicles.some(
          (v: { crossing?: unknown }) => v.crossing != null,
        );
      },
      { timeout: 18000 },
    )
    .toBe(true);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await expect
    .poll(
      async () => (await (await page.request.get("/api/state")).json()).running,
    )
    .toBe(false);
  const pausedTick = (await (await page.request.get("/api/state")).json())
    .snapshot.tick;
  await page.waitForTimeout(300);
  expect(
    (await (await page.request.get("/api/state")).json()).snapshot.tick,
  ).toBe(pausedTick);
  await page
    .getByRole("combobox", { name: "Playback speed" })
    .selectOption("0.5");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/state")).json()).snapshot.tick,
      { timeout: 5000 },
    )
    .toBeGreaterThan(pausedTick);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page
    .getByRole("button", {
      name: /Lock applied baseline|Replace locked baseline/,
    })
    .click();
  await expect(page.getByText(/Baseline A · McBean Parkway/)).toBeVisible();
  await page
    .getByRole("combobox", { name: "Scenario strategy" })
    .selectOption("ADAPTIVE");
  await page
    .getByLabel("Duration (seconds)", { exact: true })
    .first()
    .fill("120");
  await page.getByLabel("Matched repetitions", { exact: true }).fill("2");
  await page.getByRole("button", { name: "Run controlled comparison" }).click();
  await expect(
    page.getByText("4 completed trials", { exact: false }),
  ).toBeVisible({ timeout: 30000 });
  await expect(
    page.getByText("Capacity-blocked entrants", { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page
      .locator(".pair-results")
      .getByText("Network time with queues (s)", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page
    .getByRole("button", { name: "Restore original configuration" })
    .click();
  await expect
    .poll(
      async () =>
        (await (await page.request.get("/api/state")).json()).config.strategy,
    )
    .toBe(state.config.strategy);
  expect(errors).toEqual([]);
});

test("selects a peak hour and opens a matched comparison from the library", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New scenario" }).click();
  await page
    .getByRole("button", { name: "Santa Clarita", exact: true })
    .click();
  await expect(page.locator(".atlas-card")).toHaveCount(8);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Search scenarios").fill("Lyons PM");
  await expect(page.locator(".atlas-card")).toHaveCount(4);
  const card = page.getByRole("button", { name: /Wiley Canyon Road × Lyons/ });
  await card.click();
  await expect(page.getByRole("button", { name: /Evening/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Back to layouts" }).click();
  await expect(card).toBeInViewport();
  await card.click();
  await page.getByRole("button", { name: /Morning/ }).click();
  await expect(page.getByText(/Arrivals by approach/)).toContainText("3,210");
  await page.getByRole("button", { name: /Evening/ }).click();
  await expect(
    page.getByRole("link", { name: /City traffic study/ }),
  ).toHaveAttribute("href", /#page=74$/);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByRole("button", { name: "Compare signals" }).click();
  await expect(
    page.getByRole("heading", { name: "Live signal comparison" }),
  ).toBeVisible();
  const state = await (await request.get("/api/state")).json();
  expect(state.source).toMatch(/Wiley Canyon Road × Lyons Avenue · PM/);
  expect(state.config.demand * 3600).toBeCloseTo(3743);
  await page.getByRole("button", { name: "Turn comparison off" }).click();
});

test("Lyons keeps the lights fixed for driver comparisons and supports corridor signal tests", async ({
  page,
  request,
}) => {
  test.setTimeout(45000);
  await page.goto("/");
  await page.getByRole("button", { name: "New scenario" }).click();
  await page.getByRole("button", { name: /Lyons Avenue corridor/ }).click();
  await page.getByRole("button", { name: "Compare self-driving cars" }).click();
  await expect(page.getByLabel("Self-driving share")).toHaveValue("50");
  const started = () =>
    page.waitForResponse(
      (r) =>
        r.url().endsWith("/api/live-comparisons") &&
        r.request().method() === "POST",
    );
  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  const drivers = started();
  await page.getByLabel("Self-driving share").selectOption("100");
  const { frame, network } = await (await drivers).json();
  expect(frame.fixed.signals).toHaveLength(3);
  expect(frame.running).toBe(false);
  expect(network.weakComponents).toBe(1);
  await page.getByLabel("Comparison speed").selectOption("16");
  await page.getByRole("button", { name: "Play both" }).click();
  const read = async () =>
    (await request.get("/api/live-comparisons/" + frame.id)).json();
  await expect
    .poll(async () => (await read()).fixed.time, { timeout: 15000 })
    .toBeGreaterThan(45);
  await page.getByRole("button", { name: "Pause both" }).click();
  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  const { fixed, optimized } = await read();
  expect(fixed.tick).toEqual(optimized.tick);
  expect(fixed.metrics.requested).toEqual(optimized.metrics.requested);
  expect(fixed.vehicles.length).toBeGreaterThan(0);
  expect(optimized.vehicles.length).toBeGreaterThan(0);
  for (const v of fixed.vehicles)
    expect(["HUMAN", "AGGRESSIVE", "CONSERVATIVE"]).toContain(v.driver);
  for (const v of optimized.vehicles) expect(v.driver).toBe("AUTONOMOUS");
  const route = page.getByRole("region", { name: "Lyons Avenue queues" });
  await route.getByRole("button", { name: /Orchard Village/ }).click();
  await expect(
    page.getByRole("heading", {
      name: "Approach comparison · Orchard Village",
    }),
  ).toBeVisible();
  await route.getByRole("button", { name: "Whole corridor" }).click();
  await expect(
    page.getByRole("region", { name: "Live comparison trends" }),
  ).toContainText("100% self-driving");
  const signals = started();
  await page
    .getByRole("button", { name: /Can better signals shorten/ })
    .click();
  const switched = await (await signals).json();
  expect(switched.frame.fixed.tick).toBe(0);
  expect(switched.frame.optimized.signals).toHaveLength(3);
  await expect(
    page.getByRole("heading", { name: "Adaptive signals" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Turn comparison off" }).click();
});
