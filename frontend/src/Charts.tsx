import { useEffect, useRef } from "react";
import type { RingResult, Trial, Snapshot } from "./types";
import { number, strategies } from "./types";
export function HistoryChart({
  history,
  metric,
  color = "#69c8b1",
}: {
  history: Snapshot[];
  metric: "active" | "exited" | "pending" | "meanDelay";
  color?: string;
}) {
  const values = history.map((s) => s.metrics[metric]);
  const max = Math.max(1, ...values);
  const w = 440,
    h = 120;
  const line = values
    .map(
      (v, i) =>
        (i / Math.max(1, values.length - 1)) * w +
        "," +
        (h - 4 - (v / max) * (h - 12)),
    )
    .join(" ");
  return (
    <svg
      viewBox={"0 0 " + w + " " + h}
      className="spark-chart"
      role="img"
      aria-label={metric + " over time"}
    >
      <path
        d={"M0 25H" + w + " M0 65H" + w + " M0 105H" + w}
        stroke="#26343e"
        strokeDasharray="3 4"
      />
      <polyline
        points={line}
        stroke={color}
        fill="none"
        strokeWidth="2.3"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function RingChart({ result }: { result: RingResult }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const w = c.width,
      h = c.height;
    ctx.fillStyle = "#111b24";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#26343e";
    ctx.lineWidth = 1;
    for (let j = 0; j <= 5; j++) {
      const y = 20 + (j * (h - 48)) / 5;
      ctx.beginPath();
      ctx.moveTo(42, y);
      ctx.lineTo(w - 12, y);
      ctx.stroke();
      ctx.fillStyle = "#91a3b0";
      ctx.font = "11px monospace";
      ctx.fillText(
        String(Math.round(result.config.length * (1 - j / 5))),
        3,
        y + 4,
      );
    }
    for (const p of result.trajectories) {
      const x = 42 + (p.time / result.config.duration) * (w - 56),
        y = 20 + (1 - p.position / result.config.length) * (h - 48);
      ctx.fillStyle =
        p.speed < 3
          ? "#f17b63"
          : p.speed < 7
            ? "#e8b56b"
            : p.autonomous
              ? "#79bfff"
              : "#71cbb1";
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.fillStyle = "#9cadb8";
    ctx.fillText("0 s", 42, h - 8);
    ctx.fillText(result.config.duration + " s", w - 50, h - 8);
  }, [result]);
  return (
    <canvas
      ref={canvas}
      width={900}
      height={360}
      className="ring-chart"
      aria-label="Time–space diagram, slow vehicles shown in orange"
      role="img"
    />
  );
}
export function Comparison({ trials }: { trials: Trial[] }) {
  if (trials.some((trial) => trial.variant))
    return <PairedResults trials={trials} />;
  const groups = Object.entries(strategies).map(([key, label]) => {
    const list = trials.filter((t) => t.strategy === key);
    const mean = (f: (t: Trial) => number) =>
      list.reduce((a, t) => a + f(t), 0) / Math.max(1, list.length);
    return {
      key,
      label,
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
                  (t.metrics.meanTravel - mean((t) => t.metrics.meanTravel)) **
                    2,
                0,
              ) /
                (list.length - 1),
            )
          : 0,
    };
  });
  const max = Math.max(1, ...groups.map((g) => g.mean));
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
            <div style={{ width: (g.mean / max) * 100 + "%" }} />
            <span>{number(g.mean, 1)}</span>
          </div>
          <span>{number(g.completed, 1)}</span>
          <span>{number(g.p95, 1)}</span>
          <span>{number(g.variation, 1)}</span>
          <span>{number(g.pending, 1)}</span>
        </div>
      ))}
    </div>
  );
}

function PairedResults({ trials }: { trials: Trial[] }) {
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
      (t) => (t.metrics.totalProcessingNanos ?? 0) / 1e6,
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
  return (
    <div className="pair-results">
      <div className="result-info">
        A: {a.length} trials · B: {b.length} trials · matched seeds
      </div>
      <div className="pair-summary" aria-label="Key outcome comparisons">
        {fields
          .filter(([label]) =>
            ["Mean stopped delay", "Throughput", "Peak network queue"].includes(
              label,
            ),
          )
          .map(([label, f, unit]) => {
            const av = mean(a, f),
              bv = mean(b, f),
              max = Math.max(1, av ?? 0, bv ?? 0);
            return (
              <div className="pair-summary-item" key={label}>
                <b>
                  {label} ({unit})
                </b>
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
      <div className="table-scroll">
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
            {fields.map(([label, f, unit, direction]) => {
              const av = mean(a, f),
                bv = mean(b, f),
                delta = av == null || bv == null ? null : bv - av,
                good =
                  direction === "higher"
                    ? delta != null && delta > 0
                    : direction === "lower"
                      ? delta != null && delta < 0
                      : false;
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
                  <td
                    className={
                      delta == null || delta === 0 || direction === "neutral"
                        ? ""
                        : good
                          ? "success"
                          : "danger"
                    }
                  >
                    {av && delta != null
                      ? `${delta > 0 ? "+" : ""}${number((delta / av) * 100, 1)}%`
                      : "—"}
                    {delta != null &&
                      delta !== 0 &&
                      direction !== "neutral" && (
                        <small className="change-label">
                          {good ? "Improved" : "Worse"}
                        </small>
                      )}
                  </td>
                </tr>
              );
            })}
            <tr>
              <td>Travel-time SD across seeds (s)</td>
              <td>{sd(a) == null ? "—" : number(sd(a)!, 2)}</td>
              <td>{sd(b) == null ? "—" : number(sd(b)!, 2)}</td>
              <td>—</td>
              <td>—</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="panel-note">
        A and B are independent configurations. Means across paired seeds are
        descriptive; completed trips are censored at the episode horizon.
        Negative or positive changes can represent improvements or regressions
        depending on the metric.
      </p>
    </div>
  );
}
