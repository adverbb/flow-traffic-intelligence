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
