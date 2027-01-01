import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse, scenarios } from "./daily.mjs";

const read = (path) => readFileSync(path, "utf8").trim();
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const names = {
  FIXED: "Fixed",
  ADAPTIVE: "Adaptive",
  MAX_PRESSURE: "Max pressure",
};

export function profile(folder, key, latest = false) {
  const file = join(folder, key);
  const data = read(file + ".csv");
  const firstSeed = Number(data.split("\n")[1].split(",")[2]);
  const blocks = parse(data, key, latest ? firstSeed : 1000);
  const date = latest
    ? read(file + ".md").match(/^(\d{4}-\d{2}-\d{2}) UTC/m)?.[1]
    : null;
  if (latest && !date) throw new Error("Missing publication date for " + key);
  return {
    firstSeed,
    date,
    rows: [...blocks[0].keys()].map((id) => {
      const [mode, share] = id.split("-");
      return {
        mode,
        share: +share,
        trials: blocks.map((b) => {
          const r = b.get(id);
          return [r.finished, r.wait, r.queue, r.pending, r.travel, r.p95];
        }),
      };
    }),
  };
}

// These historical exports contain simple unquoted fields. Keep each study's units separate.
function csv(file) {
  const [header, ...rows] = read("results/" + file).split(/\r?\n/);
  const columns = header.split(",");
  return rows.map((line) => {
    const values = line.split(",");
    if (values.length !== columns.length)
      throw new Error("Unexpected columns in " + file);
    return Object.fromEntries(columns.map((k, i) => [k, values[i]]));
  });
}
function archive() {
  const studies = [];
  function add(
    title,
    source,
    data,
    group,
    field,
    wait,
    metric = "Trips completed",
  ) {
    const groups = Map.groupBy(data, group);
    const rows = [...groups].map(([name, items]) => ({
      name,
      count: items.length,
      value: mean(items.map((r) => +r[field])),
      wait: wait ? mean(items.map((r) => +r[wait])) : null,
    }));
    if (
      !rows.length ||
      rows.some(
        (r) =>
          !r.name ||
          !Number.isFinite(r.value) ||
          (wait && !Number.isFinite(r.wait)),
      )
    )
      throw new Error("Invalid study " + title);
    studies.push({ title, source, metric, rows });
  }
  const lyons = "lyons-study.csv";
  for (const period of ["AM", "PM"])
    add(
      "Lyons Avenue · " + period + " pilot",
      lyons,
      csv(lyons).filter((r) => r.period === period),
      (r) => names[r.signals] + " · " + r.self_driving_pct + "% self-driving",
      "finished",
      "mean_wait_s",
    );
  const junctions = "intersection-movement-study.csv";
  const labels = {
    fixed: "Fixed",
    adaptive: "Adaptive",
    "max-pressure": "Max pressure",
    "fixed-av50": "Fixed · 50% self-driving",
    "fixed-cooperative50": "Fixed · 50% cooperative",
    "adaptive-cooperative50": "Adaptive · 50% cooperative",
  };
  for (const [key, rows] of Map.groupBy(csv(junctions), (r) => r.scenario)) {
    const title = key
      .replace("mcbean-", "McBean × ")
      .replace("valencia", "Valencia")
      .replace("magic", "Magic Mountain")
      .replace("newhall", "Newhall Ranch")
      .replace("-am", " · AM")
      .replace("-pm", " · PM");
    add(
      title,
      junctions,
      rows,
      (r) => labels[r.variant],
      "completed",
      "waiting_s",
    );
  }
  const paired = "optimization-paired.csv";
  for (const [k, rows] of Map.groupBy(csv(paired), (r) => r.experiment)) {
    const title = {
      pressure: "Pressure signals",
      routing: "Dynamic routing",
      cooperative: "Cooperative highway",
      merging: "Cooperative merging",
      "green-wave": "Green wave",
    }[k];
    add(
      title,
      paired,
      rows,
      (r) => (r.variant === "A" ? "Baseline" : "Treatment"),
      "completed",
      "mean_delay_s",
    );
  }
  const saved = "mcbean-valencia-am-paired.json";
  add(
    "McBean × Valencia · paired pilot",
    saved,
    JSON.parse(read("results/" + saved)).trials.map((t) => ({
      ...t.metrics,
      variant: t.variant,
    })),
    (r) =>
      r.variant === "A" ? "Fixed · humans" : "Adaptive · 50% self-driving",
    "exited",
    "meanDelay",
  );
  add(
    "Urban grid · strategy bundles",
    "urban-trials.csv",
    csv("urban-trials.csv"),
    (r) =>
      r.strategy.toLowerCase() + " · " + +r.autonomy * 100 + "% self-driving",
    "completed",
    "delay_s",
  );
  add(
    "Ring road · braking waves",
    "ring-trials.csv",
    csv("ring-trials.csv"),
    (r) => +r.autonomy * 100 + "% self-driving",
    "mean_speed_mps",
    null,
    "Mean speed (m/s)",
  );
  return studies;
}
export function generate() {
  const reference = {},
    latest = {};
  for (const key of scenarios) {
    reference[key] = profile("results/corridor/reference", key);
    if (existsSync("results/corridor/latest/" + key + ".csv"))
      latest[key] = profile("results/corridor/latest", key, true);
  }
  return (
    JSON.stringify({ version: 1, reference, latest, archive: archive() }) + "\n"
  );
}
if (import.meta.main)
  writeFileSync("frontend/public/research.json", generate());
