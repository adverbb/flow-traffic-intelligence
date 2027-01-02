import { memo, useState, useRef, useEffect } from "react";
import {
  Play,
  ArrowLeft,
  RotateCcw,
  ArrowRight,
  ArrowUpRight,
  RefreshCw,
} from "lucide-react";
import { modes, repo, useResearch } from "./researchData";
import type { Feed, Mode, Profile, Row, Study } from "./researchData";
import { number } from "./types";
import type { Job, Baseline } from "./types";
import { ComparisonRun, type Replay } from "./LiveComparison";
import "./research.css";

const metrics = [
  "Trips finished",
  "Stopped wait",
  "Queue per road",
  "Waiting to enter",
  "Travel time",
  "95th percentile trip time",
];
const units = ["", " s", " veh", "", " s", " s"];
const avg = (values: number[]) =>
  values.reduce((sum, v) => sum + v, 0) / values.length;
const score = (r: Row, index: number) => avg(r.trials.map((t) => t[index]));
const fmt = (v: number, i: number) => number(v, 1) + units[i];
const source = (file: string) => repo + "/blob/main/results/" + file;
function Link({ file, children }: { file: string; children: string }) {
  return (
    <a href={source(file)} target="_blank" rel="noreferrer">
      {children} <ArrowUpRight size={13} />
    </a>
  );
}

function Bars({
  title,
  unit = "",
  values,
  labels,
  selected,
  onChoose,
  lower = false,
}: {
  title: string;
  unit?: string;
  values: number[];
  labels: string[];
  selected?: number;
  onChoose?: (index: number) => void;
  lower?: boolean;
}) {
  const max = Math.max(...values, 1);
  return (
    <section className="panel research-bars" aria-label={title}>
      <div className="rs-title">
        <h3>{title}</h3>
        <small>{lower ? "Lower" : "Higher"} is better</small>
      </div>
      {values.map((v, i) => {
        const content = (
          <>
            <span>{labels[i]}</span>
            <i>
              <i style={{ width: (v / max) * 100 + "%" }} />
            </i>
            <strong>
              {number(v, 1)}
              {unit}
            </strong>
          </>
        );
        return onChoose ? (
          <button
            key={labels[i]}
            onClick={() => onChoose(i)}
            aria-pressed={selected === i}
            className="rs-bar"
          >
            {content}
          </button>
        ) : (
          <div className="rs-bar" key={labels[i]}>
            {content}
          </div>
        );
      })}
    </section>
  );
}

function comparisonText(
  value: number,
  baseline: number,
  unit: string,
  more: string,
  less: string,
) {
  const diff = Number((value - baseline).toFixed(1));
  return diff === 0
    ? "No change"
    : number(Math.abs(diff), 1) + unit + " " + (diff > 0 ? more : less);
}

type Layers = Record<string, boolean>;
function Viewer({
  replay,
  layers,
  close,
}: {
  replay: Replay;
  layers: Layers;
  close: () => void;
}) {
  const [iteration, restart] = useState(0);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [iteration]);
  const { period, demand, seed, signals } = replay.request;
  return (
    <section className="live-comparison rs-replay">
      <div className="panel rs-watch" ref={top}>
        <button className="ghost" onClick={close}>
          <ArrowLeft size={15} /> Back to results
        </button>
        <div>
          <h2>
            Lyons Avenue · {period} · {demand}% demand · Seed {seed}
          </h2>
          <small>
            {replay.date ?? "Reference study"} · Same arrivals for 10 minutes ·{" "}
            {signals
              ? replay.request.share + "% self-driving on both maps"
              : modes[replay.request.mode] + " signals on both maps"}
          </small>
          <p>
            Published trips finished · {replay.names[0]}{" "}
            <b>{replay.expected[0][0]}</b> → {replay.names[1]}{" "}
            <b>{replay.expected[1][0]}</b>
          </p>
        </div>
        <button className="ghost" onClick={() => restart(iteration + 1)}>
          <RotateCcw size={15} /> Restart
        </button>
      </div>
      <ComparisonRun key={iteration} replay={replay} layers={layers} />
    </section>
  );
}

