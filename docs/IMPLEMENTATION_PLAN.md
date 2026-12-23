# FLOW implementation plan

1. Establish Java 21-compatible independent engine and deterministic validation harness, using JDK 24 locally and release 21 bytecode.
2. Implement a directed graph, shortest paths, congestion weights and incident handling.
3. Build fixed-step microscopic movement with safe lane occupancy, signal scheduling, demand, and metrics. Validate invariants and repeatability.
4. Add fixed, adaptive, pressure, routing and coordinated strategies plus a separate ring-road experiment.
5. Add offline grid and OSM XML import, then API, live snapshots and experiment export.
6. Deliver React/TypeScript operations, experiment, analytics and diagnostics views.
7. Run local controlled experiments, document findings and deployment.

Environment: empty project directory, Java/Javac 24, Node 24, pnpm; Maven, Docker and npm commands absent. Target Java 21 with Maven configuration and provide a dependency-free engine verification path. Use a personal-development server with bounded workloads and container configuration for reproducibility.

Accuracy priorities: fixed deterministic demand generation; collision-free occupancy; explicit accounting of waiting, active and exited vehicles; measurements derived from events. Results describe the modeled network only. Each work package is verified before expanding scope.
