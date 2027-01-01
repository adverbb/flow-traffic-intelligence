import { useState } from "react";
import { number } from "./types";

type Pair = readonly [number | null, number | null];

export type ComparisonSample = {
  time: number;
  queue: Pair;
  wait: Pair;
};

const metrics = [
  { key: "queue", label: "Vehicles queued", unit: "veh", digits: 0 },
  { key: "wait", label: "Mean stopped wait per entrant", unit: "s", digits: 1 },
] as const;

function clock(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  return minutes + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}

export default function LiveComparisonCharts({
  baseline,
  history,
  optimizedName,
  road,
  sampleInterval,
}: {
  baseline: string;
  history: readonly ComparisonSample[];
  optimizedName: string;
  road?: string;
  sampleInterval?: number;
}) {
  const [cursor, setCursor] = useState<number | null>(null);
  const latest = history.at(-1);
  if (!latest) return null;

  const duration = Math.max(1, latest.time);
  const x = (time: number) => (100 * time) / duration;
  const active =
    cursor === null
      ? latest
      : history.reduce((nearest, sample) =>
          Math.abs(sample.time - cursor) < Math.abs(nearest.time - cursor)
            ? sample
            : nearest,
        );
  const names = [baseline, optimizedName] as const;

  return (
    <section
      className="panel live-trends"
      aria-label={road ? "Selected road trends" : "Live comparison trends"}
    >
      <div className="panel-heading">
        <h2>{road ? "Road history · " + road : "Queues and wait over time"}</h2>
        <span>
          {cursor === null ? "Latest" : "Selected sample"} ·{" "}
          {number(active.time, 2)} s simulated
        </span>
      </div>
      <div className="live-trend-grid">
        {metrics.map(({ key, label: networkLabel, unit, digits }) => {
          const label =
            road && key === "wait"
              ? "Mean stopped wait per road entry"
              : networkLabel;
          const peak = history.reduce(
            (max, sample) =>
              Math.max(max, sample[key][0] ?? 0, sample[key][1] ?? 0),
            0,
          );
          // Both controllers share an axis. Use even intervals with whole vehicle counts.
          const step = Math.max(1, Math.ceil(peak / 3));
          const y = (value: number) => 100 - (100 * value) / (3 * step);
          const values = active[key];
          const format = (value: number | null) =>
            value === null ? "—" : number(value, digits) + " " + unit;
          return (
            <div className="live-trend" key={key}>
              <h3>{label}</h3>
              <div className="live-trend-key">
                {names.map((name, index) => (
                  <span key={name} data-series={index}>
                    <i aria-hidden="true" />
                    {name} <b>{format(values[index])}</b>
                  </span>
                ))}
              </div>
              <div className="live-trend-plot">
                {[0, 1, 2, 3].map((tick) => (
                  <span
                    className="live-trend-rule"
                    key={tick}
                    style={{ bottom: (100 * tick) / 3 + "%" }}
                  >
                    <span>{number(tick * step)}</span>
                  </span>
                ))}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <line
                    className="live-trend-cursor"
                    x1={x(active.time)}
                    x2={x(active.time)}
                    y1="0"
                    y2="100"
                    vectorEffect="non-scaling-stroke"
                  />
                  {names.map((name, index) => {
                    let path = "";
                    let hasPrevious = false;
                    for (const sample of history) {
                      const value = sample[key][index];
                      if (value !== null)
                        path +=
                          (hasPrevious ? "L" : "M") +
                          x(sample.time) +
                          "," +
                          y(value);
                      hasPrevious = value !== null;
                    }
                    return (
                      <path
                        key={name}
                        data-series={index}
                        d={path}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                </svg>
                {names.map((name, index) => {
                  const value = values[index];
                  return (
                    value !== null && (
                      <i
                        className="live-trend-point"
                        key={name}
                        data-series={index}
                        style={{
                          left: x(active.time) + "%",
                          top: y(value) + "%",
                        }}
                      />
                    )
                  );
                })}
                {history.length > 1 && (
                  <input
                    type="range"
                    min={0}
                    max={history.length - 1}
                    value={history.indexOf(active)}
                    aria-label={label + " history"}
                    aria-valuetext={
                      number(active.time, 2) +
                      " seconds. " +
                      names
                        .map(
                          (name, index) => name + " " + format(values[index]),
                        )
                        .join(". ")
                    }
                    onChange={(event) =>
                      setCursor(history[+event.target.value].time)
                    }
                    onPointerMove={(event) => {
                      if (event.pointerType === "touch") return;
                      const bounds =
                        event.currentTarget.getBoundingClientRect();
                      setCursor(
                        ((event.clientX - bounds.left) * duration) /
                          bounds.width,
                      );
                    }}
                    onPointerLeave={() => setCursor(null)}
                    onBlur={() => setCursor(null)}
                  />
                )}
              </div>
              <div className="live-trend-time">
                <span>0:00</span>
                <span>Simulation time</span>
                <span>{clock(latest.time)}</span>
              </div>
            </div>
          );
        })}
      </div>
      {road && (
        <p className="panel-note">
          Stopped wait is the time vehicles spent below 1 m/s on this directed
          road, divided by entries onto it. The charts include samples from the
          start of the run and update with new snapshots.
          {sampleInterval !== undefined &&
            sampleInterval > 1 &&
            " History is grouped in " +
              sampleInterval +
              "-second intervals for this network."}
        </p>
      )}
    </section>
  );
}
