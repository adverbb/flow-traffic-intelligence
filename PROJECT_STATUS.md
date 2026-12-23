# Project status — release candidate

## Implemented and verified

- [x] Environment inspection, implementation plan and architecture decisions.
- [x] Independent Java 21-targeted microscopic simulation with conservation and movement invariant checks.
- [x] Directed graph, Dijkstra, A*, dynamic weights, bounded rerouting and alternative route generation.
- [x] Driver profiles, IDM, simplified MOBIL lane changes, fixed/adaptive/pressure-inspired strategies, cooperative feed-forward and bounded platoons.
- [x] Deterministic demand, scheduled demand peaks, isolated ring-road shockwaves, road incidents and scenario/infrastructure variants.
- [x] Santa Clarita OSM sample, local projection, road direction, geometry, lanes/speed assumptions and connectivity report.
- [x] Spring Boot API, generation-tagged WebSocket snapshots, bounded experiment execution and React/TypeScript/MapLibre workspaces.
- [x] Local JSON experiment persistence, CSV and JSON results export, scenario save/load, actual screenshots.
- [x] Controlled 15-trial urban comparison, nine ring trials, routing JMH and actual single-thread scaling probe.
- [x] README, technical report, study guide, API/model documentation, CI configuration and MIT license.
- [x] Dependency remediation during release review, upgrading Spring Boot and transitive packages; release OSV and frontend audit clean.

## Configured; runtime validation pending

- Docker Compose, PostgreSQL/PostGIS integration and production image health checks. Docker was unavailable locally; local file persistence was exercised.
- GitHub Actions workflow is included; remote execution will occur after publication.

## Known research and engineering limits

- No calibrated real-world traffic demand or SUMO validation. OSM geometry is real; traffic is synthetic.
- Pressure-inspired signal model and cooperative feed-forward are simplified research controls. Turn geometry, negotiated cooperative merges, exact packet latency, detailed lane-change trajectories and movement-level max pressure are future work.
- Travel time based on completed trips is censored. Interventions in the supplied experiment also change AV adoption, so the comparison cannot isolate each strategy's causal effect.
- No vehicle parallelism or 100,000-vehicle benchmark claim. The engine uses a conservative single writer; measurements distinguish compute from transport/rendering.
- Shared live workspace, bounded execution and server-side limits; deployment on a public host requires multi-user isolation or a deliberately shared demo, TLS, and container validation.
- Modern browser WebGL support is required for the map. The road table and controls remain available when WebGL fails.

See docs/TECHNICAL_REPORT.md for assumptions and measurement definitions, docs/ARCHITECTURE.md for API and design choices, and results/ for observed data. The research prototype can be reproduced locally independently of the database.
