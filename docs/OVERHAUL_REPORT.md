# FLOW interactive optimization laboratory — development report

## Outcome

FLOW now places the transportation network, experiment controls and independently configurable optimization policies in the foreground. The Java engine continues to advance individual vehicles using fixed 0.25-second simulated ticks. The visualization interpolates between engine positions and never feeds interpolated positions back into simulation state.

## What changed

- A visual scenario library previews the real directed graph for four-way signalized, all-way stop, T-junction, uncontrolled intersection, single-lane roundabout, straight highway, highway on-ramp, lane reduction, small grid, large grid, arterial corridor, and asymmetric urban scenarios. The phantom-jam entry opens the existing ring lab. OSM import and saved custom networks remain available.
- The live map has separate roadway surfaces and directional lane markings, arrows, interactive lane inspection, approach stop lines, signal indicators, oriented vehicle symbols, a low-zoom marker layer, road overlays, route highlights, cooperative links, a collapsible interactive legend, fit-to-network and vehicle-follow controls. Stopped, braking, accelerating and yielding markers reflect measured vehicle state.
- Playback defaults to 1×, supports ¼× through 16×, and schedules engine work against monotonic elapsed time. Map rendering interpolates successive engine positions at a target of up to 60 visual updates/s for small active populations, with a 30-update cap above 500 vehicles. Paused or unchanged engine frames are not repeatedly serialized at the full stream rate.
- Quick controls expose traffic demand, AV adoption, traffic presets, basic and advanced settings. Demand can be changed while the engine is running; configuration and infrastructure changes explicitly reset the vehicle population on the same layout. Users can select lane count and speed limit, load custom grids, and save the scenario.
- The road inspector displays observed entry/exit counts and average rates, queue length and peak, nominal capacity, current speed, congestion duration, braking events, downstream restrictions and evidence-based congestion explanations. Vehicle inspection includes remaining/original routes, leader gap, search cost and expanded nodes, state, and the latest routing reason. Intersection inspection includes approach queues, signal phase timing and actual candidate scores.
- The dedicated Optimization workspace activates independently compatible signal, routing and cooperative-driving policies. Controls include fixed/queue-based/pressure-inspired/green-wave signals, A* or Dijkstra, time/distance/dynamic cost, reroute hysteresis, communication reliability, participation, headway, reaction scaling, platoon range and size, and cooperative lane-change requests. It shows live counts and genuine recent decisions. Presets are editable; settings can be exported and loaded.
- Two independently configured scenarios can be compared with paired seeds. The same network can be compared against traditional traffic or with one policy disabled while other parameters remain matched. The UI reports absolute and relative differences, sample variability, completed trips, backlog and delay. CSV and JSON exports include measured trial data and configuration metadata.

## Engine changes and engineering decisions

### Road topology and explicit controls

Scenario graphs define physical junction and road geometry, directed lane counts, road speed limits, approach priority and entry/exit terminals. Explicitly labeled terminal networks use weighted source sampling from eligible origins and destinations. Legacy grids retain their original seeded OD sequence.

Signalized junctions use one approach conflict zone at a time and require a 1.5-second all-red phase transition. All-way stop candidates must stop near the crossing and wait at least one simulated second; the earliest stopped eligible vehicle wins, with stable ID tie-breaking. Yield junctions select an eligible lane-front candidate according to configured priority and an approximately 2.5-second approach lookahead. Uncontrolled junctions select an approaching eligible vehicle by estimated time to arrival. All remain guarded by downstream entry space and the existing one-second shared-zone crossing reservation. The roundabout is a counterclockwise directed ring with circulating-road priority and terminating spokes; the on-ramp connects to a prioritized merge node. These rules are simplified and deliberately conservative.

### Routing, signals and cooperation

The immutable policy configuration composes:

