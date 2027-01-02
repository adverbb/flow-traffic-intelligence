import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Gauge,
  BookOpen,
  Maximize2,
  Minimize2,
  Car,
  PanelsTopLeft,
  CircleHelp,
  GitCompare,
  X,
  Menu,
  Activity,
  ArrowDownToLine,
  ArrowRight,
  BarChart3,
  ChevronRight,
  Database,
  FlaskConical,
  Layers3,
  Map as MapIcon,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Route,
  Search,
  Settings2,
  SkipForward,
  TrafficCone,
  Upload,
  Zap,
} from "lucide-react";
import TrafficMap from "./TrafficMap";
import { trafficStudy } from "./trafficStudy";
import ScenarioLibrary from "./ScenarioLibrary";
import QuickControls from "./QuickControls";
import OptimizationWorkspace from "./OptimizationWorkspace";
import PairBuilder from "./PairBuilder";
import RoadEvidence from "./RoadEvidence";
import type { Variant } from "./PairBuilder";
import { Comparison, HistoryChart, RingChart } from "./Charts";
import {
  api,
  download,
  number,
  strategies,
  legacyPolicy,
  effectivePolicy,
} from "./types";
import type {
  Config,
  Baseline,
  CatalogEntry,
  Job,
  RingConfig,
  RingResult,
  Selection,
  Snapshot,
  State,
  Strategy,
} from "./types";
import "@fontsource-variable/inter";
import "./styles.css";
import "./workspace.css";
import Research from "./Research";
import LiveComparison from "./LiveComparison";
import NetworkPulse, { Sparkline } from "./NetworkPulse";

type Page =
  | "Operations"
  | "Scenarios"
  | "Optimization"
  | "Experiments"
  | "Analytics"
  | "Research"
  | "Diagnostics";
