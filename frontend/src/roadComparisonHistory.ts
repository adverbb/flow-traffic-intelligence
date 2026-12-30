import type { RoadView, Snapshot } from "./types";
import type { ComparisonSample } from "./LiveComparisonCharts";

export const COMPARISON_SECONDS = 1800;
const VALUES_PER_ROAD = 4;
const HISTORY_BUDGET_BYTES = 24 * 1024 * 1024;

export type RoadComparisonHistory = {
  index: ReadonlyMap<string, number>;
  interval: number;
  samples: { time: number; values: Float32Array }[];
};

export function stoppedWaitPerEntry(
  snapshot: Snapshot,
  road: RoadView,
): number | null {
  return road.entries > 0
    ? (snapshot.metrics.roadDelay[road.id] ?? 0) / road.entries
    : null;
}

export function recordRoadComparison(
  previous: RoadComparisonHistory | undefined,
  fixed: Snapshot,
  optimized: Snapshot,
): RoadComparisonHistory {
  const index =
    previous?.index ?? new Map(fixed.roads.map((road, i) => [road.id, i]));
  const bytesPerSample =
    index.size * VALUES_PER_ROAD * Float32Array.BYTES_PER_ELEMENT;
  // Keep the start and latest values, and space out intermediate samples for large networks.
  const interval =
    previous?.interval ??
    Math.max(
      1,
      Math.ceil(
        (COMPARISON_SECONDS * bytesPerSample) /
          Math.max(1, HISTORY_BUDGET_BYTES - 2 * bytesPerSample),
      ),
    );
  const values = new Float32Array(index.size * VALUES_PER_ROAD).fill(NaN);
  [fixed, optimized].forEach((snapshot, controller) => {
    for (const road of snapshot.roads) {
      const position = index.get(road.id);
      if (position === undefined) continue;
      const offset = position * VALUES_PER_ROAD + controller * 2;
      values[offset] = road.queue;
      values[offset + 1] = stoppedWaitPerEntry(snapshot, road) ?? NaN;
    }
  });

  const samples = previous?.samples ?? [];
  const last = samples.at(-1);
  const replace =
    last &&
    last.time > 0 &&
    Math.floor(last.time / interval) === Math.floor(fixed.time / interval);
  return {
    index,
    interval,
    samples: [
      ...(replace ? samples.slice(0, -1) : samples),
      { time: fixed.time, values },
    ],
  };
}

export function readRoadComparison(
  history: RoadComparisonHistory,
  id: string,
): ComparisonSample[] {
  const position = history.index.get(id);
  if (position === undefined) return [];
  const offset = position * VALUES_PER_ROAD;
  const value = (values: Float32Array, index: number) =>
    Number.isNaN(values[index]) ? null : values[index];
  return history.samples.map(({ time, values }) => ({
    time,
    queue: [value(values, offset), value(values, offset + 2)],
    wait: [value(values, offset + 1), value(values, offset + 3)],
  }));
}
