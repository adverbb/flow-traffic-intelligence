import { expect, test } from "@playwright/test";

const feed =
  "https://raw.githubusercontent.com/adverbb/flow-traffic-intelligence/main/frontend/public/research.json";

test("research compares like-for-like trials and keeps the archive available offline", async ({
  page,
  request,
}) => {
  const reference = await (await request.get("/research.json")).json();
  reference.latest = {};
  await page.route("**/research.json", (r) => r.fulfill({ json: reference }));
  await page.route(feed, (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Research", exact: true }).click();
  const area = page.locator(".research");
  await expect(area).toContainText("580 reference runs");
  await expect(area).toContainText("18.5 more trips");
  await expect(area).toContainText("9.9 s less waiting");
  await area.getByRole("button", { name: "Do smarter signals help?" }).click();
  await expect(area).toContainText("17.6 fewer trips");
  await expect(area).toContainText("6.8 s longer wait");
  await area.getByLabel("Peak period").selectOption("PM");
  await expect(area).toContainText("25.7 fewer trips");
  await area.getByLabel("Second graph").selectOption("2");
  await expect(
    area.getByRole("heading", { name: "Queue per road" }),
  ).toBeVisible();
  await area.getByLabel("Traffic demand").selectOption("125");
  await expect(area.getByLabel("Self-driving share")).toHaveCount(0);
  await expect(area).toContainText("9.0 fewer trips");
  await area.getByText(/See all 7 setups/).click();
  await expect(area.locator("details[open] tbody tr")).toHaveCount(7);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await area.getByRole("button", { name: "Earlier studies" }).click();
  await expect(area.locator("select option")).toHaveCount(15);
  await area
    .getByRole("combobox", { name: "Study" })
    .selectOption({ label: "Ring road · braking waves" });
  await expect(
    area.getByRole("heading", { name: "Mean speed (m/s)" }),
  ).toBeVisible();
  await expect(
    area.getByRole("link", { name: "View source data" }),
  ).toHaveAttribute("href", /ring-trials.csv$/);
  await area.getByRole("button", { name: "My experiments" }).click();
  await area.getByRole("button", { name: "New experiment" }).click();
  await expect(
    page.getByRole("heading", { name: "Scenario laboratory" }),
  ).toBeVisible();
});

test("published batch appears without reloading and survives malformed or unavailable updates", async ({
  page,
  request,
}) => {
  const original = await (await request.get("/research.json")).json();
  original.latest = {};
  const next = structuredClone(original);
  // Simulate publication in the test browser only, using another real batch.
  next.latest["AM-100"] = {
    ...original.reference["PM-100"],
    date: "2027-01-05",
  };
  let response = original;
  await page.route(feed, (r) => r.fulfill({ json: response }));
  await page.goto("/");
  await page.getByRole("button", { name: "Research", exact: true }).click();
  const area = page.locator(".research");
  await expect(area).toContainText("Checked GitHub");
  await expect(area).toContainText("18.5 more trips");
  response = next;
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await expect(area).toContainText("20.6 more trips");
  await expect(area).toContainText("2027-01-05");
  await area.getByLabel("Dataset").selectOption("reference");
  await expect(area).toContainText("18.5 more trips");
  await area.getByLabel("Dataset").selectOption("latest");
  response = { version: 1, reference: {} };
  await page.getByRole("button", { name: "Refresh research" }).click();
  await expect(area).toContainText("Update unavailable");
  await expect(area).toContainText("20.6 more trips");
  await page.reload();
  await page.getByRole("button", { name: "Research", exact: true }).click();
  await expect(area).toContainText("20.6 more trips");
});

test("replay an individual matched trial from Research through verification", async ({
  page,
  request,
}) => {
  test.setTimeout(110000);
  const reference = await (await request.get("/research.json")).json();
  reference.latest = {};
  await page.route("**/research.json", (r) => r.fulfill({ json: reference }));
  await page.route(feed, (r) => r.abort());
  await page.goto("/");
  await page.getByRole("button", { name: "Research", exact: true }).click();
  const area = page.locator(".research");
  await area.getByRole("button", { name: "Do smarter signals help?" }).click();
  await area.getByText(/See the ten matched runs/).click();
  const start = page.waitForResponse((r) =>
    r.url().endsWith("/live-comparisons/replay"),
  );
  await area.getByRole("button", { name: "Watch 1003" }).click();
  const response = await start;
  expect(response.request().postDataJSON()).toEqual({
    period: "AM",
    demand: 100,
    seed: 1003,
    mode: "ADAPTIVE",
    share: 50,
    signals: true,
  });
  expect(response.ok()).toBeTruthy();
  await expect(area.locator(".live-map")).toHaveCount(2);
  await area.getByLabel("Comparison speed").selectOption("16");
  await expect(
    area.getByText("Both runs match all six published metrics."),
  ).toBeVisible({ timeout: 85000 });
  await area.getByRole("button", { name: "Back to results" }).click();
  await expect(area.getByRole("button", { name: "Watch 1003" })).toBeVisible();
});
