import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, LocateFixed, ChevronDown } from "lucide-react";
import type { CSSProperties } from "react";
import maplibregl, { GeoJSONSource, Map as GLMap } from "maplibre-gl";
import type { FeatureCollection, Feature, Geometry } from "geojson";
import type {
  Network,
  Selection,
  Snapshot,
  Vehicle,
  ConnectorPath,
} from "./types";
import "maplibre-gl/dist/maplibre-gl.css";

type Coordinate = [number, number];
type ShapePoint = { x: number; y: number };
type RoadGeometry = { shape: ShapePoint[]; lengths: number[]; total: number };
type RenderedPose = {
  coordinate: Coordinate;
  bearing: number;
  crossingId?: string;
  station?: number;
  crossingPath?: ConnectorPath;
  roadId?: string;
};
const empty: FeatureCollection = { type: "FeatureCollection", features: [] };
const laneWidth = 3.2;
const firstLaneOffset = 3.3;

const driverColors: Record<string, string> = {
  CONSERVATIVE: "#e8e9a5",
  HUMAN: "#bce8d9",
  AGGRESSIVE: "#ff9c89",
  AUTONOMOUS: "#c1a7ff",
  COOPERATIVE: "#77bcff",
};

const roadColors = {
  empty: "#465d6d",
  free: "#4aaf9f",
  moderate: "#e7ad57",
  congested: "#f27765",
  gridlock: "#cf4965",
  closed: "#f15e67",
};

function point(network: Network, x: number, y: number): Coordinate {
  const lat = network.originLat ?? 0;
  const lon = network.originLon ?? 0;
  return [
    lon + x / (111320 * Math.cos((lat * Math.PI) / 180)),
    lat - y / 110540,
  ];
}

function geometryFor(network: Network, id: string): RoadGeometry {
  const road = network.roads[id];
  const shape =
    network.geometry?.roads[id]?.shape ??
    (road.shape?.length
      ? road.shape
      : [network.junctions[road.from], network.junctions[road.to]]);
  return pathGeometry(shape);
}
function pathGeometry(shape: ShapePoint[]): RoadGeometry {
  const lengths = shape
    .slice(1)
    .map((b, i) => Math.hypot(b.x - shape[i].x, b.y - shape[i].y));
  return { shape, lengths, total: lengths.reduce((a, b) => a + b, 0) };
}

function poseAt(
  network: Network,
  geometry: RoadGeometry,
  fraction: number,
  offset: number,
): RenderedPose {
  const { shape, lengths, total } = geometry;
  let remaining = Math.max(0, Math.min(1, fraction)) * total;
  let index = 0;
  while (index < lengths.length - 1 && remaining > lengths[index])
    remaining -= lengths[index++];
  const a = shape[index];
  const b = shape[index + 1];
  const d = lengths[index] || 1;
  const ratio = remaining / d;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    coordinate: point(
      network,
      a.x + dx * ratio - (dy / d) * offset,
      a.y + dy * ratio + (dx / d) * offset,
    ),
    bearing: (Math.atan2(dx, -dy) * 180) / Math.PI,
  };
}

function roadLine(
  network: Network,
  geometry: RoadGeometry,
  offset: number,
): Coordinate[] {
  const { shape } = geometry;
  return shape.map((a, i) => {
    const before = shape[Math.max(0, i - 1)];
    const after = shape[Math.min(shape.length - 1, i + 1)];
    const dx = after.x - before.x;
    const dy = after.y - before.y;
    const d = Math.hypot(dx, dy) || 1;
    return point(network, a.x - (dy / d) * offset, a.y + (dx / d) * offset);
  });
}

