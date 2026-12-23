# Project status — interactive optimization laboratory

## Implemented and verified

- [x] Independent Java 21-targeted microscopic engine, deterministic scheduling, movement, routing and road/vehicle conservation checks.
- [x] Dijkstra, A*, static distance/time, dynamic costs, closures, alternatives and reroute hysteresis.
- [x] Twelve graph-backed road layouts, explicit signal/stop/yield/uncontrolled rules, single-lane roundabout, highway merge and lane reduction, grids and arterial/asymmetric corridors.
- [x] Independent signal, routing and cooperation configuration. Queue-adaptive and approach-pressure scores; fixed green-wave offsets for compatible corridors; IDM, cooperative following, bounded platoons and safe negotiated lane-change requests.
- [x] Directional vehicle icons, lane markings, crossing control markers, live interpolation, fractional playback, zoom/follow tools, overlays, filterable legend and scenario previews.
- [x] Quick live demand control, configurable restart, traffic presets, advanced policy controls, save/load scenarios and infrastructure variants.
- [x] Actual flow, queue, route, signal, cooperation and behavior inspection. Observed and inferred congestion explanations.
- [x] Baseline and optimized paired comparisons, independent A/B variants, ablation, actual ring trajectories, historical results and CSV/JSON configuration export.
- [x] Spring Boot API, bounded experiment executor, cached WebSocket snapshots, React/TypeScript/MapLibre interface, local persistence and optional PostgreSQL/PostGIS storage.
- [x] Original 15-trial urban results preserved, new 30-trial paired optimization experiment, ring baseline, JMH routing and repeated scaling probe, real screenshots.
- [x] Fifteen Java tests, full browser workflow, production builds; current configuration and modeling limitations documented.

## Outstanding research and deployment work

- Movement-level connectors, turn-specific lanes and protected phases have since been added. Multi-lane roundabouts, protected-permissive movements, pedestrian interactions and partial lane closures need deeper engine support.
- Cooperative lane changes use bounded requests and conservative gap safety, with low conversion in the tested on-ramp workload. Full delayed-message protocol and cross-link merge negotiation remain research directions.
- The pressure and progression controllers are simplified and have no real-world stability or effectiveness guarantee. Vehicle and demand parameters are synthetic, without calibration to a real traffic dataset or SUMO.
- Synchronized dual-map playback, recorded timeline scrubbing, more detailed route-delay estimation and advanced movement-level control remain future work. Paired batch results, graph previews and generation-safe live playback are implemented.
- PostgreSQL/PostGIS and Docker runtime verification, public multi-user isolation, TLS and image vulnerability scanning still require a Docker-capable deployment environment. Standalone local operation is verified.
- Rendered interpolation is a visual estimate between actual positions. Large network payload profiling and viewport-based aggregation are possible future optimizations.

See [overhaul report](docs/OVERHAUL_REPORT.md), [original research methodology](docs/TECHNICAL_REPORT.md) and [architecture](docs/ARCHITECTURE.md).

## Historical-demand and performance measurement milestone

- Implemented McBean Parkway / Valencia Boulevard historical AM and PM turning movement profiles, simplified OpenStreetMap approach geometry, and transparent source details.
- Added measured queue exposure, stopped vehicle-time, idle-time proxy, nominal utilization, distinct capacity-blocked demand, trip-time variability, excessive-delay share, and directional approach waiting.
- Added explicitly captured, persistent, locked, restorable baseline configuration and matched-seed comparisons that reject changed demand/topology. Results and both configurations are archived in experiment history.
- Remaining: calibrated geographic geometry, protected movement groups and actual timings, additional intersections, long-horizon warm-up/drain analysis, external measurement validation, physical crossing-time measurement and a credible emissions model.

## Lane-connected intersection milestone

- Shared lane geometry, explicit Bézier connectors, approach movement permissions, lane-level signals, protected left and through/right phases, yellow and extended all-red clearance, measured traversal duration and interactive path overlays implemented.
- Added McBean/Magic Mountain historical AM and PM scenarios and McBean/Newhall Ranch geometry with modeled demand.
- Completed 90 controlled strategy trials across five scenario profiles. See [study and limitations](docs/INTERSECTION_MOVEMENTS.md).
- Remaining calibration: exact lane tapers, slip and permissive turns, crosswalks, swept-body collision envelopes, verified timing plans, and comparison against observed downstream capacity.
