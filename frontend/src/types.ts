export type Strategy =
  | "FIXED"
  | "ADAPTIVE"
  | "ROUTING"
  | "COOPERATIVE"
  | "PRESSURE";
export type SignalMode =
  | "FIXED"
  | "ADAPTIVE"
  | "LEGACY_PRESSURE"
  | "MAX_PRESSURE"
  | "COORDINATED";
export type RoutingMode = "STATIC_TIME" | "STATIC_DISTANCE" | "DYNAMIC";
export interface Optimization {
  signalMode: SignalMode;
  routingMode: RoutingMode;
  algorithm: "ASTAR" | "DIJKSTRA";
  cooperative: boolean;
  cooperativeMerging: boolean;
  minGreen: number;
  maxGreen: number;
  maxRed: number;
  decisionInterval: number;
  queueWeight: number;
  congestionSensitivity: number;
  rerouteInterval: number;
  minimumImprovement: number;
  avoidIncidents: boolean;
  cooperationParticipation: number;
  reliability: number;
  platoonDistance: number;
  humanReactionScale: number;
  autonomousReaction: number;
  headwayScale: number;
  mergeGap: number;
  mergeRange: number;
  progressionSpeed: number;
}
export function legacyPolicy(strategy: Strategy): Optimization {
  return {
    signalMode:
      strategy === "ADAPTIVE"
        ? "ADAPTIVE"
        : strategy === "PRESSURE"
          ? "LEGACY_PRESSURE"
          : "FIXED",
    routingMode:
      strategy === "ROUTING" || strategy === "PRESSURE"
        ? "DYNAMIC"
        : "STATIC_TIME",
    algorithm: "ASTAR",
    cooperative: strategy === "COOPERATIVE" || strategy === "PRESSURE",
    cooperativeMerging: false,
    minGreen: 7,
    maxGreen: 30,
    maxRed: 65,
    decisionInterval: 0.25,
    queueWeight: 1,
    congestionSensitivity: 1,
    rerouteInterval: 25,
    minimumImprovement: 0.15,
    avoidIncidents: true,
    cooperationParticipation: 1,
    reliability: 1,
    platoonDistance: 40,
    humanReactionScale: 1,
    autonomousReaction: 0.2,
    headwayScale: 1,
    mergeGap: 1,
    mergeRange: 20,
    progressionSpeed: 15,
  };
}
export const effectivePolicy = (config: Config) =>
  config.optimization ?? legacyPolicy(config.strategy);
export interface Config {
  seed: number;
  demand: number;
  autonomy: number;
  strategy: Strategy;
  latency: number;
  communication: boolean;
  platoonSize: number;
  fixedGreenSeconds: number;
  peakMultiplier: number;
  peakStart: number;
  peakDuration: number;
  optimization?: Optimization;
}
export interface Road {
  id: string;
  from: string;
  to: string;
  length: number;
  speed: number;
  lanes: number;
  shape?: { x: number; y: number }[];
  priority?: number;
  laneTurns?: Turn[];
}
export type Turn =
  | "ANY"
  | "LEFT"
  | "THROUGH"
  | "THROUGH_RIGHT"
  | "RIGHT"
  | "UTURN";