- Routing mode, algorithm, incident penalty, congestion sensitivity, rerouting interval and minimum improvement threshold. Static distance uses length divided by the minimum road speed, preserving distance ranking and the existing admissible free-flow lower bound. Dynamic cost uses occupancy and incidents; explicit turn-level signal delay prediction is future work.
- The adaptive signal controller evaluates scores only after a minimum green and configured decision interval. Maximum green forces a competing approach and red age raises starvation priority. The pressure mode estimates approach queue minus capacity-normalized downstream queue weighted by actual queued turn intentions, scaled by lane count as an approximate service factor. It is an approach-level pressure policy with a shared conflict zone, not a fully calibrated movement-level controller.
- On the arterial corridor, the eastbound coordinated green offset is projected corridor distance divided by target progression speed, modulo the phase cycle. Fixed green and all-red timing remain active. Green-wave and adaptive policies are mutually exclusive to avoid two controllers selecting a phase simultaneously.
- Independent and cooperative vehicles use IDM, with configurable reaction and headway scaling. Deterministic message availability hashes the vehicle pair and tick. Compatible followers add bounded acceleration feed-forward, maintain a bounded chain and revert to independent behavior if communication fails.
- A cooperative adjacent-lane change can request a nearby compatible follower to yield temporarily. The candidate retains its requested lane for a bounded window. The movement is still rejected unless spacing and the affected follower's predicted braking are safe. Counts indicate requests and safe lane changes following a request; they do not prove that the request caused the movement. Merge negotiation across an intersection boundary is not modeled.

### Rendering and concurrency

The authoritative engine remains single-writer and deterministic. Snapshots include a generation, revision, configuration and tick; clients reject obsolete frames. Cached immutable snapshots and last-delivery tracking decouple frame publication from mutable lane state. The scheduler can send changed snapshots every 100 ms; unchanged state is reused with a two-second heartbeat. WebSocket delivery retains bounded outstanding work.

The renderer calculates vehicle poses from physical road shapes and lane offsets. It uses requestAnimationFrame to interpolate between received poses and snaps initial or exited entities at authoritative events; orientation is interpolated across the shortest bearing difference. The result is a visual approximation at road boundaries, while all physical movement and quantitative measurements remain engine-derived. Static lane and marking geometry is cached per graph; route and platoon overlays are opt-in or contextual.

## Measured experiments

Five isolated comparisons use three paired seeds (42–44), 2 requested vehicles/s, 600 simulated seconds, identical geometry and matched adoption within each pair. Variant B differs from A by the specified policy. Each result is a mean across three trials.

| Intervention | Network | Completed A → B | Mean travel A → B (s) | Mean stopped delay A → B (s) |
|---|---|---:|---:|---:|
| Approach pressure signals | Four-way intersection | 161.67 → 133.00 | 262.80 → 277.90 | 169.22 → 187.72 |
| Congestion-aware routing | Small grid | 659.67 → 728.00 | 137.76 → 140.43 | 108.12 → 91.14 |
| Cooperative following | Straight highway | 410.00 → 415.33 | 219.49 → 217.02 | 119.26 → 121.68 |
| Cooperative gap requests | On-ramp network | 245.00 → 245.00 | 238.42 → 238.31 | 152.10 → 148.25 |
| Green-wave offsets | Arterial corridor | 232.67 → 237.33 | 262.91 → 266.85 | 222.65 → 221.41 |

These outcomes are intentionally mixed. In the grid, dynamic routing generated 134 reroutes and increased completions, with a slightly higher mean completed-trip time. Pressure control under this oversaturated four-way workload decreased completions and increased delay. The cooperative-merging comparison generated 6,441 requests and one safe lane change following a request across three B trials. That low conversion rate is a limitation of the current controller and workload; it does not support a throughput-benefit claim. Platoon formation counts are connection transition events and can include repeated pairings.

See [optimization-paired.csv](../results/optimization-paired.csv) for all 30 raw trials, including both regressions and algorithm decision counts. Reproduce with:

```sh
java -cp engine/target/classes flow.ResearchCli optimization
```

The original fifteen legacy strategies' urban trial rows reproduced exactly after extracting the independent policy configuration. Historical metrics that were not recorded before the overhaul remain optional fields.

### Engine performance

