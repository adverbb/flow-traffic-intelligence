import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const header =
  "period,demand_pct,seed,signals,self_driving_pct,requested,entered,finished,pending,active,mean_wait_s,mean_queue_per_road,peak_queue,mean_travel_s,p95_travel_s";
function treatments(scenario) {
  return ["FIXED", "ADAPTIVE", "MAX_PRESSURE"].flatMap((mode) =>
    (mode === "FIXED" || scenario.endsWith("-100")
      ? [0, 25, 50, 75, 100]
      : [0]
    ).map((share) => mode + "-" + share),
  );
}
export const scenarios = [75, 100, 125].flatMap((demand) => [
  "AM-" + demand,
  "PM-" + demand,
]);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const read = (file) => readFileSync(file, "utf8");

export function parse(csv, scenario, seed) {
  const variants = treatments(scenario);
  const [columns, ...lines] = csv.trim().split(/\r?\n/);
  assert.equal(columns, header);
  assert.equal(
    lines.length,
    variants.length * 10,
    "Expected ten complete blocks",
  );
  const blocks = new Map();
  for (const line of lines) {
    const [period, demand, id, mode, share, ...metrics] = line.split(",");
    assert.equal(period + "-" + demand, scenario);
    assert.match(id, /^\d+$/);
    assert(Number.isSafeInteger(+id));
    const key = mode + "-" + share;
    assert(variants.includes(key));
    assert.equal(metrics.length, 10);
    assert(
      metrics.every((x) => /^\d+(\.\d+)?$/.test(x) && Number.isFinite(+x)),
      "Invalid observation",
    );
    const [
      requests,
      entered,
      finished,
      pending,
      active,
      wait,
      queue,
      peak,
      travel,
      p95,
    ] = metrics.map(Number);
    assert(
      [requests, entered, finished, pending, active, peak].every(
        Number.isSafeInteger,
      ),
    );
    assert(
      finished > 0 &&
        entered === finished + active &&
        requests === entered + pending,
      "Vehicle conservation failed",
    );
    if (!blocks.has(+id)) blocks.set(+id, new Map());
    const block = blocks.get(+id);
    assert(!block.has(key), "Duplicate treatment");
    block.set(key, { requests, finished, wait, pending, queue, travel, p95 });
  }
  const first = seed ?? Math.min(...blocks.keys());
  const pairs = Array.from({ length: 10 }, (_, i) => blocks.get(first + i));
  for (const block of pairs) {
    assert.equal(block?.size, variants.length, "Missing seed or treatment");
    assert.equal(
      new Set([...block.values()].map((r) => r.requests)).size,
      1,
      "Unmatched arrivals",
    );
  }
  return pairs.map(
    (block) => new Map(variants.map((name) => [name, block.get(name)])),
  );
}

export function summarize(blocks) {
  return [...blocks[0].keys()].map((name) => {
    const observations = blocks.map((b) => b.get(name));
    const avg = (field) => mean(observations.map((r) => r[field]));
    return {
      name,
      finished: avg("finished"),
      wait: avg("wait"),
      pending: avg("pending"),
      queue: avg("queue"),
      trips: blocks.map(
        (b) => 100 * (b.get(name).finished / b.get("FIXED-0").finished - 1),
      ),
      seconds: blocks.map((b) => b.get(name).wait - b.get("FIXED-0").wait),
    };
  });
}

