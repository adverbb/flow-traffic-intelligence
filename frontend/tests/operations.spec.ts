import { test, expect } from "@playwright/test";
test("initializes a scenario, observes traffic, applies closure, and runs the ring lab", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "New scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Scenario laboratory" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Initialize scenario" }).click();
  await expect(
    page.getByRole("heading", { name: "Network operations" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(
    page.getByRole("button", { name: "Pause simulation" }),
  ).toBeVisible();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: "Pause simulation" }).click();
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page.getByRole("button", { name: "Apply incident" }).click();
  await expect(
    page.getByRole("button", { name: "Clear", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Clear", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Run ring experiment" }).click();
  await expect(
    page.getByRole("heading", { name: "Traffic shockwaves" }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByRole("heading", { name: "Human baseline" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Mixed traffic" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Experiments", exact: true }).click();
  await page.getByLabel("Duration (seconds)", { exact: true }).fill("100");
  await page.getByLabel("Trials per strategy").fill("1");
  await page.getByRole("button", { name: "Run comparison" }).click();
  await expect(
    page.getByText("5 completed trials", { exact: false }),
  ).toBeVisible({ timeout: 15000 });
  await expect(
    page.getByText("Network pressure", { exact: true }),
  ).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "CSV", exact: true }).click();
  expect((await downloaded).suggestedFilename()).toMatch(/\.csv$/);
});
