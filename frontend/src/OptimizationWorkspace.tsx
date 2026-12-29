import { useRef, useState } from "react";
import {
  Activity,
  ArrowDownToLine,
  GitBranch,
  ChevronDown,
  Zap,
} from "lucide-react";
import { effectivePolicy, legacyPolicy, number, download } from "./types";
import type {
  Config,
  Optimization,
  State,
  Snapshot,
  Selection,
  Strategy,
} from "./types";
import { RangeControl } from "./QuickControls";

function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="switch-line">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
function AlgorithmCard({
  title,
  description,
  status,
  children,
  technical,
}: {
  title: string;
  description: string;
  status: string;
  children: React.ReactNode;
  technical: string;
}) {
  return (
    <section className="panel algorithm-card">
      <div className="panel-heading">
        <h2>{title}</h2>
        <span className="tiny-tag" data-status={status.toLowerCase()}>
          {status}
        </span>
      </div>
      <div className="form-panel">
        <p className="panel-note">{description}</p>
        {children}
        <details className="technical-details">
          <summary>
            Technical explanation <ChevronDown size={13} />
          </summary>
          <p>{technical}</p>
        </details>
      </div>
    </section>
  );
}
const presets: {
  label: string;
  strategy: Strategy;
  adoption: number;
  extra?: Partial<Optimization>;
}[] = [
  { label: "Traditional traffic", strategy: "FIXED", adoption: 0 },
  { label: "Smart intersections", strategy: "ADAPTIVE", adoption: 0 },
  { label: "Intelligent routing", strategy: "ROUTING", adoption: 0 },
  { label: "Connected AVs", strategy: "COOPERATIVE", adoption: 0.6 },
  {
    label: "Coordinated highways",
    strategy: "COOPERATIVE",
    adoption: 1,
    extra: { cooperativeMerging: true },
  },
  {
    label: "Combined network",
    strategy: "PRESSURE",
    adoption: 0.6,
    extra: { signalMode: "MAX_PRESSURE", cooperativeMerging: true },
  },
];

