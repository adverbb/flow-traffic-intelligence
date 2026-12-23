import { useState } from "react";
import {
  ChevronDown,
  FlaskConical,
  Play,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { effectivePolicy, legacyPolicy, strategies } from "./types";
import type { Config, Strategy } from "./types";

export function RangeControl({
  label,
  value,
  min,
  max,
  step = 1,
  unit,
  description,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit: string;
  description?: string;
  onChange: (n: number) => void;
}) {
  const [entry, setEntry] = useState<string | null>(null);
  return (
    <div className="range-control">
      <div className="range-heading">
        <label>{label}</label>
        <div>
          <input
            aria-label={label + " value"}
            type="number"
            min={min}
            max={max}
            step={step}
            value={entry ?? value}
            onFocus={() => setEntry(String(value))}
            onChange={(e) => {
              setEntry(e.target.value);
              const n = Number(e.target.value);
              if (
                e.target.value !== "" &&
                Number.isFinite(n) &&
                n >= min &&
                n <= max
              )
                onChange(n);
            }}
            onBlur={() => {
              const n = Number(entry);
              if (entry !== null && entry !== "" && Number.isFinite(n))
                onChange(Math.min(max, Math.max(min, n)));
              setEntry(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
          <span>{unit}</span>
        </div>
      </div>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
      />
      {description && <small>{description}</small>}
    </div>
  );
}
export const presets = [
  {
    name: "Light traffic",
    config: { demand: 0.5 },
    description: "Sparse demand and free following distances.",
  },
  {
    name: "Normal traffic",
    config: { demand: 1.5 },
    description: "Moderate constant demand.",
  },
  {
    name: "Rush hour",
    config: { demand: 3 },
    description: "Increased arrival pressure.",
  },
  {
    name: "Oversaturated",
    config: { demand: 5 },
    description: "High demand may exceed capacity.",
  },
  {
    name: "Humans only",
    config: { autonomy: 0 },
    description: "All trips use human driver profiles.",
  },
  {
    name: "Mixed traffic",
    config: { autonomy: 0.5 },
    description: "Half the requests are autonomous.",
  },
  {
    name: "Fully autonomous",
    config: { autonomy: 1 },
    description: "All vehicles use AV behavior.",
  },
];
export default function QuickControls({
  draft,
  active,
  onChange,
  onDemand,
  onApply,
  onLibrary,
  onOptimization,
  onGuide,
  busy,
}: {
  draft: Config;
  active: Config;
  onChange: (value: Config) => void;
  onDemand: () => void;
  onApply: () => void;
  onLibrary: () => void;
  onOptimization: () => void;
  onGuide: () => void;
  busy: boolean;
}) {
  const [show, setShow] = useState(true);
  const [expanded, setExpanded] = useState(false),
    [preset, setPreset] = useState("");
  const policy = effectivePolicy(draft);
  const customPolicy =
    JSON.stringify(policy) !== JSON.stringify(legacyPolicy(draft.strategy));
  const activePolicy = effectivePolicy(active);
  return (
    <section className="panel quick-controls">
      <div className="panel-heading">
        <h2>
          <SlidersHorizontal size={15} /> Experiment controls
        </h2>
        <div className="inline">
          <button className="text-button" onClick={onGuide}>
            Guided experiment
          </button>
          <button className="ghost" onClick={onLibrary}>
            <FlaskConical size={14} /> Choose network
          </button>
          <button
            className="ghost"
            onClick={() => setShow(!show)}
            aria-expanded={show}
          >
            {show ? "Hide controls" : "Show controls"}
          </button>
          <button
            className="ghost"
            onClick={() => {
              setShow(true);
              setExpanded(!expanded);
            }}
          >
            <ChevronDown size={15} /> {expanded ? "Basic" : "Advanced"}
          </button>
        </div>
      </div>
      <div className="quick-grid" hidden={!show}>
        <div>
          <RangeControl
            label="Traffic volume"
            value={Math.round(draft.demand * 3600)}
            min={0}
            max={Math.floor(28800 / Math.max(1, draft.peakMultiplier))}
            step={900}
            unit="veh/h"
            description="Requested arrivals per simulated hour. Higher volume can increase queues."
            onChange={(volume) => onChange({ ...draft, demand: volume / 3600 })}
          />
          <button
            className="ghost full"
            disabled={busy || draft.demand === active.demand}
            onClick={onDemand}
          >
            Apply demand live
          </button>
        </div>
        <RangeControl
          label="Autonomous adoption"
          value={Math.round(draft.autonomy * 100)}
          min={0}
          max={100}
          step={5}
          unit="%"
          description="Share of autonomous drivers. Changes with restart."
          onChange={(n) => onChange({ ...draft, autonomy: n / 100 })}
        />
        <div className="field">
          <span>Traffic controller</span>
          <select
            aria-label="Traffic controller"
            value={customPolicy ? "CUSTOM" : draft.strategy}
            onChange={(e) => {
              const strategy = e.target.value as Strategy;
              onChange({
                ...draft,
                strategy,
                optimization: legacyPolicy(strategy),
              });
            }}
          >
            {customPolicy && (
              <option value="CUSTOM" disabled>
                Custom algorithm configuration
              </option>
            )}
            {Object.entries(strategies).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <small className="control-note">
            Active signals:{" "}
            {activePolicy.signalMode.replaceAll("_", " ").toLowerCase()} ·{" "}
            {activePolicy.routingMode.replaceAll("_", " ").toLowerCase()}
          </small>
          <button className="ghost" onClick={onOptimization}>
            <Zap size={14} /> Optimization algorithms
          </button>
        </div>
        <div className="field">
          <span>Traffic condition preset</span>
          <select
            aria-label="Traffic condition preset"
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              const item = presets.find((p) => p.name === e.target.value);
              if (item) onChange({ ...draft, ...item.config });
            }}
          >
            <option value="">Custom settings</option>
            {presets.map((p) => (
              <option key={p.name}>{p.name}</option>
            ))}
          </select>
          <small className="control-note">
            {presets.find((p) => p.name === preset)?.description ??
              "Mix any traffic condition with the existing layout."}
          </small>
          <button className="primary" disabled={busy} onClick={onApply}>
            <Play size={14} /> Apply & restart
          </button>
        </div>
      </div>
      {expanded && show && (
        <div className="quick-grid advanced-grid">
          <RangeControl
            label="Fixed green"
            value={draft.fixedGreenSeconds}
            min={5}
            max={60}
            step={1}
            unit="s"
            description="Duration of a fixed green phase."
            onChange={(fixedGreenSeconds) =>
              onChange({ ...draft, fixedGreenSeconds })
            }
          />
          <RangeControl
            label="Communication latency"
            value={draft.latency}
            min={0}
            max={5}
            step={0.1}
            unit="s"
            onChange={(latency) => onChange({ ...draft, latency })}
          />
          <RangeControl
            label="Peak multiplier"
            value={draft.peakMultiplier}
            min={0}
            max={3}
            step={0.25}
            unit="×"
            onChange={(peakMultiplier) =>
              onChange({ ...draft, peakMultiplier })
            }
          />
          <div className="field">
            <span>Random seed</span>
            <input
              type="number"
              aria-label="Random seed"
              value={draft.seed}
              onChange={(e) => onChange({ ...draft, seed: +e.target.value })}
            />
            <small className="control-note">
              Same seeds create repeatable demand sequences.
            </small>
          </div>
        </div>
      )}
    </section>
  );
}
