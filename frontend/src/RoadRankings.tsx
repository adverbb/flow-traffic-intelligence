import { useId, useState } from "react";
import type { Network, Snapshot } from "./types";
import { number } from "./types";
import { stoppedWaitPerEntry } from "./roadComparisonHistory";

type Metric = "queue" | "wait";
type Values = {
  fixed: number | null;
  optimized: number | null;
  change: number | null;
};

const shortListSize = 5;

function compare(
  fixed: number | null | undefined,
  optimized: number | null | undefined,
): Values {
  return {
    fixed: fixed ?? null,
    optimized: optimized ?? null,
    change:
      fixed == null || optimized == null
        ? null
        : Number((optimized - fixed).toFixed(2)),
  };
}

function PairedCell({ values, unit }: { values: Values; unit: string }) {
  const format = (value: number | null) =>
    value === null ? "—" : number(value, 2) + " " + unit;
  return (
    <td className="ranking-values">
      <span>
        {format(values.fixed)} → {format(values.optimized)}
      </span>
      {values.change !== null && (
        <small
          data-effect={
            values.change === 0
              ? "same"
              : values.change < 0
                ? "better"
                : "worse"
          }
        >
          {values.change > 0 ? "+" : ""}
          {format(values.change)}
        </small>
      )}
    </td>
  );
}

export default function RoadRankings({
  fixed,
  optimized,
  network,
  baseline,
  controller,
  selectedId,
  onSelect,
}: {
  fixed: Snapshot;
  optimized: Snapshot;
  network: Network;
  baseline: string;
  controller: string;
  selectedId?: string;
  onSelect: (id: string) => void;
}) {
  const title = useId();
  const [metric, setMetric] = useState<Metric>("queue");
  const [showAll, setShowAll] = useState(false);
  const byId = new Map(optimized.roads.map((road) => [road.id, road]));
  const rows = fixed.roads.flatMap((road) => {
    const other = byId.get(road.id);
    const geometry = network.roads[road.id];
    if (!other || !geometry) return [];
    return [
      {
        id: road.id,
        name: geometry.from + " → " + geometry.to,
        queue: compare(road.meanQueue, other.meanQueue),
        wait: compare(
          stoppedWaitPerEntry(fixed, road),
          stoppedWaitPerEntry(optimized, other),
        ),
      },
    ];
  });
  const eligible = rows
    .flatMap((row) => {
      const change = row[metric].change;
      return change === null || change === 0 ? [] : [{ ...row, change }];
    })
    .sort((a, b) => a.change - b.change || a.name.localeCompare(b.name));

  const groups = [
    { title: "Most improved", roads: eligible.filter((row) => row.change < 0) },
    {
      title: "Got worse",
      roads: eligible
        .filter((row) => row.change > 0)
        .sort((a, b) => b.change - a.change || a.name.localeCompare(b.name)),
    },
  ];

  return (
    <section
      id="live-road-rankings"
      className="panel road-rankings"
      aria-labelledby={title}
    >
      <div className="panel-heading">
        <h2 id={title}>Road rankings</h2>
        <label>
          Rank by{" "}
          <select
            value={metric}
            aria-label="Rank roads by"
            onChange={(event) => setMetric(event.target.value as Metric)}
          >
            <option value="queue">Average queue</option>
            <option value="wait">Average stopped wait</option>
          </select>
        </label>
      </div>
      <p className="panel-note">
        Run so far · {number(fixed.time, 1)} s simulated. Each row shows{" "}
        {baseline} → {controller}, followed by the change. Select a road to open
        its graphs.
      </p>
      {fixed.time === 0 ? (
        <p className="panel-note">Play both runs to start ranking roads.</p>
      ) : (
        <>
          {groups.map((group) => (
            <div className="ranking-group" key={group.title}>
              <h3>
                {group.title} <small>({group.roads.length})</small>
              </h3>
              {group.roads.length ? (
                <div className="table-scroll">
                  <table aria-label={group.title + " roads"}>
                    <thead>
                      <tr>
                        <th scope="col">Road direction</th>
                        <th scope="col">Average queue</th>
                        <th scope="col">Average stopped wait per entry</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(showAll
                        ? group.roads
                        : group.roads.slice(0, shortListSize)
                      ).map((row) => (
                        <tr key={row.id}>
                          <th scope="row">
                            <button
                              className="text-button"
                              aria-pressed={row.id === selectedId}
                              onClick={() => onSelect(row.id)}
                            >
                              {row.name}
                            </button>
                          </th>
                          <PairedCell values={row.queue} unit="veh" />
                          <PairedCell values={row.wait} unit="s" />
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="panel-note">
                  No roads in this group for the selected metric.
                </p>
              )}
            </div>
          ))}
          {groups.some((group) => group.roads.length > shortListSize) && (
            <button
              className="ghost ranking-expand"
              onClick={() => setShowAll(!showAll)}
            >
              {showAll ? "Show top five per group" : "Show all ranked roads"}
            </button>
          )}
        </>
      )}
      <details className="ranking-method">
        <summary>How the rankings are calculated</summary>
        <p>
          Average queue includes every simulation tick from the start. Average
          stopped wait is time spent below 1 m/s on the road divided by entries
          onto it. Roads with equal values or differences that round to zero are
          omitted for the selected metric. Wait ranks require entries in both
          runs.
        </p>
      </details>
    </section>
  );
}