export default function OptimizationWorkspace({
  draft,
  state,
  snapshot,
  onChange,
  onApply,
  onCompare,
  onInspect,
  busy,
}: {
  draft: Config;
  state: State | null;
  snapshot: Snapshot | null;
  onChange: (c: Config) => void;
  onApply: () => void;
  onCompare: (baseline: Config) => void;
  onInspect: (s: Selection) => void;
  busy: boolean;
}) {
  const [name, setName] = useState("FLOW-optimization");
  const file = useRef<HTMLInputElement>(null);
  const policy = effectivePolicy(draft),
    active = state ? effectivePolicy(state.config) : null;
  const dirty =
    JSON.stringify(policy) !== JSON.stringify(active) ||
    draft.autonomy !== state?.config.autonomy ||
    draft.latency !== state?.config.latency ||
    draft.fixedGreenSeconds !== state?.config.fixedGreenSeconds ||
    draft.platoonSize !== state?.config.platoonSize ||
    draft.communication !== state?.config.communication;
  const signalAvailable = (snapshot?.signals.length ?? 0) > 0;
  const corridor = state
    ? Object.values(state.network.junctions).filter(
        (n) =>
          n.control === "SIGNAL" &&
          Object.values(state.network.roads).some(
            (r) =>
              r.to === n.id &&
              (r.priority ?? 1) >= 2 &&
              state.network.junctions[r.from].x < n.x,
          ),
      ).length >= 2
    : false;
  const multiLane = state
    ? Object.values(state.network.roads).some((r) => r.lanes > 1)
    : false;
  const activeAv =
    snapshot?.vehicles.filter(
      (v) => v.driver === "AUTONOMOUS" || v.driver === "COOPERATIVE",
    ).length ?? 0;
  function patch(values: Partial<Optimization>) {
    onChange({ ...draft, optimization: { ...policy, ...values } });
  }
  const status = (enabled: boolean, compatible: boolean, waiting = false) =>
    !compatible
      ? "Incompatible"
      : !enabled
        ? "Disabled"
        : dirty
          ? "Restart required"
          : waiting
            ? "Waiting"
            : "Operational";
  const baseline: Config = {
    ...draft,
    autonomy: 0,
    strategy: "FIXED",
    optimization: legacyPolicy("FIXED"),
  };
  const [ablation, setAblation] = useState("signals");
  function compareAblation() {
    const change: Partial<Optimization> =
      ablation === "signals"
        ? { signalMode: "FIXED" }
        : ablation === "routing"
          ? { routingMode: "STATIC_TIME" }
          : ablation === "merging"
            ? { cooperativeMerging: false }
            : { cooperative: false, cooperativeMerging: false };
    onCompare({ ...draft, optimization: { ...policy, ...change } });
  }
  return (
    <div className="optimization-space">
      <section className="panel optimization-top">
        <div className="panel-heading">
          <h2>
            <Zap size={16} /> Optimization laboratory
          </h2>
          <span className="tiny-tag">
            {dirty ? "DRAFT · RESTART REQUIRED" : "CONFIGURATION ACTIVE"}
          </span>
        </div>
        <div className="form-panel">
          <p className="optimization-lead">
            Investigate whether intelligent traffic software improves flow on
            the same physical network. Combine compatible algorithms, inspect
            their decisions, and compare against matched seeds.
          </p>
          <div className="preset-strip">
            {presets.map((p) => (
              <button
                key={p.label}
                className="ghost"
                onClick={() =>
                  onChange({
                    ...draft,
                    strategy: p.strategy,
                    autonomy: p.adoption,
                    optimization: { ...legacyPolicy(p.strategy), ...p.extra },
                  })
                }
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="optimization-actions">
            <button className="primary" disabled={busy} onClick={onApply}>
              <Activity size={15} /> Apply algorithms & restart
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => onCompare(baseline)}
            >
              <GitBranch size={15} /> Compare with traditional baseline
            </button>
            <select
              aria-label="Algorithm to ablate"
              value={ablation}
              onChange={(e) => setAblation(e.target.value)}
            >
              <option value="signals">Disable adaptive signals</option>
              <option value="routing">Disable dynamic routing</option>
              <option value="cooperation">Disable cooperation</option>
              <option value="merging">Disable cooperative merging</option>
            </select>
            <button className="ghost" onClick={compareAblation} disabled={busy}>
              Run ablation comparison
            </button>
          </div>
          <div className="optimization-save">
            <input
              aria-label="Optimization configuration name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              className="ghost"
              onClick={() =>
                download(
                  (name || "FLOW-optimization").replace(/[^a-z0-9_-]/gi, "-") +
                    ".json",
                  JSON.stringify(draft, null, 2),
                  "application/json",
                )
              }
            >
              <ArrowDownToLine size={14} /> Save configuration
            </button>
            <button className="ghost" onClick={() => file.current?.click()}>
              Load configuration
            </button>
            <input
              ref={file}
              type="file"
              accept=".json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  try {
                    const data = JSON.parse(await f.text());
                    if (
                      typeof data.demand !== "number" ||
                      typeof data.autonomy !== "number"
                    )
                      throw Error("Invalid configuration");
                    onChange(data);
                    setName(f.name.replace(/\.json$/, ""));
                  } catch (error) {
                    window.alert((error as Error).message);
                  }
                }
                e.target.value = "";
              }}
            />
            <button
              className="text-button"
              onClick={() =>
                onChange({
                  ...draft,
                  strategy: "FIXED",
                  autonomy: 0,
                  optimization: legacyPolicy("FIXED"),
                })
              }
            >
              Restore defaults
            </button>
          </div>
        </div>
      </section>
      <div className="algorithm-grid">
        <AlgorithmCard
          title="Intelligent traffic signals"
          description="Select one controller at a time. Adaptive policies evaluate competing approaches and red-time fairness; pressure uses downstream occupancy in its score."
          status={status(policy.signalMode !== "FIXED", signalAvailable)}
          technical="Every 0.25-second engine tick updates signal phase ages. At the configured decision interval, eligible approaches receive a queue or pressure score. Minimum green, maximum green, red aging and a 1.5-second all-red interval preserve sequential conflict-zone safety. The model serves a single incoming approach at a time."
        >
          <Toggle
            label="Adaptive traffic signals"
            checked={policy.signalMode === "ADAPTIVE"}
            disabled={!signalAvailable}
            onChange={(v) => patch({ signalMode: v ? "ADAPTIVE" : "FIXED" })}
          />
          <Toggle
            label="Pressure-based signals"
            checked={policy.signalMode === "MAX_PRESSURE"}
            disabled={!signalAvailable}
            onChange={(v) =>
              patch({ signalMode: v ? "MAX_PRESSURE" : "FIXED" })
            }
          />
          <div className="field">
            <span>Active signal controller</span>
            <select
              aria-label="Signal controller"
              value={policy.signalMode}
              onChange={(e) =>
                patch({
                  signalMode: e.target.value as Optimization["signalMode"],
                })
              }
            >
              <option value="FIXED">Fixed-time</option>
              <option value="ADAPTIVE">Queue-based adaptive</option>
              <option value="MAX_PRESSURE">Pressure-based adaptive</option>
              <option value="LEGACY_PRESSURE">
                Combined legacy pressure heuristic
              </option>
              <option value="COORDINATED" disabled={!corridor}>
                Green-wave coordination
              </option>
            </select>
            <small className="control-note">
              {signalAvailable
                ? "Actual signal phases are inspected on the map."
                : "This layout has no signalized junctions."}
            </small>
          </div>
          <details className="parameter-details">
            <summary>
              Advanced parameters <ChevronDown size={13} />
            </summary>
            <div className="parameter-fields">
              <RangeControl
                label="Minimum green"
                min={3}
                max={30}
                value={policy.minGreen}
                unit="s"
                onChange={(minGreen) =>
                  patch({
                    minGreen,
                    maxGreen: Math.max(minGreen, policy.maxGreen),
                  })
                }
              />
              <RangeControl
                label="Maximum green"
                min={policy.minGreen}
                max={90}
                value={policy.maxGreen}
                unit="s"
                onChange={(maxGreen) => patch({ maxGreen })}
              />
              <RangeControl
                label="Red priority threshold"
                min={20}
                max={180}
                value={policy.maxRed}
                unit="s"
                onChange={(maxRed) => patch({ maxRed })}
              />
              <RangeControl
                label="Queue scoring weight"
                min={0.1}
                max={10}
                value={policy.queueWeight}
                step={0.1}
                unit="×"
                onChange={(queueWeight) => patch({ queueWeight })}
              />
              <RangeControl
                label="Decision interval"
                min={0.25}
                max={10}
                value={policy.decisionInterval}
                step={0.25}
                unit="s"
                onChange={(decisionInterval) => patch({ decisionInterval })}
              />
            </div>
          </details>
        </AlgorithmCard>
        <AlgorithmCard
          title="Intelligent vehicle routing"
          description="Choose a graph search and cost function. Dynamic routing recalculates paths only when a sufficiently cheaper route is available."
          status={status(
            policy.routingMode === "DYNAMIC",
            true,
            (snapshot?.metrics.active ?? 0) === 0,
          )}
          technical="Dijkstra uses a priority queue and edge relaxation. A* adds an admissible free-flow lower bound. Dynamic cost is free-flow time scaled by occupancy and incident severity; closed links have infinite cost. Lazy heap entries yield worst-case O((V+E) log E) time. A cooldown and improvement threshold prevent route oscillation."
        >
          <Toggle
            label="Congestion-aware dynamic routing"
            checked={policy.routingMode === "DYNAMIC"}
            onChange={(v) =>
              patch({ routingMode: v ? "DYNAMIC" : "STATIC_TIME" })
            }
          />
          <div className="form-row">
            <label className="field">
              <span>Path search</span>
              <select
                aria-label="Routing algorithm"
                value={policy.algorithm}
                onChange={(e) =>
                  patch({
                    algorithm: e.target.value as Optimization["algorithm"],
                  })
                }
              >
                <option value="ASTAR">A*</option>
                <option value="DIJKSTRA">Dijkstra</option>
              </select>
            </label>
            <label className="field">
              <span>Cost function</span>
              <select
                aria-label="Route cost function"
                value={policy.routingMode}
                onChange={(e) =>
                  patch({
                    routingMode: e.target.value as Optimization["routingMode"],
                  })
                }
              >
                <option value="STATIC_TIME">Free-flow time</option>
                <option value="STATIC_DISTANCE">Distance</option>
                <option value="DYNAMIC">Live congestion</option>
              </select>
            </label>
          </div>
          <details className="parameter-details">
            <summary>
              Advanced parameters <ChevronDown size={13} />
            </summary>
            <div className="parameter-fields">
              <RangeControl
                label="Congestion sensitivity"
                min={0}
                max={10}
                step={0.25}
                value={policy.congestionSensitivity}
                unit="×"
                onChange={(congestionSensitivity) =>
                  patch({ congestionSensitivity })
                }
              />
              <RangeControl
                label="Reroute cooldown"
                min={3}
                max={120}
                value={policy.rerouteInterval}
                unit="s"
                onChange={(rerouteInterval) => patch({ rerouteInterval })}
              />
              <RangeControl
                label="Minimum savings"
                min={0}
                max={80}
                value={Math.round(policy.minimumImprovement * 100)}
                unit="%"
                onChange={(n) => patch({ minimumImprovement: n / 100 })}
              />
            </div>
          </details>
          <Toggle
            label="Penalize incident-affected routes"
            checked={policy.avoidIncidents}
            onChange={(avoidIncidents) => patch({ avoidIncidents })}
          />
          <small className="control-note">
            Closed links are always blocked for safety. Routing CPU time:{" "}
            {number((snapshot?.metrics.routeNanos ?? 0) / 1e6, 1)} ms
            cumulative.
          </small>
        </AlgorithmCard>
        <AlgorithmCard
          title="Autonomous vehicle coordination"
          description="Compatible autonomous vehicles exchange modeled acceleration information and maintain a configurable following distance. Communication failures revert to independent control."
          status={status(
            policy.cooperative,
            true,
            activeAv === 0 || !draft.communication,
          )}
          technical="The IDM longitudinal controller combines free-road acceleration and a dynamic desired gap. Cooperative followers add a bounded 0.35 × preceding acceleration feed-forward term and fall back to independent headways when communication fails. A deterministic per-tick reliability decision preserves reproducibility."
        >
          <Toggle
            label="Cooperative adaptive cruise control"
            checked={policy.cooperative}
            onChange={(v) =>
              patch({
                cooperative: v,
                cooperativeMerging: v && policy.cooperativeMerging,
              })
            }
          />
          <Toggle
            label="Vehicle communication enabled"
            checked={draft.communication}
            onChange={(communication) => onChange({ ...draft, communication })}
          />
          <RangeControl
            label="Autonomous adoption"
            min={0}
            max={100}
            step={5}
            value={Math.round(draft.autonomy * 100)}
            unit="%"
            onChange={(n) => onChange({ ...draft, autonomy: n / 100 })}
          />
          <details className="parameter-details">
            <summary>
              Advanced parameters <ChevronDown size={13} />
            </summary>
            <div className="parameter-fields">
              <RangeControl
                label="Cooperation participation"
                min={0}
                max={100}
                step={5}
                value={Math.round(policy.cooperationParticipation * 100)}
                unit="%"
                onChange={(n) => patch({ cooperationParticipation: n / 100 })}
              />
              <RangeControl
                label="Communication reliability"
                min={0}
                max={100}
                step={5}
                value={Math.round(policy.reliability * 100)}
                unit="%"
                onChange={(n) => patch({ reliability: n / 100 })}
              />
              <RangeControl
                label="Latency"
                min={0}
                max={5}
                step={0.1}
                value={draft.latency}
                unit="s"
                description="Latency above 0.5 s triggers independent fallback."
                onChange={(latency) => onChange({ ...draft, latency })}
              />
              <RangeControl
                label="Human reaction multiplier"
                min={0.25}
                max={3}
                step={0.25}
                value={policy.humanReactionScale}
                unit="×"
                onChange={(humanReactionScale) => patch({ humanReactionScale })}
              />
              <RangeControl
                label="AV response"
                min={0.05}
                max={2}
                step={0.05}
                value={policy.autonomousReaction}
                unit="s"
                onChange={(autonomousReaction) => patch({ autonomousReaction })}
              />
              <RangeControl
                label="Following headway multiplier"
                min={0.5}
                max={2}
                step={0.1}
                value={policy.headwayScale}
                unit="×"
                onChange={(headwayScale) => patch({ headwayScale })}
              />
            </div>
          </details>
        </AlgorithmCard>
        <AlgorithmCard
          title="Cooperative merging & platooning"
          description="Cooperative lane-change requests give a nearby eligible follower time to open a gap. Platoons propagate acceleration from a compatible predecessor."
          status={status(policy.cooperative, true, activeAv === 0)}
          technical="A MOBIL-inspired candidate checks front spacing and the new follower's predicted braking. A compatible follower can reduce acceleration for a bounded gap-creation window. Lane changes still require physical spacing and safe braking. Platoons are bounded chains with a formation range; a failed link dissolves its cooperation."
        >
          <Toggle
            label="Cooperative lane-change gap creation"
            checked={policy.cooperativeMerging}
            disabled={!multiLane || !policy.cooperative}
            onChange={(cooperativeMerging) => patch({ cooperativeMerging })}
          />
          {!multiLane && (
            <p className="panel-note">
              Lane-changing cooperation needs multiple lanes. Platooning remains
              available. Choose a multi-lane highway or grid for lane-changing
              experiments.
            </p>
          )}
          <details className="parameter-details">
            <summary>
              Advanced parameters <ChevronDown size={13} />
            </summary>
            <div className="parameter-fields">
              <RangeControl
                label="Merge gap"
                min={1}
                max={12}
                step={0.5}
                value={policy.mergeGap}
                unit="m"
                onChange={(mergeGap) => patch({ mergeGap })}
              />
              <RangeControl
                label="Merge communication range"
                min={3}
                max={60}
                value={policy.mergeRange}
                unit="m"
                onChange={(mergeRange) => patch({ mergeRange })}
              />
              <RangeControl
                label="Maximum platoon length"
                min={1}
                max={12}
                value={draft.platoonSize}
                unit="cars"
                onChange={(platoonSize) => onChange({ ...draft, platoonSize })}
              />
              <RangeControl
                label="Platoon formation range"
                min={5}
                max={100}
                step={5}
                value={policy.platoonDistance}
                unit="m"
                onChange={(platoonDistance) => patch({ platoonDistance })}
              />
            </div>
          </details>
        </AlgorithmCard>
        <AlgorithmCard
          title="Network-wide signal coordination"
          description="Align consecutive eastbound phases with a target progression speed. An offset controller is chosen instead of queue-adaptive signals."
          status={status(policy.signalMode === "COORDINATED", corridor)}
          technical="For each compatible signal, the green start offset equals distance along the corridor divided by target progression speed, modulo the fixed phase cycle. All-red transitions remain active. This fixed progression plan assumes similar cycle lengths and does not guarantee a green wave under demand fluctuation."
        >
          <Toggle
            label="Green-wave fixed signal offsets"
            checked={policy.signalMode === "COORDINATED"}
            disabled={!corridor}
            onChange={(v) => patch({ signalMode: v ? "COORDINATED" : "FIXED" })}
          />
          {!corridor && (
            <p className="panel-note">
              Available on the arterial corridor with multiple eastbound
              main-road signal approaches.
            </p>
          )}
          <RangeControl
            label="Target progression speed"
            min={3}
            max={30}
            value={policy.progressionSpeed}
            unit="m/s"
            onChange={(progressionSpeed) => patch({ progressionSpeed })}
          />
          <RangeControl
            label="Fixed green duration"
            min={5}
            max={60}
            value={draft.fixedGreenSeconds}
            unit="s"
            onChange={(fixedGreenSeconds) =>
              onChange({ ...draft, fixedGreenSeconds })
            }
          />
        </AlgorithmCard>
        <section className="panel algorithm-card">
          <div className="panel-heading">
            <h2>
              <Activity size={15} /> Current decisions & metrics
            </h2>
            <span className="tiny-tag">OBSERVED</span>
          </div>
          <div className="form-panel">
            <dl className="details">
              <dt>Completed trips</dt>
              <dd>{snapshot?.metrics.exited ?? 0}</dd>
              <dt>Mean stopped delay</dt>
              <dd>{number(snapshot?.metrics.meanDelay ?? 0, 1)} s</dd>
              <dt>Cooperative updates</dt>
              <dd>{snapshot?.metrics.messages ?? 0}</dd>
              <dt>Phase changes</dt>
              <dd>{snapshot?.metrics.signalChanges ?? 0}</dd>
              <dt>Reroutes</dt>
              <dd>{snapshot?.metrics.reroutes ?? 0}</dd>
              <dt>Platoons formed / dissolved</dt>
              <dd>
                {snapshot?.metrics.platoonFormations ?? 0} /{" "}
                {snapshot?.metrics.platoonDissolutions ?? 0}
              </dd>
              <dt>Gap requests / safe merges</dt>
              <dd>
                {snapshot?.metrics.mergeRequests ?? 0} /{" "}
                {snapshot?.metrics.cooperativeMerges ?? 0}
              </dd>
              <dt>Tick processing</dt>
              <dd>
                {number((snapshot?.metrics.processingNanos ?? 0) / 1e6, 2)} ms
              </dd>
            </dl>
            {snapshot?.signals.slice(0, 3).map((s) => (
              <button
                className="algorithm-event"
                key={s.junction}
                onClick={() => onInspect({ kind: "junction", id: s.junction })}
              >
                <b>{s.junction}</b>
                <span>{s.decision ?? s.green}</span>
              </button>
            ))}
            <h3>Recent algorithm events</h3>
            <div className="event-scroll">
              {snapshot?.events
                .filter((e) =>
                  [
                    "PHASE",
                    "REROUTE",
                    "PLATOON_FORMED",
                    "PLATOON_DISSOLVED",
                    "COOPERATIVE_BRAKE",
                    "COOPERATIVE_MERGE",
                    "MERGE_REQUEST",
                  ].includes(e.type),
                )
                .slice(-10)
                .reverse()
                .map((e, i) => (
                  <button
                    className="algorithm-event"
                    key={i}
                    onClick={() =>
                      onInspect({
                        kind: e.type === "PHASE" ? "junction" : "vehicle",
                        id: e.entity,
                      })
                    }
                  >
                    <b>
                      {number(e.time, 1)} s · {e.type.replaceAll("_", " ")}
                    </b>
                    <span>{e.detail}</span>
                  </button>
                )) ?? []}
            </div>
            <p className="panel-note">
              Events are generated by active simulation decisions and retained
              in a bounded recent history. Results depend on the configured
              experiment.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
