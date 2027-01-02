import { useCallback, useEffect, useRef, useState } from "react";
import { GitCompare, Pause, Play } from "lucide-react";
import type { Map as GLMap } from "maplibre-gl";
import LiveComparisonCharts, {
  type ComparisonSample,
} from "./LiveComparisonCharts";
import {
  COMPARISON_SECONDS,
  readRoadComparison,
  recordRoadComparison,
  type RoadComparisonHistory,
} from "./roadComparisonHistory";
import RoadRankings from "./RoadRankings";
import TrafficMap, {
  point,
  isLyons,
  queueDifferenceColors,
  type RoadQueueComparison,
} from "./TrafficMap";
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

type ComparisonView = {
  frame: Frame;
  history: ComparisonSample[];
  roadHistory: RoadComparisonHistory;
};

function recordFrame(
  previous: ComparisonView | null,
  frame: Frame,
): ComparisonView {
  const history = previous?.history ?? [];
  const last = history.at(-1);
  if (previous && last && frame.fixed.time <= last.time)
    return { ...previous, frame };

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
    roadHistory: recordRoadComparison(
      previous?.roadHistory,
      frame.fixed,
      frame.optimized,
    ),
  };
}

function outcome(
  label: string,
  fixed: number | null,
  optimized: number | null,
  suffix = "",
  lower = true,
) {
  const digits = suffix === " s" ? 1 : 0;
  const delta =
    fixed === null || optimized === null
      ? null
      : Number((optimized - fixed).toFixed(digits));
  const format = (value: number | null) =>
    value === null ? "—" : number(value, digits) + suffix;
  const change = delta
    ? format(Math.abs(delta)) +
      (suffix === " s"
        ? delta < 0
          ? " shorter"
          : " longer"
        : delta < 0
          ? " fewer"
          : " more")
    : delta === 0
      ? "No difference"
      : "Awaiting entries";
  const effect = delta ? (delta < 0 === lower ? "better" : "worse") : null;
  return {
    label,
    fixed: format(fixed),
    optimized: format(optimized),
    change,
    effect,
  };
}

type Outcome = ReturnType<typeof outcome>;

