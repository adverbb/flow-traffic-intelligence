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
  const { frame, network: loadNetwork } = await (await started).json();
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
  const summary = page.getByRole("region", { name: "Results at a glance" });
  await expect(summary).toContainText("Waiting for traffic demand");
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
  const countQueued = (roads: { queue: number }[]) =>
    roads.reduce((sum, road) => sum + road.queue, 0);
  const differences = [
    countQueued(paused.fixed.roads) - countQueued(paused.optimized.roads),
    Number(
      (
        paused.fixed.metrics.meanDelay - paused.optimized.metrics.meanDelay
      ).toFixed(1),
    ),
    paused.optimized.metrics.exited - paused.fixed.metrics.exited,
    paused.fixed.metrics.pending - paused.optimized.metrics.pending,
  ];
  const improving = differences.filter((change) => change > 0).length;
  const worsening = differences.filter((change) => change < 0).length;
  await expect(summary.locator('[data-effect="better"]')).toHaveCount(
    improving,
  );
  await expect(summary.locator('[data-effect="worse"]')).toHaveCount(worsening);
  await expect(summary.locator(".live-summary-verdict")).toHaveText(
    improving && worsening
      ? "Mixed results so far"
      : improving
        ? "Adaptive is ahead so far"
        : worsening
          ? "Fixed timing is ahead so far"
          : "No difference so far",
  );
  const queueChange = differences[0];
  if (queueChange)
    await expect(
      summary.getByText("Vehicles queued now").locator(".."),
    ).toContainText(
      Math.abs(queueChange) + (queueChange > 0 ? " fewer" : " more"),
    );
  await page.getByText("Exact values for both runs", { exact: true }).click();
  const waits = page
    .locator(".live-outcome")
    .filter({ hasText: "Mean stopped wait" });
  await expect(waits.locator("b").first()).not.toHaveText("—");
  await expect(
    page.getByRole("heading", { name: /Approach comparison/ }),
  ).toBeVisible();
  const highlight = page.getByLabel("Highlight queue differences");
  const legends = page.locator(".live-map").getByLabel("Map legend");
  await expect(highlight).toBeChecked();
  await expect(legends.getByText("QUEUE CHANGE", { exact: true })).toHaveCount(
    2,
  );
  await highlight.uncheck();
  await expect(legends.getByLabel("Road overlay")).toHaveCount(2);
  await highlight.check();

  const firstMap = page.locator(".live-map").first();
  const canvas = firstMap.locator(".maplibregl-canvas");
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const popup = firstMap.locator(".maplibregl-popup-content");
  let roadId: string | undefined;
  for (const [x, y] of [
    [0.25, 0.5],
    [0.25, 0.55],
    [0.25, 0.45],
    [0.75, 0.5],
    [0.75, 0.55],
    [0.75, 0.45],
  ]) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
    const hint = await popup.allTextContents();
    const road = hint[0]?.match(/^(.+?) · Fixed \d+ queued · Optimized/);
    if (!road) continue;
    roadId = road[1];
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    break;
  }
  expect(roadId).toBeDefined();
  const detail = page.getByRole("region", {
    name: "Selected road queue difference",
  });
  const fixedQueue = paused.fixed.roads.find(
    (road: { id: string }) => road.id === roadId,
  ).queue;
  const optimizedQueue = paused.optimized.roads.find(
    (road: { id: string }) => road.id === roadId,
  ).queue;
  await expect(detail.locator("dd")).toHaveText([
    fixedQueue + " queued",
    optimizedQueue + " queued",
  ]);
  const extra = optimizedQueue - fixedQueue;
  await expect(detail).toContainText(
    extra === 0
      ? "No difference"
      : Math.abs(extra) + (extra < 0 ? " fewer" : " more"),
  );
  const roadTrends = page.getByRole("region", { name: "Selected road trends" });
  await expect(
    roadTrends.getByRole("heading", { name: /Road history/ }),
  ).toBeVisible();
  const roadQueue = roadTrends.getByRole("slider", {
    name: "Vehicles queued history",
  });
  const roadWait = roadTrends.getByRole("slider", {
    name: "Mean stopped wait per road entry history",
  });
  await expect(roadQueue).toHaveAttribute(
    "aria-valuetext",
    new RegExp(
      "Fixed " + fixedQueue + " veh[.] Adaptive " + optimizedQueue + " veh",
    ),
  );
  await roadQueue.press("Home");
  await expect(roadQueue).toHaveAttribute(
    "aria-valuetext",
    "0.00 seconds. Fixed 0 veh. Adaptive 0 veh",
  );
  await expect(roadWait).toHaveAttribute(
    "aria-valuetext",
    "0.00 seconds. Fixed —. Adaptive —",
  );
  await roadQueue.press("End");
  const waitReading = (snapshot: typeof paused.fixed) => {
    const entries = snapshot.roads.find(
      (road: { id: string }) => road.id === roadId,
    ).entries;
    return entries
      ? Math.fround(
          (snapshot.metrics.roadDelay[roadId!] ?? 0) / entries,
        ).toLocaleString("en-US", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        }) + " s"
      : "—";
  };
  await expect(roadWait).toHaveAttribute(
    "aria-valuetext",
    new RegExp(
      "Fixed " +
        waitReading(paused.fixed) +
        ".*Adaptive " +
        waitReading(paused.optimized),
    ),
  );
  await roadQueue.blur();
  const latestRoad = await roadQueue.getAttribute("aria-valuetext");
  await page.getByRole("button", { name: "Play both" }).click();
  await expect(roadQueue).not.toHaveAttribute("aria-valuetext", latestRoad!);
  await page.getByRole("button", { name: "Pause both" }).click();
  await expect(
    page.getByRole("region", { name: "Live comparison trends" }),
  ).toBeVisible();
  await detail.getByRole("button", { name: "Clear road selection" }).click();
  await expect(detail).toHaveCount(0);
  await expect(roadTrends).toHaveCount(0);

  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  const rankedFrame = await (await request.get(path)).json();
  const rankings = page.getByRole("region", { name: "Road rankings" });
  const rankBy = rankings.getByLabel("Rank roads by");
  type RankRoad = { id: string; meanQueue: number | null; entries: number };
  const predicted = (metric: "queue" | "wait") =>
    (rankedFrame.fixed.roads as RankRoad[]).flatMap((road) => {
      const other = (rankedFrame.optimized.roads as RankRoad[]).find(
        (candidate) => candidate.id === road.id,
      )!;
      const a =
        metric === "queue"
          ? road.meanQueue
          : road.entries
            ? (rankedFrame.fixed.metrics.roadDelay[road.id] ?? 0) / road.entries
            : null;
      const b =
        metric === "queue"
          ? other.meanQueue
          : other.entries
            ? (rankedFrame.optimized.metrics.roadDelay[road.id] ?? 0) /
              other.entries
            : null;
      if (a == null || b == null) return [];
      const change = Number((b - a).toFixed(2));
      const segment = loadNetwork.roads[road.id];
      return change
        ? [{ name: segment.from + " → " + segment.to, change }]
        : [];
    });
  for (const metric of ["queue", "wait"] as const) {
    await rankBy.selectOption(metric);
    const rows = predicted(metric);
    expect(rows.length).toBeGreaterThan(0);
    for (const group of [
      { name: "Most improved roads", direction: -1 },
      { name: "Got worse roads", direction: 1 },
    ]) {
      const expected = rows
        .filter((row) => Math.sign(row.change) === group.direction)
        .sort(
          (a, b) =>
            group.direction * (b.change - a.change) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 5);
      const buttons = rankings
        .getByRole("table", { name: group.name })
        .getByRole("button");
      await expect(buttons).toHaveText(expected.map((row) => row.name));
    }
  }
  const rankedRoad = rankings.getByRole("table").getByRole("button").first();
  const rankedName = await rankedRoad.innerText();
  await rankedRoad.click();
  await expect(
    roadTrends.getByRole("heading", { name: "Road history · " + rankedName }),
  ).toBeVisible();
  await detail.getByRole("button", { name: "Clear road selection" }).click();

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

