import { useEffect, useRef, useState } from "react";
import maplibregl, { GeoJSONSource, Map as GLMap } from "maplibre-gl";
import type { FeatureCollection, Feature, Geometry } from "geojson";
import type { Network, Selection, Snapshot } from "./types";
import "maplibre-gl/dist/maplibre-gl.css";

const empty: FeatureCollection = { type: "FeatureCollection", features: [] };
function point(network: Network, x: number, y: number): [number, number] {
  const lat = network.originLat ?? 0,
    lon = network.originLon ?? 0;
  return [
    lon + x / (111320 * Math.cos((lat * Math.PI) / 180)),
    lat - y / 110540,
  ];
}
function roadShape(network: Network, id: string) {
  const r = network.roads[id];
  return r.shape?.length
    ? r.shape
    : [network.junctions[r.from], network.junctions[r.to]];
}
function roadPosition(
  network: Network,
  id: string,
  f: number,
  lane = 0,
): [number, number] {
  const shape = roadShape(network, id),
    lengths = shape
      .slice(1)
      .map((b, i) => Math.hypot(b.x - shape[i].x, b.y - shape[i].y));
  let remaining =
      Math.max(0, Math.min(1, f)) * lengths.reduce((a, b) => a + b, 0),
    index = 0;
  while (index < lengths.length - 1 && remaining > lengths[index])
    remaining -= lengths[index++];
  const a = shape[index],
    b = shape[index + 1],
    d = lengths[index] || 1,
    ratio = remaining / d,
    dx = b.x - a.x,
    dy = b.y - a.y,
    offset = 3.3 + lane * 3.2;
  return point(
    network,
    a.x + dx * ratio - (dy / d) * offset,
    a.y + dy * ratio + (dx / d) * offset,
  );
}
function roadLine(network: Network, id: string): [number, number][] {
  const shape = roadShape(network, id);
  return shape.map((a, i) => {
    const before = shape[Math.max(0, i - 1)],
      after = shape[Math.min(shape.length - 1, i + 1)],
      dx = after.x - before.x,
      dy = after.y - before.y,
      d = Math.hypot(dx, dy) || 1;
    return point(network, a.x - (dy / d) * 3.3, a.y + (dx / d) * 3.3);
  });
}
function feature(
  geometry: Geometry,
  properties: Record<string, unknown>,
): Feature {
  return { type: "Feature", geometry, properties };
}
export default function TrafficMap({
  network,
  snapshot,
  layers,
  onSelect,
  selected,
}: {
  network: Network;
  snapshot: Snapshot;
  layers: Record<string, boolean>;
  onSelect: (s: Selection) => void;
  selected: Selection | null;
}) {
  const container = useRef<HTMLDivElement>(null),
    map = useRef<GLMap | null>(null),
    select = useRef(onSelect);
  select.current = onSelect;
  const boundsRef = useRef<maplibregl.LngLatBounds | null>(null);
  const [ready, setReady] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    try {
      const m = new maplibregl.Map({
        container: container.current,
        style: {
          version: 8,
          sources: {
            roads: { type: "geojson", data: empty },
            vehicles: { type: "geojson", data: empty },
            signals: { type: "geojson", data: empty },
            incidents: { type: "geojson", data: empty },
          },
          layers: [
            {
              id: "background",
              type: "background",
              paint: { "background-color": "#101922" },
            },
            {
              id: "road-outline",
              type: "line",
              source: "roads",
              paint: {
                "line-color": "#263746",
                "line-width": 12,
                "line-opacity": 0.8,
              },
            },
            {
              id: "roads",
              type: "line",
              source: "roads",
              paint: {
                "line-color": ["get", "color"],
                "line-width": ["case", ["get", "selected"], 7, 4],
                "line-opacity": 0.95,
              },
            },
            {
              id: "signals",
              type: "circle",
              source: "signals",
              paint: {
                "circle-radius": ["case", ["get", "selected"], 8, 5],
                "circle-color": ["get", "color"],
                "circle-stroke-color": "#101922",
                "circle-stroke-width": 2,
              },
            },
            {
              id: "vehicles",
              type: "circle",
              source: "vehicles",
              paint: {
                "circle-radius": ["case", ["get", "selected"], 6, 3.4],
                "circle-color": ["get", "color"],
                "circle-stroke-color": "#101922",
                "circle-stroke-width": 1,
              },
            },
            {
              id: "incidents",
              type: "circle",
              source: "incidents",
              paint: {
                "circle-radius": 9,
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
        m.resize();
        setReady(true);
      });
      map.current = m;
      for (const [id, kind] of [
        ["roads", "road"],
        ["vehicles", "vehicle"],
        ["signals", "junction"],
        ["incidents", "road"],
      ] as const) {
        m.on("click", id, (e) => {
          const f = e.features?.[0];
          if (f) select.current({ kind, id: String(f.properties?.id) });
        });
        m.on("mouseenter", id, () => (m.getCanvas().style.cursor = "pointer"));
        m.on("mouseleave", id, () => (m.getCanvas().style.cursor = ""));
      }
      return () => {
        observer.disconnect();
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
    const nodes = Object.values(network.junctions);
    if (!nodes.length) return;
    const bounds = new maplibregl.LngLatBounds();
    nodes.forEach((n) => bounds.extend(point(network, n.x, n.y)));
    boundsRef.current = bounds;
    map.current.resize();
    map.current.fitBounds(bounds, { padding: 65, duration: 0, maxZoom: 19 });
  }, [ready, network]);
  useEffect(() => {
    if (!ready || !map.current) return;
    const m = map.current;
    const set = (id: string, features: Feature[]) =>
      (m.getSource(id) as GeoJSONSource)?.setData({
        type: "FeatureCollection",
        features,
      });
    const roads = snapshot.roads.map((v) =>
      feature(
        { type: "LineString", coordinates: roadLine(network, v.id) },
        {
          id: v.id,
          color: v.closed
            ? "#f15e67"
            : !layers.congestion
              ? "#526b7a"
              : v.occupancy > 0.42
                ? "#f27765"
                : v.occupancy > 0.22
                  ? "#e7ad57"
                  : v.vehicles
                    ? "#4aaf9f"
                    : "#3d5867",
          selected: selected?.kind === "road" && selected.id === v.id,
        },
      ),
    );
    set("roads", roads);
    set(
      "vehicles",
      snapshot.vehicles.map((v) =>
        feature(
          {
            type: "Point",
            coordinates: roadPosition(
              network,
              v.road,
              v.position / network.roads[v.road].length,
              v.lane,
            ),
          },
          {
            id: String(v.id),
            color:
              v.driver === "COOPERATIVE"
                ? "#77bcff"
                : v.driver === "AUTONOMOUS"
                  ? "#c1a7ff"
                  : v.speed < 1
                    ? "#f6ad61"
                    : "#bce8d9",
            selected:
              selected?.kind === "vehicle" && selected.id === String(v.id),
          },
        ),
      ),
    );
    set(
      "signals",
      Object.values(network.junctions).map((n) => {
        const s = snapshot.signals.find((v) => v.junction === n.id);
        return feature(
          { type: "Point", coordinates: point(network, n.x, n.y) },
          {
            id: n.id,
            color: s?.clearance ? "#e6b057" : s ? "#71d3b3" : "#8498a6",
            selected: selected?.kind === "junction" && selected.id === n.id,
          },
        );
      }),
    );
    set(
      "incidents",
      snapshot.incidents.map((v) =>
        feature(
          { type: "Point", coordinates: roadPosition(network, v.road, 0.5) },
          { id: v.road },
        ),
      ),
    );
    for (const layer of ["vehicles", "signals", "incidents"])
      m.setLayoutProperty(
        layer,
        "visibility",
        layers[layer] ? "visible" : "none",
      );
  }, [network, snapshot, layers, ready, selected]);
  return (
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
      <div className="map-legend">
        <span>
          <i style={{ background: "#4aaf9f" }} />
          Free flow
        </span>
        <span>
          <i style={{ background: "#e7ad57" }} />
          Moderate
        </span>
        <span>
          <i style={{ background: "#f27765" }} />
          Congested
        </span>
        <span>
          <i style={{ background: "#77bcff" }} />
          Cooperative
        </span>
      </div>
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
  );
}
