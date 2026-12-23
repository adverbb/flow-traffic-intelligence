import { useState } from "react";
import type { Network, Road, RoadView, Snapshot } from "./types";
import { number } from "./types";
export function classifyRoad(road: RoadView) {
  return road.closed
    ? "Closed"
    : road.occupancy > 0.85 && road.speed < 1
      ? "Gridlock-like"
      : road.occupancy > 0.42
        ? "Heavy"
        : road.occupancy > 0.22
          ? "Moderate"
          : road.vehicles
            ? "Free flow"
            : "Empty";
}
export default function RoadEvidence({
  road,
  view,
  network,
  snapshot,
  history,
  onEdit,
}: {
  road: Road;
  view: RoadView;
  network: Network;
  snapshot: Snapshot;
  history: Snapshot[];
  onEdit: (lanes: number, speed: number) => void;
}) {
  const [laneCount, setLaneCount] = useState(road.lanes),
    [limit, setLimit] = useState(Math.round(road.speed * 3.6));
  const [advanced, setAdvanced] = useState(false);
  const earlier = history.filter((s) => snapshot.time - s.time >= 3).at(-1);
  const old = earlier?.roads.find((r) => r.id === road.id);
  const signal = snapshot.signals.find((s) => s.junction === road.to);
  const downstream = Object.values(network.roads).filter(
    (r) => r.from === road.to,
  );
  const downstreamViews = downstream
    .map((r) => snapshot.roads.find((v) => v.id === r.id))
    .filter((r): r is RoadView => Boolean(r));
  const blocked = downstreamViews.filter((r) => r.closed || r.occupancy > 0.85);
  const observations: string[] = [];
  if (old && view.queue > old.queue)
    observations.push(
      "Queue grew by " +
        (view.queue - old.queue) +
        " vehicles in " +
        number(snapshot.time - earlier!.time, 1) +
        " simulated seconds.",
    );
  if (old && view.queue < old.queue)
    observations.push(
      "Queue shrank by " +
        (old.queue - view.queue) +
        " vehicles over the recent observation interval.",
    );
  if (view.queue > 0 && view.speed < road.speed * 0.5)
    observations.push(
      "Average speed is below half of the road limit; " +
        view.queue +
        " vehicles are below 1 m/s.",
    );
  if (view.closed)
    observations.push("New entries are blocked by an active closure.");
  if (view.severity > 0 && !view.closed)
    observations.push(
      "An incident reduces the engine's effective speed limit on this road.",
    );
  if (signal && signal.clearance)
    observations.push(
      signal.yellow
        ? "The downstream intersection is changing signals through a yellow interval."
        : "The downstream intersection is in its all-red clearance phase.",
    );
  else if (signal && !(signal.greenRoads ?? [signal.green]).includes(road.id))
    observations.push(
      "The downstream signal currently serves a different approach.",
    );
  const inference = blocked.length
    ? "Downstream links with high occupancy or closures may be restricting discharge."
    : view.queue > 0 &&
        signal &&
        (signal.clearance ||
          !(signal.greenRoads ?? [signal.green]).includes(road.id))
      ? "The current red interval may be contributing to the queue."
      : view.brakingEvents > 0 && view.queue > 0
        ? "Repeated observed braking may contribute to stop-and-go flow."
        : "The current measurements do not isolate a specific congestion cause.";
  return (
    <div className="road-evidence">
      <h4>CONGESTION EVIDENCE</h4>
      <div className="evidence-status">
        <b>{classifyRoad(view)}</b>
        <small>{number(view.occupancy * 100, 1)}% nominal capacity</small>
      </div>
      <dl className="details">
        <dt>Nominal capacity</dt>
        <dd>{view.capacity ?? "—"} veh</dd>
        <dt>Entry flow (run avg)</dt>
        <dd>{number(view.inflow ?? 0)} veh/h</dd>
        <dt>Exit flow (run avg)</dt>
        <dd>{number(view.outflow ?? 0)} veh/h</dd>
        <dt>Entries / exits</dt>
        <dd>
          {view.entries ?? 0} / {view.exits ?? 0}
        </dd>
        <dt>Base routing weight</dt>
        <dd>
          {view.routingWeight == null
            ? "Closed"
            : number(view.routingWeight, 2)}
        </dd>
        <dt>Queue peak</dt>
        <dd>{view.maxQueue ?? 0} veh</dd>
        <dt>Queued duration</dt>
        <dd>{number(view.congestedSeconds ?? 0, 1)} s</dd>
        <dt>Braking events</dt>
        <dd>{view.brakingEvents ?? 0}</dd>
        <dt>Downstream constrained</dt>
        <dd>
          {blocked.length}/{downstream.length}
        </dd>
      </dl>
      <div className="evidence-note">
        <strong>Observed</strong>
        <p>
          {observations.length
            ? observations.join(" ")
            : "No queue growth or active restriction observed at this time."}
        </p>
        <strong>Potential contributing factor</strong>
        <p>{inference}</p>
      </div>
      <button className="ghost full" onClick={() => setAdvanced(!advanced)}>
        {advanced ? "Hide infrastructure settings" : "Edit infrastructure"}
      </button>
      {advanced && (
        <div className="road-edit">
          <label className="field">
            <span>Directional lanes</span>
            <input
              type="number"
              min="1"
              max="8"
              value={laneCount}
              onChange={(e) => setLaneCount(+e.target.value)}
            />
          </label>
          <label className="field">
            <span>Speed limit (km/h)</span>
            <input
              type="number"
              min="4"
              max="216"
              value={limit}
              onChange={(e) => setLimit(+e.target.value)}
            />
          </label>
          <button
            className="primary full"
            onClick={() => onEdit(laneCount, limit / 3.6)}
          >
            Apply infrastructure & restart
          </button>
          <small className="control-note">
            Changes infrastructure while preserving the graph and scenarios.
          </small>
        </div>
      )}
    </div>
  );
}
