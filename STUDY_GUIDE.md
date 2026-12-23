# FLOW study guide

The project's most important logic is owned by the FLOW codebase. Spring Boot supplies HTTP, lifecycle and WebSocket infrastructure. MapLibre supplies visualization and interaction. PostgreSQL/PostGIS provides persistent relational/geospatial storage. JUnit, JMH and Playwright provide verification tools. None of these libraries computes FLOW vehicle motion or shortest paths. The implementation and first documentation were generated with AI assistance. To make an honest portfolio claim, study, change, test and explain the algorithms yourself.

## Foundations

- Graph theory, directed adjacency lists, priority queues, relaxation, shortest-path trees, graph connectivity, and asymptotic complexity.
- Numerical integration, units, velocity and acceleration, control feedback, saturation, stability, following distances and stochastic sampling.
- Concurrency, mutual exclusion, memory visibility, immutable records, executor queues, backpressure, network sockets and serialization.
- Descriptive statistics, experimental controls, survivorship bias, repeatability, random seeds, confidence intervals and profiling.
- Geospatial projection, polyline length, OSM tags, topology, spatial indexes and data validation.

## Walkthroughs

1. **Network.java** — Identify how road IDs link immutable junctions. Trace a bidirectional edge and its two independent lane sets. Compute weak components and discuss strongly connected routes.
2. **Router.java** — Follow a heap entry through stale-entry rejection and predecessor reconstruction. Prove why the straight-line heuristic scaled by minimum seconds per projected meter is admissible. Test a case where it becomes zero.
3. **Driver.java** — Plot IDM acceleration as a function of spacing with speed held constant. Explain desired dynamic gap, target speed and reaction sampling.
4. **Simulation.java** — Trace spawn, signal update, lane-change decision, per-lane motion, route invalidation, crossing reservation and transfer commit. Identify the code that prevents invalid positions and overlapping lane occupants.
5. **Simulation.java signalUpdate** — Explain queues, age, red-time aging, clearance, fixed/adaptive/pressure modes. Compare pressure-inspired scoring with a full movement-level pressure controller.
6. **RingExperiment.java** — Draw one update's pre-step ring positions, calculate the modular leader gap, and trace a disturbance through the synchronous arrays.
7. **LiveService.java + SocketConfig.java** — Explain synchronization and capture of immutable network for a background experiment. Identify the backpressure behavior and test a reconnect.
8. **Experiment.java + ResearchCli.java** — Reproduce the CSV, compare means and dispersion, and explain bias from incomplete trips.
9. **OsmImporter.java** — Explain how shared OSM node IDs become junctions, where shapes are kept, and where direction, speed and lane assumptions enter.

## Interview questions

- Why can A* use a different expansion order and still return the same path cost?
- Why is an arbitrary congestion-dependent heuristic dangerous?
- What is the effect of rerouting all vehicles simultaneously? How can hysteresis help?
- What is a simulation invariant? Show a property that detects lost or duplicated vehicles.
- What does vehicle conservation guarantee? Does it prove physically realistic car-following?
- How does a controller ensure a low-volume approach gets service? Under which workload does it fail?
- Why are completed travel-time averages censored? How would you compare two strategies fairly?
- Where does the simulation's single writer end? How can a slow socket affect the scheduler?
- What does an average 6-ms tick prove about throughput? What is missing from that measurement?
- How would multi-threaded road partitions safely exchange transfer intents?
- Why must lane changes consider a new follower?
- How would you verify whether OSM speed and lane tags are plausible?

## Exercises

1. Implement a decrease-key indexed heap and benchmark it against lazy duplicate entries with the same requests.
2. Add directed strongly connected components and report unreachable OD demand without routing every retry.
3. Implement full MOBIL acceleration externalities for both affected followers, with cooldown. Re-run collision tests.
4. Replace the latency threshold with deterministic delayed V2V messages and packet loss. Add a failure-mode test.
5. Implement movement-level phase conflicts with explicit turn geometry. Validate no conflicting turns are active.
6. Add a route-hysteresis sweep across traffic demand levels. Record completion, queueing and path changes.
7. Calibrate IDMs with an openly licensed trajectory dataset or SUMO scenario. Compare against the out-of-sample behavior.
8. Add trip-censoring analyses and completed-plus-pending dashboard metrics across ten pre-selected seeds.
9. Add bounded parallel candidate computation without parallel state mutation. Compare JMH and invariant results.
10. Add a database integration test with Testcontainers and verify history recovery after a connection outage.

For ownership, submit each independently completed exercise as a small Git commit with an explanation of the hypothesis, code, test, measured outcome and limitation.
