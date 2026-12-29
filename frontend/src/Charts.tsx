import { useEffect, useId, useRef, useState } from "react";
import type { RingResult, Trial, Snapshot } from "./types";
import { number, strategies } from "./types";
import "./charts.css";

const metricNames = {
  active: "Active vehicles",
  exited: "Completed trips",
  pending: "Pending requests",
  meanDelay: "Mean stopped delay (s)",
};

export function HistoryChart({
  history,
  metric,
  color = "#62e5bf",
}: {
  history: Snapshot[];
  metric: keyof typeof metricNames;
  color?: string;
}) {
  const gradient = useId();
  const [cursor, setCursor] = useState<number | null>(null);
  const first = history[0],
    last = history.at(-1);
  if (!first || !last || first.time === last.time)
    return (
      <div className="trend-empty">Run the simulation to see the trend</div>
    );
  const values = history.map((s) => s.metrics[metric]);
  const peak = Math.max(1, ...values);
  const step = 10 ** Math.floor(Math.log10(peak));
  const max = Math.ceil(peak / step) * step;
  const x = (s: Snapshot) =>
    (100 * (s.time - first.time)) / (last.time - first.time);
  const y = (v: number) => 100 - (100 * v) / max;
  const line = history.map((s, i) => x(s) + "," + y(values[i])).join(" ");
  const index =
    cursor == null
      ? history.length - 1
      : history.reduce(
          (best, s, i) =>
            Math.abs(x(s) - cursor) < Math.abs(x(history[best]) - cursor)
              ? i
              : best,
          0,
        );
  const point = history[index];
  const readout =
    number(values[index], metric === "meanDelay" ? 1 : 0) +
    " at " +
    number(point.time, 2) +
    " s";
  return (
    <div className="trend-figure">
      <div className="trend-caption">
        <span>{cursor == null ? "Latest" : "Sample"}</span>
        <b style={{ color }}>{readout}</b>
      </div>
      <div className="trend-plot">
        {[0, 0.5, 1].map((k) => (
          <div className="trend-rule" key={k} style={{ bottom: k * 100 + "%" }}>
            <span>{number(max * k, Number.isInteger(max * k) ? 0 : 1)}</span>
          </div>
        ))}
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor={color} stopOpacity=".32" />
              <stop offset="1" stopColor={color} stopOpacity=".025" />
            </linearGradient>
          </defs>
          <polygon
            points={"0,100 " + line + " 100,100"}
            fill={"url(#" + gradient + ")"}
          />
          <polyline
            points={line}
            stroke={color}
            fill="none"
            strokeWidth="2"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <i
          style={{
            left: x(point) + "%",
            top: y(values[index]) + "%",
            backgroundColor: color,
          }}
        />
        <input
          type="range"
          min={0}
          max={history.length - 1}
          step={1}
          value={index}
          aria-label={metricNames[metric] + " over simulation time"}
          aria-valuetext={readout}
          onChange={(e) => setCursor(x(history[+e.target.value]))}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            setCursor((100 * (e.clientX - rect.left)) / rect.width);
          }}
          onPointerLeave={() => setCursor(null)}
          onBlur={() => setCursor(null)}
        />
      </div>
      <div className="trend-times">
        <span>{number(first.time, 2)} s</span>
        <span>{number(last.time, 2)} s</span>
      </div>
    </div>
  );
}

const speeds = [
  ["<3 m/s", "#ff896e"],
  ["3–<7 m/s", "#ffd081"],
  ["≥7 m/s · AV", "#77afff"],
  ["≥7 m/s · Human", "#62e5bf"],
];