test("first-run example opens a paused comparison and keeps detailed settings available", async ({
  page,
  request,
}) => {
  const reset = await request.post("/api/reset", {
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
  expect(reset.ok()).toBeTruthy();
  await page.goto("/");
  const intro = page.getByRole("region", { name: "Getting started" });
  await expect(intro).toBeVisible();
  await expect(page.getByLabel("Traffic volume value")).toBeVisible();
  await expect(
    page.getByLabel("Traffic controller", { exact: true }),
  ).toBeHidden();
  await page
    .getByText("Driver mix, signals and presets", { exact: true })
    .click();
  await expect(
    page.getByLabel("Traffic controller", { exact: true }),
  ).toBeVisible();
  await page.getByText("Advanced parameters", { exact: true }).click();
  await expect(page.getByLabel("Random seed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Open example comparison" }).click();
  await expect(page.getByRole("button", { name: "Play both" })).toBeVisible();
  await expect(page.locator(".source-title")).toContainText(
    "Valencia Boulevard",
  );
  await page.getByText("How to read the comparison", { exact: true }).click();
  await expect(
    page.getByText("Both runs receive the same arrivals", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Turn comparison off" }).click();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Run simulation" }),
  ).toBeEnabled();
  await expect(intro).toHaveCount(0);
});
