import { test, expect } from "@playwright/test";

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
  await page.getByLabel("Traffic demand value").fill("5");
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