// Compare treatment effects, not raw counts from different traffic samples.
export function material(current, prior, threshold) {
  const shift = mean(current) - mean(prior);
  return (
    Math.abs(shift) >= threshold &&
    current.filter((x) => Math.sign(x - mean(prior)) === Math.sign(shift))
      .length >= 9
  );
}
export function changes(rows, previous) {
  const findings = [];
  for (const [i, row] of rows.entries()) {
    assert.equal(row.name, previous[i].name);
    for (const [metric, limit, unit] of [
      ["trips", 5, "percentage points in completed trips"],
      ["seconds", 10, "seconds in wait"],
    ]) {
      const old = previous[i][metric],
        now = row[metric];
      if (material(now, old, limit))
        findings.push(
          row.name +
            " shifted by " +
            (mean(now) - mean(old)).toFixed(2) +
            " " +
            unit +
            " relative to the previous effect.",
        );
    }
  }
  return findings;
}
// Hold driver mix constant to distinguish the effect of signal timing from adoption.
export function pairedSignals(blocks) {
  const rows = [];
  for (const key of blocks[0].keys()) {
    const [mode, share] = key.split("-");
    if (mode === "FIXED") continue;
    const diff = (field) =>
      blocks.map((b) => b.get(key)[field] - b.get("FIXED-" + share)[field]);
    const finished = diff("finished");
    const average = mean(finished);
    const sd = Math.sqrt(
      finished.reduce((total, x) => total + (x - average) ** 2, 0) /
        (finished.length - 1),
    );
    rows.push({
      mode,
      share,
      average,
      sd,
      more: finished.filter((n) => n > 0).length,
      same: finished.filter((n) => n === 0).length,
      less: finished.filter((n) => n < 0).length,
      wait: mean(diff("wait")),
      pending: mean(diff("pending")),
    });
  }
  return rows;
}
function signalTable(blocks) {
  return [
    "### Changing only the signals",
    "Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.",
    [
      "| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |",
      "|---|---:|---:|---:|---:|---:|---:|",
      ...pairedSignals(blocks).map(
        (r) =>
          "| " +
          (r.mode === "ADAPTIVE" ? "Adaptive" : "Max pressure") +
          " | " +
          r.share +
          "% | " +
          r.average.toFixed(1) +
          " | " +
          r.sd.toFixed(1) +
          " | " +
          [r.more, r.same, r.less].join(" / ") +
          " | " +
          r.wait.toFixed(1) +
          " | " +
          r.pending.toFixed(1) +
          " |",
      ),
    ].join("\n"),
  ].join("\n\n");
}
export function table(rows) {
  return [
    "| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...rows.map(
      (r) =>
        "| " +
        r.name
          .replace("MAX_PRESSURE", "Max pressure")
          .replace("ADAPTIVE", "Adaptive")
          .replace("FIXED", "Fixed")
          .replace("-", ", ") +
        "% | " +
        [r.finished, r.wait, r.pending, r.queue]
          .map((n) => n.toFixed(1))
          .join(" | ") +
        " | " +
        mean(r.trips).toFixed(1) +
        "% | " +
        mean(r.seconds).toFixed(1) +
        " s |",
    ),
  ].join("\n");
}

export function plan(day) {
  const index = Date.parse(day + "T00:00:00Z") / 86400000;
  assert(
    Number.isInteger(index) &&
      index > 0 &&
      new Date(index * 86400000).toISOString().startsWith(day + "T"),
  );
  return { scenario: scenarios[index % scenarios.length], seed: index * 10 };
}
export function evaluate(root, out, day, csv, revision) {
  const { scenario, seed } = plan(day);
  const file = scenario + ".csv";
  const previous = existsSync(join(root, "latest", file))
    ? "latest"
    : "reference";
  const before = read(join(root, previous, file));
  const blocks = parse(csv, scenario, seed);
  const rows = summarize(blocks);
  const findings = changes(rows, summarize(parse(before, scenario)));
  const report =
    [
      "# Lyons Avenue · " + scenario.replace("-", " · ") + "% demand",
      day +
        " UTC · seeds " +
        seed +
        "–" +
        (seed + 9) +
        " · engine revision " +
        revision,
      "Each row averages ten matched runs. Changes compare with fixed signals and human drivers. Negative wait changes mean less time stopped.",
      table(rows),
      signalTable(blocks),
      "## Comparison with the " + previous + " batch",
      findings.length
        ? findings.map((f) => "- " + f).join("\n")
        : "No material shift detected. No repository update.",
      "Screening thresholds are 5 percentage points in trip change or 10 seconds in wait change. At least nine paired effects must land on the same side of the previous mean. These are simulation results, not observations of real drivers.",
    ].join("\n\n") + "\n";
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, file), csv);
  writeFileSync(join(out, "report.md"), report);
  writeFileSync(join(out, "previous.csv"), before);
  if (findings.length) {
    const dest = join(root, "latest");
    mkdirSync(dest, { recursive: true });
    writeFileSync(join(dest, file), csv);
    writeFileSync(join(dest, scenario + ".md"), report);
  }
  return report;
}
if (import.meta.main) {
  const root = "results/corridor";
  if (process.argv[2] === "reference") {
    console.log(
      "# Matched traffic trials\n\nThe first table for each profile compares all configurations with fixed timing and human drivers. The second isolates the effect of the controller. [Methods and interpretation](README.md)\n\n" +
        scenarios
          .map((key) => {
            const blocks = parse(
              read(join(root, "reference", key + ".csv")),
              key,
              1000,
            );
            return [
              "## " + key.replace("-", " · ") + "% demand",
              table(summarize(blocks)),
              signalTable(blocks),
              "[Raw trials](reference/" + key + ".csv)",
            ].join("\n\n");
          })
          .join("\n\n"),
    );
  } else {
    const day = process.argv[2] ?? new Date().toISOString().slice(0, 10);
    const { scenario, seed } = plan(day);
    const csv = execFileSync(
      "java",
      [
        "-Xmx1600m",
        "-Djava.util.concurrent.ForkJoinPool.common.parallelism=3",
        "-cp",
        "engine/target/classes",
        "examples/CorridorTrials.java",
        ...scenario.split("-"),
        String(seed),
      ],
      { encoding: "utf8" },
    );
    console.log(
      evaluate(
        root,
        "engine/target/daily",
        day,
        csv,
        execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
      ),
    );
  }
}