function vehiclePose(
  network: Network,
  geometry: Map<string, RoadGeometry>,
  v: Vehicle,
): RenderedPose {
  if (v.crossing)
    return {
      ...poseAt(
        network,
        pathGeometry(v.crossing.shape),
        v.crossing.position / v.crossing.length,
        0,
      ),
      crossingId: v.crossing.id,
      station: v.crossing.position,
      crossingPath: v.crossing,
      roadId: v.road,
    };
  const path = geometry.get(v.road)!;
  const roadPath = network.geometry?.roads[v.road];
  const lane = roadPath?.lanes?.[v.lane];
  if (lane)
    return poseAt(
      network,
      pathGeometry(lane.shape),
      v.position / roadPath!.length,
      0,
    );
  return poseAt(
    network,
    path,
    v.position / (roadPath?.length ?? network.roads[v.road].length),
    firstLaneOffset + v.lane * laneWidth,
  );
}
function mixPose(a: RenderedPose, b: RenderedPose, t: number): RenderedPose {
  const turn = ((b.bearing - a.bearing + 540) % 360) - 180;
  return {
    coordinate: [
      a.coordinate[0] + (b.coordinate[0] - a.coordinate[0]) * t,
      a.coordinate[1] + (b.coordinate[1] - a.coordinate[1]) * t,
    ],
    bearing: a.bearing + turn * t,
    roadId: a.roadId,
  };
}
function meters(network: Network, a: Coordinate, b: Coordinate) {
  return Math.hypot(
    (a[0] - b[0]) *
      111320 *
      Math.cos(((network.originLat ?? 0) * Math.PI) / 180),
    (a[1] - b[1]) * 110540,
  );
}
function interpolateVehicle(
  network: Network,
  start: RenderedPose,
  target: RenderedPose,
  path: ConnectorPath | undefined,
  progress: number,
): RenderedPose {
  if (progress >= 1) return target;
  if (!path) return mixPose(start, target, progress);
  const geometry = pathGeometry(path.shape);
  const station = (value: number): RenderedPose => ({
    ...poseAt(network, geometry, value / path.length, 0),
    crossingPath: path,
    crossingId: path.id,
    station: value,
    roadId: start.roadId,
  });
  const beginning = station(0),
    ending = station(path.length);
  const from = start.crossingId === path.id ? (start.station ?? 0) : 0;
  const to =
    target.crossingId === path.id
      ? (target.station ?? path.length)
      : path.length;
  const before =
    start.crossingId === path.id
      ? 0
      : meters(network, start.coordinate, beginning.coordinate);
  const after =
    target.crossingId === path.id
      ? 0
      : meters(network, ending.coordinate, target.coordinate);
  const length = before + Math.max(0, to - from) + after;
  if (length < 1e-8) return target;
  const traveled = length * progress;
  if (traveled < before) return mixPose(start, beginning, traveled / before);
  if (traveled < before + Math.max(0, to - from))
    return station(from + traveled - before);
  return after > 0
    ? {
        ...mixPose(
          ending,
          target,
          Math.min(1, (traveled - before - (to - from)) / after),
        ),
        roadId: target.roadId,
      }
    : target;
}
function hull(points: Coordinate[]): Coordinate[] {
  const ordered = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (a: Coordinate, b: Coordinate, c: Coordinate) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const chain = (items: Coordinate[]) => {
    const out: Coordinate[] = [];
    for (const p of items) {
      while (
        out.length >= 2 &&
        cross(out[out.length - 2], out[out.length - 1], p) <= 0
      )
        out.pop();
      out.push(p);
    }
    return out;
  };
  const result = chain(ordered)
    .slice(0, -1)
    .concat(chain(ordered.reverse()).slice(0, -1));
  return [...result, result[0]];
}
function feature(
  geometry: Geometry,
  properties: Record<string, unknown> = {},
): Feature {
  return { type: "Feature", geometry, properties };
}

function setFeatures(map: GLMap, id: string, features: Feature[]) {
  (map.getSource(id) as GeoJSONSource | undefined)?.setData({
    type: "FeatureCollection",
    features,
  });
}

