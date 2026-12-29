import { expect, test } from "@playwright/test";

test("movement guides, monitor and map stay synchronized across narrow and wide layouts", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const result = await request.post("/api/catalog", {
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
  expect(result.ok()).toBeTruthy();
  await page.goto("/");
  await expect(page.locator(".approach-label")).toHaveCount(4);
  await page.getByLabel("Playback speed").selectOption("8");
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect
    .poll(
      async () =>
        (await (await request.get("/api/state")).json()).snapshot.time,
      { timeout: 15000 },
    )
    .toBeGreaterThan(30);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await expect
    .poll(async () => (await (await request.get("/api/state")).json()).running)
    .toBe(false);
  const { snapshot, network } = await (await request.get("/api/state")).json();
  const inbound = snapshot.roads.filter(
    (r: { id: string }) =>
      network.roads[r.id].to === snapshot.signals[0].junction,
  );
  expect(inbound).toHaveLength(4);
  for (const r of inbound) {
    const name = network.roads[r.id].from;
    await expect(
      page.locator(".queue-line").filter({ hasText: name }).locator("b"),
    ).toHaveText(String(r.queue));
    await expect(
      page
        .locator(".approach-label")
        .filter({ hasText: name })
        .locator("small"),
    ).toContainText(r.queue + " queued");
  }
  await page.getByRole("button", { name: "Expand map" }).click();
  await expect(page.locator(".focus-map")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".focus-map")).toHaveCount(0);
  await page.locator(".queue-line").first().click();
  await expect(
    page.getByRole("heading", { name: "Entity inspector" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close inspector" }).click();
  await expect(
    page.getByRole("heading", { name: "Traffic monitor" }),
  ).toBeVisible();
  for (const width of [1280, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await expect(page.locator(".map-wrap")).toBeInViewport();
  }
  await page.getByRole("button", { name: "Workspace menu" }).click();
  await page.getByRole("button", { name: "Scenarios", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Scenario library" }),
  ).toBeVisible();
  await page.getByLabel("Search scenarios").fill("Valencia");
  await expect(
    page.getByRole("button", {
      name: /McBean Parkway.*Valencia Boulevard.*AM/,
    }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});
