import { useState } from "react";
import {
  ArrowRight,
  Check,
  FlaskConical,
  Map as MapIcon,
  Upload,
} from "lucide-react";
import type { CatalogEntry, Network } from "./types";

export function NetworkPreview({ network }: { network: Network | null }) {
  if (!network)
    return (
      <svg viewBox="0 0 200 116" role="img" aria-label="Ring road">
        <circle
          cx="100"
          cy="58"
          r="40"
          fill="none"
          stroke="#465c67"
          strokeWidth="13"
        />
        <circle
          cx="100"
          cy="58"
          r="40"
          fill="none"
          stroke="#829f9e"
          strokeWidth="1.3"
          strokeDasharray="4 5"
        />
        {Array.from({ length: 8 }, (_, i) => (
          <circle
            key={i}
            cx={100 + 40 * Math.cos((i * Math.PI) / 4)}
            cy={58 + 40 * Math.sin((i * Math.PI) / 4)}
            r="3.5"
            fill="#92dcca"
          />
        ))}
      </svg>
    );
  const nodes = Object.values(network.junctions);
  const coords = nodes.concat(
    Object.values(network.roads).flatMap((r) =>
      (r.shape ?? []).map((p) => ({ ...p, id: "" })),
    ),
  );
  const minX = Math.min(...coords.map((n) => n.x)),
    maxX = Math.max(...coords.map((n) => n.x)),
    minY = Math.min(...coords.map((n) => n.y)),
    maxY = Math.max(...coords.map((n) => n.y));
  const unit = Math.min(
    164 / Math.max(30, maxX - minX),
    88 / Math.max(30, maxY - minY),
  );
  const xy = (p: { x: number; y: number }) => [
    100 + (p.x - (minX + maxX) / 2) * unit,
    58 + (p.y - (minY + maxY) / 2) * unit,
  ];
  return (
    <svg viewBox="0 0 200 116" role="img" aria-label="Road layout preview">
      <rect x="0" y="0" width="200" height="116" rx="3" fill="#101b24" />
      {Object.values(network.roads).map((r) => {
        const points = r.shape?.length
          ? r.shape
          : [network.junctions[r.from], network.junctions[r.to]];
        return (
          <polyline
            key={r.id}
            points={points.map((p) => xy(p).join(",")).join(" ")}
            stroke={r.priority && r.priority > 1 ? "#638b91" : "#48616d"}
            strokeWidth={Math.min(6, 1.8 + r.lanes * 0.8)}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      })}
      {nodes.map((n) => {
        const [x, y] = xy(n);
        return (
          <circle
            key={n.id}
            cx={x}
            cy={y}
            r={n.terminal ? 2.4 : 3.1}
            fill={
              n.control === "SIGNAL"
                ? "#80d7b9"
                : n.control === "STOP"
                  ? "#ef8883"
                  : n.terminal
                    ? "#8eaab9"
                    : "#a6c2c3"
            }
            stroke="#101b24"
            strokeWidth=".6"
          />
        );
      })}
    </svg>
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
  onLoad: (entry: CatalogEntry) => void;
  onImport: () => void;
  onSaved: () => void;
  busy: boolean;
  active: string;
}) {
  const [category, setCategory] = useState("All");
  const [chosen, setChosen] = useState("four-way");
  const categories = ["All", ...new Set(catalog.map((s) => s.category))];
  const selected = catalog.find((s) => s.id === chosen);
  return (
    <div className="library-layout">
      <div className="library-main">
        <div className="library-intro">
          <strong>Choose a road layout</strong>
          <p>
            Traffic demand, autonomous adoption and optimization settings are
            configured independently. Loading a new layout restarts the
            simulation.
          </p>
        </div>
        <div
          className="segmented"
          role="group"
          aria-label="Scenario categories"
        >
          {categories.map((item) => (
            <button
              key={item}
              className={category === item ? "chosen" : ""}
              onClick={() => setCategory(item)}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="scenario-cards">
          {catalog
            .filter((s) => category === "All" || s.category === category)
            .map((entry) => (
              <button
                className={
                  "scenario-card " + (chosen === entry.id ? "chosen" : "")
                }
                key={entry.id}
                onClick={() => setChosen(entry.id)}
                aria-pressed={chosen === entry.id}
              >
                <NetworkPreview network={entry.network} />
                <div className="scenario-card-body">
                  <span className="scenario-meta">
                    {entry.complexity}
                    {entry.id === "four-way" && " · Recommended"}
                  </span>
                  <strong>{entry.name}</strong>
                  <small>{entry.phenomenon}</small>
                </div>
                {active === entry.name && (
                  <Check className="scenario-check" size={16} />
                )}
              </button>
            ))}
        </div>
        {!catalog.length && (
          <div className="empty compact">Loading scenario catalog…</div>
        )}
        <div className="library-imports">
          <button className="ghost" onClick={onImport}>
            <Upload size={16} /> Import OpenStreetMap
          </button>
          <button className="ghost" onClick={onSaved}>
            <MapIcon size={16} /> Load saved scenario
          </button>
        </div>
      </div>
      <aside className="panel scenario-preview">
        <div className="panel-heading">
          <h2>Scenario preview</h2>
          <FlaskConical size={16} />
        </div>
        {selected ? (
          <div className="form-panel">
            <NetworkPreview network={selected.network} />
            <span className="tiny-tag">
              {selected.complexity.toUpperCase()}
            </span>
            <h3>{selected.name}</h3>
            <p className="panel-note">{selected.description}</p>
            {!!selected.network?.demandMovements?.length && (
              <div className="result-info">
                <b>Historical measured traffic</b>
                <div className="table-scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Origin → destination</th>
                        <th>veh/h</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selected.network?.demandMovements?.map((m) => (
                        <tr key={m.from + m.to}>
                          <td>
                            {m.from} → {m.to}
                          </td>
                          <td>{m.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p>
                  Directional left, through and right movements are weighted by
                  the published peak-hour counts. Observed lane-group counts
                  determine permitted turns. Pocket lengths, precise connector
                  geometry, current signal timing and pedestrian behavior remain
                  modeled or unavailable.
                </p>
                <a
                  href={`https://santaclarita.gov/wp-content/uploads/sites/42/migration/Appendix%20E_TIS_11-20.pdf#page=${selected.id.includes("magic") ? 70 : 67}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  City traffic study ·{" "}
                  {selected.id.includes("magic") ? "pp. 70–71" : "pp. 67–68"}
                </a>
              </div>
            )}
            {selected.category === "Santa Clarita" &&
              selected.network?.originLat != null && (
                <p className="panel-note">
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${selected.network.originLat}&mlon=${selected.network.originLon}#map=17/${selected.network.originLat}/${selected.network.originLon}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View mapped intersection · OpenStreetMap
                  </a>
                </p>
              )}
            <dl className="details">
              <dt>Phenomenon</dt>
              <dd>{selected.phenomenon}</dd>
              {selected.network && (
                <>
                  <dt>Junctions</dt>
                  <dd>{Object.keys(selected.network.junctions).length}</dd>
                  <dt>Directed roads</dt>
                  <dd>{Object.keys(selected.network.roads).length}</dd>
                </>
              )}
            </dl>
            <p className="panel-note">
              {selected.network
                ? "Choose demand, adoption, signal and routing settings in the Operations and Optimization workspaces after loading."
                : "The ring lab supports configurable reaction time, adoption and braking disturbances."}
            </p>
            <button
              className="primary full"
              disabled={busy}
              onClick={() => onLoad(selected)}
            >
              {selected.network ? "Load scenario" : "Open ring laboratory"}
              <ArrowRight size={15} />
            </button>
            <p className="panel-note">
              Loading replaces the current live traffic. Save it from the
              sidebar first if you need its initial configuration.
            </p>
          </div>
        ) : (
          <div className="empty">Select a scenario to inspect its design.</div>
        )}
      </aside>
    </div>
  );
}
