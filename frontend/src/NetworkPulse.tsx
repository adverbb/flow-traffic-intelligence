import { ArrowUpRight, MousePointerClick, RadioTower } from "lucide-react";
import type { Network, Snapshot, Selection } from "./types";
import { number } from "./types";

export function Sparkline({
  history,
  measure,
}: {
  history: Snapshot[];
  measure: (s: Snapshot) => number | undefined;
}) {
  const samples = history.flatMap((s) => {
    const y = measure(s);
    return y == null || !Number.isFinite(y) ? [] : [{ x: s.time, y }];
  });
  if (samples.length < 2) return null;
  const start = samples[0].x,
    duration = samples[samples.length - 1].x - start;
  if (duration <= 0) return null;
  const peak = Math.max(...samples.map((p) => p.y), 1);
  const points = samples
    .map((p) =>
      [((p.x - start) * 88) / duration, 29 - (p.y * 25) / peak].join(","),
    )
    .join(" ");
  return (
    <svg className="trend" aria-hidden="true" viewBox="0 0 90 32">
      <polygon
        points={"0,31 " + points + " 88,31"}
        fill="currentColor"
        opacity=".1"
      />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.8"
        fill="none"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function NetworkPulse({
  snapshot,
  network,
  select,
}: {
  snapshot: Snapshot;
  network: Network;
  select: (selection: Selection) => void;
}) {
  const { signals, roads } = snapshot;
  const single = signals.length === 1 ? signals[0] : null;
  const rows = single
    ? roads.filter((r) => network.roads[r.id]?.to === single.junction)
    : [...roads].sort((a, b) => b.queue - a.queue || b.vehicles - a.vehicles);
  const shown = single ? rows : rows.filter((r) => r.queue > 0).slice(0, 4);
  const total = rows.reduce((n, r) => n + r.queue, 0);
  const max = Math.max(1, ...shown.map((r) => r.queue));
  const lamp = single?.yellow
    ? "Yellow"
    : single?.clearance
      ? "All red"
      : "Green";
  return (
    <section className="panel pulse">
      <div className="panel-heading">
        <h2>
          <RadioTower size={16} />
          Traffic monitor
        </h2>
        <small>
          {signals.length} signal{signals.length === 1 ? "" : "s"}
        </small>
      </div>
      {single && (
        <button
          className="stage"
          onClick={() => select({ kind: "junction", id: single.junction })}
        >
          <span className="lamps" aria-hidden="true">
            {["All red", "Yellow", "Green"].map((c) => (
              <i key={c} className={c === lamp ? "lit" : ""} />
            ))}
          </span>
          <span>
            <b>
              {single.clearance
                ? single.yellow
                  ? "Yellow clearance"
                  : "All red · clearing"
                : single.stage || single.green}
            </b>
            <small>
              {lamp} ·{" "}
              {single.phaseRemaining != null && !single.clearance
                ? number(single.phaseRemaining, 1) + " s left"
                : number(single.phaseAge, 1) + " s elapsed"}
            </small>
          </span>
          <ArrowUpRight size={15} />
        </button>
      )}
      <div
        className="queue-caption"
        title="Bars compare vehicle counts with the longest displayed queue."
      >
        <strong>{single ? "Inbound queues" : "Longest queues"}</strong>
        <span>
          {total} queued{single ? "" : " in network"}
        </span>
      </div>
      {!shown.length && (
        <div className="queue-empty">
          {snapshot.time === 0
            ? "Start the simulation to track queues here."
            : "No vehicles are queued on the network."}
        </div>
      )}
      {shown.map((r) => (
        <button
          key={r.id}
          className="queue-line"
          title={
            r.id + " · " + r.queue + " queued of " + r.vehicles + " on road"
          }
          onClick={() => select({ kind: "road", id: r.id })}
        >
          <span>{single ? network.roads[r.id].from : r.id}</span>
          <i>
            <i style={{ width: (100 * r.queue) / max + "%" }} />
          </i>
          <b>{r.queue}</b>
        </button>
      ))}
      <p>
        <MousePointerClick size={14} /> Select a road, junction or vehicle to
        inspect it.
      </p>
    </section>
  );
}