function Compare({
  profile,
  period,
  demand,
  open,
}: {
  profile: Profile;
  period: string;
  demand: number;
  open: (value: Replay) => void;
}) {
  const full = demand === 100;
  const [seedIndex, setSeedIndex] = useState(0);
  const [signals, setSignals] = useState(false);
  const [mode, setMode] = useState<Mode>("FIXED");
  const [share, setShare] = useState(50);

  const [controller, setController] = useState<Mode>("ADAPTIVE");
  const [metric, setMetric] = useState(1);
  const [driverTarget, setDriverTarget] = useState(50);
  const effectiveMode = full ? mode : "FIXED";
  const effectiveShare = full ? share : 0;
  const rows = profile.rows.filter((r) =>
    signals ? r.share === effectiveShare : r.mode === effectiveMode,
  );
  const labels = rows.map((r) =>
    signals ? modes[r.mode] : r.share + "% self-driving",
  );
  const selected = rows.findIndex((r) =>
    signals ? r.mode === controller : r.share === driverTarget,
  );
  const base = rows[0],
    target = rows[selected];
  const choose = (i: number) => {
    if (signals) setController(rows[i].mode);
    else setDriverTarget(rows[i].share);
  };
  function watch(row: Row, i: number, compareSignals = signals) {
    const baseline = profile.rows.find((r) =>
      compareSignals
        ? r.mode === "FIXED" && r.share === row.share
        : r.mode === row.mode && r.share === 0,
    )!;
    const name = (r: Row) =>
      compareSignals ? modes[r.mode] : r.share + "% self-driving";
    open({
      request: {
        period,
        demand,
        seed: profile.firstSeed + i,
        mode: row.mode,
        share: row.share,
        signals: compareSignals,
      },
      names: [name(baseline), name(row)],
      expected: [baseline.trials[i], row.trials[i]],
      date: profile.date,
    });
  }
  const wins = target.trials.filter((t, i) => t[0] > base.trials[i][0]).length;
  const losses = target.trials.filter(
    (t, i) => t[0] < base.trials[i][0],
  ).length;
  const change = Number((score(target, 0) - score(base, 0)).toFixed(1));
  const waiting = Number((score(target, 1) - score(base, 1)).toFixed(1));
  const detail = signals
    ? "Drivers stay the same. Only the signal controller changes."
    : "Lights stay the same. Only the share of self-driving cars changes.";
  return (
    <>
      <div className="rs-question">
        <div className="rs-tabs" role="group" aria-label="Research question">
          <button aria-pressed={!signals} onClick={() => setSignals(false)}>
            Do self-driving cars help?
          </button>
          <button aria-pressed={signals} onClick={() => setSignals(true)}>
            Do smarter signals help?
          </button>
        </div>
        {full ? (
          signals ? (
            <label>
              Self-driving share
              <select value={share} onChange={(e) => setShare(+e.target.value)}>
                {[0, 25, 50, 75, 100].map((p) => (
                  <option key={p} value={p}>
                    {p}%
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Signals
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as Mode)}
              >
                {Object.entries(modes).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )
        ) : (
          <small>
            {signals ? "Human drivers only" : "Fixed signals only"} · Use 100%
            demand for all combinations.
          </small>
        )}
      </div>
      <div className="panel rs-finding" aria-live="polite">
        <div>
          <span className="rs-kicker">
            {labels[selected]} vs. {labels[0]}
          </span>
          <h2>
            {selected === 0
              ? "Baseline selected"
              : (change === 0
                  ? "Same number of trips"
                  : number(Math.abs(change), 1) +
                    (change > 0 ? " more trips" : " fewer trips")) +
                " · " +
                (waiting === 0
                  ? "same wait"
                  : number(Math.abs(waiting), 1) +
                    " s " +
                    (waiting > 0 ? "longer wait" : "less waiting"))}
          </h2>
          <p>
            {detail}{" "}
            {selected === 0
              ? "Pick another bar to compare."
              : "Trips finished across ten pairs · " +
                wins +
                " higher, " +
                losses +
                " lower, " +
                (10 - wins - losses) +
                " tied."}
          </p>
        </div>
        <div className="rs-backlog">
          <small>Still waiting to enter</small>
          <strong>
            {number(score(base, 3), 1)} → {number(score(target, 3), 1)}
          </strong>
          <span>
            {comparisonText(
              score(target, 3),
              score(base, 3),
              "",
              "more vehicles",
              "fewer vehicles",
            )}
          </span>
        </div>
      </div>
      <div className="panel rs-watch">
        <div>
          <h3>
            Watch {labels[0]} vs. {labels[selected]}
          </h3>
          <small>
            Choose one of the ten runs behind these averages. Both maps use the
            same arrivals.
          </small>
        </div>
        <label>
          Traffic seed
          <select
            value={seedIndex}
            onChange={(e) => setSeedIndex(+e.target.value)}
          >
            {base.trials.map((_, i) => (
              <option key={i} value={i}>
                {profile.firstSeed + i}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={() => watch(target, seedIndex)}>
          <Play size={15} /> Watch side by side
        </button>
      </div>
      <div className="rs-pair">
        {[0, metric].map((i) => (
          <Bars
            key={i}
            title={metrics[i]}
            unit={units[i]}
            lower={i !== 0}
            values={rows.map((r) => score(r, i))}
            labels={labels}
            selected={selected}
            onChoose={choose}
          />
        ))}
      </div>
      <div className="rs-question">
        <small>
          Choose a bar to compare with the first row. Values are averages over
          ten matched runs. Differences use unrounded values.
        </small>
        <label>
          Second graph
          <select value={metric} onChange={(e) => setMetric(+e.target.value)}>
            {metrics.slice(1).map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="panel rs-details">
        <summary>See all {profile.rows.length} setups and averages</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Replay · seed {profile.firstSeed + seedIndex}</th>
                <th>Signals</th>
                <th>Self-driving</th>
                {metrics.map((m) => (
                  <th key={m}>{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profile.rows.map((r) => (
                <tr
                  key={r.mode + r.share}
                  className={r === target ? "rs-highlight" : ""}
                >
                  <td>
                    <button
                      className="ghost"
                      onClick={() =>
                        watch(
                          r,
                          seedIndex,
                          r.mode === "FIXED"
                            ? false
                            : r.share === 0
                              ? true
                              : signals,
                        )
                      }
                    >
                      <Play size={13} /> Watch
                    </button>
                  </td>
                  <td>{modes[r.mode]}</td>
                  <td>{r.share}%</td>
                  {metrics.map((m, i) => (
                    <td key={m}>
                      {number(score(r, i), 2)}
                      {units[i]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <details className="panel rs-details">
        <summary>See the ten matched runs for this comparison</summary>
        <p>
          Each row uses the same requested trips on both sides. The arrow reads
          from {labels[0]} to {labels[selected]}.
        </p>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Seed</th>
                {metrics.slice(0, 4).map((m) => (
                  <th key={m}>{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {base.trials.map((trial, index) => (
                <tr key={index}>
                  <td>
                    <button
                      className="ghost"
                      onClick={() => watch(target, index)}
                    >
                      <Play size={13} /> Watch {profile.firstSeed + index}
                    </button>
                  </td>
                  {trial.slice(0, 4).map((v, i) => (
                    <td key={i}>
                      {fmt(v, i)} → {fmt(target.trials[index][i], i)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

function Corridor({ data, layers }: { data: Feed; layers: Layers }) {
  const [replay, setReplay] = useState<Replay | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  function open(value: Replay) {
    trigger.current = document.activeElement as HTMLElement;
    setReplay(value);
  }
  function close() {
    setReplay(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }
  const [period, setPeriod] = useState("AM");
  const [demand, setDemand] = useState(100);
  const [preferNew, setPreferNew] = useState(true);
  const key = period + "-" + demand;
  const update = data.latest[key];
  const latest = preferNew && !!update;
  const profile = latest ? update : data.reference[key];
  const total = Object.values(data.reference).reduce(
    (n, p) => n + p.rows.length * 10,
    0,
  );
  const updates = Object.entries(data.latest).sort((a, b) =>
    b[1].date!.localeCompare(a[1].date!),
  );
  return (
    <>
      {replay && <Viewer replay={replay} layers={layers} close={close} />}
      <div style={{ display: replay ? "none" : "contents" }}>
        <div className="rs-controls">
          <div>
            <h2>Lyons Avenue</h2>
            <small>
              3 connected lights · 10 minutes per run · {total} reference runs
            </small>
          </div>
          <label>
            Peak period
            <select value={period} onChange={(e) => setPeriod(e.target.value)}>
              <option value="AM">Morning</option>
              <option value="PM">Evening</option>
            </select>
          </label>
          <label>
            Traffic demand
            <select value={demand} onChange={(e) => setDemand(+e.target.value)}>
              {[75, 100, 125].map((d) => (
                <option key={d} value={d}>
                  {d}% ·{" "}
                  {d === 100 ? "Normal" : d === 75 ? "Lighter" : "Heavier"}
                </option>
              ))}
            </select>
          </label>
          {update && (
            <label>
              Dataset
              <select
                value={latest ? "latest" : "reference"}
                onChange={(e) => setPreferNew(e.target.value === "latest")}
              >
                <option value="latest">Latest · {update.date}</option>
                <option value="reference">Reference</option>
              </select>
            </label>
          )}
        </div>
        {updates.length > 0 && (
          <div className="rs-updates">
            Published updates{" "}
            {updates.map(([id, p]) => (
              <button
                key={id}
                aria-pressed={key === id && latest}
                onClick={() => {
                  setPeriod(id.split("-")[0]);
                  setDemand(+id.split("-")[1]);
                  setPreferNew(true);
                }}
              >
                {p.date} · {id.replace("-", " ")}%
              </button>
            ))}
          </div>
        )}
        {latest && (
          <p role="status">
            Viewing the {profile.date} update · {profile.rows.length * 10} new
            simulations. Select Reference under Dataset to see the original
            study.
          </p>
        )}
        <Compare
          profile={profile}
          period={period}
          demand={demand}
          open={open}
        />
        <div className="rs-foot">
          <p>
            {latest
              ? "Published update from " + profile.date + "."
              : "Reference study."}{" "}
            These are simulated trips using 2017 turning counts and modeled
            lights. Waiting includes stopped time for every admitted driver.
            Travel time covers completed trips only. A queue is averaged over
            time and directed roads.
          </p>
          <Link
            file={
              "corridor/" +
              (latest ? "latest" : "reference") +
              "/" +
              key +
              ".csv"
            }
          >
            Raw trials
          </Link>
          <Link
            file={
              "corridor/" + (latest ? "latest/" + key + ".md" : "README.md")
            }
          >
            Study notes
          </Link>
        </div>
      </div>
    </>
  );
}

function Archive({ studies }: { studies: Study[] }) {
  const [chosen, setChosen] = useState(0);
  const study = studies[chosen] ?? studies[0];
  const labels = study.rows.map((r) => r.name);
  return (
    <>
      <div className="rs-controls">
        <div>
          <h2>Earlier studies</h2>
          <small>
            Compare results within one study. Engine versions and assumptions
            differ.
          </small>
        </div>
        <label>
          Study
          <select value={chosen} onChange={(e) => setChosen(+e.target.value)}>
            {studies.map((s, i) => (
              <option key={s.title} value={i}>
                {s.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="rs-pair">
        <Bars
          title={study.metric}
          labels={labels}
          values={study.rows.map((r) => r.value)}
        />
        {study.rows.every((r) => r.wait !== null) && (
          <Bars
            title="Stopped wait"
            unit=" s"
            labels={labels}
            values={study.rows.map((r) => r.wait!)}
            lower
          />
        )}
      </div>
      <div className="rs-foot">
        <small>
          {study.rows.reduce((n, r) => n + r.count, 0)} trials ·{" "}
          {study.rows[0].count} runs per setup
        </small>
        <Link file={study.source}>View source data</Link>
        <a href={repo + "/tree/main/results"} target="_blank" rel="noreferrer">
          Benchmarks and other exports ↗
        </a>
      </div>
    </>
  );
}

export default memo(function Research({
  layers,
  jobs,
  onJob,
  onNew,
}: {
  layers: Layers;
  jobs: Job[];
  onJob: (job: Job) => void;
  onNew: () => void;
}) {
  const { data, reload, status } = useResearch();
  const [tab, setTab] = useState(0);
  return (
    <div className="research">
      <div className="rs-top">
        <div className="rs-tabs" role="group" aria-label="Study collection">
          {["Lyons Avenue", "Earlier studies", "My experiments"].map(
            (name, i) => (
              <button
                key={name}
                aria-pressed={tab === i}
                onClick={() => setTab(i)}
              >
                {name}
              </button>
            ),
          )}
        </div>
        <div className="rs-refresh">
          <small role="status">{status}</small>
          <button
            className="ghost"
            onClick={reload}
            aria-label="Refresh research"
          >
            <RefreshCw size={15} />
          </button>
        </div>
      </div>
      {tab === 2 ? (
        <>
          <div className="rs-controls">
            <div>
              <h2>My experiments</h2>
              <small>
                Saved on this server. Open a run to see its graphs in Analytics.
              </small>
            </div>
            <button className="primary" onClick={onNew}>
              New experiment
            </button>
          </div>
          {!jobs.length && (
            <div className="empty">No saved experiments yet.</div>
          )}
          {jobs.map((j) => (
            <button
              className="panel rs-job"
              key={j.id}
              onClick={() => onJob(j)}
            >
              <b>
                {(j.configuration as { baseline?: Baseline } | undefined)
                  ?.baseline?.source ?? "Experiment " + j.id.slice(0, 8)}
              </b>
              <span>
                {j.status} · {j.trials.length} trials
              </span>
              <ArrowRight size={16} />
            </button>
          ))}
        </>
      ) : data ? (
        tab === 0 ? (
          <Corridor layers={layers} data={data} />
        ) : (
          <Archive studies={data.archive} />
        )
      ) : (
        <div className="empty">
          {status.startsWith("Checking")
            ? "Loading research…"
            : "Research unavailable. Refresh to try again."}
        </div>
      )}
      <div className="rs-sync">
        Checks GitHub every 5 minutes while open. Only batches with material
        changes are published.{" "}
        <a
          href={repo + "/actions/workflows/daily-research.yml"}
          target="_blank"
          rel="noreferrer"
        >
          All daily runs ↗
        </a>
      </div>
    </div>
  );
});
