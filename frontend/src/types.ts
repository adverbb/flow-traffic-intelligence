export type Strategy =
  | "FIXED"
  | "ADAPTIVE"
  | "ROUTING"
  | "COOPERATIVE"
  | "PRESSURE";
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
}
export interface Road {
  id: string;
  from: string;
  to: string;
  length: number;
  speed: number;
  lanes: number;
  shape?: { x: number; y: number }[];
}
export interface RoadView {
  id: string;
  vehicles: number;
  queue: number;
  occupancy: number;
  speed: number;
  closed: boolean;
  severity: number;
}
export interface Junction {
  id: string;
  x: number;
  y: number;
}
export interface Network {
  junctions: Record<string, Junction>;
  roads: Record<string, Road>;
  originLat: number | null;
  originLon: number | null;
  weakComponents: number;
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
}
export interface Signal {
  junction: string;
  green: string;
  clearance: boolean;
  phaseAge: number;
}
export interface Incident {
  road: string;
  severity: number;
  closed: boolean;
}
export interface Metrics {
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
}
export interface Trial {
  seed: number;
  strategy: Strategy;
  autonomy: number;
  ticks: number;
  metrics: Metrics;
}
export interface Job {
  id: string;
  status: string;
  trials: Trial[];
  error?: string;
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
export type Selection = { kind: "road" | "vehicle" | "junction"; id: string };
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
