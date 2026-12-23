# Interactive laboratory overhaul

## Priorities

1. Improve presentation and playback while keeping the fixed-step engine unchanged. Use oriented vehicle symbols, road geometry, light indicators, lane markings, a documented legend and interpolated snapshots.
2. Provide a scenario catalog backed by immutable engine graphs, with explicit control rules at signalized, stop, yield and uncontrolled junctions. Use previews derived from actual graph geometry.
3. Add an operations control panel. Live demand edits preserve the running simulation. Driver, strategy and infrastructure edits restart it explicitly. Save scenario state and allow presets independent of graph choice.
4. Measure link-level flow and congestion; expose vehicle routes, approach queues and observed/inferred explanations.
5. Add independent A/B scenario comparisons using matched seeds and explicit comparability notes.
6. Add guided workflows, camera controls, rendering improvements and browser tests. Document what remains outside the simplified engine.

## Audit

The current Java engine already supports directed links, microscopic lane occupancy, inelastic intersection reservations, fixed/adaptive signals, deterministic demand, dynamic routing and ring-road experiments. It previously created signal controllers automatically from graph connectivity and could not accurately distinguish stop and yield intersections. The frontend had a grid reset that replaced imported networks, a slow snapshot stream, dot markers and limited explanations. The existing API, experiment store, WebSocket transport and React/MapLibre architecture remain suitable.

## Modeling boundaries

Use conservative single-conflict crossing reservations for new intersection rules. Do not add dedicated protected turn lanes, independent movement phases, detailed merge negotiation or multi-lane roundabouts until lane connectivity and movement conflicts are modeled. A/B comparisons report completed-trip censoring and distinguish equal-demand comparisons across different topologies.
