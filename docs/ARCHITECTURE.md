# Architecture and interfaces

## Responsibilities and ownership

The engine module has no runtime dependencies beyond the Java standard library. Network is immutable structurally. Router accepts a nonnegative edge cost function. Simulation owns mutable per-lane state, pending demand, signal counters, incident records, metrics, and a bounded recent event list. Snapshots contain immutable records and lists. The ring lab is independent of road-network simulation and uses simultaneous candidate updates.

LiveService serializes mutations and snapshots with its monitor. The scheduler runs a bounded number of steps per invocation, with no parallel mutation of the engine. A dedicated single-thread executor permits one controlled comparison at a time on a captured immutable network. ConcurrentHashMap publishes completed jobs. SocketConfig sends at most one outstanding snapshot per connection from a four-thread pool. Slow connections skip intermediate snapshots. A fixed buffer limit and connection limit bound outstanding work. The current map is shared across users of one deployment. The default standalone service binds to loopback; the Compose service binds to the private container network.

## Domain model

| Entity | Identification and fields | Relationships |
|---|---|---|
| Junction | id; projected x, y | incoming/outgoing roads, optional signal |
| Road | id; ordered from/to; length; speed; lanes; shape | junctions, vehicles, incident, optional downstream signal |
| Vehicle | monotonic request id; route; lane; front position; speed; acceleration; driver; destination; stopped time | current road, destination, ordered route suffix |
| Incident | road id; severity; closed | speed multiplier, entry restriction, dynamic route cost |
| Signal | junction id; phase index; age; clearance; per-approach red time | exactly one incoming road permitted |
| Scenario | config; graph; incidents | saved initial conditions and seed |
| Experiment | UUID; request; graph; ordered trial metrics | each trial uses a strategy and seed |
| Snapshot | tick; simulated time; immutable entity views; metrics; recent events | live UI and export |
| Ring result | experiment config; sampled trajectory points; summary measures | no dependency on urban network |

Local persistence stores one JSON file per completed comparison with a temporary file followed by atomic rename. The database mode persists the request, result, network, and geospatial bounding box in an experiments table. The first SQL migration initializes PostGIS with a GiST bounds index. The store loads up to 20 recent completed records on startup. Live simulation state is transient. Scenario export saves initial conditions rather than current individual vehicle positions or RNG state.

## API

Base path /api. JSON request/response except OSM multipart. Validation errors return HTTP 400 and an error message. Unexpected exceptions use Spring's server error handler.

| Method and path | Request | Response |
|---|---|---|
| GET /state | — | network, config, snapshot, running, speed, source |
| POST /reset | {config, size} | new synthetic grid state |
| POST /control | {running, speed} | playback state |
| POST /step | empty | advanced one 0.25-s tick |
| POST /incidents | {road, severity, closed} | new snapshot |
| DELETE /incidents?road=ID | — | incident removed |
| POST /osm | multipart file | imported network state |
| GET /scenario | — | initial graph, config, incidents |
| POST /scenario | saved scenario JSON | initialized state |
| POST /infrastructure?road=ID | — | new network with one additional lane, reset |
| POST /experiments | {ticks,trials,seed,demand,autonomy} | job id and status |
| GET /experiments/{id} | — | job status and measured trials |
| GET /experiments | — | recent jobs |
| POST /ring | ring configuration | trajectories and measured summary |
| GET /actuator/health | — | service health |

WebSocket /ws publishes JSON frames containing a snapshot, generation number and playback state up to ten times per real second when connected. A slow consumer can miss snapshots. History charts reflect the delivered samples, with no promise of every internal event. The frontend interpolates authoritative vehicle positions between snapshots at up to 60 visual frames per second (30 for larger active populations), with no extrapolation. Playback defaults to 1× and supports 0.25× to 16×. The service accumulates elapsed time to schedule fixed 250-ms simulation ticks evenly. The client rejects stale generation frames, refreshes network metadata on generation changes, falls back to periodic HTTP if the socket disconnects and attempts reconnection.

### Configuration constraints

- Live synthetic grids from 2 to 12 nodes per side and imported/saved networks up to 4,000 directed roads. OSM upload up to 5 MB and 20,000 raw nodes.
- Live total demand at most 8 vehicles/s, including peak multiplier; CPU benchmark CLI has higher engine-level limits. Live horizon 1,800 simulated seconds.
- One pending comparison job; maximum five trials per strategy with 2,400 ticks per trial; 20 recent jobs retained in memory.
- Ring up to 150 vehicles, 300 simulated seconds, one concurrent API execution.
- Standard same-origin WebSocket. Nginx rate-limits API traffic by IP. Database credentials come from the environment. Public deployment with multiple users needs isolated workspaces or authentication-based quotas.

## Architecture decisions

### ADR 1 — deterministic fixed-step integration
Chose 250 ms ticks. The lane model needs regular interactions with braking and following. A discrete-event engine could reduce idle processing but requires difficult prediction and invalidation of neighboring trajectories. A fixed-step scheduler offers straightforward deterministic ordering and testing. Sub-step speed and acceleration estimates are approximate.

### ADR 2 — graph-first geography
Chose compact junction/road records and local metric projection. Road lengths derive from OSM shapes. This supports offline reproducibility and direct admissible routing. It limits geographic extent and omits detailed turn restrictions, grade separation, signal tags and lane geometry.

### ADR 3 — single writer, immutable snapshots
The engine stays single-threaded. Cross-lane reservations and signal transitions are order dependent. A parallel implementation would require deterministic barriers and conflict reconciliation. The service parallelizes only independent comparison jobs and WebSocket deliveries.

### ADR 4 — separate experiment and live pathways
The live loop is interactive. Batch trials construct fresh engines with deterministic seeds, fixed episode length and matching request generation. This prevents a live operator changing the experimental network in the middle of a run.

### ADR 5 — bounded control model
Pressure-inspired signals, IDM, and MOBIL-inspired changing were chosen for interpretable baseline comparisons. The experimental implementation does not rely on learned policy or a traffic-simulation dependency.

### ADR 6 — optional persistence
A filesystem store enables local use without PostgreSQL. PostgreSQL/PostGIS supports durable historical records, JSON configuration and spatial bounds. The application does not require an external map tile service.


### ADR 7 — independent optimization configuration

The Optimization record is a strongly validated policy schema separate from the legacy strategy enum. Legacy constructors derive equivalent defaults so old experiments remain reproducible. Each new variant selects its own signal controller, routing cost, search algorithm and cooperation settings independently. The simulation remains the only authority for position and conflict-zone safety.

A new supported controller should specify its required graph and vehicle inputs, validated settings, decision interval, conflict constraints, metrics and events. For example, `Optimization.standard(MAX_PRESSURE, DYNAMIC, ASTAR, true, false)` composes pressure control, dynamic routing and cooperative following with conventional lane changing. New policies are exposed through typed React controls, not arbitrary executable scripts. Test each policy in matched scenarios, including failure cases and invariants, before adding it to the workspace.

Scenario catalog previews use the exact Network records used by the engine. Explicit terminal sourcing, approach priority, STOP/YIELD/UNCONTROLLED rules and modeled signal availability are stored in the graph rather than implied by its visual appearance. Infrastructure edits reconstruct the graph and only replace the live simulation after validation succeeds.
