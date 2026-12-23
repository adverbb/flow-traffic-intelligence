# FLOW research report — original engine and baseline

The interactive optimization overhaul and new isolated A/B trials are documented in [OVERHAUL_REPORT.md](OVERHAUL_REPORT.md). This report preserves the original bundled-strategy methodology and results, which remain reproducible under the legacy policy defaults.

## 1. Research problem and scope

Traffic congestion can arise even without physical road obstructions. Microscopic simulations offer a controlled way to isolate demand, car-following, signals and route choices. FLOW models individual vehicles and their interactions. Its answer to the research question is conditional on network geometry, demand, driver parameters, intervention and episode duration. The model is exploratory and has yet to be calibrated to observed urban traffic.

## 2. Established approaches

The Intelligent Driver Model (IDM) predicts longitudinal acceleration from own speed, leader speed and bumper spacing. MOBIL models the effect of acceleration changes on lane-change incentives and affected followers. Maximum-pressure control views a road network as interacting queues and chooses service stages using upstream/downstream pressure.

References:

- Martin Treiber and Arne Kesting, *Traffic Flow Dynamics*, Springer, 2013. https://traffic-flow-dynamics.org/
- Arne Kesting, Martin Treiber and Dirk Helbing, *General Lane-changing Model MOBIL for Car-Following Models*, Transportation Research Record, 2007. https://www.akesting.de/download/MOBIL_TRR_2007.pdf
- Pravin Varaiya, *Max pressure control of a network of signalized intersections*, Transportation Research Part C, 36, 2013. https://doi.org/10.1016/j.trc.2013.08.014

FLOW implements IDM directly and adapts the lane-change and pressure principles to its simplified network. It does not claim to reproduce the full published models or their mathematical stability guarantees.

## 3. Microscopic architecture and assumptions

The graph stores directed roads of length L in meters, speed limit in m/s, lane count and an ordered shape. Every vehicle has a 4.5 m body and a fixed 1 m minimum inter-vehicle margin. A vehicle's position is its front bumper, measured from a road origin along its direction. The occupancy estimate divides vehicle count by a nominal capacity of one vehicle per seven meters per lane. This quantity is an operational proxy, rather than the exact fraction of pavement occupied.

For speed v, leader speed v_l, bumper gap s, speed limit v0, acceleration a, comfortable braking b, standstill gap s0 and desired time headway T, FLOW calculates

    s* = s0 + max(0, v T + v(v-v_l)/(2 sqrt(a b)))
    acceleration = a [1 - (v/v0)^4 - (s*/s)^2]

Profiles:

| Driver | a (m/s²) | b (m/s²) | T (s) | s0 (m) | reaction sample (s) |
|---|---:|---:|---:|---:|---:|
| Conservative | 1.0 | 2.0 | 1.8 | 2.5 | 1.2 |
| Human average | 1.5 | 2.0 | 1.3 | 2.0 | 0.8 |
| Aggressive | 2.0 | 3.0 | 0.9 | 1.5 | 0.5 |
| Independent AV | 1.7 | 2.5 | 0.9 | 1.8 | 0.2 |
| Cooperative AV | 1.7 | 2.5 | 0.65 | 1.6 | 0.1 |

Desired speed is 90% of the speed limit for conservative drivers and 100% for other profiles. Vehicles hold their perceived gap and leader speed for a sampled reaction interval rounded to the tick grid. The acceleration request is bounded between -8 m/s² and the driver's acceleration limit. The proposed speed is limited to the road limit. The trapezoidal displacement estimate is capped by available lane space, stopping boundary, or downstream room. The safety clamp may imply abrupt braking beyond the comfort bound. This serves as an invariant-preserving numerical safeguard and makes hard-braking counts sensitive to discretization.

Each 0.25 s tick creates deterministic demand, updates signals, evaluates lane changes, advances front-to-back within each lane, and commits deferred road transfers. A single crossing is reserved per junction with a 1 s cooldown. The model carries residual distance onto the next road. During phase transitions there is a 1.5 s all-red period. Intersection geometry and explicit turning arcs are abstracted. A real vehicle's body can straddle a road boundary, which this lane representation approximates through crossing reservation and entry-gap checks.

The lane-change rule evaluates IDM acceleration improvement, applies a politeness weight of 0.3 to the new follower's acceleration change, requires at least 0.4 m/s² net improvement and rejects changes causing braking below -3 m/s² for the new follower. A five-second cooldown and minimum front/rear spacing prevent oscillation. The full MOBIL rule also accounts for old-follower effects, which this implementation omits. Lane changes are discrete lateral transitions.

## 4. Routing