export function RingChart({ result }: { result: RingResult }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const render = () => {
      const scale = window.devicePixelRatio || 1;
      const w = c.clientWidth,
        h = c.clientHeight;
      if (w < 100 || h < 100) return;
      c.width = Math.round(w * scale);
      c.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const left = 54,
        top = 16,
        width = w - left - 20,
        height = h - top - 30;
      ctx.font = "11px Consolas, monospace";
      ctx.fillStyle = "#a3b5cb";
      ctx.strokeStyle = "#243950";
      const ticks = w < 370 ? 2 : 4;
      for (let j = 0; j <= ticks; j++) {
        const t = j / ticks;
        const x = left + t * width;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + height);
        ctx.stroke();
        ctx.textAlign = "center";
        ctx.fillText(+(result.config.duration * t).toFixed(2) + " s", x, h - 9);
      }
      for (let j = 0; j <= 4; j++) {
        const t = j / 4;
        const y = top + (1 - t) * height;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(left + width, y);
        ctx.stroke();
        ctx.textAlign = "right";
        ctx.fillText(
          +(result.config.length * t).toFixed(2) + " m",
          left - 7,
          y + 4,
        );
      }
      for (const p of result.trajectories) {
        const x = left + (p.time / result.config.duration) * width;
        const y = top + (1 - p.position / result.config.length) * height;
        ctx.fillStyle =
          speeds[p.speed < 3 ? 0 : p.speed < 7 ? 1 : p.autonomous ? 2 : 3][1];
        ctx.fillRect(x - 0.8, y - 0.8, 1.6, 1.6);
      }
    };
    const observer = new ResizeObserver(render);
    observer.observe(c);
    return () => observer.disconnect();
  }, [result]);
  return (
    <div className="wave-chart">
      <canvas
        ref={canvas}
        className="ring-chart"
        aria-label={
          "Vehicle positions around a " +
          result.config.length +
          " m ring over " +
          result.config.duration +
          " seconds. Mean speed " +
          number(result.meanSpeed, 2) +
          " m/s."
        }
        role="img"
      />
      <div className="wave-legend">
        {speeds.map(([label, color]) => (
          <span key={label}>
            <i style={{ backgroundColor: color }} />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}
export function Comparison({ trials }: { trials: Trial[] }) {
  if (trials.some((trial) => trial.variant))
    return <PairedResults trials={trials} />;
  const groups = Object.entries(strategies)
    .map(([key, label]) => {
      const list = trials.filter((t) => t.strategy === key);
      const mean = (f: (t: Trial) => number) =>
        list.reduce((a, t) => a + f(t), 0) / Math.max(1, list.length);
      return {
        key,
        label,
        samples: list.length,
        valid: list.every((t) => t.metrics.exited > 0),
        mean: mean((t) => t.metrics.meanTravel),
        completed: mean((t) => t.metrics.exited),
        p95: mean((t) => t.metrics.p95Travel),
        pending: mean((t) => t.metrics.pending),
        variation:
          list.length > 1
            ? Math.sqrt(
                list.reduce(
                  (a, t) =>
                    a +
                    (t.metrics.meanTravel -
                      mean((t) => t.metrics.meanTravel)) **
                      2,
                  0,
                ) /
                  (list.length - 1),
              )
            : 0,
      };
    })
    .filter((g) => g.samples > 0);
  const max = Math.max(1, ...groups.map((g) => (g.valid ? g.mean : 0)));
  return (
    <div className="comparison">
      <div className="comparison-head">
        <span>Strategy</span>
        <span>Avg. travel time (s)</span>
        <span>Completed</span>
        <span>P95 (s)</span>
        <span>SD (s)</span>
        <span>Pending</span>
      </div>
      {groups.map((g) => (
        <div className="comparison-row" key={g.key}>
          <b>{g.label}</b>
          <div className="bar-cell">
            <div
              style={{ width: ((g.valid ? g.mean : 0) / max) * 100 + "%" }}
            />
            <span>{g.valid ? number(g.mean, 1) : "—"}</span>
          </div>
          <span>{number(g.completed, 1)}</span>
          <span>{g.valid ? number(g.p95, 1) : "—"}</span>
          <span>{g.valid && g.samples > 1 ? number(g.variation, 1) : "—"}</span>
          <span>{number(g.pending, 1)}</span>
        </div>
      ))}
    </div>
  );
}

function difference(
  a: number | null,
  b: number | null,
  direction: "higher" | "lower" | "neutral",
) {
  const delta = a == null || b == null ? null : b - a;
  const percent = delta == null || !a ? null : (100 * delta) / a;
  const status =
    delta == null || direction === "neutral"
      ? null
      : delta === 0
        ? "Unchanged"
        : (direction === "higher") === delta > 0
          ? "Improved"
          : "Worse";
  const change =
    percent == null ? "—" : (percent > 0 ? "+" : "") + number(percent, 1) + "%";
  return { delta, status, change };
}

function PairedResults({ trials }: { trials: Trial[] }) {
  const [query, setQuery] = useState("");
  const a = trials.filter((t) => t.variant === "A"),
    b = trials.filter((t) => t.variant === "B");
  const fields: [
    string,
    (t: Trial) => number | null | undefined,
    string,
    "lower" | "higher" | "neutral",
  ][] = [
    [
      "Mean travel time",
      (t) => (t.metrics.exited ? t.metrics.meanTravel : null),
      "s",
      "lower",
    ],
    [
      "Median travel time",
      (t) => (t.metrics.exited ? t.metrics.medianTravel : null),
      "s",
      "lower",
    ],
    [
      "P95 travel time",
      (t) => (t.metrics.exited ? t.metrics.p95Travel : null),
      "s",
      "lower",
    ],
    ["Completed trips", (t) => t.metrics.exited, "", "higher"],
    [
      "Mean intersection traversal",
      (t) => t.metrics.performance?.meanCrossingTime,
      "s",
      "lower",
    ],
    [
      "Completed intersection traversals",
      (t) => t.metrics.performance?.crossingsCompleted,
      "",
      "higher",
    ],
    ["Throughput", (t) => t.metrics.throughput, "veh/h", "higher"],
    [
      "Mean stopped delay",
      (t) => (t.metrics.entered ? t.metrics.meanDelay : null),
      "s",
      "lower",
    ],
    [
      "Mean vehicle speed",
      (t) =>
        t.metrics.entered && t.metrics.meanSpeed != null
          ? t.metrics.meanSpeed * 3.6
          : null,
      "km/h",
      "higher",
    ],
    ["Peak road queue", (t) => t.metrics.maxQueue, "veh", "lower"],
    [
      "Peak network queue",
      (t) => t.metrics.performance?.peakNetworkQueue,
      "veh",
      "lower",
    ],
    [
      "Road-speed time loss",
      (t) => t.metrics.performance?.speedDeficitVehicleHours,
      "veh·h",
      "lower",
    ],
    [
      "Demand entry waiting",
      (t) => t.metrics.performance?.pendingVehicleHours,
      "veh·h",
      "lower",
    ],
    ["Congestion", (t) => t.metrics.congestionSeconds, "road·s", "lower"],
    ["Stops", (t) => t.metrics.stops, "", "lower"],
    [
      "Average road queue",
      (t) => t.metrics.performance?.meanQueue,
      "veh",
      "lower",
    ],
    [
      "Stopped vehicle time",
      (t) => t.metrics.performance?.stoppedPercent,
      "%",
      "lower",
    ],
    [
      "Stops per entrant",
      (t) => t.metrics.performance?.stopsPerVehicle,
      "",
      "lower",
    ],
    [
      "Vehicle-hours stopped",
      (t) => t.metrics.performance?.congestionVehicleHours,
      "veh·h",
      "lower",
    ],
    [
      "Vehicle-hours near idle",
      (t) => t.metrics.performance?.idlingVehicleHours,
      "veh·h",
      "lower",
    ],
    [
      "Nominal lane utilization",
      (t) => t.metrics.performance?.laneUtilizationPercent,
      "%",
      "neutral",
    ],
    [
      "Capacity-blocked entrants",
      (t) => t.metrics.performance?.blockedEntrants,
      "veh",
      "lower",
    ],
    [
      "Within-run travel time SD",
      (t) => t.metrics.performance?.travelTimeSd,
      "s",
      "lower",
    ],
    [
      "Trips >150% ideal travel time",
      (t) => t.metrics.performance?.excessiveDelayPercent,
      "%",
      "lower",
    ],
    [
      "Network time with queues",
      (t) => t.metrics.performance?.networkCongestedSeconds,
      "s",
      "lower",
    ],
    ["Hard braking", (t) => t.metrics.hardBrakes, "", "lower"],
    ["Longest stopped delay", (t) => t.metrics.maxWait, "s", "lower"],
    ["Active at end", (t) => t.metrics.active, "", "neutral"],
    ["Pending demand", (t) => t.metrics.pending, "", "lower"],
    [
      "Total processing",
      (t) =>
        t.metrics.totalProcessingNanos == null
          ? null
          : t.metrics.totalProcessingNanos / 1e6,
      "ms",
      "lower",
    ],
  ];
  const mean = (list: Trial[], f: (t: Trial) => number | null | undefined) => {
    const values = list.map(f);
    return values.length && values.every((v): v is number => v != null)
      ? values.reduce((sum, v) => sum + v, 0) / values.length
      : null;
  };
  const sd = (list: Trial[]) =>
    list.length < 2 || list.some((t) => !t.metrics.exited)
      ? null
      : Math.sqrt(
          list.reduce(
            (sum, t) =>
              sum +
              (t.metrics.meanTravel -
                mean(list, (x) => x.metrics.meanTravel)!) **
                2,
            0,
          ) /
            (list.length - 1),
        );
  const visible = fields.filter(([name]) =>
    name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const variability = "Travel-time SD across seeds"
    .toLowerCase()
    .includes(query.trim().toLowerCase());
  const seeds = (list: Trial[]) =>
    list
      .map((t) => t.seed)
      .sort((x, y) => x - y)
      .join(",");
  const matched = a.length > 0 && seeds(a) === seeds(b);
  return (
    <div className="pair-results">
      <div className="pair-key">
        <span>A · {a.length} trials</span>
        <span>B · {b.length} trials</span>
        {matched ? "Matched seeds" : "Unmatched seeds"}
      </div>
      <div className="pair-summary" aria-label="Key outcome comparisons">
        {fields
          .filter(([label]) =>
            ["Mean stopped delay", "Throughput", "Peak network queue"].includes(
              label,
            ),
          )
          .map(([label, f, unit, direction]) => {
            const av = mean(a, f),
              bv = mean(b, f),
              max = Math.max(1, av ?? 0, bv ?? 0),
              { change, status } = difference(av, bv, direction);
            return (
              <div className="pair-summary-item" key={label}>
                <b>
                  {label} <small>({unit})</small>
                </b>
                <div className="pair-outcome" data-status={status}>
                  <strong>{change}</strong>
                  {status ?? "Unavailable"}
                </div>
                {[
                  ["A", av],
                  ["B", bv],
                ].map(([name, value]) => (
                  <div className="pair-bar-row" key={String(name)}>
                    <span>{name}</span>
                    <div className="pair-bar-track">
                      <div
                        className={
                          name === "A" ? "baseline-bar" : "experiment-bar"
                        }
                        style={{
                          width:
                            typeof value === "number"
                              ? `${(value / max) * 100}%`
                              : 0,
                        }}
                      />
                    </div>
                    <span>
                      {typeof value === "number" ? number(value, 1) : "—"}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}
      </div>
      <div className="pair-tools">
        <strong>All outcomes</strong>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Filter outcomes"
          placeholder="Filter outcomes"
        />
      </div>
      <div
        className="table-scroll"
        role="region"
        aria-label="Comparison details"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th>Measured outcome</th>
              <th>A</th>
              <th>B</th>
              <th>Δ B−A</th>
              <th>Change</th>
            </tr>
          </thead>
          <tbody>
            {!visible.length && !variability && (
              <tr>
                <td colSpan={5}>No matching outcomes</td>
              </tr>
            )}
            {visible.map(([label, f, unit, direction]) => {
              const av = mean(a, f),
                bv = mean(b, f),
                { delta, change, status } = difference(av, bv, direction);
              return (
                <tr key={label}>
                  <td>
                    {label}
                    {unit ? " (" + unit + ")" : ""}
                  </td>
                  <td>{av == null ? "—" : number(av, 2)}</td>
                  <td>{bv == null ? "—" : number(bv, 2)}</td>
                  <td>
                    {delta == null
                      ? "—"
                      : (delta > 0 ? "+" : "") + number(delta, 2)}
                  </td>
                  <td data-status={status}>
                    {change}
                    {status && <small className="change-label">{status}</small>}
                  </td>
                </tr>
              );
            })}
            {variability && (
              <tr>
                <td>Travel-time SD across seeds (s)</td>
                <td>{sd(a) == null ? "—" : number(sd(a)!, 2)}</td>
                <td>{sd(b) == null ? "—" : number(sd(b)!, 2)}</td>
                <td>—</td>
                <td>—</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="panel-note">
        Changes compare B with A. Percentages are unavailable for a zero
        baseline. Results describe these runs only. Travel times exclude trips
        still in progress.
      </p>
    </div>
  );
}
