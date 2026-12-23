import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, LocateFixed, ChevronDown } from "lucide-react";
import type { CSSProperties } from "react";
import maplibregl, { GeoJSONSource, Map as GLMap } from "maplibre-gl";
import type { FeatureCollection, Feature, Geometry } from "geojson";
import type { Network, Selection, Snapshot } from "./types";
import "maplibre-gl/dist/maplibre-gl.css";

type Coordinate = [number, number];
type ShapePoint = { x: number; y: number };
type RoadGeometry = { shape: ShapePoint[]; lengths: number[]; total: number };
type RenderedPose = { coordinate: Coordinate; bearing: number };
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
  const shape = road.shape?.length
    ? road.shape
    : [network.junctions[road.from], network.junctions[road.to]];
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

function vehicleImage(color: string): ImageData {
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
                  ["linear"],
                  ["zoom"],
                  13,
                  ["+", 3, ["*", ["get", "lanes"], 2]],
                  17,
                  ["+", 4, ["*", ["get", "lanes"], 5]],
                  19,
                  ["+", 4, ["*", ["get", "lanes"], 12]],
                  22,
                  ["+", 6, ["*", ["get", "lanes"], 30]],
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
                  ["linear"],
                  ["zoom"],
                  13,
                  ["+", 1, ["*", ["get", "lanes"], 2]],
                  17,
                  ["+", 2, ["*", ["get", "lanes"], 5]],
                  19,
                  ["+", 2, ["*", ["get", "lanes"], 12]],
                  22,
                  ["+", 3, ["*", ["get", "lanes"], 30]],
                ],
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
                  4,
                  17,
                  6,
                  19,
                  9,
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
                "circle-stroke-width": 1.5,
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
                "icon-rotation-alignment": "map",
                "icon-allow-overlap": true,
                "icon-ignore-placement": true,
                "icon-size": [
                  "interpolate",
                  ["linear"],
                  ["zoom"],
                  13,
                  0.32,
                  17,
                  0.54,
                  19,
                  0.85,
                  22,
                  1.3,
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
        for (const [driver, color] of Object.entries(driverColors))
          m.addImage("car-" + driver, vehicleImage(color), { pixelRatio: 2 });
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
      if (road.length < 32) continue;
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
              coordinates: roadLine(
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
              tooltip: r.id + " · Lane " + (lane + 1),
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
                  : "Green: " + signal.green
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
      if (!signal) continue;
      const shape = geometry.get(road.id)!;
      const fraction = Math.max(0.25, 1 - 8 / road.length);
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
      const status = signal.clearance
        ? "clearance"
        : signal.green === road.id
          ? "green"
          : "red";
      signals.push(
        feature(
          {
            type: "Point",
            coordinates: poseAt(network, shape, fraction, farOffset + 2.1)
              .coordinate,
          },
          {
            id: road.to,
            tooltip:
              road.id +
              " · " +
              (status === "clearance"
                ? "All-red clearance"
                : status.toUpperCase() + " signal"),
            color:
              status === "green"
                ? "#71d3b3"
                : status === "clearance"
                  ? "#e7ad57"
                  : "#f45c65",
          },
        ),
      );
    }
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
    setFeatures(m, "routeCurrent", routeFeatures(vehicle?.route));
    const byId = new Map(snapshot.vehicles.map((v) => [v.id, v]));
    setFeatures(
      m,
      "vehicleLinks",
      layers.coordination
        ? snapshot.vehicles.flatMap((v) => {
            const leader =
              v.platoonLeader == null ? undefined : byId.get(v.platoonLeader);
            if (!leader) return [];
            const first = poseAt(
              network,
              geometry.get(v.road)!,
              v.position / network.roads[v.road].length,
              firstLaneOffset + v.lane * laneWidth,
            ).coordinate;
            const second = poseAt(
              network,
              geometry.get(leader.road)!,
              leader.position / network.roads[leader.road].length,
              firstLaneOffset + leader.lane * laneWidth,
            ).coordinate;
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
        const target = poseAt(
          network,
          geometry.get(v.road)!,
          v.position / network.roads[v.road].length,
          firstLaneOffset + v.lane * laneWidth,
        );
        const start = rendered.current.get(v.id) ?? target;
        const turn = ((target.bearing - start.bearing + 540) % 360) - 180;
        return {
          id: v.id,
          start,
          target,
          turn,
          properties: {
            id: String(v.id),
            icon: "car-" + (v.driver in driverColors ? v.driver : "HUMAN"),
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
          ({ id, start, target, turn, properties }) => {
            const coordinate: Coordinate = [
              start.coordinate[0] +
                (target.coordinate[0] - start.coordinate[0]) * progress,
              start.coordinate[1] +
                (target.coordinate[1] - start.coordinate[1]) * progress,
            ];
            const bearing = start.bearing + turn * progress;
            positions.set(id, { coordinate, bearing });
            return feature(
              { type: "Point", coordinates: coordinate },
              { ...properties, bearing },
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
              <LegendItem label="Clearance" color="#e7ad57" kind="dot" />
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