Dijkstra and A* both use adjacency lists, predecessor edges, best-distance maps and a binary heap with lazy stale-entry rejection. For the directed graph V,E, worst-case time is O((V+E) log E) with the duplicate-entry heap and space O(V+E), including stored graph and heap. A* can visit fewer vertices but retains the same worst-case asymptotics. Straight-line distance multiplied by the minimum free-flow seconds per projected meter is admissible and consistent because all allowed weights are at least free-flow travel time.

Dynamic edge weight is length/speed multiplied by 1 + 3 × incident severity + 3 × occupancy² + occupancy. For dynamic decisions, a deterministic 0–10% vehicle/road-specific cost perturbation spreads path choices. A closed edge gets infinite cost. A vehicle can retry a closed suffix after three seconds, otherwise consider rerouting after 25 s, and changes only if the candidate is at least 15% cheaper. Alternative generation blocks each edge of the best route in turn, deduplicates and returns up to three alternatives. It is a bounded alternative heuristic rather than an exact k-shortest-path algorithm.

## 5. Strategies

**FIXED.** A single incoming road served at a time in round-robin sequence, default green 18 s. Baseline comparisons use human drivers.

**ADAPTIVE.** Green lasts at least 7 s. Each competing road is scored using queue length, accumulated vehicle stopped time, occupancy count, and red age. At 30 s the current phase must yield. Roads reaching 65 s of red time receive a large priority boost. It does not guarantee hard deadlines for arbitrary overloaded demand.

**ROUTING.** Fixed signals with dynamic edge costs and reroute hysteresis.

**COOPERATIVE.** AV profiles use shorter gap and partial preceding-vehicle acceleration feed-forward when within communication range, communication is enabled, latency ≤ 0.5 s and the bounded platoon permits it. Communication counts represent cooperative update events, not transmitted bytes. The latency threshold is a simplified failure proxy.

**PRESSURE.** Adaptive score penalized by normalized occupancy of downstream outgoing roads, combined with dynamic routing and cooperation. This is pressure-inspired local control with network feedback. It is not movement-level max pressure with turn flow and saturation rates.

## 6. Controlled urban experiments

Protocol: 4 × 4 grid, 180 m edges, two lanes horizontally and one vertically, 600 simulated seconds, 1.5 requests/s, 3 seeds fixed in advance (42, 43, 44), same OD and driver-type draws per seed and strategy. All requested trips count remains 900. Intervention strategies use 60% AV adoption, with independent AV behavior in adaptive/routing and cooperative behavior in cooperative/pressure. Thus strategy and AV effects are confounded in this comparison. To isolate a strategy, run with adoption zero or use a factorial experiment.

| Strategy | Mean trip time (s) | Sample SD (s) | Mean P95 (s) | Mean completed trips | Mean stopped delay (s) |
|---|---:|---:|---:|---:|---:|
| Fixed | 128.30 | 3.55 | 316.67 | 577.67 | 85.44 |
| Adaptive | 106.40 | 3.77 | 266.00 | 629.00 | 61.38 |
| Routing | 113.22 | 6.33 | 247.42 | 694.00 | 56.73 |
| Cooperative | 119.54 | 3.24 | 287.50 | 629.33 | 71.51 |
| Pressure | 89.78 | 3.98 | 188.25 | 740.33 | 33.48 |

The pressure combination reduced completed-trip mean time by about 30.0% and mean stopped delay per entered vehicle by about 60.8% relative to fixed baseline; mean completion increased about 28.2%. These results reflect the specified simulation and do not imply that the same reduction is obtainable in a real city. Because incomplete trips are censored, travel time alone cannot measure the system-wide benefit. Completion, pending demand, active vehicles, and stopped delay must be interpreted together.

Raw data are in [urban-trials.csv](../results/urban-trials.csv). Reproduce with the Experiment CLI.

## 7. Phantom shockwaves

The ring is 400 m, 32 vehicles, equal initial spacing, matched speed variation, 100 s, braking pulse of -4 m/s² between t=10 and 12 on vehicle zero, human reaction 0.8 s, AV communication latency 0.1 s, seeds 42–44. Each step uses modular leader spacing and pre-step positions. Sampled trajectories are recorded once per second.

Human baseline mean speed across trials is approximately 4.10 m/s. With 50% cooperative adoption, mean speeds range from 4.78 to 5.15 m/s, and sampled speed deviation rises for two seeds. At 100% cooperation, mean speed ranges from 8.58 to 8.60 m/s with speed deviation near 1.02 m/s. Hard-braking event counts range 173–177 human, 57–98 mixed, and 13 all cooperative. These observations include different AV headways and reaction behavior, so they cannot isolate communication's contribution. The lap-time value is an estimate derived from mean speed rather than measured completed laps.

Raw data: [ring-trials.csv](../results/ring-trials.csv). The UI generates matched human and mixed space-time diagrams using genuine trajectory records.