function ResultsSummary({
  baseline,
  outcomes,
  controller,
  hasTraffic,
  longerQueue,
}: {
  baseline: string;
  outcomes: Outcome[];
  controller: string;
  hasTraffic: boolean;
  longerQueue?: { approach: string; extra: number };
}) {
  const gains = outcomes.filter((metric) => metric.effect === "better");
  const losses = outcomes.filter((metric) => metric.effect === "worse");
  const headline = !hasTraffic
    ? "Waiting for traffic demand"
    : gains.length && losses.length
      ? "Mixed results so far"
      : gains.length
        ? controller + " is ahead so far"
        : losses.length
          ? (baseline === "Fixed"
              ? "Fixed timing"
              : baseline === "Human only"
                ? "Human driving"
                : baseline) + " is ahead so far"
          : "No difference so far";
  return (
    <section
      className="panel live-summary"
      aria-labelledby="live-summary-title"
    >
      <div className="panel-heading">
        <h2 id="live-summary-title">Results at a glance</h2>
        <span>Single matched run</span>
      </div>
      <div className="live-summary-body">
        <p className="live-summary-verdict">{headline}</p>
        {hasTraffic && (gains.length > 0 || losses.length > 0) && (
          <div className="live-summary-columns">
            {[
              { title: "Where " + controller + " helped", metrics: gains },
              { title: "Where " + controller + " did worse", metrics: losses },
            ].map((group) => (
              <div key={group.title}>
                <h3>{group.title}</h3>
                {group.metrics.length ? (
                  <ul>
                    {group.metrics.map((metric) => (
                      <li key={metric.label}>
                        <span>{metric.label}</span>
                        <b data-effect={metric.effect}>{metric.change}</b>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>None across the network so far</p>
                )}
              </div>
            ))}
          </div>
        )}
        {hasTraffic && longerQueue && (
          <p className="live-summary-approach">
            <a href="#live-approach-detail">{longerQueue.approach}</a> has the
            largest increase at the selected junction, with{" "}
            <b>
              {number(longerQueue.extra)} more{" "}
              {longerQueue.extra === 1 ? "vehicle" : "vehicles"} queued
            </b>{" "}
            under {controller}.
          </p>
        )}
      </div>
    </section>
  );
}

function OutcomeCard({
  baseline,
  metric,
  optimizedName,
}: {
  baseline: string;
  metric: Outcome;
  optimizedName: string;
}) {
  return (
    <div className="live-outcome">
      <strong>{metric.label}</strong>
      <span>
        {baseline} <b>{metric.fixed}</b>
      </span>
      <span>
        {optimizedName} <b>{metric.optimized}</b>
      </span>
      <small data-effect={metric.effect}>{metric.change}</small>
    </div>
  );
}

export type Replay = {
  request: {
    period: string;
    demand: number;
    seed: number;
    mode: import("./researchData").Mode;
    share: number;
    signals: boolean;
  };
  names: [string, string];
  expected: [number[], number[]];
  date: string | null;
};

function matches(snapshot: Snapshot, expected: number[]) {
  const m = snapshot.metrics;
  return [
    m.exited,
    m.meanDelay,
    m.performance?.meanQueue,
    m.pending,
    m.meanTravel,
    m.p95Travel,
  ].every(
    (value, i) => value != null && Math.abs(value - expected[i]) <= 0.000050001,
  );
}

export function ComparisonRun({
  replay,
  share = null,
  mode = "ADAPTIVE",
  layers,
}: {
  replay?: Replay;
  share?: number | null;
  mode?: Controller;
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
  const [showQueueDifference, setShowQueueDifference] = useState(true);
  const [selection, setSelection] = useState<Selection | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const inspectedRoadId = selection?.kind === "road" ? selection.id : null;
  useEffect(() => {
    if (inspectedRoadId)
      detailRef.current?.scrollIntoView({ block: "nearest" });
  }, [inspectedRoadId]);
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
    function onPageHide(event: PageTransitionEvent) {
      if (!event.persisted && id) close(id);
    }
    window.addEventListener("pagehide", onPageHide);
    api<Session>(
      replay ? root + "/replay" : root,
      replay
        ? replay.request
        : share === null
          ? { mode }
          : { mode: "FIXED", selfDrivingShare: share / 100 },
    )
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
      window.removeEventListener("pagehide", onPageHide);
      cancelled = true;
      clearTimeout(timer);
      if (id) close(id);
    };
  }, [mode, share, acceptFrame, replay]);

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
  const baseline = replay
    ? replay.names[0]
    : share === null
      ? "Fixed"
      : "Human only";
  const controller = replay
    ? replay.names[1]
    : share === null
      ? controllerNames[mode]
      : share + "% self-driving";
  const corridor = isLyons(session.network);
  const sites = corridor
    ? fixed.signals
        .map((signal) => session.network.junctions[signal.junction])
        .sort((a, b) => a.x - b.x)
    : [];
  const queuesAt = (data: Snapshot, id: string) =>
    data.roads.reduce(
      (sum, r) => sum + (session.network.roads[r.id].to === id ? r.queue : 0),
      0,
    );
  function zoomTo(id?: string) {
    if (!session) return;
    const network = session.network;
    const site = id ? network.junctions[id] : null;
    const nodes = Object.values(network.junctions);
    const xs = nodes.map((n) => n.x),
      ys = nodes.map((n) => n.y);
    setSelection(id ? { kind: "junction", id } : null);
    for (const map of maps.current)
      map.fitBounds(
        [
          point(
            network,
            site ? site.x - 95 : Math.min(...xs),
            site ? site.y + 95 : Math.max(...ys),
          ),
          point(
            network,
            site ? site.x + 95 : Math.max(...xs),
            site ? site.y - 95 : Math.min(...ys),
          ),
        ],
        { duration: 0, padding: site ? 18 : 42, maxZoom: 19 },
      );
  }
  const complete = fixed.time >= (replay ? 600 : COMPARISON_SECONDS);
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
  const roadQueues: RoadQueueComparison = new Map(
    fixed.roads.flatMap((road) => {
      const other = optimizedRoads.get(road.id);
      return other
        ? [[road.id, { fixed: road.queue, optimized: other.queue }]]
        : [];
    }),
  );
  const selectedRoad =
    selection?.kind === "road"
      ? session.network.roads[selection.id]
      : undefined;
  const selectedQueue = selectedRoad && roadQueues.get(selectedRoad.id);
  const delta = selectedQueue
    ? selectedQueue.optimized - selectedQueue.fixed
    : 0;
  const outcomes = [
    outcome("Vehicles queued now", queued(fixed), queued(optimized)),
    outcome(
      "Mean stopped wait per entrant",
      meanWait(fixed),
      meanWait(optimized),
      " s",
    ),
    outcome(
      "Trips completed",
      fixed.metrics.exited,
      optimized.metrics.exited,
      "",
      false,
    ),
    outcome(
      "Waiting to enter",
      fixed.metrics.pending,
      optimized.metrics.pending,
    ),
  ];
  let longerQueue: { approach: string; extra: number } | undefined;
  for (const road of inbound) {
    const current = optimizedRoads.get(road.id);
    if (!current) continue;
    const extra = current.queue - road.queue;
    if (extra > (longerQueue?.extra ?? 0)) {
      longerQueue = { approach: session.network.roads[road.id].from, extra };
    }
  }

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
        {replay ? (
          <progress aria-label="Replay progress" max={600} value={fixed.time} />
        ) : (
          <a href="#compare-maps">Watch both maps ↓</a>
        )}
        {replay &&
          complete &&
          (matches(fixed, replay.expected[0]) &&
          matches(optimized, replay.expected[1]) ? (
            <strong role="status">
              Both runs match all six published metrics.
            </strong>
          ) : (
            <strong className="error" role="alert">
              Replay differs from the published trial. The engine or dataset may
              have changed.
            </strong>
          ))}
      </div>
      {share !== null && (
        <section className="panel trip-readout" aria-label="Trips finished">
          <b>Trips finished</b>
          <span>
            {baseline} <strong>{number(fixed.metrics.exited)}</strong>
          </span>
          <span>
            {controller} <strong>{number(optimized.metrics.exited)}</strong>
          </span>
          <small>
            Same trips and fixed light settings. Each trip counts once, even
            across several lights.
          </small>
        </section>
      )}
      <ResultsSummary
        baseline={baseline}
        outcomes={outcomes}
        controller={controller}
        hasTraffic={fixed.metrics.requested > 0}
        longerQueue={longerQueue}
      />
      <details className="panel comparison-explainer">
        <summary>How to read the comparison</summary>
        <dl>
          {share !== null && (
            <div>
              <dt>Why might driving itself help?</dt>
              <dd>
                At the default settings, an average human reacts in 0.8 seconds
                and aims for a 1.3-second gap. An independent self-driving car
                reacts in 0.2 seconds and aims for a 0.9-second gap. These are
                model assumptions. A full road ahead can still block either
                driver.
              </dd>
            </div>
          )}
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
              Both runs receive the same arrivals and start empty. Switching
              questions restarts both runs. Look for sustained differences in
              the charts. Use Experiments for repeated trials across seeds.
            </dd>
          </div>
        </dl>
      </details>
      <details className="panel comparison-explainer">
        <summary>Exact values for both runs</summary>
        <div className="live-outcomes" aria-label="Live impact">
          {outcomes.map((metric) => (
            <OutcomeCard
              baseline={baseline}
              key={metric.label}
              metric={metric}
              optimizedName={controller}
            />
          ))}
        </div>
      </details>
      <LiveComparisonCharts
        baseline={baseline}
        history={view.history}
        optimizedName={controller}
      />
      <section
        id="compare-maps"
        className="panel queue-map-panel"
        aria-label="Map queue comparison"
      >
        <div className="queue-map-toolbar">
          <label>
            <input
              type="checkbox"
              checked={showQueueDifference}
              onChange={(event) => setShowQueueDifference(event.target.checked)}
            />{" "}
            Highlight queue differences
          </label>
          {showQueueDifference && (
            <div className="queue-map-key" aria-label="Queue difference legend">
              <span>
                <i style={{ background: queueDifferenceColors.better }} /> Fewer
                queued
              </span>
              <span>
                <i style={{ background: queueDifferenceColors.worse }} /> More
                queued
              </span>
              <span>
                <i style={{ background: queueDifferenceColors.same }} /> No
                change
              </span>
            </div>
          )}
        </div>
        <p>
          {showQueueDifference && (
            <>
              Colors compare {controller} with {baseline} right now. Thicker
              lines show larger differences.{" "}
            </>
          )}
          Click a road on either map to compare that direction, or see the{" "}
          <a href="#live-road-rankings">road rankings for the run so far</a>.
        </p>
        {selectedRoad && selectedQueue && (
          <div
            ref={detailRef}
            className="road-queue-detail"
            role="region"
            aria-label="Selected road queue difference"
          >
            <div>
              <h3>
                {selectedRoad.from} → {selectedRoad.to}
              </h3>
              <span
                data-effect={
                  delta === 0 ? "same" : delta < 0 ? "better" : "worse"
                }
              >
                {delta === 0
                  ? "No difference"
                  : number(Math.abs(delta)) +
                    (delta < 0 ? " fewer" : " more") +
                    (Math.abs(delta) === 1
                      ? " vehicle queued"
                      : " vehicles queued") +
                    " under " +
                    controller}
              </span>
            </div>
            <dl>
              <div>
                <dt>{baseline}</dt>
                <dd>{number(selectedQueue.fixed)} queued</dd>
              </div>
              <div>
                <dt>{controller}</dt>
                <dd>{number(selectedQueue.optimized)} queued</dd>
              </div>
            </dl>
            <button className="ghost" onClick={() => setSelection(null)}>
              Clear road selection
            </button>
          </div>
        )}
      </section>
      {selectedRoad && (
        <LiveComparisonCharts
          baseline={baseline}
          key={selectedRoad.id}
          history={readRoadComparison(view.roadHistory, selectedRoad.id)}
          road={selectedRoad.from + " → " + selectedRoad.to}
          optimizedName={controller}
          sampleInterval={view.roadHistory.interval}
        />
      )}
      {corridor && (
        <section className="panel lyons-route" aria-label="Lyons Avenue queues">
          <div>
            <strong>Lyons Avenue · west to east</strong>
            {!replay && (
              <button
                className="ghost"
                disabled={busy || complete}
                onClick={() => control(!running, speed)}
              >
                {running ? <Pause size={14} /> : <Play size={14} />}
                {running ? "Pause maps" : "Play maps"} · {number(fixed.time, 0)}{" "}
                s
              </button>
            )}
            <span>
              Queued now · {baseline} → {controller}
            </span>
          </div>
          <div className="lyons-stops">
            <button className="ghost" onClick={() => zoomTo()}>
              Whole corridor
            </button>
            {sites.map((site) => (
              <button key={site.id} onClick={() => zoomTo(site.id)}>
                <b>{site.id}</b>
                <span>
                  {queuesAt(fixed, site.id)} → {queuesAt(optimized, site.id)}
                </span>
              </button>
            ))}
          </div>
          <small>
            Select a light to zoom both maps. Each count includes all four
            approaches. The graphs cover the whole corridor.
          </small>
        </section>
      )}
      <div className="live-maps">
        {[
          {
            name: replay
              ? "Baseline · " + baseline
              : share === null
                ? "Fixed signals"
                : "Human drivers only",
            data: fixed,
          },
          {
            name: replay
              ? "Trial · " + controller
              : share === null
                ? controller + " signals"
                : controller,
            data: optimized,
          },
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
              baselineLabel={baseline}
              comparisonLabel={
                replay || share !== null ? controller : "Optimized"
              }
              queueComparison={roadQueues}
              showQueueDifference={showQueueDifference}
              onSelect={(value) =>
                setSelection(value.kind === "vehicle" ? null : value)
              }
              selected={selection}
            />
          </section>
        ))}
      </div>
      <RoadRankings
        baseline={baseline}
        fixed={fixed}
        optimized={optimized}
        network={session.network}
        controller={controller}
        selectedId={selectedRoad?.id}
        onSelect={(id) => {
          if (id === selectedRoad?.id)
            detailRef.current?.scrollIntoView({ block: "start" });
          else setSelection({ kind: "road", id });
        }}
      />
      {inbound.length > 0 && (
        <section className="panel live-approaches" id="live-approach-detail">
          <div className="panel-heading">
            <h2>Approach comparison · {junction}</h2>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Approach</th>
                  <th scope="col">{baseline} queue</th>
                  <th scope="col">{controller} queue</th>
                  <th scope="col">{baseline} stopped time</th>
                  <th scope="col">{controller} stopped time</th>
                </tr>
              </thead>
              <tbody>
                {inbound.map((road) => (
                  <tr key={road.id}>
                    <td>
                      <button
                        className="text-button"
                        onClick={() =>
                          setSelection({ kind: "road", id: road.id })
                        }
                        aria-pressed={selectedRoad?.id === road.id}
                      >
                        {session.network.roads[road.id]?.from}
                      </button>
                    </td>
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
  drivers,
  onDrivers,
  layers,
}: {
  drivers: boolean;
  onDrivers: (value: boolean) => void;
  layers: Record<string, boolean>;
}) {
  const [mode, setMode] = useState<Controller>("ADAPTIVE");
  const [share, setShare] = useState(50);
  const [run, setRun] = useState(0);
  return (
    <section className="live-comparison">
      <div
        className="question-picker"
        role="group"
        aria-label="What changes between runs?"
      >
        <button aria-pressed={!drivers} onClick={() => onDrivers(false)}>
          Can better signals shorten the wait?
        </button>
        <button aria-pressed={drivers} onClick={() => onDrivers(true)}>
          Do self-driving cars help?
        </button>
      </div>
      <div className="panel live-intro">
        <div>
          <h2>
            <GitCompare size={18} />{" "}
            {drivers
              ? "Human vs. self-driving traffic"
              : "Live signal comparison"}
          </h2>
          {drivers ? (
            <p>
              A line grows when cars arrive faster than they leave. A quicker
              reaction to green can let more cars through before red. Does that
              help drivers finish their trips, or just move the line to the next
              light?
            </p>
          ) : (
            <p>
              A fixed light follows a timer. A responsive light can give a
              longer green to a growing line. Both runs have the same drivers
              and trips. Does changing the timing reduce the total wait?
            </p>
          )}
        </div>
        {drivers ? (
          <label>
            Self-driving share
            <select
              aria-label="Self-driving share"
              value={share}
              onChange={(e) => setShare(+e.target.value)}
            >
              {[0, 25, 50, 75, 100].map((n) => (
                <option value={n} key={n}>
                  {n}%
                </option>
              ))}
            </select>
            <small className="controller-note">
              Each new car has this chance of driving itself in the second run.
              Changing it restarts both runs.
            </small>
          </label>
        ) : (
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
        )}
        <button className="ghost" onClick={() => setRun(run + 1)}>
          Restart both
        </button>
      </div>
      <ComparisonRun
        share={drivers ? share : null}
        key={(drivers ? "cars" + share : mode) + "-" + run}
        mode={mode}
        layers={layers}
      />
    </section>
  );
}
