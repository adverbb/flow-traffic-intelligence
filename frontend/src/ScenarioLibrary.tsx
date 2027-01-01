import { memo, useState, useRef } from "react";
import {
  ArrowRight,
  GitCompare,
  Check,
  Map as MapIcon,
  Search,
  Upload,
  X,
} from "lucide-react";
import type { CatalogEntry, Network } from "./types";
import "./library.css";
import { trafficStudy } from "./trafficStudy";

const locationName = (entry: CatalogEntry) =>
  entry.name.replace(/ · (AM|PM)$/, "");
function groupLocations(entries: CatalogEntry[]) {
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const key = locationName(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return [...groups.values()];
}

const isCorridor = (e: CatalogEntry) => e.id.startsWith("lyons-corridor-");
const totals = (entry: CatalogEntry) =>
  entry.network?.demandMovements?.reduce((sum, m) => sum + m.count, 0) ?? 0;
const count = (n: number) => n.toLocaleString("en-US");

export const NetworkPreview = memo(function NetworkPreview({
  network,
  detailed = false,
}: {
  network: Network | null;
  detailed?: boolean;
}) {
  if (!network)
    return (
      <svg
        className="road-plan"
        viewBox="0 0 200 116"
        role="img"
        aria-label="Ring road"
      >
        <circle
          cx="100"
          cy="58"
          r="40"
          fill="none"
          stroke="#476181"
          strokeWidth="12"
        />
        <circle
          cx="100"
          cy="58"
          r="40"
          fill="none"
          stroke="#132535"
          strokeWidth="10"
        />
        <circle
          cx="100"
          cy="58"
          r="40"
          fill="none"
          stroke="#a3b5cb"
          strokeWidth=".8"
          strokeDasharray="3 4"
        />
        {[0, 12, 24, 36, 48, 62, 85, 120, 175, 245, 310].map((angle) => (
          <rect
            key={angle}
            transform={`rotate(${angle} 100 58)`}
            x="97"
            y="16.5"
            width="6"
            height="3"
            rx="1"
            fill="#62e5bf"
          />
        ))}
      </svg>
    );
  const nodes = Object.values(network.junctions),
    roads = Object.values(network.roads);
  const points = [...nodes, ...roads.flatMap((r) => r.shape ?? [])];
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const w = Math.max(...xs) - minX,
    h = Math.max(...ys) - minY;
  const hasDirections =
    detailed && network.originLat != null && nodes.length === 5;
  const scale = Math.min(
    164 / Math.max(30, w),
    (hasDirections ? 76 : 90) / Math.max(30, h),
  );
  const xy = (p: { x: number; y: number }) => [
    100 + (p.x - minX - w / 2) * scale,
    58 + (p.y - minY - h / 2) * scale,
  ];
  const dense = nodes.length > 20;
  const paths = roads
    .map((r) => ({
      id: r.id,
      width: dense ? 3 : Math.min(12, 4 + r.lanes * 1.5),
      points: (r.shape?.length
        ? r.shape
        : [network.junctions[r.from], network.junctions[r.to]]
      )
        .map((p) => xy(p).join(","))
        .join(" "),
    }))
    .sort((a, b) => b.width - a.width);
  return (
    <svg
      className="road-plan"
      viewBox="0 0 200 116"
      role="img"
      aria-label="Road layout preview"
    >
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {["#527398", "#203853", "#94b0ca"].map((stroke, i) => (
          <g
            key={stroke}
            stroke={stroke}
            strokeDasharray={i === 2 ? "2 3" : undefined}
          >
            {paths.map((p) => (
              <polyline
                key={p.id}
                points={p.points}
                strokeWidth={i === 2 ? 0.6 : p.width - 1.6 * i}
              />
            ))}
          </g>
        ))}
      </g>
      {nodes.map((n) => {
        const [x, y] = xy(n);
        const label = n.id.split(" ").pop();
        return (
          <g
            key={n.id}
            transform={`translate(${x} ${y})`}
            stroke="#081322"
            strokeWidth="1"
          >
            {n.terminal ? (
              <circle r="3.1" fill="#a3c9ff" />
            ) : n.control === "SIGNAL" ? (
              <g>
                <circle r="7.4" fill="#62e5bf" opacity=".2" stroke="none" />
                <circle r="4.4" fill="#62e5bf" />
                <circle r="1.7" fill="#135449" stroke="none" />
              </g>
            ) : n.control === "STOP" ? (
              <polygon
                points="-2,-5 2,-5 5,-2 5,2 2,5 -2,5 -5,2 -5,-2"
                fill="#ff827d"
              />
            ) : n.control === "YIELD" ? (
              <path d="M-5 -4H5L0 5Z" fill="#ffcc79" />
            ) : (
              <circle r={dense ? 2.1 : 3.3} fill="#e2eafa" />
            )}
            {hasDirections &&
              n.terminal &&
              label &&
              ["North", "South", "East", "West"].includes(label) && (
                <text
                  textAnchor="middle"
                  stroke="none"
                  fill="#cde1ff"
                  fontSize="8"
                  fontWeight="600"
                  x={label === "West" ? -11 : label === "East" ? 11 : 0}
                  y={label === "North" ? -8 : label === "South" ? 14 : 3}
                >
                  {label[0]}
                </text>
              )}
          </g>
        );
      })}
    </svg>
  );
});

function TrafficCounts({ entry }: { entry: CatalogEntry }) {
  const movements = entry.network?.demandMovements;
  if (!movements?.length) return null;
  const inbound = new Map<string, number>();
  for (const m of movements)
    inbound.set(m.from, (inbound.get(m.from) ?? 0) + m.count);
  const total = totals(entry);
  const study = trafficStudy(entry.id);
  return (
    <section className="atlas-counts">
      <b>
        {isCorridor(entry)
          ? "Modeled trips across three signals"
          : "Historical measured traffic"}
      </b>
      <p>Arrivals by approach · {count(total)} veh/h</p>
      {[...inbound]
        .sort((a, b) => b[1] - a[1])
        .map(([from, n]) => (
          <div key={from}>
            <span>{from}</span>
            <strong>{count(n)}</strong>
            <i>
              <span style={{ width: total ? (n / total) * 100 + "%" : "0%" }} />
            </i>
          </div>
        ))}
      <details>
        <summary>
          {isCorridor(entry) ? "View modeled trips" : "View turning counts"}
        </summary>
        <table>
          <thead>
            <tr>
              <th>Origin → destination</th>
              <th>veh/h</th>
            </tr>
          </thead>
          <tbody>
            {movements.map((m) => (
              <tr key={m.from + m.to}>
                <td>
                  {m.from} → {m.to}
                </td>
                <td>{count(m.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          {isCorridor(entry)
            ? "Only trips entering from outside the corridor are counted. Downstream turn shares determine destinations."
            : "Counts weight each turn. Observed lane groups determine permitted movements."}{" "}
          Pocket lengths, connector geometry, current signal timing and
          pedestrian behavior are modeled or unavailable.
        </p>
      </details>
      {study && (
        <a href={study.url} target="_blank" rel="noreferrer">
          City traffic study · p. {study.page}
        </a>
      )}
    </section>
  );
}

export default function ScenarioLibrary({
  catalog,
  onLoad,
  onImport,
  onSaved,
  busy,
  active,
}: {
  catalog: CatalogEntry[];
  onLoad: (entry: CatalogEntry, compare: boolean, drivers?: boolean) => void;
  onImport: () => void;
  onSaved: () => void;
  busy: boolean;
  active: string;
}) {
  const [category, setCategory] = useState("All");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(
    () => catalog.find((e) => e.name === active)?.id ?? "four-way",
  );
  const lastCard = useRef<HTMLButtonElement>(null);
  const preview = useRef<HTMLElement>(null);
  const categories = ["All", ...new Set(catalog.map((s) => s.category))];
  const locations = groupLocations(catalog);
  const peak = Math.max(1, ...catalog.map(totals));
  const matches = new Set(
    catalog.filter(
      (s) =>
        (category === "All" || category === s.category) &&
        query
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((token) =>
            [s.name, s.phenomenon, s.category, s.complexity, s.description]
              .join(" ")
              .toLowerCase()
              .includes(token),
          ),
    ),
  );
  // Keep both peaks accessible when only one matches a search such as "Lyons PM".
  const visible = locations.filter((group) =>
    group.some((e) => matches.has(e)),
  );

  const periods =
    visible.find((group) => group.some((e) => e.id === chosen)) ??
    visible[0] ??
    [];
  const selected =
    periods.find((e) => e.id === chosen) ??
    periods.find((e) => matches.has(e)) ??
    periods[0];
  const canCompare = Object.values(selected?.network?.junctions ?? {}).some(
    (n) => n.control === "SIGNAL",
  );
  const network = selected?.network;
  return (
    <div className="atlas">
      <div className="atlas-actions">
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Search scenarios"
            placeholder="Search layouts, roads or traffic patterns"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setChosen("");
            }}
          />
        </label>
        <button className="ghost" onClick={onImport}>
          <Upload size={15} />
          Import OpenStreetMap
        </button>
        <button className="ghost" onClick={onSaved}>
          <MapIcon size={15} />
          Load saved scenario
        </button>
      </div>
      <div className="atlas-tabs" role="group" aria-label="Scenario categories">
        {categories.map((c) => (
          <button
            key={c}
            aria-label={c}
            aria-pressed={category === c}
            onClick={() => setCategory(c)}
          >
            {c}
            <span>
              {c === "All"
                ? locations.length
                : locations.filter(([s]) => s.category === c).length}
            </span>
          </button>
        ))}
      </div>
      {!catalog.length ? (
        <div className="empty">Loading scenario catalog…</div>
      ) : !selected ? (
        <div className="empty">
          No matching layouts.
          <button
            className="text-button"
            onClick={() => {
              setQuery("");
              setCategory("All");
            }}
          >
            <X size={14} />
            Clear filters
          </button>
        </div>
      ) : (
        <div className="atlas-layout">
          <div className="atlas-cards">
            {visible.map((group) => {
              const entry = group[0];
              const measured = totals(entry) > 0;
              return (
                <button
                  className="atlas-card"
                  key={entry.id}
                  onClick={(event) => {
                    lastCard.current = event.currentTarget;
                    setChosen(
                      group.find((e) => e.id === chosen)?.id ??
                        group.find((e) => matches.has(e))?.id ??
                        entry.id,
                    );
                    if (preview.current) {
                      preview.current.scrollTop = 0;
                      if (
                        getComputedStyle(preview.current).position !== "sticky"
                      ) {
                        preview.current.focus({ preventScroll: true });
                        preview.current.scrollIntoView({ block: "start" });
                      }
                    }
                  }}
                  aria-pressed={periods === group}
                >
                  <span className="atlas-image">
                    <NetworkPreview network={entry.network} />
                    {periods === group && (
                      <Check size={19} className="atlas-check" />
                    )}
                    {group.some((e) => e.name === active) && (
                      <span>Loaded</span>
                    )}
                  </span>
                  {measured ? (
                    <span className="atlas-caption">
                      <strong>{locationName(entry)}</strong>
                      <small>
                        {isCorridor(entry)
                          ? "3 signals · modeled veh/h"
                          : "2017 peak · vehicles/h"}
                      </small>
                      {group.map((e) => (
                        <span className="peak-row" key={e.id}>
                          {e.name.slice(-2)}
                          <i>
                            <span
                              style={{ width: (totals(e) / peak) * 100 + "%" }}
                            />
                          </i>
                          <b>{count(totals(e))}</b>
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="atlas-caption">
                      <span>
                        {entry.complexity}
                        {entry.id === "four-way" ? <b>Start here</b> : null}
                      </span>
                      <strong>{entry.name}</strong>
                      <small>{entry.phenomenon}</small>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <aside
            className="atlas-preview"
            ref={preview}
            tabIndex={-1}
            aria-label="Scenario preview"
          >
            <div className="atlas-preview-head">
              <h2>Scenario preview</h2>
              <span>{selected.category}</span>
              <button
                className="text-button atlas-back"
                onClick={() => {
                  const card = lastCard.current?.isConnected
                    ? lastCard.current
                    : document.querySelector<HTMLButtonElement>(
                        ".atlas-card[aria-pressed=true]",
                      );
                  card?.focus({ preventScroll: true });
                  card?.scrollIntoView({ block: "center" });
                }}
              >
                Back to layouts
              </button>
            </div>
            <div className="atlas-image">
              <NetworkPreview network={network} detailed />
            </div>
            {network && !totals(selected) && (
              <div className="atlas-key">
                <span>Entry / exit</span>
                <span>Signal</span>
                <span>Stop</span>
                <span>Yield</span>
              </div>
            )}
            <div className="atlas-body">
              <h3>{locationName(selected)}</h3>
              {totals(selected) > 0 && (
                <small>
                  {isCorridor(selected)
                    ? "3 linked signals · Modeled trips"
                    : "Historical traffic · Modeled signals"}
                </small>
              )}
              {totals(selected) > 0 && (
                <div
                  className="peak-toggle"
                  role="group"
                  aria-label="Peak hour"
                >
                  {periods.map((e) => (
                    <button
                      key={e.id}
                      aria-pressed={e.id === selected.id}
                      onClick={() => setChosen(e.id)}
                    >
                      {e.id.endsWith("-am") ? "Morning" : "Evening"}
                      <small>{count(totals(e))} veh/h</small>
                    </button>
                  ))}
                </div>
              )}
              {network && !totals(selected) && (
                <div className="atlas-totals">
                  <span>
                    <b>{Object.keys(network.junctions).length}</b> nodes
                  </span>
                  <span>
                    <b>{Object.keys(network.roads).length}</b> directed roads
                  </span>
                </div>
              )}
              <button
                className="primary full"
                disabled={busy}
                onClick={() => onLoad(selected, false)}
              >
                {network ? "Load scenario" : "Open ring laboratory"}
                <ArrowRight size={16} />
              </button>
              {canCompare && (
                <button
                  disabled={busy}
                  className="ghost full"
                  onClick={() => onLoad(selected, true)}
                >
                  <GitCompare size={16} />
                  Compare signals
                </button>
              )}
              {canCompare && (
                <button
                  disabled={busy}
                  className="ghost full"
                  onClick={() => onLoad(selected, true, true)}
                >
                  Compare self-driving cars
                </button>
              )}
              {network && (
                <small>
                  Loading resets live traffic. Save first to keep your setup.
                </small>
              )}
              <p>{selected.description}</p>
              <TrafficCounts entry={selected} key={selected.id} />
              {selected.category === "Santa Clarita" &&
                network?.originLat != null && (
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${network.originLat}&mlon=${network.originLon}#map=${isCorridor(selected) ? 14 : 17}/${network.originLat}/${network.originLon}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on OpenStreetMap
                  </a>
                )}
              {!totals(selected) && (
                <p>
                  {network
                    ? "After loading, adjust demand and autonomous adoption in Operations. Choose signal and routing algorithms in Optimization."
                    : "Adjust reaction time, adoption and braking disturbances in the ring lab."}
                </p>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