const nav = [
  { name: "Operations", icon: MapIcon },
  { name: "Scenarios", icon: Plus },
  { name: "Optimization", icon: Zap },
  { name: "Experiments", icon: FlaskConical },
  { name: "Analytics", icon: BarChart3 },
  { name: "Research", icon: BookOpen },
  { name: "Diagnostics", icon: Activity },
] as const;
const initial: Config = {
  seed: 42,
  demand: 1.5,
  autonomy: 0,
  strategy: "FIXED",
  latency: 0.1,
  communication: true,
  platoonSize: 4,
  fixedGreenSeconds: 18,
  peakMultiplier: 1,
  peakStart: 60,
  peakDuration: 120,
};
const ringInitial: RingConfig = {
  seed: 42,
  vehicles: 32,
  length: 400,
  autonomy: 0.6,
  reaction: 0.8,
  braking: 4,
  speedVariation: 1,
  latency: 0.1,
  duration: 100,
  coordination: true,
};
function formatTime(seconds: number) {
  return (
    Math.floor(seconds / 60)
      .toString()
      .padStart(2, "0") +
    ":" +
    Math.floor(seconds % 60)
      .toString()
      .padStart(2, "0")
  );
}
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Panel({
  title,
  extra,
  children,
  className = "",
}: {
  title: string;
  extra?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={"panel " + className}>
      <div className="panel-heading">
        <h2>{title}</h2>
        {extra}
      </div>
      {children}
    </section>
  );
}
function Metric({
  label,
  value,
  unit,
  sub,
  trend,
  icon: Icon,
}: {
  label: string;
  value: string | number;
  unit?: string;
  sub?: string;
  trend?: React.ReactNode;
  icon?: typeof Activity;
}) {
  return (
    <div className="metric">
      <div className="metric-label">
        {Icon && <Icon size={14} />} {label}
      </div>
      <div className="metric-value">
        {value}
        <small>{unit}</small>
        {trend}
      </div>
      {sub && <div className="metric-sub">{sub}</div>}
    </div>
  );
}
function App() {
  const [page, setPage] = useState<Page>("Operations"),
    [state, setState] = useState<State | null>(null),
    [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [connected, setConnected] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<Config>(initial),
    [size, setSize] = useState(5),
    [selected, setSelected] = useState<Selection | null>(null),
    [layers, setLayers] = useState({
      vehicles: true,
      signals: true,
      incidents: true,
      congestion: true,
      details: true,
      coordination: false,
      paths: false,
    }),
    [history, setHistory] = useState<Snapshot[]>([]);
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  useEffect(() => {
    window.scrollTo(0, 0);
    if (page !== "Operations") setCompareLive(false);
  }, [page]);
  const [compareDrivers, setCompareDrivers] = useState(false);
  const [compareLive, setCompareLive] = useState(false);
  const [menu, setMenu] = useState(false);
  const [guideOpen, setGuideOpen] = useState<boolean | null>(null);
  const [guideDismissed, setGuideDismissed] = useState(
    () => localStorage.getItem("flow-start-guide-dismissed") === "yes",
  );
  const showGuide = guideOpen ?? (!guideDismissed && snapshot?.tick === 0);
  function dismissGuide() {
    localStorage.setItem("flow-start-guide-dismissed", "yes");
    setGuideDismissed(true);
    setGuideOpen(false);
  }
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    setFocus(false);
  }, [page]);
  useEffect(() => {
    if (!focus) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFocus(false);
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [focus]);
  useEffect(() => {
    if (!selected || page !== "Operations") return;
    const box = document.querySelector(".console .inspector");
    if (!box) return;
    box.scrollTop = 0;
    if (
      window.matchMedia("(max-width:1060px)").matches ||
      box.getBoundingClientRect().bottom < 80
    )
      box.scrollIntoView({ block: "start" });
  }, [selected, page]);
  const [baseline, setBaseline] = useState<Baseline | null>(null);
  useEffect(() => {
    api<Baseline>("/baseline")
      .then(setBaseline)
      .catch(() => {});
  }, []);
  const [job, setJob] = useState<Job | null>(null),
    [jobs, setJobs] = useState<Job[]>([]),
    [trials, setTrials] = useState(3),
    [duration, setDuration] = useState(600),
    [ringConfig, setRingConfig] = useState<RingConfig>(ringInitial),
    [ring, setRing] = useState<RingResult | null>(null),
    [humanRing, setHumanRing] = useState<RingResult | null>(null);
  const [query, setQuery] = useState(""),
    [incidentRoad, setIncidentRoad] = useState(""),
    [incidentSeverity, setIncidentSeverity] = useState(0.6),
    [closed, setClosed] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);
  const scenarioRef = useRef<HTMLInputElement>(null);
  const latestTick = useRef(-1);
  const latestGeneration = useRef(-1);
  const latestRevision = useRef(-1);
  const lastFrameKey = useRef("");
  function accept(s: State) {
    if (s.generation < latestGeneration.current) return;
    if (s.generation > latestGeneration.current) {
      latestGeneration.current = s.generation;
      latestTick.current = -1;
      latestRevision.current = -1;
      setHistory([]);
      setSelected(null);
      setConfig(s.config);
      setIncidentRoad(Object.keys(s.network.roads)[0] ?? "");
    }
    if (
      s.generation === latestGeneration.current &&
      (s.revision ?? 0) < latestRevision.current &&
      s.snapshot.tick <= latestTick.current
    )
      return;
    latestRevision.current = s.revision ?? 0;
    setState(s);
    if (s.snapshot.tick >= latestTick.current) {
      setSnapshot(s.snapshot);
      latestTick.current = s.snapshot.tick;
    }
  }
  useEffect(() => {
    let stopped = false,
      socket: WebSocket | null = null,
      reconnect: ReturnType<typeof setTimeout>,
      poll: ReturnType<typeof setInterval>;
    api<State>("/state")
      .then((s) => {
        if (!stopped) {
          accept(s);
          setConfig(s.config);
          setIncidentRoad(Object.keys(s.network.roads)[0] ?? "");
        }
      })
      .catch((e) => setError(e.message));
    function open() {
      if (stopped) return;
      socket = new WebSocket(
        (location.protocol === "https:" ? "wss:" : "ws:") +
          "//" +
          location.host +
          "/ws",
      );
      socket.onopen = () => {
        setConnected(true);
        api<State>("/state")
          .then((s) => {
            if (stopped) return;
            if (s.generation < latestGeneration.current) {
              latestGeneration.current = -1;
              latestTick.current = -1;
              latestRevision.current = -1;
              lastFrameKey.current = "";
            }
            accept(s);
          })
          .catch(() => {});
      };
      socket.onmessage = (e) => {
        const next = JSON.parse(e.data) as {
          generation: number;
          snapshot: Snapshot;
          running: boolean;
          speed: number;
          config?: Config;
          revision?: number;
        };
        if (next.generation > latestGeneration.current) {
          api<State>("/state")
            .then((s) => {
              if (!stopped) accept(s);
            })
            .catch(() => {});
          return;
        }
        if (
          next.generation !== latestGeneration.current ||
          next.snapshot.tick < latestTick.current ||
          (next.revision ?? 0) < latestRevision.current
        )
          return;
        const key = [
          next.generation,
          next.snapshot.tick,
          next.revision,
          next.running,
          next.speed,
        ].join("/");
        if (key === lastFrameKey.current) return;
        lastFrameKey.current = key;
        latestRevision.current = next.revision ?? 0;
        setSnapshot(next.snapshot);
        latestTick.current = next.snapshot.tick;
        setState((previous) =>
          previous
            ? {
                ...previous,
                running: next.running,
                speed: next.speed,
                config: next.config ?? previous.config,
              }
            : previous,
        );
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => {
        setConnected(false);
        if (!stopped) reconnect = setTimeout(open, 2000);
      };
    }
    open();
    poll = setInterval(() => {
      if (!socket || socket.readyState !== WebSocket.OPEN)
        api<State>("/state")
          .then((s) => {
            if (!stopped) accept(s);
          })
          .catch(() => {});
    }, 2000);
    return () => {
      stopped = true;
      clearTimeout(reconnect);
      clearInterval(poll);
      socket?.close();
    };
  }, []);
  useEffect(() => {
    api<CatalogEntry[]>("/catalog")
      .then(setCatalog)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (snapshot)
      setHistory((old) => {
        if (old.length && snapshot.tick < old[old.length - 1].tick)
          return [snapshot];
        if (old.at(-1)?.tick === snapshot.tick) return old;
        return [...old.slice(-179), snapshot];
      });
  }, [snapshot]);
  useEffect(() => {
    if (job?.status !== "running") return;
    const id = setInterval(
      () =>
        api<Job>("/experiments/" + job.id)
          .then((value) => {
            setJob(value);
            if (value.status !== "running")
              setJobs((prev) => [
                value,
                ...prev.filter((j) => j.id !== value.id),
              ]);
          })
          .catch((e) => setError(e.message)),
      750,
    );
    return () => clearInterval(id);
  }, [job?.id, job?.status]);
  useEffect(() => {
    let active = true;
    const refreshJobs = () =>
      api<Job[]>("/experiments")
        .then((value) => {
          if (active) setJobs(value);
        })
        .catch(() => {});
    void refreshJobs();
    const timer =
      page === "Research" ? setInterval(refreshJobs, 30000) : undefined;
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [page]);
  async function action(path: string, body?: unknown, method?: string) {
    setError("");
    setBusy(true);
    try {
      const result = await api<State>(path, body, method);
      accept(result);
      return result;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reset() {
    if (
      (state?.running || (snapshot?.tick ?? 0) > 0) &&
      !window.confirm(
        "Restart this simulation with the configured parameters? Current vehicles will be reset.",
      )
    )
      return;
    const result = await action("/configure", config);
    if (result) {
      setSelected(null);
      setHistory([]);
      setIncidentRoad(Object.keys(result.network.roads)[0] ?? "");
      setPage("Operations");
    }
  }
  async function loadCatalog(entry: CatalogEntry, override: Config = config) {
    if (!entry.network) {
      setPage("Experiments");
      return;
    }
    if (
      (state?.running || (snapshot?.tick ?? 0) > 0) &&
      !window.confirm(
        "Load " + entry.name + "? This resets the current vehicles.",
      )
    )
      return;
    const measuredDemand = entry.network.demandMovements?.reduce(
      (sum, movement) => sum + movement.count,
      0,
    );
    let draft = measuredDemand
      ? { ...override, demand: measuredDemand / 3600, peakMultiplier: 1 }
      : entry.id === "mcbean-newhall"
        ? { ...override, demand: 5000 / 3600, peakMultiplier: 1 }
        : override;
    if (
      effectivePolicy(override).signalMode === "COORDINATED" &&
      entry.id !== "arterial"
    ) {
      if (
        !window.confirm(
          "Green-wave coordination needs the arterial corridor. Use fixed-time signals in this layout?",
        )
      )
        return;
      draft = {
        ...draft,
        optimization: { ...effectivePolicy(override), signalMode: "FIXED" },
      };
    }
    const result = await action("/catalog", { id: entry.id, config: draft });
    if (result) {
      setConfig(result.config);
      setPage("Operations");
    }
    return result;
  }
  async function openExampleComparison(drivers = false) {
    const entry = catalog.find(
      (item) =>
        item.id === (drivers ? "lyons-corridor-am" : "mcbean-valencia-am"),
    );
    if (!entry) return;
    const loaded = await loadCatalog(entry, initial);
    if (loaded) {
      dismissGuide();
      setCompareDrivers(drivers);
      setCompareLive(true);
    }
  }
  async function applyDemand() {
    await action("/demand", { demand: config.demand });
  }
  async function pair(
    a: Variant,
    b: Variant,
    seconds: number,
    repeats: number,
  ) {
    setError("");
    try {
      setJob(
        await api<Job>("/compare", {
          a,
          b,
          ticks: seconds * 4,
          trials: repeats,
          seed: config.seed,
        }),
      );
      setPage("Analytics");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function baselineAction(kind: "capture" | "restore" | "compare") {
    setError("");
    setBusy(true);
    try {
      if (kind === "capture") {
        if (
          baseline &&
          !window.confirm(
            "Replace the locked baseline with the current applied configuration?",
          )
        )
          return;
        setBaseline(await api<Baseline>("/baseline", {}));
      } else if (kind === "restore") {
        const result = await api<State>("/baseline/restore", {});
        accept(result);
        setConfig(result.config);
      } else {
        setJob(
          await api<Job>("/baseline/compare", {
            config,
            ticks: duration * 4,
            trials,
          }),
        );
        setPage("Analytics");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function compareOptimization(baseline: Config) {
    void pair(
      { networkId: "current", config: baseline },
      { networkId: "current", config },
      duration,
      trials,
    );
  }
  async function control(running: boolean, speed = state?.speed ?? 1) {
    await action("/control", { running, speed });
  }
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (
        page !== "Operations" ||
        busy ||
        !state ||
        event.code !== "Space" ||
        (event.target instanceof HTMLElement &&
          event.target.closest(
            "input,select,textarea,button,[contenteditable]",
          ))
      )
        return;
      event.preventDefault();
      void control(!state.running);
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, [page, busy, state?.running, state?.speed]);
  async function experiment() {
    setError("");
    try {
      setJob(
        await api<Job>("/experiments", {
          ticks: duration * 4,
          trials,
          seed: config.seed,
          demand: config.demand,
          autonomy: config.autonomy,
        }),
      );
      setPage("Analytics");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function runRing() {
    setBusy(true);
    setError("");
    try {
      const a = await api<RingResult>("/ring", {
        ...ringConfig,
        autonomy: 0,
        coordination: false,
      });
      const b = await api<RingResult>("/ring", ringConfig);
      setRing(b);
      setHumanRing(a);
      setPage("Analytics");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function exportJob(format: "json" | "csv") {
    if (!job?.trials.length) return;
    if (format === "json")
      download(
        "flow-experiment-" + job.id + ".json",
        JSON.stringify(job, null, 2),
        "application/json",
      );
    else {
      const keys = [
        "requested",
        "entered",
        "exited",
        "active",
        "pending",
        "meanTravel",
        "medianTravel",
        "p95Travel",
        "throughput",
        "meanDelay",
        "stops",
        "hardBrakes",
        "distance",
        "congestionSeconds",
        "routeNanos",
        "processingNanos",
        "memoryBytes",
        "messages",
        "maxWait",
      ] as const;
      const performanceKeys = [
        "meanQueue",
        "stoppedPercent",
        "stopsPerVehicle",
        "congestionVehicleHours",
        "idlingVehicleHours",
        "laneUtilizationPercent",
        "blockedEntrants",
        "travelTimeSd",
        "excessiveDelayPercent",
        "networkCongestedSeconds",
        "speedDeficitVehicleHours",
        "pendingVehicleHours",
        "peakNetworkQueue",
        "meanCrossingTime",
        "crossingsCompleted",
      ] as const;
      download(
        "flow-experiment-" + job.id + ".csv",
        [
          "seed,variant,strategy,autonomy,demand,ticks," +
            [...keys, ...performanceKeys].join(","),
          ...job.trials.map((t) =>
            [
              t.seed,
              t.variant ?? "",
              t.strategy,
              t.autonomy,
              t.demand ?? "",
              t.ticks,
              ...keys.map((k) => t.metrics[k]),
              ...performanceKeys.map((k) => t.metrics.performance?.[k] ?? ""),
            ].join(","),
          ),
        ].join("\n"),
        "text/csv",
      );
    }
  }
  const s = snapshot,
    m = s?.metrics;
  const historicalProfile = state?.network.demandMovements?.length
    ? catalog.find(
        (entry) =>
          trafficStudy(entry.id) &&
          JSON.stringify(entry.network?.demandMovements) ===
            JSON.stringify(state.network.demandMovements),
      )
    : undefined;
  const road =
    selected?.kind === "road" ? state?.network.roads[selected.id] : undefined;
  const rv = road ? s?.roads.find((r) => r.id === road.id) : undefined;
  const vehicle =
    selected?.kind === "vehicle"
      ? s?.vehicles.find((v) => String(v.id) === selected.id)
      : undefined;
  const junction =
    selected?.kind === "junction"
      ? state?.network.junctions[selected.id]
      : undefined;
  const signal = junction
    ? s?.signals.find((v) => v.junction === junction.id)
    : undefined;
  const bottlenecks = [...(s?.roads ?? [])]
    .sort((a, b) => b.queue - a.queue || b.occupancy - a.occupancy)
    .filter((r) => r.id.toLowerCase().includes(query.toLowerCase()))
    .slice(0, 8);
  const roadOptions = Object.values(state?.network.roads ?? {});
  return (
    <div
      className={
        "shell " +
        (page === "Operations" ? "operations " : "") +
        (focus ? "focus-map" : "")
      }
    >
      <aside className={"sidebar" + (menu ? " menu-open" : "")}>
        <div className="brand" title="FLOW Traffic Intelligence">
          <svg
            width="36"
            height="32"
            viewBox="0 0 36 32"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M2 8H18L24 2H34M2 16H18L24 10H34M2 24H18L24 18H32"
              stroke="currentColor"
              strokeWidth="4"
              strokeLinejoin="round"
            />
          </svg>
          <strong>FLOW</strong>
        </div>
        <button
          className="nav-toggle"
          aria-expanded={menu}
          aria-label="Workspace menu"
          onClick={() => setMenu(!menu)}
        >
          {page}
          {menu ? <X size={17} /> : <Menu size={17} />}
        </button>
        <nav>
          {nav.map(({ name, icon: Icon }) => (
            <button
              key={name}
              aria-current={page === name ? "page" : undefined}
              title={name}
              className={"nav-item " + (page === name ? "active" : "")}
              onClick={() => {
                setMenu(false);
                setPage(name);
              }}
            >
              <Icon size={18} />
              {name}
              {page === name && (
                <ChevronRight size={14} className="nav-arrow" />
              )}
            </button>
          ))}
        </nav>
        <div className="file-tools" onClick={() => setMenu(false)}>
          <button
            aria-label="Import OSM XML"
            title="Import OSM XML"
            className="file-action"
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} /> Import OSM XML
          </button>
          <button
            aria-label="Save scenario"
            title="Save scenario"
            className="file-action"
            onClick={async () => {
              try {
                download(
                  "flow-scenario.json",
                  JSON.stringify(await api("/scenario"), null, 2),
                  "application/json",
                );
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <ArrowDownToLine size={15} /> Save scenario
          </button>
          <button
            aria-label="Load saved scenario"
            title="Load saved scenario"
            className="file-action"
            onClick={() => scenarioRef.current?.click()}
          >
            <Upload size={15} /> Load saved scenario
          </button>
        </div>
        <input
          ref={scenarioRef}
          type="file"
          accept=".json"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              try {
                const result = await action(
                  "/scenario",
                  JSON.parse(await file.text()),
                );
                if (result) {
                  setConfig(result.config);
                  setSelected(null);
                  setHistory([]);
                  setPage("Operations");
                }
              } catch (e) {
                setError((e as Error).message);
              }
            }
            e.target.value = "";
          }}
        />
        <input
          ref={fileRef}
          type="file"
          accept=".osm,.xml"
          hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) {
              const form = new FormData();
              form.append("file", file);
              const result = await action("/osm", form);
              if (result) {
                setSelected(null);
                setHistory([]);
                setIncidentRoad(Object.keys(result.network.roads)[0] ?? "");
                setPage("Operations");
              }
            }
            e.target.value = "";
          }}
        />
        <div className="sidebar-bottom">
          <div className="system-tag">
            <span
              className={"status-dot " + (connected ? "online" : "offline")}
            />
            <div>
              <b>{connected ? "Stream connected" : "Reconnecting"}</b>
            </div>
          </div>
        </div>
      </aside>
      <main>
        {page !== "Operations" &&
          page !== "Scenarios" &&
          page !== "Research" && (
            <header className="topbar">
              <div className="breadcrumb">
                Workspace <ChevronRight size={14} /> <b>{page}</b>
              </div>
              <div className="top-actions">
                <span className="tag">
                  <Database size={13} />{" "}
                  {historicalProfile
                    ? "HISTORICAL DEMAND · SIMULATED"
                    : state?.network.demandMovements?.length
                      ? "WEIGHTED DEMAND · SIMULATED"
                      : "SIMULATED DATA"}
                </span>
                <button className="ghost" onClick={() => setPage("Scenarios")}>
                  <Plus size={16} /> New scenario
                </button>
              </div>
            </header>
          )}
        <div className="body">
          <div className="page-heading">
            <div>
              {page !== "Operations" && (
                <div className="eyebrow">FLOW / {page.toUpperCase()}</div>
              )}
              <h1>
                {page === "Operations"
                  ? "Network operations"
                  : page === "Scenarios"
                    ? "Scenario library"
                    : page === "Optimization"
                      ? "Traffic optimization"
                      : page === "Experiments"
                        ? "Scenario laboratory"
                        : page === "Analytics"
                          ? "Performance analysis"
                          : page === "Research"
                            ? "Research"
                            : "System diagnostics"}
              </h1>
              {page === "Operations" ? (
                <div className="source-title">
                  {state?.source ?? "Loading network"}
                </div>
              ) : (
                <p>
                  {page === "Scenarios"
                    ? "Pick a layout to run traffic or compare signals side by side."
                    : page === "Optimization"
                      ? "Set signal timing, choose routes and coordinate vehicles."
                      : page === "Experiments"
                        ? "Configure reproducible tests across traffic management strategies."
                        : page === "Analytics"
                          ? "Compare measured outcomes and inspect congestion dynamics."
                          : page === "Research"
                            ? "Explore how signals, self-driving cars and demand affect the same roads."
                            : "Inspect engine processing, transport connection, and resource usage."}
                </p>
              )}
            </div>
            {page === "Operations" && (
              <div className="heading-actions">
                <button
                  className="ghost"
                  aria-pressed={compareLive}
                  disabled={!compareLive && !s?.signals.length}
                  title={
                    s?.signals.length
                      ? undefined
                      : "Load a scenario with traffic lights to compare controllers"
                  }
                  onClick={() => {
                    setCompareDrivers(false);
                    setCompareLive(!compareLive);
                  }}
                >
                  <GitCompare size={16} />{" "}
                  {compareLive ? "Turn comparison off" : "Compare signals"}
                </button>
                {!compareLive && (
                  <>
                    <button
                      className="help"
                      title="Getting started"
                      aria-label="Getting started"
                      aria-expanded={showGuide}
                      onClick={() => setGuideOpen(!showGuide)}
                    >
                      <CircleHelp size={18} />
                    </button>
                    <button
                      className="ghost"
                      onClick={() => setPage("Scenarios")}
                    >
                      <PanelsTopLeft size={16} />
                      New scenario
                    </button>
                    <button
                      className="primary"
                      onClick={() =>
                        s && s.time >= 1800 ? reset() : control(!state?.running)
                      }
                      disabled={!state || busy}
                    >
                      {state?.running ? (
                        <Pause size={16} />
                      ) : (
                        <Play size={16} />
                      )}{" "}
                      {s && s.time >= 1800
                        ? "Restart simulation"
                        : state?.running
                          ? "Pause simulation"
                          : "Run simulation"}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          {error && (
            <div className="error" role="alert">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                ×
              </button>
            </div>
          )}
          {page === "Scenarios" && (
            <ScenarioLibrary
              catalog={catalog}
              busy={busy}
              active={state?.source ?? ""}
              onLoad={async (entry, compare, drivers = false) => {
                const loaded = await loadCatalog(entry);
                if (loaded) {
                  setCompareDrivers(drivers);
                  setCompareLive(compare);
                }
              }}
              onImport={() => fileRef.current?.click()}
              onSaved={() => scenarioRef.current?.click()}
            />
          )}
          {page === "Optimization" && (
            <OptimizationWorkspace
              draft={config}
              state={state}
              snapshot={s}
              onChange={setConfig}
              onApply={reset}
              onCompare={compareOptimization}
              onInspect={(selection) => {
                setSelected(selection);
                setPage("Operations");
              }}
              busy={busy || job?.status === "running"}
            />
          )}
          {page === "Operations" && compareLive && state && (
            <LiveComparison
              key={state.generation}
              layers={layers}
              drivers={compareDrivers}
              onDrivers={setCompareDrivers}
            />
          )}
          {page === "Operations" &&
            !compareLive &&
            (!state || !s || !m ? (
              <div className="empty">Connecting to simulation engine…</div>
            ) : (
              <>
                {showGuide && (
                  <section className="guide-strip" aria-label="Getting started">
                    <div className="guide-text">
                      <strong>What helps more cars get through?</strong>
                      <span>
                        Run the same traffic twice. Change just the lights or
                        just the drivers, then compare finished trips and
                        waiting time.
                      </span>
                    </div>
                    <button
                      className="ghost"
                      disabled={
                        busy ||
                        !catalog.some(
                          (entry) => entry.id === "mcbean-valencia-am",
                        )
                      }
                      onClick={() => openExampleComparison(false)}
                    >
                      Open example comparison <ArrowRight size={15} />
                    </button>
                    <button
                      className="ghost"
                      disabled={
                        busy ||
                        !catalog.some((e) => e.id === "lyons-corridor-am")
                      }
                      onClick={() => openExampleComparison(true)}
                    >
                      Try self-driving cars on Lyons
                    </button>
                    <button className="text-button" onClick={dismissGuide}>
                      Dismiss
                    </button>
                  </section>
                )}
                <div
                  tabIndex={0}
                  aria-label="Network metrics"
                  className="metrics-strip"
                  title="Up to 180 recent samples, each chart scaled from zero to its own peak."
                >
                  <Metric
                    label="Active vehicles"
                    trend={
                      <Sparkline
                        history={history}
                        measure={(p) => p.metrics.active}
                      />
                    }
                    icon={Car}
                    value={m.active}
                    sub={m.pending + " waiting to enter"}
                  />
                  <Metric
                    label="Throughput"
                    trend={
                      <Sparkline
                        history={history}
                        measure={(p) => p.metrics.throughput}
                      />
                    }
                    icon={Route}
                    value={number(m.throughput)}
                    unit=" veh/h"
                    sub={m.exited + " completed trips"}
                  />
                  <Metric
                    label="Mean speed"
                    trend={
                      <Sparkline
                        history={history}
                        measure={(p) => p.metrics.meanSpeed}
                      />
                    }
                    icon={Gauge}
                    value={
                      m.meanSpeed == null ? "—" : number(m.meanSpeed * 3.6, 1)
                    }
                    unit=" km/h"
                    sub={
                      m.exited
                        ? "Mean trip " + number(m.meanTravel, 1) + " s"
                        : "Awaiting completed trips"
                    }
                  />
                  <Metric
                    label="Average stopped wait"
                    trend={
                      <Sparkline
                        history={history}
                        measure={(p) =>
                          p.metrics.entered ? p.metrics.meanDelay : undefined
                        }
                      />
                    }
                    icon={TrafficCone}
                    value={m.entered ? number(m.meanDelay, 1) : "—"}
                    unit=" s"
                    sub={m.stops + " stop events"}
                  />
                  <Metric
                    label="Congested roads"
                    trend={
                      <Sparkline
                        history={history}
                        measure={(p) =>
                          p.roads.filter((r) => r.occupancy > 0.42).length
                        }
                      />
                    }
                    icon={Zap}
                    value={number(
                      s.roads.filter((r) => r.occupancy > 0.42).length,
                    )}
                    sub="Over 42% occupancy"
                  />
                </div>
                <div className="workspace">
                  <Panel
                    title="Network map"
                    extra={
                      <>
                        <span className="context">
                          {historicalProfile
                            ? "Historical demand"
                            : state.network.demandMovements?.length
                              ? "Weighted demand"
                              : "Simulated demand"}{" "}
                          ·{" "}
                          {s.signals.length
                            ? effectivePolicy(state.config)
                                .signalMode.replaceAll("_", " ")
                                .toLowerCase() + " signals"
                            : "no signals"}
                        </span>
                        <button
                          className="expand-map"
                          title={focus ? "Exit focus (Esc)" : "Expand map"}
                          aria-label={focus ? "Exit focus" : "Expand map"}
                          onClick={() => setFocus(!focus)}
                        >
                          {focus ? (
                            <Minimize2 size={16} />
                          ) : (
                            <Maximize2 size={16} />
                          )}
                        </button>
                      </>
                    }
                    className="map-panel"
                  >
                    <div className="map-toolbar" aria-label="Map layers">
                      <span>
                        <Layers3 size={16} /> Layers
                      </span>
                      {Object.entries(layers).map(([key, value]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={value}
                            onChange={() =>
                              setLayers({ ...layers, [key]: !value })
                            }
                          />
                          {key === "details"
                            ? "Road detail"
                            : key[0].toUpperCase() + key.slice(1)}
                        </label>
                      ))}
                    </div>
                    <TrafficMap
                      network={state.network}
                      snapshot={s}
                      running={state.running}
                      speed={state.speed}
                      layers={layers}
                      onSelect={(selection) => {
                        setSelected(selection);
                        setFocus(false);
                      }}
                      selected={selected}
                    />
                    <div className="playback">
                      <button
                        className="icon-button"
                        aria-label={state.running ? "Pause" : "Play"}
                        onClick={() => control(!state.running)}
                      >
                        {state.running ? (
                          <Pause size={18} />
                        ) : (
                          <Play size={18} />
                        )}
                      </button>
                      <button
                        className="icon-button"
                        aria-label="Step one tick"
                        onClick={() => action("/step", {}, "POST")}
                      >
                        <SkipForward size={18} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label="Reset scenario"
                        onClick={reset}
                      >
                        <RefreshCw size={17} />
                      </button>
                      <span className="divider" />
                      <b className="mono">{formatTime(s.time)}</b>
                      <span className="timeline">
                        <i
                          style={{
                            width: Math.min(100, (s.time / 1800) * 100) + "%",
                          }}
                        />
                      </span>
                      <span className="subtle">
                        {formatTime(Math.max(0, 1800 - s.time))} left
                      </span>
                      <span
                        className={
                          "playback-status " + (state.running ? "playing" : "")
                        }
                      >
                        {s.time >= 1800
                          ? "Complete"
                          : state.running
                            ? "Running"
                            : "Paused"}
                      </span>
                      <Field label="Speed">
                        <select
                          aria-label="Playback speed"
                          value={state.speed}
                          onChange={(e) =>
                            control(state.running, +e.target.value)
                          }
                        >
                          {[0.25, 0.5, 1, 2, 4, 8, 16].map((v) => (
                            <option key={v} value={v}>
                              {v}×
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                  </Panel>
                  <div className="console">
                    {selected ? (
                      <Panel
                        title="Entity inspector"
                        extra={
                          <button
                            aria-label="Close inspector"
                            onClick={() => setSelected(null)}
                          >
                            <X size={16} />
                          </button>
                        }
                        className="inspector"
                      >
                        <div className="inspector-title">
                          <span className="tiny-tag">
                            {selected.kind.toUpperCase()}
                          </span>
                          <h3>
                            {selected.kind === "vehicle"
                              ? "Vehicle " + selected.id
                              : selected.id}
                          </h3>
                          <button
                            className="text-button"
                            onClick={() => setSelected(null)}
                          >
                            Clear selection
                          </button>
                        </div>
                        {road && rv ? (
                          <>
                            <dl className="details">
                              <dt>Origin</dt>
                              <dd>{road.from}</dd>
                              <dt>Destination</dt>
                              <dd>{road.to}</dd>
                              <dt>Length</dt>
                              <dd>{number(road.length)} m</dd>
                              <dt>Lanes</dt>
                              <dd>{road.lanes}</dd>
                              {selected.lane !== undefined && (
                                <>
                                  <dt>Selected lane</dt>
                                  <dd>
                                    {selected.lane + 1} / {road.lanes}
                                  </dd>
                                  <dt>Vehicles in lane</dt>
                                  <dd>
                                    {
                                      s.vehicles.filter(
                                        (v) =>
                                          v.road === road.id &&
                                          v.lane === selected.lane,
                                      ).length
                                    }
                                  </dd>
                                  <dt>Queued in lane</dt>
                                  <dd>
                                    {
                                      s.vehicles.filter(
                                        (v) =>
                                          v.road === road.id &&
                                          v.lane === selected.lane &&
                                          v.speed < 1,
                                      ).length
                                    }
                                  </dd>
                                </>
                              )}
                              <dt>Speed limit</dt>
                              <dd>{number(road.speed * 3.6)} km/h</dd>
                              <dt>Mean speed</dt>
                              <dd>{number(rv.speed * 3.6, 1)} km/h</dd>
                              <dt>Vehicles</dt>
                              <dd>{rv.vehicles}</dd>
                              <dt>Queue</dt>
                              <dd>{rv.queue}</dd>
                              <dt>Occupancy</dt>
                              <dd>{number(rv.occupancy * 100, 1)}%</dd>
                              <dt>Stopped time</dt>
                              <dd>{number(m.roadDelay[road.id] ?? 0)} s</dd>
                              <dt>Status</dt>
                              <dd className={rv.closed ? "danger" : "success"}>
                                {rv.closed ? "Closed" : "Open"}
                              </dd>
                            </dl>
                            <RoadEvidence
                              key={road.id}
                              road={road}
                              view={rv}
                              network={state.network}
                              snapshot={s}
                              history={history}
                              onEdit={(lanes, limit) => {
                                if (
                                  window.confirm(
                                    "Apply infrastructure changes and restart this simulation?",
                                  )
                                )
                                  void action("/infrastructure/edit", {
                                    road: road.id,
                                    lanes,
                                    speed: limit,
                                  });
                              }}
                            />
                            <div className="inspector-actions">
                              <button
                                className={
                                  rv.closed ? "ghost" : "danger-button"
                                }
                                onClick={() =>
                                  rv.closed
                                    ? action(
                                        "/incidents?road=" +
                                          encodeURIComponent(road.id),
                                        undefined,
                                        "DELETE",
                                      )
                                    : action("/incidents", {
                                        road: road.id,
                                        severity: 1,
                                        closed: true,
                                      })
                                }
                              >
                                {rv.closed ? "Reopen road" : "Close road"}
                              </button>
                              <button
                                className="ghost"
                                onClick={() =>
                                  action("/incidents", {
                                    road: road.id,
                                    severity: 0.6,
                                    closed: false,
                                  })
                                }
                              >
                                Create accident
                              </button>
                              <button
                                className="ghost"
                                disabled={road.lanes >= 8}
                                onClick={async () => {
                                  const result = await action(
                                    "/infrastructure?road=" +
                                      encodeURIComponent(road.id),
                                    {},
                                    "POST",
                                  );
                                  if (result) setHistory([]);
                                }}
                              >
                                Create +1 lane variant (reset)
                              </button>
                            </div>
                          </>
                        ) : vehicle ? (
                          <dl className="details">
                            <dt>Driver</dt>
                            <dd>{vehicle.driver}</dd>
                            <dt>Road</dt>
                            <dd>
                              <button
                                className="text-button"
                                onClick={() =>
                                  setSelected({
                                    kind: "road",
                                    id: vehicle.road,
                                  })
                                }
                              >
                                {vehicle.road}
                              </button>
                            </dd>
                            <dt>Lane</dt>
                            <dd>{vehicle.lane + 1}</dd>
                            <dt>Position</dt>
                            <dd>
                              {number(
                                vehicle.crossing?.position ?? vehicle.position,
                                1,
                              )}{" "}
                              m {vehicle.crossing ? "· intersection" : ""}
                            </dd>
                            <dt>Movement</dt>
                            <dd>{vehicle.intention ?? "—"}</dd>
                            <dt>Speed</dt>
                            <dd>{number(vehicle.speed * 3.6, 1)} km/h</dd>
                            <dt>Acceleration</dt>
                            <dd>{number(vehicle.acceleration, 2)} m/s²</dd>
                            <dt>Destination</dt>
                            <dd>{vehicle.destination}</dd>
                            <dt>Stopped delay</dt>
                            <dd>{number(vehicle.waiting, 1)} s</dd>
                            <dt>Behavior</dt>
                            <dd>
                              {vehicle.behavior?.replaceAll("_", " ") ?? "—"}
                            </dd>
                            <dt>Gap ahead</dt>
                            <dd>
                              {vehicle.gapAhead == null
                                ? "No leader"
                                : number(vehicle.gapAhead, 1) + " m"}
                            </dd>
                            <dt>Potential stop reason</dt>
                            <dd>{vehicle.stopReason || "—"}</dd>
                            <dt>Platoon leader</dt>
                            <dd>
                              {vehicle.platoonLeader == null
                                ? "—"
                                : vehicle.platoonLeader}
                            </dd>
                            <dt>Remaining route</dt>
                            <dd>{vehicle.route?.length ?? 0} roads</dd>
                            <dt>Original route</dt>
                            <dd>{vehicle.originalRoute?.length ?? 0} roads</dd>
                            <dt>Last search cost</dt>
                            <dd>{number(vehicle.routeCost ?? 0, 2)}</dd>
                            <dt>Expanded nodes</dt>
                            <dd>{vehicle.expandedNodes ?? 0}</dd>
                            <dt>Routing decision</dt>
                            <dd>{vehicle.routeReason ?? "Initial route"}</dd>
                          </dl>
                        ) : junction ? (
                          <>
                            <dl className="details">
                              <dt>Position X</dt>
                              <dd>{number(junction.x)} m</dd>
                              <dt>Position Y</dt>
                              <dd>{number(junction.y)} m</dd>
                              <dt>Signal</dt>
                              <dd>
                                {signal
                                  ? signal.clearance
                                    ? "All red"
                                    : "Green"
                                  : junction.control === "STOP"
                                    ? "All-way stop"
                                    : junction.control === "YIELD"
                                      ? "Yield priority"
                                      : "Uncontrolled"}
                              </dd>
                              <dt>Signal phase</dt>
                              <dd>{signal?.stage ?? signal?.green ?? "—"}</dd>
                              <dt>Phase age</dt>
                              <dd>{number(signal?.phaseAge ?? 0, 1)} s</dd>
                              <dt>Time remaining</dt>
                              <dd>
                                {signal?.phaseRemaining == null
                                  ? "Adaptive / N/A"
                                  : number(signal.phaseRemaining, 1) + " s"}
                              </dd>
                            </dl>
                            <div className="road-evidence">
                              <h4>APPROACH QUEUES</h4>
                              {Object.values(state.network.roads)
                                .filter((r) => r.to === junction.id)
                                .map((r) => {
                                  const approach = s.roads.find(
                                    (x) => x.id === r.id,
                                  );
                                  return (
                                    <button
                                      className="approach-row"
                                      key={r.id}
                                      onClick={() =>
                                        setSelected({ kind: "road", id: r.id })
                                      }
                                    >
                                      <span>
                                        {r.from}
                                        <small>
                                          {signal
                                            ? signal.clearance
                                              ? "Clearance"
                                              : (
                                                    signal.greenRoads ?? [
                                                      signal.green,
                                                    ]
                                                  ).includes(r.id)
                                                ? "Green"
                                                : "Red"
                                            : r.priority && r.priority > 1
                                              ? "Priority approach"
                                              : "Approach"}
                                        </small>
                                      </span>
                                      <b>{approach?.queue ?? 0} queued</b>
                                    </button>
                                  );
                                })}
                              {signal?.decision && (
                                <p className="panel-note">{signal.decision}</p>
                              )}
                              {signal?.candidateScores &&
                                Object.keys(signal.candidateScores).length >
                                  0 && (
                                  <dl className="details">
                                    {Object.entries(signal.candidateScores).map(
                                      ([id, score]) => (
                                        <React.Fragment key={id}>
                                          <dt>{id}</dt>
                                          <dd>{number(score, 2)}</dd>
                                        </React.Fragment>
                                      ),
                                    )}
                                  </dl>
                                )}
                            </div>
                            <div className="related">
                              <h4>Connected roads</h4>
                              {roadOptions
                                .filter(
                                  (r) =>
                                    r.from === junction.id ||
                                    r.to === junction.id,
                                )
                                .map((r) => (
                                  <button
                                    key={r.id}
                                    onClick={() =>
                                      setSelected({ kind: "road", id: r.id })
                                    }
                                  >
                                    {r.id}
                                    <ArrowRight size={14} />
                                  </button>
                                ))}
                            </div>
                          </>
                        ) : (
                          <div className="empty compact">
                            Entity is no longer active.
                          </div>
                        )}
                        {selected &&
                          s.events?.filter((e) => e.entity === selected.id)
                            .length > 0 && (
                            <div className="related">
                              <h4>RECENT EVENTS</h4>
                              {s.events
                                .filter((e) => e.entity === selected.id)
                                .slice(-4)
                                .reverse()
                                .map((e, i) => (
                                  <div className="event-item" key={i}>
                                    <b>
                                      {formatTime(e.time)} · {e.type}
                                    </b>
                                    <small>{e.detail}</small>
                                  </div>
                                ))}
                            </div>
                          )}
                        <div className="inspector-footer">
                          <h4>SCENARIO CONFIGURATION</h4>
                          <dl className="details">
                            <dt>Seed</dt>
                            <dd>{state.config.seed}</dd>
                            <dt>Demand</dt>
                            <dd>{number(state.config.demand * 3600)} veh/h</dd>
                            <dt>AV adoption</dt>
                            <dd>{number(state.config.autonomy * 100)}%</dd>
                            <dt>Incidents</dt>
                            <dd>{s.incidents.length}</dd>
                          </dl>
                          <button
                            className="ghost full"
                            onClick={() => setPage("Experiments")}
                          >
                            <Settings2 size={15} /> Configure scenario
                          </button>
                        </div>
                      </Panel>
                    ) : (
                      <NetworkPulse
                        snapshot={s}
                        network={state.network}
                        select={setSelected}
                      />
                    )}
                    <QuickControls
                      draft={config}
                      active={state.config}
                      onChange={setConfig}
                      onDemand={applyDemand}
                      onApply={reset}
                      onOptimization={() => setPage("Optimization")}
                      busy={busy}
                    />
                  </div>
                </div>
                {page === "Operations" &&
                  historicalProfile &&
                  state?.network.demandMovements && (
                    <div className="result-info">
                      <b>Historical measured demand</b> ·{" "}
                      {number(
                        state.network.demandMovements.reduce(
                          (sum, movement) => sum + movement.count,
                          0,
                        ),
                      )}{" "}
                      recorded veh/h ·{" "}
                      {number((state?.config.demand ?? 0) * 3600)} configured
                      veh/h · April 11, 2017 · OSM-derived geometry · modeled
                      signal timing and driving.{" "}
                      <a
                        href={trafficStudy(historicalProfile.id)?.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View source
                      </a>
                    </div>
                  )}
                <div className="bottom-grid">
                  <Panel
                    title="Network bottlenecks"
                    extra={
                      <div className="table-search">
                        <Search size={14} />
                        <input
                          placeholder="Find road"
                          value={query}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                      </div>
                    }
                  >
                    <div className="table-scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Road segment</th>
                            <th>Queue</th>
                            <th>Occupancy</th>
                            <th>Avg speed</th>
                            <th>Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {bottlenecks.map((r) => (
                            <tr
                              key={r.id}
                              onClick={() =>
                                setSelected({ kind: "road", id: r.id })
                              }
                            >
                              <td>
                                <button
                                  className="text-button"
                                  onClick={() =>
                                    setSelected({ kind: "road", id: r.id })
                                  }
                                >
                                  {r.id}
                                </button>
                              </td>
                              <td>{r.queue}</td>
                              <td>
                                <span className="mini-bar">
                                  <i
                                    style={{
                                      width:
                                        Math.min(100, r.occupancy * 100) + "%",
                                    }}
                                  />
                                </span>
                                {number(r.occupancy * 100)}%
                              </td>
                              <td>{number(r.speed * 3.6, 1)} km/h</td>
                              <td>
                                <span
                                  className={
                                    "status-dot " +
                                    (r.closed ? "offline" : "online")
                                  }
                                />
                                {r.closed
                                  ? "Closed"
                                  : r.severity
                                    ? "Incident"
                                    : "Open"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                  <Panel
                    title="Vehicle accumulation"
                    extra={<span className="subtle">Recent snapshots</span>}
                  >
                    <div className="chart-title">
                      <b>{m.active}</b>
                      <span> active vehicles</span>
                    </div>
                    <HistoryChart history={history} metric="active" />

                    <p className="panel-note">
                      Accumulation reflects entered vehicles minus completed
                      trips. Pending demand is tracked separately.
                    </p>
                  </Panel>
                </div>
              </>
            ))}
          {page === "Experiments" && (
            <div className="experiment-grid">
              <Panel
                title="Controlled baseline"
                extra={
                  <span className="tiny-tag">
                    {baseline ? "LOCKED" : "NOT CAPTURED"}
                  </span>
                }
              >
                <div className="form-panel">
                  <p className="panel-note">
                    Capture the applied road network, demand, incidents and
                    signal settings. Adjust the experiment settings below, then
                    run matched-seed trials. Signal timing is modeled.
                  </p>
                  {baseline && (
                    <div className="result-info baseline-a">
                      <b>Baseline A · {baseline.source}</b>
                      <br />
                      {number(baseline.scenario.config.demand * 3600)} veh/h ·{" "}
                      {number(baseline.scenario.config.autonomy * 100)}%
                      self-driving ·{" "}
                      {effectivePolicy(baseline.scenario.config).signalMode} ·
                      seed {baseline.scenario.config.seed}
                      <br />
                      {baseline.scenario.incidents.length} incidents ·{" "}
                      {baseline.id.slice(0, 8)}
                    </div>
                  )}
                  <div className="result-info experiment-b">
                    <b>Experiment B · current draft</b>
                    <br />
                    {number(config.demand * 3600)} veh/h ·{" "}
                    {number(config.autonomy * 100)}% self-driving ·{" "}
                    {effectivePolicy(config).signalMode}
                  </div>
                  <Field label="Duration (seconds)">
                    <input
                      type="number"
                      min={10}
                      max={600}
                      value={duration}
                      onChange={(e) => setDuration(+e.target.value)}
                    />
                  </Field>
                  <Field label="Matched repetitions">
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={trials}
                      onChange={(e) => setTrials(+e.target.value)}
                    />
                  </Field>
                  <button
                    className="ghost full"
                    disabled={busy || !state}
                    onClick={() => baselineAction("capture")}
                  >
                    {baseline
                      ? "Replace locked baseline"
                      : "Lock applied baseline"}
                  </button>
                  <button
                    className="ghost full"
                    disabled={busy || !baseline}
                    onClick={() => baselineAction("restore")}
                  >
                    Restore original configuration
                  </button>
                  {baseline &&
                    (config.demand !== baseline.scenario.config.demand ||
                      config.peakMultiplier !==
                        baseline.scenario.config.peakMultiplier ||
                      config.peakStart !== baseline.scenario.config.peakStart ||
                      config.peakDuration !==
                        baseline.scenario.config.peakDuration) && (
                      <button
                        className="ghost full"
                        onClick={() =>
                          setConfig({
                            ...config,
                            demand: baseline.scenario.config.demand,
                            peakMultiplier:
                              baseline.scenario.config.peakMultiplier,
                            peakStart: baseline.scenario.config.peakStart,
                            peakDuration: baseline.scenario.config.peakDuration,
                          })
                        }
                      >
                        Match baseline traffic demand
                      </button>
                    )}
                  <button
                    className="primary full"
                    disabled={busy || !baseline || job?.status === "running"}
                    onClick={() => baselineAction("compare")}
                  >
                    Run controlled comparison
                  </button>
                </div>
              </Panel>
              <Panel
                title="Urban network scenario"
                extra={<span className="tiny-tag">DETERMINISTIC</span>}
              >
                <div className="form-panel">
                  <Field label="Strategy">
                    <select
                      aria-label="Scenario strategy"
                      value={config.strategy}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          strategy: e.target.value as Strategy,
                          optimization: legacyPolicy(
                            e.target.value as Strategy,
                          ),
                        })
                      }
                    >
                      {Object.entries(strategies).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <div className="form-row">
                    <Field label="Grid dimension">
                      <input
                        type="number"
                        min={2}
                        max={12}
                        value={size}
                        onChange={(e) => setSize(+e.target.value)}
                      />
                    </Field>
                    <Field label="Random seed">
                      <input
                        type="number"
                        value={config.seed}
                        onChange={(e) =>
                          setConfig({ ...config, seed: +e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <button
                    className="ghost full"
                    onClick={async () => {
                      if (
                        (state?.running || (snapshot?.tick ?? 0) > 0) &&
                        !window.confirm(
                          "Load a custom grid and reset current vehicles?",
                        )
                      )
                        return;
                      const result = await action("/reset", { size, config });
                      if (result) setPage("Operations");
                    }}
                  >
                    Load custom grid
                  </button>
                  <Field
                    label={
                      "Traffic volume · " +
                      number(config.demand * 3600) +
                      " vehicles/hour"
                    }
                  >
                    <input
                      type="range"
                      min="0"
                      max="18000"
                      step="900"
                      value={Math.round(config.demand * 3600)}
                      onChange={(e) =>
                        setConfig({ ...config, demand: +e.target.value / 3600 })
                      }
                    />
                  </Field>
                  <Field
                    label={
                      "AV adoption · " + number(config.autonomy * 100) + "%"
                    }
                  >
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".05"
                      value={config.autonomy}
                      onChange={(e) =>
                        setConfig({ ...config, autonomy: +e.target.value })
                      }
                    />
                  </Field>
                  <div className="form-row">
                    <Field label="Latency (seconds)">
                      <input
                        type="number"
                        min="0"
                        max="5"
                        step=".1"
                        value={config.latency}
                        onChange={(e) =>
                          setConfig({ ...config, latency: +e.target.value })
                        }
                      />
                    </Field>
                    <Field label="Platoon size">
                      <input
                        type="number"
                        min="1"
                        max="12"
                        value={config.platoonSize}
                        onChange={(e) =>
                          setConfig({ ...config, platoonSize: +e.target.value })
                        }
                      />
                    </Field>
                  </div>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={config.communication}
                      onChange={(e) =>
                        setConfig({
                          ...config,
                          communication: e.target.checked,
                        })
                      }
                    />{" "}
                    Vehicle communication enabled
                  </label>
                  <div className="form-row">
                    <Field label="Fixed green (seconds)">
                      <input
                        type="number"
                        min="5"
                        max="60"
                        value={config.fixedGreenSeconds}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            fixedGreenSeconds: +e.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Peak demand multiplier">
                      <input
                        type="number"
                        min="0"
                        max="3"
                        step=".25"
                        value={config.peakMultiplier}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            peakMultiplier: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label="Peak start (seconds)">
                      <input
                        type="number"
                        min="0"
                        max="1800"
                        value={config.peakStart}
                        onChange={(e) =>
                          setConfig({ ...config, peakStart: +e.target.value })
                        }
                      />
                    </Field>
                    <Field label="Peak duration (seconds)">
                      <input
                        type="number"
                        min="0"
                        max="1800"
                        value={config.peakDuration}
                        onChange={(e) =>
                          setConfig({
                            ...config,
                            peakDuration: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <button
                    className="primary full"
                    disabled={busy}
                    onClick={reset}
                  >
                    <Play size={16} /> Apply configuration & restart
                  </button>
                  <hr />
                  <h3>Controlled strategy comparison</h3>
                  <p className="panel-note">
                    Uses the currently loaded network and identical seeded
                    demand. Fixed baseline has 0% AV; other strategies use
                    configured adoption.
                  </p>
                  <div className="form-row">
                    <Field label="Duration (seconds)">
                      <input
                        type="number"
                        min="10"
                        max="600"
                        value={duration}
                        onChange={(e) => setDuration(+e.target.value)}
                      />
                    </Field>
                    <Field label="Trials per strategy">
                      <input
                        type="number"
                        min="1"
                        max="5"
                        value={trials}
                        onChange={(e) => setTrials(+e.target.value)}
                      />
                    </Field>
                  </div>
                  <button
                    className="primary full"
                    disabled={job?.status === "running"}
                    onClick={experiment}
                  >
                    <FlaskConical size={16} /> Run comparison
                  </button>
                </div>
              </Panel>
              <Panel
                title="Disruptions & incidents"
                extra={<TrafficCone size={17} />}
              >
                <div className="form-panel">
                  <p className="panel-note">
                    Apply disruptions to the currently loaded network. Existing
                    vehicles may drain from a closed road, but new entries are
                    blocked.
                  </p>
                  <Field label="Road segment">
                    <select
                      value={incidentRoad}
                      onChange={(e) => setIncidentRoad(e.target.value)}
                    >
                      {roadOptions.map((r) => (
                        <option key={r.id}>{r.id}</option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label={
                      "Incident severity · " +
                      number(incidentSeverity * 100) +
                      "%"
                    }
                  >
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".1"
                      value={incidentSeverity}
                      onChange={(e) => setIncidentSeverity(+e.target.value)}
                    />
                  </Field>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={closed}
                      onChange={(e) => setClosed(e.target.checked)}
                    />{" "}
                    Close road to new entries
                  </label>
                  <button
                    className="danger-button full"
                    disabled={!incidentRoad || busy}
                    onClick={() =>
                      action("/incidents", {
                        road: incidentRoad,
                        severity: incidentSeverity,
                        closed,
                      })
                    }
                  >
                    <Plus size={16} /> Apply incident
                  </button>
                  <h3>Active incidents</h3>
                  {(s?.incidents ?? []).length === 0 ? (
                    <p className="empty compact">No active incidents</p>
                  ) : (
                    s?.incidents.map((i) => (
                      <div className="incident-row" key={i.road}>
                        <span>
                          <b>{i.road}</b>
                          <small>
                            {i.closed ? "Closure" : "Reduced speed"}
                          </small>
                        </span>
                        <button
                          className="ghost"
                          onClick={() =>
                            action(
                              "/incidents?road=" + encodeURIComponent(i.road),
                              undefined,
                              "DELETE",
                            )
                          }
                        >
                          Clear
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
              <Panel
                title="Phantom jam research"
                extra={<span className="tiny-tag">RING ROAD</span>}
              >
                <div className="form-panel">
                  <p className="panel-note">
                    A two-second braking disturbance is injected after 10
                    seconds. Compare matched human and mixed autonomous traffic.
                  </p>
                  <div className="form-row">
                    <Field label="Vehicle count">
                      <input
                        type="number"
                        min="2"
                        max="150"
                        value={ringConfig.vehicles}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            vehicles: +e.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Ring length (m)">
                      <input
                        type="number"
                        min="60"
                        max="5000"
                        value={ringConfig.length}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            length: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <Field
                    label={
                      "Autonomy · " + number(ringConfig.autonomy * 100) + "%"
                    }
                  >
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step=".05"
                      value={ringConfig.autonomy}
                      onChange={(e) =>
                        setRingConfig({
                          ...ringConfig,
                          autonomy: +e.target.value,
                        })
                      }
                    />
                  </Field>
                  <div className="form-row">
                    <Field label="Reaction delay (s)">
                      <input
                        type="number"
                        min="0"
                        max="2"
                        step=".1"
                        value={ringConfig.reaction}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            reaction: +e.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Brake pulse (m/s²)">
                      <input
                        type="number"
                        min="1"
                        max="8"
                        step=".5"
                        value={ringConfig.braking}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            braking: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label="Speed variation (m/s)">
                      <input
                        type="number"
                        min="0"
                        max="5"
                        step=".1"
                        value={ringConfig.speedVariation}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            speedVariation: +e.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Latency (s)">
                      <input
                        type="number"
                        min="0"
                        max="3"
                        step=".1"
                        value={ringConfig.latency}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            latency: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <div className="form-row">
                    <Field label="Duration (s)">
                      <input
                        type="number"
                        min="10"
                        max="300"
                        value={ringConfig.duration}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            duration: +e.target.value,
                          })
                        }
                      />
                    </Field>
                    <Field label="Seed">
                      <input
                        type="number"
                        value={ringConfig.seed}
                        onChange={(e) =>
                          setRingConfig({
                            ...ringConfig,
                            seed: +e.target.value,
                          })
                        }
                      />
                    </Field>
                  </div>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={ringConfig.coordination}
                      onChange={(e) =>
                        setRingConfig({
                          ...ringConfig,
                          coordination: e.target.checked,
                        })
                      }
                    />{" "}
                    Cooperative braking enabled
                  </label>
                  <button
                    className="primary full"
                    disabled={busy}
                    onClick={runRing}
                  >
                    <Activity size={16} /> Run ring experiment
                  </button>
                </div>
              </Panel>
              <PairBuilder
                catalog={catalog}
                currentNetwork={state?.network ?? null}
                base={config}
                onRun={pair}
                busy={busy || job?.status === "running"}
              />
            </div>
          )}
          {page === "Analytics" && (
            <div className="analytics-grid">
              <Panel
                title="Strategy comparison"
                className="analytics-comparison"
                extra={
                  <div className="inline">
                    <button
                      className="ghost"
                      onClick={() => exportJob("csv")}
                      disabled={!job?.trials.length}
                    >
                      <ArrowDownToLine size={14} /> CSV
                    </button>
                    <button
                      className="ghost"
                      onClick={() => exportJob("json")}
                      disabled={!job?.trials.length}
                    >
                      <ArrowDownToLine size={14} /> JSON
                    </button>
                  </div>
                }
              >
                {job?.status === "running" ? (
                  <div className="empty">
                    <span className="spinner" /> Running controlled trials…
                  </div>
                ) : job?.status === "failed" ? (
                  <div className="error">{job.error}</div>
                ) : job?.trials.length ? (
                  <>
                    <div className="result-info">
                      <span className="status-dot online" /> {job.trials.length}{" "}
                      completed trials · {job.trials[0].ticks / 4} simulated
                      seconds per trial
                    </div>
                    {(() => {
                      const configuration = job.configuration as
                        | {
                            baseline?: Baseline;
                            experiment?: {
                              config: Config;
                              incidents: unknown[];
                            };
                          }
                        | undefined;
                      if (!configuration?.baseline || !configuration.experiment)
                        return null;
                      const original = configuration.baseline.scenario.config;
                      const experiment = configuration.experiment.config;
                      return (
                        <div className="result-info">
                          <b>
                            {configuration.baseline.source} · modeled baseline
                          </b>
                          <br />A · {effectivePolicy(original).signalMode} ·{" "}
                          {number(original.autonomy * 100)}% self-driving
                          <br />B · {
                            effectivePolicy(experiment).signalMode
                          } · {number(experiment.autonomy * 100)}% self-driving
                          <br />
                          Shared demand {number(original.demand * 3600)} veh/h ·
                          matched seeds starting at {original.seed}
                        </div>
                      );
                    })()}
                    <Comparison trials={job.trials} />
                    <p className="panel-note">
                      Travel times cover completed trips. Compare throughput and
                      pending demand to account for unfinished journeys. SD is
                      the sample standard deviation across seeds.
                    </p>
                  </>
                ) : (
                  <div className="empty">
                    <FlaskConical size={26} />
                    <h3>No experiment selected</h3>
                    <p>
                      Run a strategy comparison to populate measured results.
                    </p>
                    <button
                      className="primary"
                      onClick={() => setPage("Experiments")}
                    >
                      Configure experiment
                    </button>
                  </div>
                )}
              </Panel>
              <Panel
                title="Current live simulation"
                className="analytics-current"
                extra={
                  <span className="tiny-tag">{formatTime(s?.time ?? 0)}</span>
                }
              >
                <div className="table-scroll">
                  <table>
                    <tbody>
                      {[
                        [
                          "Average waiting (s / entrant)",
                          m?.entered ? m.meanDelay : null,
                        ],
                        [
                          "Average travel (s / completed trip)",
                          m?.exited ? m.meanTravel : null,
                        ],
                        [
                          "Median travel (s)",
                          m?.exited ? m.medianTravel : null,
                        ],
                        [
                          "95th percentile travel (s)",
                          m?.exited ? m.p95Travel : null,
                        ],
                        [
                          "Travel time sample SD (s)",
                          m?.performance?.travelTimeSd,
                        ],
                        ["Throughput (veh/h)", m?.throughput],
                        [
                          "Average speed (km/h)",
                          m?.meanSpeed == null ? null : m.meanSpeed * 3.6,
                        ],
                        ["Average road queue (veh)", m?.performance?.meanQueue],
                        ["Peak road queue (veh)", m?.maxQueue],
                        [
                          "Peak network queue (veh)",
                          m?.performance?.peakNetworkQueue,
                        ],
                        [
                          "Mean intersection traversal (s)",
                          m?.performance?.meanCrossingTime,
                        ],
                        [
                          "Completed intersection traversals",
                          m?.performance?.crossingsCompleted,
                        ],
                        [
                          "Road-speed time loss (veh·h)",
                          m?.performance?.speedDeficitVehicleHours,
                        ],
                        [
                          "Demand entry waiting (veh·h)",
                          m?.performance?.pendingVehicleHours,
                        ],
                        [
                          "Stopped vehicle time (%)",
                          m?.performance?.stoppedPercent,
                        ],
                        ["Stops per entrant", m?.performance?.stopsPerVehicle],
                        [
                          "Stopped vehicle-hours",
                          m?.performance?.congestionVehicleHours,
                        ],
                        [
                          "Near-idle vehicle-hours",
                          m?.performance?.idlingVehicleHours,
                        ],
                        [
                          "Nominal lane utilization (%)",
                          m?.performance?.laneUtilizationPercent,
                        ],
                        [
                          "Capacity-blocked entrants",
                          m?.performance?.blockedEntrants,
                        ],
                        [
                          "Trips exceeding 150% of ideal time (%)",
                          m?.performance?.excessiveDelayPercent,
                        ],
                        [
                          "Network time with queues (s)",
                          m?.performance?.networkCongestedSeconds,
                        ],
                      ].map(([label, value]) => (
                        <tr key={String(label)}>
                          <td>{label}</td>
                          <td>
                            {typeof value === "number" ? number(value, 2) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="panel-note">
                  Waiting is time below 1 m/s. Near-idle is below 0.5 m/s. Queue
                  is averaged across directed roads and time. Trip times include
                  entry waiting and completed journeys only.
                </p>
                <h3>Longest approach waits</h3>
                <div className="table-scroll">
                  <table>
                    <tbody>
                      {Object.entries(m?.performance?.maximumApproachWait ?? {})
                        .sort((a, b) => b[1] - a[1])
                        .slice(0, 8)
                        .map(([road, wait]) => (
                          <tr key={road}>
                            <td>{road}</td>
                            <td>{number(wait, 1)} s</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
              <Panel
                title="Experiment history"
                className="analytics-history"
                extra={<span className="tiny-tag">{jobs.length} RUNS</span>}
              >
                <div className="history-list">
                  {jobs.length ? (
                    jobs.map((j) => (
                      <button key={j.id} onClick={() => setJob(j)}>
                        <span>
                          <b>
                            {(
                              j.configuration as
                                | { baseline?: Baseline }
                                | undefined
                            )?.baseline?.source ??
                              `Experiment ${j.id.slice(0, 8)}`}
                          </b>
                          <small>
                            {j.trials.length} trials · {j.status}
                          </small>
                        </span>
                        <ChevronRight size={14} />
                      </button>
                    ))
                  ) : (
                    <div className="empty compact">No recorded runs.</div>
                  )}
                </div>
              </Panel>
              <Panel
                title="Traffic shockwaves"
                extra={
                  <button
                    className="ghost"
                    disabled={!ring}
                    onClick={() =>
                      download(
                        "flow-ring.json",
                        JSON.stringify({ human: humanRing, mixed: ring }),
                        "application/json",
                      )
                    }
                  >
                    <ArrowDownToLine size={14} /> Export
                  </button>
                }
                className="wide-panel"
              >
                {ring && humanRing ? (
                  <>
                    <div className="ring-summary">
                      <Metric
                        label="Human mean speed"
                        value={number(humanRing.meanSpeed, 2)}
                        unit=" m/s"
                      />
                      <Metric
                        label="Mixed mean speed"
                        value={number(ring.meanSpeed, 2)}
                        unit=" m/s"
                      />
                      <Metric
                        label="Human hard braking"
                        value={humanRing.hardBrakes}
                      />
                      <Metric
                        label="Mixed hard braking"
                        value={ring.hardBrakes}
                      />
                      <Metric
                        label="Mixed speed deviation"
                        value={number(ring.speedDeviation, 2)}
                        unit=" m/s"
                      />
                    </div>
                    <div className="ring-plots">
                      <div>
                        <h3>Human baseline</h3>
                        <RingChart result={humanRing} />
                      </div>
                      <div>
                        <h3>Mixed traffic</h3>
                        <RingChart result={ring} />
                      </div>
                    </div>
                    <p className="panel-note">
                      Horizontal axis is simulation time, vertical axis is
                      position around the ring. Orange points indicate low
                      speed. Human and mixed throughput:{" "}
                      {number(humanRing.throughput)} / {number(ring.throughput)}{" "}
                      vehicles/hour (measured boundary crossings).
                    </p>
                  </>
                ) : (
                  <div className="empty">
                    <Activity size={26} />
                    <h3>No ring experiment</h3>
                    <button
                      className="ghost"
                      onClick={() => setPage("Experiments")}
                    >
                      Open phantom jam lab
                    </button>
                  </div>
                )}
              </Panel>
              {m && (
                <Panel title="Current run performance" className="wide-panel">
                  <div className="ring-summary">
                    <Metric
                      label="Median travel"
                      value={m.exited ? number(m.medianTravel, 1) : "—"}
                      unit=" s"
                    />
                    <Metric
                      label="P95 travel"
                      value={m.exited ? number(m.p95Travel, 1) : "—"}
                      unit=" s"
                    />
                    <Metric
                      label="Distance"
                      value={number(m.distance / 1000, 2)}
                      unit=" km"
                    />
                    <Metric
                      label="Max stopped delay"
                      value={number(m.maxWait, 1)}
                      unit=" s"
                    />
                    <Metric
                      label="Congestion"
                      value={number(m.congestionSeconds)}
                      unit=" road·s"
                    />
                  </div>
                  <div className="ring-plots">
                    <div>
                      <h3>Travel time distribution (completed trips)</h3>
                      <div className="histogram">
                        {Object.entries(m.travelHistogram ?? {}).map(
                          ([range, count]) => (
                            <div key={range} className="hist-bin">
                              <span>{count}</span>
                              <div
                                style={{
                                  height:
                                    (count /
                                      Math.max(
                                        1,
                                        ...Object.values(
                                          m.travelHistogram ?? {},
                                        ),
                                      )) *
                                      90 +
                                    "px",
                                }}
                              />
                              <small>{range}</small>
                            </div>
                          ),
                        )}
                      </div>
                    </div>
                    <div>
                      <h3>Driver-group travel time (seconds)</h3>
                      <dl className="details">
                        {Object.entries(m.groupTravel).map(([driver, mean]) => (
                          <React.Fragment key={driver}>
                            <dt>{driver}</dt>
                            <dd>{number(mean, 1)}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                    </div>
                  </div>
                  <div className="ring-plots">
                    <div>
                      <h3>Completed trips</h3>
                      <HistoryChart history={history} metric="exited" />
                    </div>
                    <div>
                      <h3>Pending demand</h3>
                      <HistoryChart
                        history={history}
                        metric="pending"
                        color="#e4ad64"
                      />
                    </div>
                  </div>
                  <button
                    className="ghost export-live"
                    onClick={() =>
                      download(
                        "flow-snapshot.json",
                        JSON.stringify(s, null, 2),
                        "application/json",
                      )
                    }
                  >
                    <ArrowDownToLine size={15} /> Export current snapshot
                  </button>
                </Panel>
              )}
            </div>
          )}
          {page === "Research" && (
            <Research
              layers={layers}
              jobs={jobs}
              onJob={(j) => {
                setJob(j);
                setPage("Analytics");
              }}
              onNew={() => setPage("Experiments")}
            />
          )}
          {page === "Diagnostics" && (
            <>
              <div className="metrics-strip">
                {m && (
                  <>
                    <Metric
                      label="Tick processing"
                      value={number(m.processingNanos / 1e6, 3)}
                      unit=" ms"
                    />
                    <Metric
                      label="JVM heap used"
                      value={number(m.memoryBytes / 1048576, 1)}
                      unit=" MB"
                    />
                    <Metric label="Active vehicles" value={m.active} />
                    <Metric
                      label="Routing CPU time"
                      value={number(m.routeNanos / 1e6, 1)}
                      unit=" ms"
                    />
                    <Metric
                      label="Cooperative messages"
                      value={number(m.messages)}
                    />
                  </>
                )}
              </div>
              <div className="bottom-grid">
                <Panel title="Runtime">
                  <dl className="details diag">
                    <dt>Engine mode</dt>
                    <dd>Deterministic single thread</dd>
                    <dt>Time step</dt>
                    <dd>250 ms</dd>
                    <dt>Simulation ticks</dt>
                    <dd>{s?.tick ?? 0}</dd>
                    <dt>Socket</dt>
                    <dd className={connected ? "success" : "danger"}>
                      {connected ? "Connected" : "Polling fallback"}
                    </dd>
                    <dt>Playback multiplier</dt>
                    <dd>{state?.speed ?? 1}×</dd>
                    <dt>Simulation horizon</dt>
                    <dd>1800 s</dd>
                    <dt>Weak components</dt>
                    <dd>{state?.network.weakComponents ?? 0}</dd>
                  </dl>
                </Panel>
                <Panel title="Vehicle conservation">
                  <dl className="details diag">
                    <dt>Requested</dt>
                    <dd>{m?.requested ?? 0}</dd>
                    <dt>Entered</dt>
                    <dd>{m?.entered ?? 0}</dd>
                    <dt>Exited</dt>
                    <dd>{m?.exited ?? 0}</dd>
                    <dt>Active</dt>
                    <dd>{m?.active ?? 0}</dd>
                    <dt>Pending</dt>
                    <dd>{m?.pending ?? 0}</dd>
                    <dt>Accounting</dt>
                    <dd className="success">
                      {m &&
                      m.requested === m.entered + m.pending &&
                      m.entered === m.exited + m.active
                        ? "Balanced"
                        : "Awaiting data"}
                    </dd>
                  </dl>
                </Panel>
              </div>
            </>
          )}
          <footer>
            FLOW Traffic Intelligence{" "}
            <span>
              Simulation environment · All traffic and performance observations
              are generated by the local engine.
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
