import { useCallback, useEffect, useRef, useState } from "react";
import { GitCompare, Pause, Play } from "lucide-react";
import type { Map as GLMap } from "maplibre-gl";
import LiveComparisonCharts, {
  type ComparisonSample,
} from "./LiveComparisonCharts";
import TrafficMap from "./TrafficMap";
import type { Network, Selection, Snapshot } from "./types";
import { api, number } from "./types";
import "./live-comparison.css";

type Controller = "ADAPTIVE" | "MAX_PRESSURE";
type Frame = {
  id: string;
  fixed: Snapshot;
  optimized: Snapshot;
  running: boolean;
  speed: number;
};
type Session = { source: string; network: Network; frame: Frame };

const controllerNames = { ADAPTIVE: "Adaptive", MAX_PRESSURE: "Max pressure" };
const root = "/live-comparisons";
const queued = (s: Snapshot) =>
  s.roads.reduce((sum, road) => sum + road.queue, 0);

const meanWait = (s: Snapshot) =>
  s.metrics.entered ? s.metrics.meanDelay : null;

type ComparisonView = { frame: Frame; history: ComparisonSample[] };

function recordFrame(
  previous: ComparisonView | null,
  frame: Frame,
): ComparisonView {
  const history = previous?.history ?? [];
  const last = history.at(-1);
  if (last && frame.fixed.time <= last.time) return { frame, history };

  const sample: ComparisonSample = {
    time: frame.fixed.time,
    queue: [queued(frame.fixed), queued(frame.optimized)],
    wait: [meanWait(frame.fixed), meanWait(frame.optimized)],
  };
  // Keep the origin and the latest observed pair in each simulated second.
  const sameSecond =
    last && last.time > 0 && Math.floor(last.time) === Math.floor(sample.time);
  return {
    frame,
    history: [...(sameSecond ? history.slice(0, -1) : history), sample],
  };
}

function Outcome({
  label,
  fixed,
  optimized,
  digits = 0,
  suffix = "",
  lower = true,
  optimizedName,
}: {
  label: string;
  fixed: number | null;
  optimized: number | null;
  digits?: number;
  suffix?: string;
  lower?: boolean;
  optimizedName: string;
}) {
  const delta = fixed === null || optimized === null ? null : optimized - fixed;
  const rounded = delta === null ? null : Number(delta.toFixed(digits));
  const format = (value: number | null) =>
    value === null ? "—" : number(value, digits) + suffix;
  return (
    <div className="live-outcome">
      <strong>{label}</strong>
      <span>
        Fixed <b>{format(fixed)}</b>
      </span>
      <span>
        {optimizedName} <b>{format(optimized)}</b>
      </span>
      <small
        data-effect={
          rounded ? (rounded < 0 === lower ? "better" : "worse") : undefined
        }
      >
        {rounded !== null && rounded !== 0
          ? format(Math.abs(rounded)) +
            (suffix === " s"
              ? rounded < 0
                ? " shorter"
                : " longer"
              : rounded < 0
                ? " fewer"
                : " more")
          : rounded === 0
            ? "No difference"
            : "Awaiting entries"}
      </small>
    </div>
  );
}

