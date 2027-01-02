# FLOW · Traffic simulation and signal optimization

[![FLOW CI](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/ci.yml) [![Daily corridor research](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/daily-research.yml/badge.svg)](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/daily-research.yml)

**How much congestion can we reduce on the roads we already have?** FLOW simulates individual vehicles, then replays the same trips under different signal controllers or driver mixes. A standalone Java 21 engine powers both the interactive maps and reproducible experiments.

[Explore 580 simulation runs](results/corridor/) · [See how the engine works](docs/ARCHITECTURE.md) · [Browse daily experiments](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/daily-research.yml)

![Synchronized human and self-driving simulations across three lights on Lyons Avenue](docs/screenshots/lyons-corridor.png)

## One corridor, two questions

In **Scenarios → Santa Clarita → Lyons Avenue corridor**, select a morning or evening peak. Choose **Compare signals** to change the lights or **Compare self-driving cars** to change the drivers. Press **Play both**. Select any of the three intersections to zoom both maps, then click a road to inspect its queue and wait history.

| Test at modeled morning demand | Trips completed in 10 minutes | Mean stopped wait | Still waiting to enter |
|---|---:|---:|---:|
| Fixed lights, human drivers | 286.0 | 156.8 s | 116.7 |
| Adaptive lights, human drivers | 283.2 | 155.3 s | 97.3 |
| Fixed lights, 50% self-driving | 304.5 | 146.8 s | 98.8 |

These averages come from ten matched seeds per row. Adaptive lights admitted more traffic but finished slightly fewer trips. The modeled self-driving mix improved both measures. [Review assumptions and raw data](results/corridor/) before generalizing. The [earlier five-seed study](docs/LYONS.md) provides a separate comparison.

<details>
<summary>Earlier synthetic grid experiment</summary>

In the original bundled-strategy experiment on the included 4 × 4 synthetic grid, three 600-second trials per strategy at 1.5 vehicles/s produced the following results. Each trial generated 900 requests. These are model observations, with different autonomous adoption between baseline and intervention scenarios.

| Strategy | Mean completed-trip time (s) | Sample SD (s) | Trips completed | Mean stopped delay (s) |
|---|---:|---:|---:|---:|
| Fixed-time, human | 128.30 | 3.55 | 577.67 | 85.44 |
| Adaptive signals | 106.40 | 3.77 | 629.00 | 61.38 |
| Dynamic routing | 113.22 | 6.33 | 694.00 | 56.73 |
| Cooperative vehicles | 119.54 | 3.24 | 629.33 | 71.51 |
| Pressure-inspired combined control | 89.78 | 3.98 | 740.33 | 33.48 |

See [technical report](docs/TECHNICAL_REPORT.md) for the protocol, limitations and raw results.

</details>

## Application preview

![McBean and Valencia with green movement guides, live queue counts and signal state](docs/screenshots/operations.png)

[Phone layout](docs/screenshots/operations-mobile.png) · [Original layout gallery](docs/screenshots/junction-catalog.png) · [Scenario library](docs/screenshots/scenario-library.png) · [Optimization](docs/screenshots/optimization.png) · [Experiments](docs/screenshots/experiments.png) · [A/B analysis](docs/screenshots/analytics.png) · [Shockwaves](docs/screenshots/shockwaves.png)

### Explore the research

Open **Research → Lyons Avenue**. Choose the peak period and traffic demand, then pick a question. Click a bar to compare it with the first row. The graphs show trips and waiting side by side. Change the second graph to inspect queues, pending vehicles or travel times. Expand the tables for setup averages and individual matched seeds. The full driver-by-controller matrix is available at 100% demand.

**Watch side by side** replays one specific seed from the ten behind a bar. Pick a seed above the graphs or press **Watch** on an individual matched run. The left map keeps fixed lights for signal comparisons or human drivers for driver comparisons. The right map uses the selected setup. Both start empty with the same peak period, demand and requested trips. Pause, change speed or zoom into a junction on both maps together. Returning to results closes the isolated replay and preserves the study controls.

Replay uses the [batch configuration](engine/src/main/java/flow/LyonsCorridor.java) and reruns the current engine for 600 simulated seconds. At completion it checks both sides against the selected feed snapshot for finished trips, stopped wait, queue per road, pending entries, mean travel time and 95th percentile travel time at CSV precision. A warning flags discrepancies if the engine or data have changed. Playback covers reference and published update trials on Lyons Avenue. Archived aggregate studies and personal jobs remain separate.

**Earlier studies** covers 15 archived studies. **My experiments** lists runs saved on this server and opens their detailed graphs in Analytics.

The tab reads a bundled snapshot and checks the [public feed](frontend/public/research.json) every five minutes while visible, on returning to the tab and after reconnection. Only [qualifying updates](results/corridor/README.md) replace a profile's latest batch. The original reference stays selectable. Daily reports remain available in GitHub Actions. The browser retains the last valid download locally. No local simulation data is sent to GitHub. Regenerate the feed with Node.js 24 using `node scripts/research.mjs` from the repository root after changing published datasets.

### Compare signal controllers live

In **Operations**, select **Compare signals** on a signalized network, choose **Adaptive** or **Max pressure**, then select **Play both**. Two fresh simulations share the applied geometry, incidents, demand, seed and driver settings. The maps move together when you pan or zoom. Compare live queues, stopped seconds per entrant and completed trips at the same simulation time. **Turn comparison off** returns to the original Operations view.

### Read a junction

1. Open **New scenario**, search for **Valencia**, load the AM profile and run at 1×. **Junction** frames the signal. **Fit network** reveals the full approaches. Expand the map for a closer view and press Escape to return.
2. Follow the green guides through the intersection. They show permitted movements to the preferred receiving lanes. A car may take a different available lane or wait for another vehicle to clear. **Paths** adds connector previews and current crossings. The full key below playback explains driver colors, road overlays and vehicle rings.
3. Compare the orange queue bars. Each number is the current queue on that road, with the longest displayed queue filling its bar. Select a row to inspect the road. For a single signal, the monitor shows remaining green time when scheduled and elapsed phase time otherwise.
4. Check the trend beside each metric. Each chart uses its own vertical scale and up to 180 received snapshots, spaced by simulation time. On a phone, swipe the metrics strip to see more. The dashboard reports simulation output even when traffic demand comes from historical counts.
5. In **Experiments**, lock baseline A, change the draft B and run a controlled comparison. The [example analysis](docs/screenshots/analytics.png) compares fixed and adaptive timing over three matched seeds with human drivers. Change is relative to baseline A. The table reports absolute differences and uses a dash for missing values or undefined percentages.

In five newer isolated A/B experiments at two requests/s, dynamic routing increased mean completed trips on the small grid from 659.67 to 728.00 and reduced stopped delay from 108.12 to 91.14 seconds. Pressure-based control in the heavily oversaturated four-way layout reduced completed trips from 161.67 to 133.00, demonstrating that optimization can be workload-dependent. More paired results, actual decision counts, performance probes and modeling limits appear in the [overhaul report](docs/OVERHAUL_REPORT.md).

## Start locally

Stack: Java 21, Spring Boot 4.2.1, React 19, TypeScript, Vite, MapLibre GL JS, optional PostgreSQL/PostGIS and WebSockets. Requirements: Java 21 or newer, Maven 3.9+, Node 22+ and pnpm 11. On Windows, the supplied launcher can fetch Maven into the project's ignored local tool directory if needed.

```powershell
# Windows; run from the project directory
.\start-local.ps1
```

Open http://localhost:8080. The launcher uses the built server and frontend if present. Use `-Build` to rebuild after editing source. Stop the server with Ctrl+C.

For development in two terminals, from the project root:

```sh
mvn -B verify
java -jar server/target/server-1.0.0.jar
```

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Open http://localhost:5173. Vite proxies HTTP and WebSocket traffic to the Spring API.

### Containers

Copy `.env.example` to `.env` and set a unique password, then run:

```sh
docker compose up --build
```

Open http://localhost:8088. Compose defines Nginx, the Spring service and PostgreSQL/PostGIS. The default standalone configuration writes completed experiment records to `data/experiments` locally. The database configuration uses a private database network and a GiST index on imported network bounds. Production deployment needs a TLS-enabled reverse proxy and a decision about isolating shared simulation workspaces.

Docker/PostGIS were unavailable in the development environment. The Compose deployment has source configuration and migrations but requires runtime validation on a Docker host.

## First experiment

1. Open **Scenarios** and load the recommended four-way signalized intersection.
2. In **Operations**, run at 1× or ½×, then increase demand using the numeric field or slider and **Apply demand live**. Click a congested road and examine measured queues and the inferred contributing factors.
3. Open **Optimization**, select adaptive signals (or another independent algorithm), inspect its settings and apply a restart. The live map shows approach signals and actual recent decisions.
4. Click **Compare with traditional baseline** for paired runs on the same graph. Use **Experiments → Independent A/B comparison** to compare two layouts or custom settings. Export the results from Analytics.

## Explore

- **Operations** — start, pause, single-step, choose playback from ¼× to 16×, toggle layers, inspect roads/vehicles/junctions, and add or clear incidents. The map interpolates measured vehicle positions and draws directional car symbols, lane markings, stop lines, signal approaches and a color key. Road inspector supports a lane-expansion variant.
- **Scenarios** — twelve graph-based layouts, including signalized, stop, yield and uncontrolled intersections, a single-lane roundabout, highway merge and lane reduction, grids and arterial corridors, plus the separate phantom-jam lab. Previews reflect actual graph geometry.
- **Optimization** — independent signal, routing and cooperation policies, expandable configuration and technical details, real decision events, presets, baseline and ablation comparisons.
- **Experiments** — advanced scenario settings, independent paired A/B comparisons, the legacy five-strategy comparison and the ring-road disturbance laboratory.
- **Analytics** — trial means, sample variability, completed and pending trips, travel-time distributions, driver-group metrics, space-time diagrams and CSV/JSON export.
- **Diagnostics** — tick compute time, JVM heap estimate, route timing, communication events, connectivity and conservation.
- Use **Import OSM XML** to load [the Santa Clarita sample](examples/santa-clarita.osm). Geometry is derived from OpenStreetMap. Vehicle demand and signal schedules are synthetic. Save/load scenario JSON to reproduce the initial configuration and incidents.

## Source architecture

```mermaid
flowchart LR
  U[React / MapLibre] <-->|REST and WebSocket| S[Spring Boot service]
  S --> E[Simulation engine]
  E --> G[Directed network and routing]
  E --> M[Vehicle dynamics and signal control]
  S --> J[Bounded experiment executor]
  J --> E
  J --> H[(Local JSON or PostgreSQL)]
  O[OSM XML] --> G
  C[CLI / JUnit / JMH] --> E
```

| Component | Source |
|---|---|
| Scenario catalog | [ScenarioCatalog.java](engine/src/main/java/flow/ScenarioCatalog.java) |
| Independent optimization policies | [Optimization.java](engine/src/main/java/flow/Optimization.java) |
| Directed weighted graph | [Network.java](engine/src/main/java/flow/Network.java) |
| Dijkstra, A*, alternatives | [Router.java](engine/src/main/java/flow/Router.java) |
| IDM behavior profiles | [Driver.java](engine/src/main/java/flow/Driver.java) |
| Movement, clock, signals, lane changes, route updates, metrics | [Simulation.java](engine/src/main/java/flow/Simulation.java) |
| Ring lab | [RingExperiment.java](engine/src/main/java/flow/RingExperiment.java) |
| OSM XML | [OsmImporter.java](engine/src/main/java/flow/OsmImporter.java) |
| Comparison and reproduction | [Experiment.java](engine/src/main/java/flow/Experiment.java), [ResearchCli.java](engine/src/main/java/flow/ResearchCli.java) |
| Scheduling, bounded execution | [LiveService.java](server/src/main/java/flow/server/LiveService.java) |
| Real-time publishing | [SocketConfig.java](server/src/main/java/flow/server/SocketConfig.java) |
| HTTP contracts | [FlowController.java](server/src/main/java/flow/server/FlowController.java) |
| Frontend | [frontend/src](frontend/src/) |

## Verify & reproduce

```sh
mvn -B verify
java -cp engine/target/classes flow.Experiment
java -cp engine/target/classes flow.ResearchCli ring
java -cp engine/target/classes flow.ResearchCli osm examples/santa-clarita.osm
java -Xmx2g -cp engine/target/classes flow.ResearchCli scale
```

For an engine-only verification without Maven or third-party libraries, with Java 21+:

```powershell
New-Item -ItemType Directory -Force .engine-checks | Out-Null
javac --release 21 -d .engine-checks (Get-ChildItem engine/src/main/java/flow/*.java).FullName engine/src/test/java/flow/EngineChecks.java
java -cp .engine-checks flow.EngineChecks
```

Routing JMH (Linux/macOS, run from root after `mvn test-compile`):

```sh
mvn -f engine/pom.xml dependency:build-classpath -Dmdep.outputFile=target/classpath.txt
java -cp "engine/target/classes:engine/target/test-classes:$(cat engine/target/classpath.txt)" org.openjdk.jmh.Main RoutingBenchmark
```

On Windows, use semicolon-delimited classpath:

```powershell
mvn -f engine/pom.xml dependency:build-classpath '-Dmdep.outputFile=target/classpath.txt'
$deps=(Get-Content -Raw engine/target/classpath.txt).Trim()
java -cp "engine/target/classes;engine/target/test-classes;$deps" org.openjdk.jmh.Main RoutingBenchmark
```

Browser interaction test while the backend runs on port 8080:

```sh
cd frontend
pnpm exec playwright test
```

Full verification runs on pushes, pull requests and daily at 11:17 UTC. It also checks that the published tables match the raw data. Failed runs retain test diagnostics for seven days. The [separate research workflow](.github/workflows/daily-research.yml) runs at 13:37 UTC and only commits [material changes](results/corridor/README.md).

The Playwright config defaults to installed Chrome. The CI workflow runs Maven verification, type/unused-symbol checking, dependency audits and browser integration tests. Set FLOW_BROWSER_CHANNEL to the supported alternative browser channel, or install Chrome for Testing with Playwright.

## Documentation

- [Implementation plan](docs/IMPLEMENTATION_PLAN.md)
- [Optimization and interface overhaul report](docs/OVERHAUL_REPORT.md)
- [Current status and boundaries](PROJECT_STATUS.md)
- [Technical report](docs/TECHNICAL_REPORT.md)
- [Architecture, data model, API and ADRs](docs/ARCHITECTURE.md)
- [Study guide](STUDY_GUIDE.md)
- [Release readiness review](docs/RELEASE_REVIEW.md)
- [Raw experiment, benchmark and map validation evidence](results/)

License: [MIT](LICENSE). OpenStreetMap extract is separately governed by the ODbL and attributed in the application and [example notes](examples/README.md). External open-source dependencies retain their own licenses.

## Historical-demand and measurement laboratory

Open **Scenarios → Santa Clarita** and pick one of seven intersections or the connected Lyons Avenue corridor. Six have morning and evening traffic counts from April 11, 2017. Each card uses the same scale for vehicles per hour. Choose **Morning** or **Evening**, then **Load scenario** for a single run or **Compare signals** for a paused, matched pair. The simulator samples reported turning movements and initializes the observed aggregate flow. Junction centerlines use simplified OpenStreetMap geometry; the signal timing and movement-level geometry are modeled. In **Experiments**, explicitly lock the current configuration, change strategy or vehicle behavior, and run matched-seed comparisons. Analytics includes queue exposure, stopped-time, blocked demand, travel reliability, utilization, approach waiting, and CSV/JSON export. See the [measurement definitions, source and limitations](docs/PERFORMANCE_ANALYTICS.md).

## Connected intersection laboratory

FLOW now includes actual time-stepped lane-to-lane crossing trajectories, dedicated turn lanes, modeled protected opposing-left and through/right signal stages, geometric conflict reservations, and an optional connector-path overlay. The library includes McBean at Valencia, Magic Mountain and Newhall Ranch, Lyons at Wiley Canyon, Orchard Village and Newhall Avenue, and Orchard Village at Wiley Canyon. McBean at Newhall Ranch uses hypothetical demand. The [90-trial controlled study](docs/INTERSECTION_MOVEMENTS.md) reports strategy-specific improvements and regressions, with raw and summarized result files.