export interface ConnectorPath {
  id: string;
  shape: { x: number; y: number }[];
  length: number;
  outgoing: string;
  outgoingLane: number;
  position?: number;
}
export interface RoadView {
  id: string;
  vehicles: number;
  queue: number;
  occupancy: number;
  speed: number;
  closed: boolean;
  severity: number;
  capacity: number;
  entries: number;
  exits: number;
  inflow: number;
  outflow: number;
  congestedSeconds: number;
  brakingEvents: number;
  maxQueue: number;
  meanQueue?: number | null;
  routingWeight?: number | null;
}
export interface Junction {
  id: string;
  x: number;
  y: number;
  control?: "AUTO" | "SIGNAL" | "STOP" | "YIELD" | "UNCONTROLLED";
  terminal?: boolean;
  sourceWeight?: number;
}
export interface Network {
  demandMovements?: { from: string; to: string; count: number }[];
  junctions: Record<string, Junction>;
  roads: Record<string, Road>;
  originLat: number | null;
  originLon: number | null;
  weakComponents: number;
  geometry?: {
    roads: Record<
      string,
      {
        shape: { x: number; y: number }[];
        length: number;
        lanes?: {
          id: string;
          index: number;
          turn: Turn;
          shape: { x: number; y: number }[];
          length: number;
        }[];
      }
    >;
    radii: Record<string, number>;
    connections: (ConnectorPath & { incoming: string; incomingLane: number })[];
  };
}
export interface Vehicle {
  id: number;
  road: string;
  lane: number;
  position: number;
  speed: number;
  acceleration: number;
  destination: string;
  driver: string;
  waiting: number;
  route?: string[];
  originalRoute?: string[];
  gapAhead?: number | null;
  behavior?: string;
  stopReason?: string;
  platoonLeader?: number | null;
  yielding?: boolean;
  routeCost?: number;
  expandedNodes?: number;
  routeReason?: string;
  crossing?: (ConnectorPath & { position: number }) | null;
  intention?: Turn;
  recentCrossing?: ConnectorPath | null;
}
export interface Signal {
  junction: string;
  green: string;
  clearance: boolean;
  phaseAge: number;
  phaseRemaining?: number | null;
  candidateScores?: Record<string, number>;
  decision?: string;
  stage?: string;
  greenRoads?: string[];
  greenLanes?: string[];
  yellow?: boolean;
  yellowLanes?: string[];
}
export interface Incident {
  road: string;
  severity: number;
  closed: boolean;
}
export interface Performance {
  meanQueue: number | null;
  stoppedPercent: number | null;
  stopsPerVehicle: number | null;
  congestionVehicleHours: number;
  idlingVehicleHours: number;
  laneUtilizationPercent: number | null;
  blockedEntrants: number;
  travelTimeSd: number | null;
  excessiveDelayPercent: number | null;
  maximumApproachWait: Record<string, number>;
  networkCongestedSeconds: number;
  speedDeficitVehicleHours?: number | null;
  pendingVehicleHours?: number | null;
  peakNetworkQueue?: number | null;
  meanCrossingTime?: number | null;
  crossingsCompleted?: number | null;
}
export interface Baseline {
  id: string;
  source: string;
  scenario: { config: Config; incidents: Incident[] };
}
export interface Metrics {
  performance?: Performance | null;
  requested: number;
  entered: number;
  exited: number;
  active: number;
  pending: number;
  meanTravel: number;
  medianTravel: number;
  p95Travel: number;
  throughput: number;
  meanDelay: number;
  stops: number;
  hardBrakes: number;
  distance: number;
  congestionSeconds: number;
  routeNanos: number;
  processingNanos: number;
  memoryBytes: number;
  messages: number;
  maxWait: number;
  groupTravel: Record<string, number>;
  roadDelay: Record<string, number>;
  travelHistogram: Record<string, number>;
  meanSpeed?: number;
  maxQueue?: number;
  totalProcessingNanos?: number;
  signalChanges?: number | null;
  reroutes?: number | null;
  platoonFormations?: number | null;
  platoonDissolutions?: number | null;
  mergeRequests?: number | null;
  cooperativeMerges?: number | null;
}
export interface Snapshot {
  tick: number;
  time: number;
  vehicles: Vehicle[];
  roads: RoadView[];
  signals: Signal[];
  incidents: Incident[];
  metrics: Metrics;
  events: { time: number; type: string; entity: string; detail: string }[];
}
export interface State {
  network: Network;
  config: Config;
  snapshot: Snapshot;
  running: boolean;
  speed: number;
  source: string;
  generation: number;
  revision?: number;
}
export interface Trial {
  seed: number;
  strategy: Strategy;
  autonomy: number;
  ticks: number;
  metrics: Metrics;
  variant?: string | null;
  demand?: number;
}
export interface CatalogEntry {
  id: string;
  name: string;
  category: string;
  description: string;
  phenomenon: string;
  complexity: string;
  network: Network | null;
}
export interface Job {
  id: string;
  status: string;
  trials: Trial[];
  error?: string;
  configuration?: unknown;
}
export interface RingConfig {
  seed: number;
  vehicles: number;
  length: number;
  autonomy: number;
  reaction: number;
  braking: number;
  speedVariation: number;
  latency: number;
  duration: number;
  coordination: boolean;
}
export interface RingResult {
  config: RingConfig;
  trajectories: {
    time: number;
    vehicle: number;
    position: number;
    speed: number;
    autonomous: boolean;
  }[];
  meanSpeed: number;
  speedDeviation: number;
  throughput: number;
  hardBrakes: number;
  distance: number;
  lapTimeEstimate: number;
}
export type Selection = {
  kind: "road" | "vehicle" | "junction";
  id: string;
  lane?: number;
};
export const strategies: Record<Strategy, string> = {
  FIXED: "Fixed-time baseline",
  ADAPTIVE: "Adaptive signals",
  ROUTING: "Dynamic routing",
  COOPERATIVE: "Cooperative vehicles",
  PRESSURE: "Network pressure",
};
export async function api<T>(
  path: string,
  body?: unknown,
  method?: string,
): Promise<T> {
  const response = await fetch("/api" + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers:
      body instanceof FormData ? {} : { "Content-Type": "application/json" },
    body:
      body === undefined
        ? undefined
        : body instanceof FormData
          ? body
          : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error ?? "Request failed (" + response.status + ")");
  }
  return response.json();
}
export const number = (n: number, digits = 0) =>
  n.toLocaleString(undefined, {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });
export function download(name: string, data: string, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