## 8. Geographic import

The Santa Clarita sample is an OSM XML extract. The parser groups shared road nodes into junctions, preserves intermediate shape points, honors basic oneway tags, filters drivable highway classes, and uses explicit maxspeed/lanes where usable. Missing values have documented class defaults. The local metric projection is appropriate for this small region. Weak components are reported. The sample validation completed 800 ticks with invariants checked, with 132 junctions, 323 directed roads, four weak components, 300 requests, 45 completed, 189 active and 66 pending. Some pending OD pairs are unreachable. Geometric data are real, traffic behavior is simulated.

## 9. Metrics and benchmarks

Trip time is request-to-exit, including entry waiting. Mean, nearest-rank median and P95 use completed trips. Throughput is completed trips per simulated hour. The stopped-delay metric divides all accumulated sub-1 m/s vehicle-seconds by entered vehicles; this is not isolated intersection delay. Stop events cross from ≥0.5 to <0.5 m/s. Hard braking counts tick-level deceleration < -3 m/s² at prior speed ≥1 m/s. Distance is displacement sum. Congestion duration is aggregate road-seconds with at least one queued vehicle. Group travel means and road stopped times provide partial fairness diagnostics. Route time accumulates wall-clock routing computation; tick time is latest engine processing latency; heap use is total JVM heap minus free heap.

### Routing JMH

JMH 1.37, Java 24.0.1 (compiled for Java 21), Windows, Intel Core i7-8700K (6 cores, 12 logical processors), about 16 GiB installed RAM. One fork, 2 × 1 s warm-up, 3 × 1 s measurements. Searches corner to opposite corner on bidirectional 5, 20 and 40 grids.

| Grid | A* (μs/op) | Dijkstra (μs/op) |
|---|---:|---:|
| 5 | 3.812 | 2.407 |
| 20 | 94.727 | 88.256 |
| 40 | 479.035 | 489.214 |

Confidence intervals are broad, especially for the larger workloads. There is no demonstrated general winner. In this geometry many nodes share similar f-values, and the heuristic is limited by the fastest edge. A* may improve with a tighter provably admissible lower bound and sparse target neighborhoods. Raw JMH JSON and text are included.

### Scaling probe

Separate single-threaded fixed-signal runs followed by 200 timed ticks without snapshot serialization. Results represent actual active populations rather than the nominal target.

| Nominal target | Active start → end | Mean tick (ms) | P95 (ms) | Estimated JVM heap (MB, decimal) |
|---|---:|---:|---:|---:|
| 100 | 73 → 87 | 0.083 | 0.147 | 19.0 |
| 1,000 | 1,317 → 1,472 | 0.596 | 0.888 | 94.1 |
| 10,000 | 16,810 → 18,013 | 6.710 | 8.064 | 93.0 |

Heap figures depend on garbage collection state; they are not per-vehicle memory estimates. The probe excludes HTTP, serialization, rendering and network overhead. Routing, lane iteration and queued-demand retries scale with workload. The app's live deployment has lower resource limits. No 100,000-vehicle or parallel speedup claim is made.

## 10. Limitations and next research

- Driver parameters and demand are synthetic, with no empirical calibration or external SUMO comparison.
- Intersection reservations, instant lane changes and safety clamps omit detailed turn trajectories, continuous lateral motion, yellow phases, pedestrian traffic, road grade, vehicle-body occupancy across links and some road restrictions.
- Cooperation uses preceding-vehicle feed-forward and tighter headways, no full delayed packet protocol, cooperative merge negotiation or intersection scheduling. No prediction model is trained.
- Pressure controller is a heuristic, not the full network optimization theorem.
- Ring has uniform initial spacing. Variability is across seeds and speeds. It has no configurable nonuniform starting positions.
- OSM topology can include disconnected and malformed boundary segments. Turn restriction relations, lane-specific signals and traffic counts are not represented.
- Road and group fairness metrics are descriptive. More rigorous delay attribution, per-OD fairness and per-trip survival analysis remain future work.
- Experiments compare a complete strategy bundle. Use a factorial design to estimate causal component effects and add more trials.
- Fixed single-threaded scheduler; no parallel engine benchmark or claim. Add profiling, partitioning and deterministic transfer resolution before comparing.
- Scene state is shared across connected users; production multi-user isolation, TLS configuration, distributed quotas and deeper database integration tests remain open.
- Docker/PostGIS configuration is supplied but was not exercised locally because Docker is unavailable.

The implementation is a portfolio-ready research prototype with verifiable algorithms and measurements. It is not a calibrated traffic engineering forecast or a validated production deployment.


The JMH text transcript has its user-specific Maven cache path redacted. Numerical data are retained in the raw JSON.