function ComparisonRun({
  mode,
  layers,
}: {
  mode: Controller;
  layers: Record<string, boolean>;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [view, setView] = useState<ComparisonView | null>(null);
  const frame = view?.frame;
  const acceptFrame = useCallback(
    (next: Frame) => setView((previous) => recordFrame(previous, next)),
    [],
  );
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<Selection | null>(null);
  const revision = useRef(0);
  const maps = useRef(new Set<GLMap>());
  const linkMap = useCallback((map: GLMap) => {
    maps.current.add(map);
    function synchronize(event: { comparisonSync?: boolean }) {
      if (event.comparisonSync) return;
      for (const peer of maps.current) {
        if (peer !== map)
          peer.jumpTo(
            {
              center: map.getCenter(),
              zoom: map.getZoom(),
              bearing: map.getBearing(),
              pitch: map.getPitch(),
            },
            { comparisonSync: true },
          );
      }
    }
    map.on("moveend", synchronize);
    return () => {
      map.off("moveend", synchronize);
      maps.current.delete(map);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    let id: string | undefined;
    async function poll() {
      const version = revision.current;
      try {
        const next = await api<Frame>(root + "/" + id);
        if (cancelled) return;
        if (version === revision.current) acceptFrame(next);
        timer = setTimeout(poll, next.running ? 220 : 850);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      }
    }
    function close(id: string) {
      void fetch("/api" + root + "/" + id, {
        method: "DELETE",
        keepalive: true,
      }).catch(() => {});
    }
    api<Session>(root, { mode })
      .then((value) => {
        id = value.frame.id;
        if (cancelled) return close(id);
        setSession(value);
        acceptFrame(value.frame);
        timer = setTimeout(poll, 220);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (id) close(id);
    };
  }, [mode, acceptFrame]);

  async function control(running: boolean, speed: number) {
    if (!frame) return;
    revision.current++;
    setBusy(true);
    try {
      const next = await api<Frame>(root + "/" + frame.id + "/control", {
        running,
        speed,
      });
      revision.current++;
      acceptFrame(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error)
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  if (!session || !view || !frame)
    return (
      <div className="empty" role="status">
        Preparing both simulations…
      </div>
    );

  const { fixed, optimized, running, speed } = frame;
  const controller = controllerNames[mode];
  const complete = fixed.time >= 1800;
  const junction =
    selection?.kind === "junction"
      ? selection.id
      : selection?.kind === "road"
        ? session.network.roads[selection.id]?.to
        : fixed.signals[0]?.junction;
  const inbound = fixed.roads.filter(
    (road) => session.network.roads[road.id]?.to === junction,
  );
  const optimizedRoads = new Map(
    optimized.roads.map((road) => [road.id, road]),
  );

  return (
    <>
      <div className="live-playback">
        <button
          className="primary"
          disabled={busy || complete}
          onClick={() => control(!running, speed)}
        >
          {running ? <Pause size={16} /> : <Play size={16} />}
          {running ? "Pause both" : "Play both"}
        </button>
        <label>
          Speed{" "}
          <select
            aria-label="Comparison speed"
            value={speed}
            disabled={busy}
            onChange={(e) => control(running, +e.target.value)}
          >
            {[0.25, 0.5, 1, 2, 4, 8, 16].map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
        <span>
          <b>{number(fixed.time, 1)} s</b> simulated ·{" "}
          {complete ? "Complete" : running ? "Running" : "Paused"}
        </span>
        <span>
          <b>{number(fixed.metrics.requested)}</b> arrivals per run so far
        </span>
      </div>
      <details className="panel comparison-explainer">
        <summary>How to read the comparison</summary>
        <dl>
          <div>
            <dt>Queues now</dt>
            <dd>
              Vehicles currently queued on the modeled roads. Queues can change
              sharply when a light turns green.
            </dd>
          </div>
          <div>
            <dt>Average stopped wait</dt>
            <dd>
              Total time spent below 1 m/s divided by vehicles that entered each
              run. This average includes active and completed trips.
            </dd>
          </div>
          <div>
            <dt>Completed trips and waiting to enter</dt>
            <dd>
              Read these together. A shorter on-road queue can also happen when
              more arrivals are still waiting outside the network.
            </dd>
          </div>
          <div>
            <dt>Fair comparison</dt>
            <dd>
              Both runs receive the same arrivals and start empty. Look for
              sustained differences in the charts. Use Experiments for repeated
              trials across seeds.
            </dd>
          </div>
        </dl>
      </details>
      <div className="live-outcomes" aria-label="Live impact">
        <Outcome
          optimizedName={controller}
          label="Vehicles queued now"
          fixed={queued(fixed)}
          optimized={queued(optimized)}
        />
        <Outcome
          optimizedName={controller}
          label="Mean stopped wait per entrant"
          fixed={meanWait(fixed)}
          optimized={meanWait(optimized)}
          digits={1}
          suffix=" s"
        />
        <Outcome
          optimizedName={controller}
          label="Trips completed"
          fixed={fixed.metrics.exited}
          optimized={optimized.metrics.exited}
          lower={false}
        />
        <Outcome
          optimizedName={controller}
          label="Waiting to enter"
          fixed={fixed.metrics.pending}
          optimized={optimized.metrics.pending}
        />
      </div>
      <LiveComparisonCharts
        history={view.history}
        optimizedName={controllerNames[mode]}
      />
      <div className="live-maps">
        {[
          { name: "Fixed signals", data: fixed },
          { name: controllerNames[mode] + " signals", data: optimized },
        ].map(({ name, data }) => (
          <section className="panel live-map" key={name}>
            <div className="panel-heading">
              <h2>{name}</h2>
              <span>
                {data.signals.length === 1
                  ? data.signals[0].yellow
                    ? "Yellow clearance"
                    : data.signals[0].clearance
                      ? "All red"
                      : (data.signals[0].stage ?? "Green")
                  : data.signals.length + " signals"}
              </span>
            </div>
            <TrafficMap
              network={session.network}
              snapshot={data}
              running={running}
              speed={speed}
              layers={layers}
              onMapReady={linkMap}
              onSelect={(value) =>
                setSelection(value.kind === "vehicle" ? null : value)
              }
              selected={selection}
            />
          </section>
        ))}
      </div>
      {inbound.length > 0 && (
        <section className="panel live-approaches">
          <div className="panel-heading">
            <h2>Approach comparison · {junction}</h2>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Approach</th>
                  <th scope="col">Fixed queue</th>
                  <th scope="col">{controller} queue</th>
                  <th scope="col">Fixed stopped time</th>
                  <th scope="col">{controller} stopped time</th>
                </tr>
              </thead>
              <tbody>
                {inbound.map((road) => (
                  <tr key={road.id}>
                    <td>{session.network.roads[road.id]?.from}</td>
                    <td>{road.queue} veh</td>
                    <td>{optimizedRoads.get(road.id)?.queue ?? "—"} veh</td>
                    <td>
                      {number(fixed.metrics.roadDelay[road.id] ?? 0, 1)} veh·s
                    </td>
                    <td>
                      {number(optimized.metrics.roadDelay[road.id] ?? 0, 1)}{" "}
                      veh·s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="panel-note">
            Select a road or junction on either map to compare approaches.
            Stopped time sums the seconds vehicles spent below 1 m/s on each
            approach.
          </p>
        </section>
      )}
    </>
  );
}

export default function LiveComparison({
  layers,
}: {
  layers: Record<string, boolean>;
}) {
  const [mode, setMode] = useState<Controller>("ADAPTIVE");
  const [run, setRun] = useState(0);
  return (
    <section className="live-comparison">
      <div className="panel live-intro">
        <div>
          <h2>
            <GitCompare size={18} /> Live signal comparison
          </h2>
          <p>
            Both simulations start empty with the same seeded arrivals,
            destinations, driver mix and incidents. Only signal timing changes.
          </p>
        </div>
        <label>
          Optimized controller{" "}
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as Controller)}
          >
            <option value="ADAPTIVE">Adaptive</option>
            <option value="MAX_PRESSURE">Max pressure</option>
          </select>
          <small className="controller-note">
            {mode === "ADAPTIVE"
              ? "Responds to waiting traffic."
              : "Balances inbound queues against downstream space."}{" "}
            Changing controller starts a fresh comparison.
          </small>
        </label>
        <button className="ghost" onClick={() => setRun(run + 1)}>
          Restart both
        </button>
      </div>
      <ComparisonRun key={mode + run} mode={mode} layers={layers} />
    </section>
  );
}