function vehicleImage(color: string, turn?: "LEFT" | "RIGHT"): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 42;
  const ctx = canvas.getContext("2d")!;
  // Top is the vehicle's forward direction. Keep the windshield readable at small sizes.
  ctx.fillStyle = "#101922";
  ctx.beginPath();
  ctx.roundRect(1, 1, 22, 40, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(3, 3, 18, 36, 4);
  ctx.fill();
  ctx.fillStyle = "#253a4a";
  ctx.beginPath();
  ctx.roundRect(5, 10, 14, 9, 2);
  ctx.fill();
  ctx.fillStyle = "#f0f5ee";
  ctx.fillRect(5, 4, 4, 3);
  ctx.fillRect(15, 4, 4, 3);
  ctx.fillStyle = "#b44d54";
  ctx.fillRect(5, 34, 4, 3);
  ctx.fillRect(15, 34, 4, 3);
  if (turn) {
    ctx.fillStyle = "#ffc45d";
    const x = turn === "LEFT" ? 3 : 17;
    ctx.fillRect(x, 4, 4, 6);
    ctx.fillRect(x, 32, 4, 6);
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function LegendItem({
  label,
  color,
  kind = "line",
  title,
  onClick,
  active = true,
}: {
  label: string;
  color: string;
  kind?: "line" | "car" | "dot" | "ring" | "arrow" | "dash";
  title?: string;
  onClick?: () => void;
  active?: boolean;
}) {
  const content = (
    <>
      <i
        className={"legend-symbol " + kind}
        style={{ "--swatch": color } as CSSProperties}
      />
      {label}
    </>
  );
  return onClick ? (
    <button
      type="button"
      title={title ?? label}
      aria-pressed={active}
      className={
        "legend-item legend-toggle-button " + (!active ? "is-off" : "")
      }
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span className="legend-item" title={title ?? label}>
      {content}
    </span>
  );
}

export default function TrafficMap({
  network,
  snapshot,
  layers,
  running,
  speed,
  onSelect,
  selected,
}: {
  network: Network;
  snapshot: Snapshot;
  layers: Record<string, boolean>;
  running: boolean;
  speed: number;
  onSelect: (s: Selection) => void;
  selected: Selection | null;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<GLMap | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;
  const boundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [legendOpen, setLegendOpen] = useState(true);
  const [hiddenDrivers, setHiddenDrivers] = useState<string[]>([]);
  const [roadHighlight, setRoadHighlight] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<"occupancy" | "speed" | "queue">(
    "occupancy",
  );
  const [follow, setFollow] = useState(false);
  const currentSnapshot = useRef(snapshot);
  currentSnapshot.current = snapshot;
  const animation = useRef<number | null>(null);
  const rendered = useRef(new Map<number, RenderedPose>());
  const previousNetwork = useRef<Network | null>(null);
  const previousTick = useRef(-1);

  const geometry = useMemo(
    () =>
      new Map(
        Object.keys(network.roads).map((id) => [id, geometryFor(network, id)]),
      ),
    [network],
  );
  const roadLines = useMemo(() => {
    const lines = new Map<string, Coordinate[]>();
    for (const road of Object.values(network.roads)) {
      lines.set(
        road.id,
        roadLine(
          network,
          geometry.get(road.id)!,
          firstLaneOffset + ((road.lanes - 1) * laneWidth) / 2,
        ),
      );
    }
    return lines;
  }, [network, geometry]);

  useEffect(() => {
    if (!container.current) return;
    try {
      const m = new maplibregl.Map({
        container: container.current,
        style: {
          version: 8,
          sources: {
            pavement: { type: "geojson", data: empty },
            connectors: { type: "geojson", data: empty },
            roads: { type: "geojson", data: empty },
            markings: { type: "geojson", data: empty },
            lanes: { type: "geojson", data: empty },
            arrows: { type: "geojson", data: empty },
            junctions: { type: "geojson", data: empty },
            stopLines: { type: "geojson", data: empty },
            signals: { type: "geojson", data: empty },
            incidents: { type: "geojson", data: empty },
            vehicles: { type: "geojson", data: empty },
            routeOriginal: { type: "geojson", data: empty },
            routeCurrent: { type: "geojson", data: empty },
            vehicleLinks: { type: "geojson", data: empty },
          },
          layers: [
            {
              id: "background",
              type: "background",
              paint: { "background-color": "#101922" },
            },
            {
              id: "road-edge",
              type: "line",
              source: "roads",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": "#52616a",
                "line-width": [
                  "interpolate",
                  ["exponential", 2],
                  ["zoom"],
                  13,
                  ["+", 2.5, ["*", ["get", "lanes"], 0.4]],
                  17,
                  ["+", 2.5, ["*", ["get", "lanes"], 6.4]],
                  22,
                  ["+", 2.5, ["*", ["get", "lanes"], 204.8]],
                ],
              },
            },
            {
              id: "road-surface",
              type: "line",
              source: "roads",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": "#26333e",
                "line-width": [
                  "interpolate",
                  ["exponential", 2],
                  ["zoom"],
                  13,
                  ["+", 0.5, ["*", ["get", "lanes"], 0.4]],
                  17,
                  ["+", 0.5, ["*", ["get", "lanes"], 6.4]],
                  22,
                  ["+", 0.5, ["*", ["get", "lanes"], 204.8]],
                ],
              },
            },
            {
              id: "pavement",
              type: "fill",
              source: "pavement",
              paint: {
                "fill-color": "#26333e",
                "fill-outline-color": "#52616a",
              },
            },
            {
              id: "roads",
              type: "line",
              source: "roads",
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["get", "selected"], 5, 2.7],
                "line-opacity": ["case", ["get", "focused"], 0.95, 0.2],
              },
            },
            {
              id: "connectors",
              type: "line",
              source: "connectors",
              paint: {
                "line-color": "#8ebbc3",
                "line-width": 1.2,
                "line-dasharray": [3, 3],
                "line-opacity": 0.7,
              },
            },
            {
              id: "route-original",
              type: "line",
              source: "routeOriginal",
              paint: {
                "line-color": "#9bacc7",
                "line-width": 4,
                "line-dasharray": [3, 3],
                "line-opacity": 0.8,
              },
            },
            {
              id: "route-current",
              type: "line",
              source: "routeCurrent",
              paint: {
                "line-color": "#75d6ff",
                "line-width": 4,
                "line-opacity": 0.9,
              },
            },
            {
              id: "vehicle-links",
              type: "line",
              source: "vehicleLinks",
              paint: {
                "line-color": "#77bcff",
                "line-width": 1.5,
                "line-dasharray": [2, 2],
                "line-opacity": 0.85,
              },
            },
            {
              id: "markings",
              type: "line",
              source: "markings",
              minzoom: 15,
              paint: {
                "line-color": "#a1b3bc",
                "line-width": 1.1,
                "line-opacity": 0.68,
                "line-dasharray": [3, 4],
              },
            },
            {
              id: "lane-hit",
              type: "line",
              source: "lanes",
              minzoom: 16.5,
              paint: {
                "line-color": "#e5eced",
                "line-width": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  16.5,
                  3,
                  19,
                  9,
                  22,
                  22,
                ],
                "line-opacity": ["case", ["get", "selected"], 0.5, 0.025],
              },
            },
            {
              id: "junctions",
              type: "circle",
              source: "junctions",
              paint: {
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  3,
                  17,
                  6.5,
                  19,
                  13,
                  22,
                  26,
                ],
                "circle-color": ["get", "color"],
                "circle-stroke-color": [
                  "case",
                  ["get", "selected"],
                  "#f0d69b",
                  "#61727a",
                ],
                "circle-stroke-width": ["case", ["get", "selected"], 2.5, 1.2],
              },
            },
            {
              id: "arrows",
              type: "line",
              source: "arrows",
              minzoom: 14,
              layout: { "line-cap": "round", "line-join": "round" },
              paint: {
                "line-color": "#9cabb0",
                "line-width": 1.4,
                "line-opacity": 0.86,
              },
            },
            {
              id: "stop-lines",
              type: "line",
              source: "stopLines",
              minzoom: 15,
              paint: {
                "line-color": "#d9e5de",
                "line-width": 1.7,
                "line-opacity": 0.85,
              },
            },
            {
              id: "signals",
              type: "circle",
              source: "signals",
              paint: {
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  2,
                  17,
                  3.2,
                  19,
                  5.5,
                ],
                "circle-color": ["get", "color"],
                "circle-stroke-color": "#16242c",
                "circle-stroke-width": 1.3,
              },
            },
            {
              id: "vehicle-halos",
              type: "circle",
              source: "vehicles",
              filter: [
                "any",
                ["get", "stopped"],
                ["get", "selected"],
                ["get", "braking"],
                ["get", "accelerating"],
                ["get", "yielding"],
              ],
              paint: {
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  2.0,
                  17,
                  4.0,
                  19,
                  9.0,
                ],
                "circle-color": "rgba(0,0,0,0)",
                "circle-stroke-color": [
                  "case",
                  ["get", "selected"],
                  "#f8e7a5",
                  ["get", "braking"],
                  "#ef786e",
                  ["get", "yielding"],
                  "#b6a5f0",
                  ["get", "stopped"],
                  "#e7ad57",
                  "#7ac7a2",
                ],
                "circle-stroke-width": 1.0,
              },
            },
            {
              id: "vehicles-low",
              type: "circle",
              source: "vehicles",
              maxzoom: 15,
              paint: {
                "circle-color": ["get", "color"],
                "circle-radius": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  12,
                  1.5,
                  15,
                  3,
                ],
                "circle-stroke-color": "#101922",
                "circle-stroke-width": 0.8,
              },
            },
            {
              id: "vehicles",
              type: "symbol",
              source: "vehicles",
              minzoom: 15,
              layout: {
                "icon-image": ["get", "icon"],
                "icon-rotate": ["get", "bearing"],
                "icon-anchor": "top",
                "icon-rotation-alignment": "map",
                "icon-allow-overlap": true,
                "icon-ignore-placement": true,
                "icon-size": [
                  "interpolate",
                  ["exponential", 2],
                  ["zoom"],
                  13,
                  0.08,
                  17,
                  0.48,
                  19,
                  1.92,
                  22,
                  15.36,
                ],
              },
            },
            {
              id: "incidents",
              type: "circle",
              source: "incidents",
              paint: {
                "circle-radius": 8,
                "circle-color": "#f45c65",
                "circle-stroke-color": "#ffe0dc",
                "circle-stroke-width": 2,
              },
            },
          ],
        },
        center: [0, 0],
        zoom: 14,
        attributionControl: false,
      });
      m.addControl(
        new maplibregl.NavigationControl({ showCompass: true }),
        "bottom-right",
      );
      m.addControl(
        new maplibregl.ScaleControl({ maxWidth: 95 }),
        "bottom-left",
      );
      const observer = new ResizeObserver(() => {
        m.resize();
        if (boundsRef.current)
          m.fitBounds(boundsRef.current, {
            padding: 65,
            duration: 0,
            maxZoom: 19,
          });
      });
      observer.observe(container.current);
      m.on("load", () => {
        for (const [driver, color] of Object.entries(driverColors)) {
          m.addImage("car-" + driver, vehicleImage(color), { pixelRatio: 2 });
          for (const turn of ["LEFT", "RIGHT"] as const)
            m.addImage(
              "car-" + driver + "-" + turn,
              vehicleImage(color, turn),
              { pixelRatio: 2 },
            );
        }
        m.resize();
        setReady(true);
      });
      map.current = m;
      const popup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        offset: 14,
        className: "traffic-popup",
      });
      const interactiveLayers = [
        "incidents",
        "vehicles",
        "vehicles-low",
        "signals",
        "junctions",
        "lane-hit",
        "roads",
        "road-surface",
      ];
      const findEntity = (at: maplibregl.PointLike) =>
        m.queryRenderedFeatures(at, { layers: interactiveLayers })[0];
      m.on("click", (event) => {
        const item = findEntity(event.point);
        if (!item) return;
        const kind =
          item.layer.id === "vehicles" || item.layer.id === "vehicles-low"
            ? "vehicle"
            : ["junctions", "signals"].includes(item.layer.id)
              ? "junction"
              : "road";
        select.current({
          kind,
          id: String(item.properties?.id),
          lane:
            item.layer.id === "lane-hit"
              ? Number(item.properties?.lane)
              : undefined,
        });
      });
      m.on("mousemove", (event) => {
        if (!m.getLayer("vehicles")) return;
        const item = findEntity(event.point);
        m.getCanvas().style.cursor = item ? "pointer" : "";
        if (item?.properties?.tooltip)
          popup
            .setLngLat(event.lngLat)
            .setText(String(item.properties.tooltip))
            .addTo(m);
        else popup.remove();
      });
      m.getCanvas().addEventListener("mouseleave", () => popup.remove());
      return () => {
        observer.disconnect();
        popup.remove();
        if (animation.current !== null) cancelAnimationFrame(animation.current);
        animation.current = null;
        rendered.current.clear();
        m.remove();
        map.current = null;
        setReady(false);
      };
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    const nodes = Object.values(network.junctions);
    if (!nodes.length) return;
    const bounds = new maplibregl.LngLatBounds();
    nodes.forEach((n) => bounds.extend(point(network, n.x, n.y)));
    boundsRef.current = bounds;
    m.resize();
    m.fitBounds(bounds, { padding: 65, duration: 0, maxZoom: 19 });

    const markings: Feature[] = [];
    const arrows: Feature[] = [];
    for (const road of Object.values(network.roads)) {
      const shape = geometry.get(road.id)!;
      for (let lane = 1; lane < road.lanes; lane++) {
        markings.push(
          feature({
            type: "LineString",
            coordinates: roadLine(
              network,
              shape,
              firstLaneOffset + (lane - 0.5) * laneWidth,
            ),
          }),
        );
      }
      for (let lane = 0; lane < road.lanes; lane++) {
        const turn = road.laneTurns?.[lane];
        if (!turn || turn === "ANY" || shape.total < 18) continue;
        const o = firstLaneOffset + lane * laneWidth;
        const f = 1 - Math.min(0.25, 12 / shape.total);
        const delta = Math.min(0.13, 3 / shape.total);
        const bend = turn === "LEFT" ? -1.25 : turn === "RIGHT" ? 1.25 : 0;
        const tip = poseAt(network, shape, f + delta, o + bend).coordinate;
        arrows.push(
          feature({
            type: "LineString",
            coordinates: [
              poseAt(network, shape, f - delta, o).coordinate,
              poseAt(network, shape, f, o).coordinate,
              tip,
              poseAt(network, shape, f + delta / 2, o + bend - 0.7).coordinate,
            ],
          }),
          feature({
            type: "LineString",
            coordinates: [
              tip,
              poseAt(network, shape, f + delta / 2, o + bend + 0.7).coordinate,
            ],
          }),
        );
      }
      if (road.length < 32 || road.laneTurns?.some((t) => t !== "ANY"))
        continue;
      const offset = firstLaneOffset + ((road.lanes - 1) * laneWidth) / 2;
      for (const fraction of road.length > 130 ? [0.3, 0.7] : [0.5]) {
        const delta = Math.min(0.12, 5 / road.length);
        arrows.push(
          feature({
            type: "LineString",
            coordinates: [
              poseAt(network, shape, fraction - delta, offset - 3.3).coordinate,
              poseAt(network, shape, fraction + delta, offset).coordinate,
              poseAt(network, shape, fraction - delta, offset + 3.3).coordinate,
            ],
          }),
        );
      }
    }
    const junctionPoints = new Map<string, Coordinate[]>();
    for (const r of Object.values(network.roads)) {
      const g = geometry.get(r.id)!;
      for (const [node, f] of [
        [r.from, 0],
        [r.to, 1],
      ] as const) {
        if (!network.geometry?.radii[node]) continue;
        const points = junctionPoints.get(node) ?? [
          point(network, network.junctions[node].x, network.junctions[node].y),
        ];
        points.push(
          poseAt(network, g, f, firstLaneOffset - laneWidth / 2).coordinate,
          poseAt(network, g, f, firstLaneOffset + (r.lanes - 0.5) * laneWidth)
            .coordinate,
        );
        junctionPoints.set(node, points);
      }
    }
    setFeatures(
      m,
      "pavement",
      [...junctionPoints.values()]
        .filter((p) => p.length >= 4)
        .map((p) => feature({ type: "Polygon", coordinates: [hull(p)] })),
    );
    setFeatures(m, "markings", markings);
    setFeatures(m, "arrows", arrows);
  }, [ready, network, geometry]);

  useEffect(() => {
    if (!ready || !map.current || !layers.details) return;
    const terminals = Object.values(network.junctions).filter(
      (node) => node.terminal,
    );
    if (terminals.length > 16) return;
    const markers = terminals.map((node) => {
      const label = document.createElement("div");
      label.className = "traffic-terminal-label";
      label.textContent = node.id;
      return new maplibregl.Marker({
        element: label,
        anchor: "bottom",
        offset: [0, -9],
      })
        .setLngLat(point(network, node.x, node.y))
        .addTo(map.current!);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [ready, network, layers.details]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    setFeatures(
      m,
      "lanes",
      Object.values(network.roads).flatMap((r) =>
        Array.from({ length: r.lanes }, (_, lane) =>
          feature(
            {
              type: "LineString",
              coordinates:
                network.geometry?.roads[r.id]?.lanes?.[lane]?.shape.map((p) =>
                  point(network, p.x, p.y),
                ) ??
                roadLine(
                  network,
                  geometry.get(r.id)!,
                  firstLaneOffset + lane * laneWidth,
                ),
            },
            {
              id: r.id,
              lane,
              selected:
                selected?.kind === "road" &&
                selected.id === r.id &&
                selected.lane === lane,
              tooltip:
                r.id +
                " · Lane " +
                (lane + 1) +
                " · " +
                (r.laneTurns?.[lane] ?? "ANY"),
            },
          ),
        ),
      ),
    );
  }, [network, geometry, ready, selected]);
  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    const signalByJunction = new Map(
      snapshot.signals.map((s) => [s.junction, s]),
    );
    const roads = snapshot.roads.map((v) => {
      const road = network.roads[v.id];
      const ratio =
        overlay === "speed"
          ? Math.max(0, 1 - v.speed / road.speed)
          : overlay === "queue"
            ? v.queue /
              Math.max(1, v.capacity ?? (road.lanes * road.length) / 7)
            : v.occupancy;
      const condition = v.closed
        ? "closed"
        : v.occupancy > 0.85 && v.speed < 1
          ? "gridlock"
          : !layers.congestion || !v.vehicles
            ? "empty"
            : ratio >
                (overlay === "speed" ? 0.55 : overlay === "queue" ? 0.3 : 0.42)
              ? "congested"
              : ratio >
                  (overlay === "speed"
                    ? 0.25
                    : overlay === "queue"
                      ? 0.1
                      : 0.22)
                ? "moderate"
                : "free";
      return feature(
        { type: "LineString", coordinates: roadLines.get(v.id)! },
        {
          id: v.id,
          lanes: road.lanes,
          tooltip:
            v.id +
            " · " +
            road.lanes +
            " lane" +
            (road.lanes === 1 ? "" : "s") +
            " · " +
            v.queue +
            " queued · " +
            Math.round(v.speed * 3.6) +
            " km/h",
          color: roadColors[condition],
          focused: roadHighlight === null || roadHighlight === condition,
          selected: selected?.kind === "road" && selected.id === v.id,
        },
      );
    });
    setFeatures(m, "roads", roads);
    setFeatures(
      m,
      "junctions",
      Object.values(network.junctions).map((n) => {
        const signal = signalByJunction.get(n.id);
        return feature(
          { type: "Point", coordinates: point(network, n.x, n.y) },
          {
            id: n.id,
            color:
              n.control === "STOP"
                ? "#bb6867"
                : n.control === "YIELD"
                  ? "#b7996b"
                  : n.terminal
                    ? "#82aaa9"
                    : "#344653",
            tooltip:
              "Intersection " +
              n.id +
              " · " +
              (signal
                ? signal.clearance
                  ? "All-red clearance"
                  : "Green: " + (signal.stage ?? signal.green)
                : n.terminal
                  ? "Entry / exit point"
                  : n.control === "STOP"
                    ? "All-way stop"
                    : n.control === "YIELD"
                      ? "Yield priority"
                      : "Uncontrolled"),
            selected: selected?.kind === "junction" && selected.id === n.id,
          },
        );
      }),
    );

    const stopLines: Feature[] = [];
    const signals: Feature[] = [];
    for (const road of Object.values(network.roads)) {
      const signal = signalByJunction.get(road.to);
      const control = network.junctions[road.to]?.control;
      if (!signal && control !== "STOP" && control !== "YIELD") continue;
      const shape = geometry.get(road.id)!;
      const fraction = 1;
      const nearOffset = firstLaneOffset - laneWidth / 2;
      const farOffset = firstLaneOffset + (road.lanes - 0.5) * laneWidth;
      stopLines.push(
        feature({
          type: "LineString",
          coordinates: [
            poseAt(network, shape, fraction, nearOffset).coordinate,
            poseAt(network, shape, fraction, farOffset).coordinate,
          ],
        }),
      );
      if (!signal) continue;
      for (let lane = 0; lane < road.lanes; lane++) {
        const laneId = road.id + "#" + lane;
        const status =
          signal.yellow && signal.yellowLanes?.includes(laneId)
            ? "yellow"
            : signal.clearance
              ? "red"
              : (
                    signal.greenLanes
                      ? signal.greenLanes.includes(laneId)
                      : signal.green === road.id
                  )
                ? "green"
                : "red";
        signals.push(
          feature(
            {
              type: "Point",
              coordinates: poseAt(
                network,
                shape,
                fraction,
                firstLaneOffset + lane * laneWidth,
              ).coordinate,
            },
            {
              id: road.to,
              tooltip:
                road.id +
                " · Lane " +
                (lane + 1) +
                " · " +
                (road.laneTurns?.[lane] ?? "ANY") +
                " · " +
                (signal.clearance && !signal.yellow
                  ? "All-red clearance"
                  : status.toUpperCase() + " signal"),
              color:
                status === "green"
                  ? "#71d3b3"
                  : status === "yellow"
                    ? "#e7ad57"
                    : "#f45c65",
            },
          ),
        );
      }
    }
    setFeatures(
      m,
      "connectors",
      layers.paths
        ? [
            ...(network.geometry?.connections ?? []),
            ...snapshot.vehicles.flatMap((v) =>
              v.crossing ? [v.crossing] : [],
            ),
          ].map((c) =>
            feature({
              type: "LineString",
              coordinates: c.shape.map((p) => point(network, p.x, p.y)),
            }),
          )
        : [],
    );
    setFeatures(m, "stopLines", stopLines);
    setFeatures(m, "signals", signals);
    setFeatures(
      m,
      "incidents",
      snapshot.incidents.map((v) =>
        feature(
          {
            type: "Point",
            coordinates: poseAt(
              network,
              geometry.get(v.road)!,
              0.5,
              firstLaneOffset,
            ).coordinate,
          },
          {
            id: v.road,
            tooltip: v.road + (v.closed ? " · Road closed" : " · Incident"),
          },
        ),
      ),
    );
    const vehicle =
      selected?.kind === "vehicle"
        ? snapshot.vehicles.find((v) => String(v.id) === selected.id)
        : undefined;
    const routeFeatures = (ids: string[] | undefined) =>
      (ids ?? [])
        .filter((id) => roadLines.has(id))
        .map((id) =>
          feature({ type: "LineString", coordinates: roadLines.get(id)! }),
        );
    setFeatures(m, "routeOriginal", routeFeatures(vehicle?.originalRoute));
    setFeatures(m, "routeCurrent", [
      ...routeFeatures(vehicle?.route),
      ...(vehicle?.crossing
        ? [
            feature({
              type: "LineString",
              coordinates: vehicle.crossing.shape.map((p) =>
                point(network, p.x, p.y),
              ),
            }),
          ]
        : []),
    ]);
    const byId = new Map(snapshot.vehicles.map((v) => [v.id, v]));
    setFeatures(
      m,
      "vehicleLinks",
      layers.coordination
        ? snapshot.vehicles.flatMap((v) => {
            const leader =
              v.platoonLeader == null ? undefined : byId.get(v.platoonLeader);
            if (!leader) return [];
            const first = vehiclePose(network, geometry, v).coordinate;
            const second = vehiclePose(network, geometry, leader).coordinate;
            return [
              feature({ type: "LineString", coordinates: [first, second] }),
            ];
          })
        : [],
    );
    for (const [id, enabled] of [
      ["markings", layers.details],
      ["lane-hit", layers.details],
      ["arrows", layers.details],
      ["stop-lines", layers.details && layers.signals],
      ["vehicles", layers.vehicles],
      ["vehicles-low", layers.vehicles],
      ["vehicle-halos", layers.vehicles],
      ["signals", layers.signals],
      ["incidents", layers.incidents],
    ] as const)
      m.setLayoutProperty(id, "visibility", enabled ? "visible" : "none");
  }, [
    network,
    geometry,
    roadLines,
    snapshot,
    layers,
    ready,
    selected,
    overlay,
    roadHighlight,
  ]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    if (animation.current !== null) cancelAnimationFrame(animation.current);

    const frame = currentSnapshot.current;
    const sameNetwork =
      previousNetwork.current === network && frame.tick >= previousTick.current;
    if (!sameNetwork) rendered.current.clear();
    const elapsedTicks = sameNetwork ? frame.tick - previousTick.current : 0;
    const duration =
      running && elapsedTicks > 0
        ? Math.max(75, Math.min(1100, (elapsedTicks * 0.25 * 1000) / speed))
        : 0;
    previousNetwork.current = network;
    previousTick.current = frame.tick;

    // Each destination is an authoritative engine position. All intermediate points are visual interpolation.
    const movements = frame.vehicles
      .filter((v) => !hiddenDrivers.includes(v.driver))
      .map((v) => {
        const target = { ...vehiclePose(network, geometry, v), roadId: v.road };
        const start = rendered.current.get(v.id) ?? target;
        const crossingPath =
          v.crossing ??
          start.crossingPath ??
          (start.roadId !== v.road && v.recentCrossing?.outgoing === v.road
            ? v.recentCrossing
            : undefined);
        return {
          id: v.id,
          start,
          target,
          crossingPath,
          properties: {
            id: String(v.id),
            icon:
              "car-" +
              (v.driver in driverColors ? v.driver : "HUMAN") +
              ((v.intention === "LEFT" || v.intention === "RIGHT") &&
              (v.crossing || geometry.get(v.road)!.total - v.position < 35)
                ? "-" + v.intention
                : ""),
            color: driverColors[v.driver] ?? driverColors.HUMAN,
            stopped: v.speed < 1,
            braking: v.acceleration < -1,
            accelerating: v.acceleration > 1,
            yielding: v.yielding ?? false,
            selected:
              selected?.kind === "vehicle" && selected.id === String(v.id),
            tooltip:
              "Vehicle " +
              v.id +
              " · " +
              v.driver.toLowerCase() +
              " · " +
              (v.intention?.toLowerCase() ?? "moving") +
              " · " +
              Math.round(v.speed * 3.6) +
              " km/h",
          },
        };
      });
    const begin = performance.now();
    if (follow && selected?.kind === "vehicle") {
      const target = movements.find((v) => String(v.id) === selected.id);
      if (target)
        m.easeTo({
          center: target.target.coordinate,
          duration: Math.min(350, Math.max(100, duration)),
          essential: true,
        });
    }
    let lastPaint = -Infinity;
    const frameInterval = movements.length > 500 ? 1000 / 30 : 1000 / 60;
    function paint(now: number) {
      const progress = duration > 0 ? Math.min(1, (now - begin) / duration) : 1;
      if (now - lastPaint >= frameInterval || progress === 1) {
        const positions = new Map<number, RenderedPose>();
        const features = movements.map(
          ({ id, start, target, crossingPath, properties }) => {
            const onPath = interpolateVehicle(
              network,
              start,
              target,
              crossingPath,
              progress,
            );
            positions.set(id, onPath);
            return feature(
              { type: "Point", coordinates: onPath.coordinate },
              { ...properties, bearing: onPath.bearing },
            );
          },
        );
        rendered.current = positions;
        setFeatures(m, "vehicles", features);
        lastPaint = now;
      }
      animation.current = progress < 1 ? requestAnimationFrame(paint) : null;
    }
    paint(begin);
  }, [
    network,
    geometry,
    snapshot.tick,
    selected,
    ready,
    running,
    speed,
    hiddenDrivers,
    follow,
  ]);

  return (
    <>
      <div className="map-wrap">
        <div ref={container} className="map-canvas" />
        {failed && (
          <div className="map-fallback">
            WebGL unavailable. Use the road table to inspect the network.
          </div>
        )}
        <div className="map-stamp">
          <span className="live-dot" /> SIMULATED NETWORK <span>·</span>{" "}
          {network.originLat === null ? "LOCAL GRID" : "OSM GEOMETRY"}
        </div>
        <div className="map-camera">
          <button
            onClick={() => {
              setFollow(false);
              if (boundsRef.current)
                map.current?.fitBounds(boundsRef.current, {
                  padding: 45,
                  duration: 350,
                  maxZoom: 19,
                });
            }}
          >
            <Crosshair size={13} /> Fit network
          </button>
          {selected?.kind === "vehicle" && (
            <button
              className={follow ? "chosen" : ""}
              onClick={() => setFollow(!follow)}
            >
              <LocateFixed size={13} />
              {follow ? "Following" : "Follow vehicle"}
            </button>
          )}
        </div>{" "}
        {network.originLat !== null && (
          <a
            className="attribution"
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap contributors
          </a>
        )}
      </div>
      <div className="map-key" aria-label="Map legend">
        <div className="map-key-head">
          <button
            className="legend-toggle-button"
            onClick={() => setLegendOpen(!legendOpen)}
            aria-expanded={legendOpen}
          >
            <ChevronDown size={12} /> {legendOpen ? "Hide key" : "Show map key"}
          </button>
          <div className="legend-head-actions">
            <label>
              Road overlay{" "}
              <select
                aria-label="Road overlay"
                className="map-overlay-select"
                value={overlay}
                onChange={(e) => {
                  setOverlay(e.target.value as typeof overlay);
                  setRoadHighlight(null);
                }}
              >
                <option value="occupancy">Occupancy</option>
                <option value="speed">Speed reduction</option>
                <option value="queue">Queue density</option>
              </select>
            </label>
            {(hiddenDrivers.length > 0 || roadHighlight) && (
              <button
                className="text-button"
                onClick={() => {
                  setHiddenDrivers([]);
                  setRoadHighlight(null);
                }}
              >
                Show all
              </button>
            )}
          </div>
        </div>
        {legendOpen && (
          <>
            <div className="legend-group">
              <strong>VEHICLES</strong>
              {(
                [
                  ["CONSERVATIVE", "Conservative"],
                  ["HUMAN", "Average human"],
                  ["AGGRESSIVE", "Aggressive"],
                  ["AUTONOMOUS", "Independent AV"],
                  ["COOPERATIVE", "Cooperative AV"],
                ] as const
              ).map(([id, label]) => (
                <LegendItem
                  key={id}
                  label={label}
                  color={driverColors[id]}
                  kind="car"
                  active={!hiddenDrivers.includes(id)}
                  onClick={() =>
                    setHiddenDrivers((old) =>
                      old.includes(id)
                        ? old.filter((x) => x !== id)
                        : [...old, id],
                    )
                  }
                />
              ))}
              <LegendItem
                label="Stopped"
                color="#e7ad57"
                kind="ring"
                title="Speed below 1 m/s"
              />
              <LegendItem label="Braking" color="#ef786e" kind="ring" />
              <LegendItem label="Accelerating" color="#7ac7a2" kind="ring" />
              <LegendItem label="Yielding" color="#b6a5f0" kind="ring" />
              <LegendItem label="Selected" color="#f8e7a5" kind="ring" />
            </div>
            <div className="legend-group">
              <strong>ROAD FLOW</strong>
              {(
                [
                  ["empty", "Empty"],
                  ["free", "Free"],
                  ["moderate", "Moderate"],
                  ["congested", "Congested"],
                  ["gridlock", "Near gridlock"],
                  ["closed", "Closed"],
                ] as const
              ).map(([key, label]) => (
                <LegendItem
                  key={key}
                  label={label}
                  color={roadColors[key]}
                  active={!roadHighlight || roadHighlight === key}
                  onClick={() =>
                    setRoadHighlight(roadHighlight === key ? null : key)
                  }
                  title={
                    key === "gridlock"
                      ? "Occupancy above 85% and mean speed below 1 m/s"
                      : overlay === "occupancy"
                        ? "Occupancy thresholds: free ≤22%, moderate 22–42%, heavy >42%"
                        : overlay === "speed"
                          ? "Speed reduction: free ≤25%, moderate 25–55%, heavy >55%"
                          : "Queue / capacity: free ≤10%, moderate 10–30%, heavy >30%"
                  }
                />
              ))}
              <LegendItem label="Lane divider" color="#a1b3bc" kind="dash" />
              <LegendItem label="Direction" color="#a1b3bc" kind="arrow" />
            </div>
            <div className="legend-group">
              <strong>CONTROL</strong>
              <LegendItem label="Intersection" color="#61727a" kind="dot" />
              <LegendItem label="Entry/exit" color="#82aaa9" kind="dot" />
              <LegendItem label="Stop" color="#bb6867" kind="dot" />
              <LegendItem label="Yield" color="#b7996b" kind="dot" />
              <LegendItem label="Green" color="#71d3b3" kind="dot" />
              <LegendItem label="Red" color="#f45c65" kind="dot" />
              <LegendItem label="Yellow" color="#e7ad57" kind="dot" />
              <LegendItem label="Incident" color="#f45c65" kind="ring" />
              <LegendItem label="Platoon link" color="#77bcff" kind="dash" />
              <LegendItem label="Current route" color="#75d6ff" />
              <LegendItem label="Original route" color="#9bacc7" kind="dash" />
              <span className="legend-hint">
                Click colors to filter · Hover for details
              </span>
            </div>
          </>
        )}
      </div>
    </>
  );
}