The same fixed-signal 200-tick scaling probe used previously was rerun on the development machine. Actual active populations are unchanged.

| Approximate target | Active at start → end | Original mean tick (ms) | Overhaul mean tick (ms) | Overhaul P95 (ms) |
|---|---:|---:|---:|---:|
| 100 | 73 → 87 | 0.083 | 0.060 | 0.136 |
| 1,000 | 1,317 → 1,472 | 0.596 | 0.631 | 0.970 |
| 10,000 | 16,810 → 18,013 | 6.710 | 5.977 | 7.921 |

These are single probe observations, affected by JIT compilation, heap state and machine load. They do not establish a general speedup. The added road counters, algorithm events and conflict rules preserve the fixed-step model. Raw results are in [scalability-overhaul.csv](../results/scalability-overhaul.csv). The prior routing JMH measurements remain available; they predate the overhaul. In the actual rendering sample at ½×, 10 of 12 successive captured map images over 2.35 seconds were distinct. The 2-second requestAnimationFrame probe observed 289 callbacks. This measures browser callbacks and sampled image changes, rather than GPU FPS; the renderer itself caps vehicle updates. See [rendering-sample.json](../results/rendering-sample.json).

## Verification and application screenshots

The final release passed 11 engine JUnit tests, four Spring Boot API integration tests, and an end-to-end Playwright browser test that selects a scenario, changes demand live, locates a queue, inspects its evidence, chooses a signal policy, adjusts autonomous adoption, runs paired and ring experiments, saves a network, reloads it and downloads CSV results.

- [Operations overview](screenshots/operations.png)
- [Intersection detail](screenshots/intersection-detail.png)
- [Scenario library](screenshots/scenario-library.png)
- [Optimization workspace](screenshots/optimization.png) and [expanded technical parameters](screenshots/optimization-advanced.png)
- [Comparative results](screenshots/analytics.png)
- [Ring-road shockwaves](screenshots/shockwaves.png)
- [Roundabout](screenshots/roundabout.png)
- [Imported OSM network](screenshots/osm-operations.png)

## Existing capabilities retained

Independent engine execution, Java 21 target, Dijkstra/A* and routing benchmarks, five original strategy bundles, deterministic RNG, OSM import, incidents, scenario persistence, legacy comparisons, ring trajectories, CSV/JSON exports, diagnostics, local/optional database storage, WebSocket generation guards, deployment configuration and CI remain available.

## Remaining limitations

- **Intersection detail:** single-crossing reservation rather than simultaneous non-conflicting turn phases. Protected left turns, turn-specific lane connectivity, multi-lane roundabouts, realistic geometry within conflict zones, pedestrian phases and lane-specific closures are not yet modeled. The UI presents only supported physical layouts and rules.
- **Vehicle dynamics:** IDM safety clamps and lane-change proposals remain approximate; maximum vehicle acceleration/braking are fixed by driver profile in the urban model. The ring workbench supports braking disturbances. Communication uses a threshold latency model and deterministic reliability, not full timestamped V2V delivery. Cooperation is a limited gap-creation strategy.
- **Experimental scope:** fixed/adaptive/pressure and coordinate policies are simplified; the pressure method's stability properties are not proven. Side-by-side graph previews and quantitative paired comparisons are available rather than synchronized playback of two independent live networks. Comparison results exclude unfinished trips from travel-time percentiles; interpretation should include throughput, pending and active counts.
- **Visualization:** interpolation can cut small corners between authoritative road positions. Individual lane inspection and approach signals are schematic. Low-zoom marker rendering reduces visual detail but still sends vehicle data, so a server-side viewport filter or tile aggregation would help very large scenes.
- **Geography and deployment:** demand and driving parameters are synthetic; the project is not calibrated against real traffic or SUMO. Docker/PostGIS runtime verification, multi-user workspaces and production container security scanning still require deployment work.

## Run

Windows from the project directory: `.\start-local.ps1`. Use `-Build` if source changed. Open [http://localhost:8080](http://localhost:8080). The development workflow and Docker configuration are documented in the README.
