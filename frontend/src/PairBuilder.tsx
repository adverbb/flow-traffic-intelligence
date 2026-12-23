import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { effectivePolicy, legacyPolicy, strategies } from "./types";
import type { CatalogEntry, Config, Strategy, Network } from "./types";
import { NetworkPreview } from "./ScenarioLibrary";

export interface Variant {
  networkId: string;
  config: Config;
}
export default function PairBuilder({
  catalog,
  currentNetwork,
  base,
  onRun,
  busy,
}: {
  catalog: CatalogEntry[];
  currentNetwork: Network | null;
  base: Config;
  onRun: (a: Variant, b: Variant, duration: number, trials: number) => void;
  busy: boolean;
}) {
  const [a, setA] = useState<Variant>({
    networkId: "current",
    config: {
      ...base,
      strategy: "FIXED",
      autonomy: 0,
      optimization: legacyPolicy("FIXED"),
    },
  });
  const [b, setB] = useState<Variant>({
    networkId: "current",
    config: { ...base },
  });
  const [duration, setDuration] = useState(300),
    [trials, setTrials] = useState(2);
  function controls(
    variant: Variant,
    set: (v: Variant) => void,
    label: string,
  ) {
    return (
      <div className="variant-card">
        <h3>{label}</h3>
        <div className="variant-preview">
          <NetworkPreview
            network={
              variant.networkId === "current"
                ? currentNetwork
                : (catalog.find((x) => x.id === variant.networkId)?.network ??
                  null)
            }
          />
        </div>
        <label className="field">
          <span>Road network</span>
          <select
            aria-label={label + " network"}
            value={variant.networkId}
            onChange={(e) => set({ ...variant, networkId: e.target.value })}
          >
            <option value="current">Current network</option>
            {catalog
              .filter((x) => x.network)
              .map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
          </select>
        </label>
        <small className="control-note">
          {effectivePolicy(variant.config)
            .signalMode.replaceAll("_", " ")
            .toLowerCase()}{" "}
          ·{" "}
          {effectivePolicy(variant.config)
            .routingMode.replaceAll("_", " ")
            .toLowerCase()}{" "}
          · cooperation{" "}
          {effectivePolicy(variant.config).cooperative ? "on" : "off"}
        </small>
        <label className="field">
          <span>Controller preset</span>
          <select
            aria-label={label + " strategy"}
            value={variant.config.strategy}
            onChange={(e) => {
              const strategy = e.target.value as Strategy;
              set({
                ...variant,
                config: {
                  ...variant.config,
                  strategy,
                  optimization: legacyPolicy(strategy),
                },
              });
            }}
          >
            {Object.entries(strategies).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <div className="form-row">
          <label className="field">
            <span>Demand (veh/s)</span>
            <input
              aria-label={label + " demand"}
              type="number"
              min="0"
              max="5"
              step=".25"
              value={variant.config.demand}
              onChange={(e) =>
                set({
                  ...variant,
                  config: { ...variant.config, demand: +e.target.value },
                })
              }
            />
          </label>
          <label className="field">
            <span>AV adoption (%)</span>
            <input
              aria-label={label + " adoption"}
              type="number"
              min="0"
              max="100"
              step="5"
              value={Math.round(variant.config.autonomy * 100)}
              onChange={(e) =>
                set({
                  ...variant,
                  config: {
                    ...variant.config,
                    autonomy: +e.target.value / 100,
                  },
                })
              }
            />
          </label>
        </div>
        <button
          className="ghost full"
          onClick={() =>
            set({
              ...variant,
              config: {
                ...base,
                demand: variant.config.demand,
                autonomy: variant.config.autonomy,
              },
            })
          }
        >
          Use current custom algorithms
        </button>
      </div>
    );
  }
  return (
    <section className="panel paired-config">
      <div className="panel-heading">
        <h2>Independent A/B comparison</h2>
        <FlaskConical size={15} />
      </div>
      <div className="form-panel">
        <p className="panel-note">
          Compare designs or algorithms with paired seeds. Different network
          geometries can change route lengths and OD choices, so their results
          are conditional scenarios rather than isolated causal effects.
        </p>
        <div className="pair-grid">
          {controls(a, setA, "Scenario A")}
          {controls(b, setB, "Scenario B")}
        </div>
        <div className="form-row">
          <label className="field">
            <span>Duration (s)</span>
            <input
              type="number"
              min="10"
              max="600"
              value={duration}
              onChange={(e) => setDuration(+e.target.value)}
            />
          </label>
          <label className="field">
            <span>Paired seeds</span>
            <input
              type="number"
              min="1"
              max="5"
              value={trials}
              onChange={(e) => setTrials(+e.target.value)}
            />
          </label>
        </div>
        <button
          className="primary full"
          disabled={busy}
          onClick={() => onRun(a, b, duration, trials)}
        >
          Run paired comparison
        </button>
      </div>
    </section>
  );
}
