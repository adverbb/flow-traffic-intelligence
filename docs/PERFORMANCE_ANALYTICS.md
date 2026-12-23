# Performance analytics and Santa Clarita demand

> Archived model report. The [lane-connected intersection revision](INTERSECTION_MOVEMENTS.md) supersedes the abstract crossing reservation, adds measured traversal time, and introduces new strategy comparisons. Values below describe the previous engine version.

## Reproducing an experiment

1. Open Scenarios and select McBean Parkway × Valencia Boulevard (AM or PM). Load the scenario. The historical total arrival rate and turning-movement distribution initialize the simulation.
2. Choose the fixed-time signal strategy and apply it. Open Experiments and lock the applied baseline. The lock captures the topology, OD weights, initial incidents, signal and vehicle configuration, seed, and demand profile. Baseline signal timing is modeled.
3. Change the strategy or vehicle configuration in Experiments or Optimization. Keep the same road network, demand rate, and demand pulse. Use Run controlled comparison for up to five paired trials, 10–600 simulated seconds each. Each pair uses the baseline seed plus the trial index. Both variants restart from an empty network; initial incidents can differ as an experimental treatment.
4. Open Analytics for combined outcomes and signed B−A changes. Lower waiting, queue, stops and travel time usually indicate improved efficiency; higher throughput is preferable. Inspect pending and active demand together with completed trips. Export JSON for complete per-seed values, configuration and approach-level records; CSV exports scalar outcomes. Saved jobs retain the captured baseline and experiment configuration even after replacing the session baseline. The current lock is saved atomically to `data/locked-baseline.json` and reloaded after server restart. In Docker the workspace volume preserves the file. The experiment history lists up to 20 saved results; JSON exports preserve complete older results.

## Metric definitions

| Measurement | Definition and observation population |
|---|---|
| Waiting / entrant | Vehicle-seconds below 1 m/s divided by admitted vehicles, including active vehicles' observed waiting. Pending demand is reported separately. |
| Travel mean, median, P95 | Request to network exit for completed trips, including time waiting for admission. Quantiles use nearest rank. No completed trip gives an unavailable observation in the controlled comparison. |
| Travel variability | Sample standard deviation of individual completed trip times within a run; at least two trips needed. Between-seed mean travel SD is a separate statistic. |
| Throughput | Completed trips divided by elapsed simulated seconds, scaled to an hour. It is an episode rate. |
| Mean speed | Distance traveled divided by total in-network vehicle-seconds. |
| Total stopped vehicle-hours | In-network vehicle-seconds at speeds below 1 m/s divided by 3,600. A measured stopped-delay proxy; moving delay and pending time are excluded. |
| Road-speed time loss | Sum of positive step time minus distance divided by posted road speed, in vehicle-hours. Includes acceleration, traffic, incidents and signals; a modeled ideal-speed deficit. |
| Demand entry waiting | Total pending-request vehicle-hours, including capacity and route availability. |
| Peak network queue | Maximum total post-step queue across all directed roads. |
| Mean road queue | At each step, count all vehicles below 1 m/s at the post-step positions; average over elapsed time and directed roads. |
| Peak road queue | Largest observed count on any single directed road. |
| Stopped share | Percentage of aggregate in-network vehicle-time below 1 m/s. |
| Stops / entrant | Transitions from at least 0.5 m/s to below 0.5 m/s divided by admitted vehicles. |
| Congestion duration | Network seconds with any post-step queue; road-seconds are also retained and may exceed the episode length. |
| Nominal lane utilization | Time-weighted in-network vehicle count divided by total nominal graph storage (one space per 7 m per lane). This is a storage proxy and can exceed 100% in dense traffic. |
| Capacity-blocked entrants | Count of distinct demand requests that encountered a full entry lane set at least once. Requests with no route are not classified as capacity-blocked. This count includes requests that later enter. |
| Excessive delay | Share of completed requests with trip time greater than 150% of the ideal shortest travel-time path at road speed limits, excluding signals/traffic. Includes admission waiting; a comparative threshold rather than an official service standard. |
| Maximum approach wait | Maximum accumulated stopped time by a vehicle on each directed road, including active vehicles. Resets on transition to a new road. |
| Near-idle vehicle-hours | Observed vehicle-time below 0.5 m/s, divided by 3,600. Engine state does not identify running engines or electric vehicles. |

The simulation uses an abstract conflict reservation at junction boundaries, so physical intersection crossing duration cannot be measured credibly yet. No fuel or emissions model is supplied. Results are finite-horizon and completed-trip samples can be biased when a strategy leaves many unfinished requests. Percentage change is unavailable for zero baseline denominators. Paired repetitions reduce seed dependence but do not establish statistical significance. Identical configuration and seed produce identical traffic outcomes, excluding runtime/system measurements.

## Historical data provenance

The City of Santa Clarita hosts a transportation impact study (Appendix E, pages 67–68) containing National Data & Surveying Services project 17-5217-004, April 11, 2017. [Original report](https://santaclarita.gov/wp-content/uploads/sites/42/migration/Appendix%20E_TIS_11-20.pdf#page=67).

The source records McBean Parkway and Valencia Boulevard as signalized, with peak-hour turning counts and lane-group counts. The AM period is 7:30–8:30 (5,851 recorded non-U-turn movements) and PM is 16:45–17:45 (7,350). The normalized factual counts in `HistoricalIntersection.java` define twelve directed OD weights in each profile; admission uses seeded weighted sampling so the expected shares match the source while realized counts vary. The two lane-group observations on McBean are 2 left, 3 through, 2 right per inbound approach; Valencia has 2 left, 3 through, 1 right. Inbound aggregate lane totals are modeled from these observations. U-turns are excluded. The catalog presents the exact historical input counts separately from simulated observations.

Geometry is simplified from the current OpenStreetMap road centerlines and posted speed tags (45 mph McBean and Valencia east, 50 mph Valencia west). Divided approach centerlines are averaged and four central conflict nodes collapse into one simulated signalized junction. Inbound lane counts come from 2017 observations; outbound counts are approximate OSM-based values (3, 3, 4, 3). Signal phases, driver behavior and arrival spacing are modeled assumptions. Lane-specific turn pockets, movement-level conflicts, simultaneous non-conflicting crossings, pedestrians and actual signal plans are not represented. The one-vehicle-per-second junction reservation limits total modeled crossing service; at these high historical arrival rates, queues may grow substantially. This is an exploratory historical-demand scenario using a schematic representation rather than a validated capacity model. The existing OSM importer remains available for geographic networks. Neither Caltrans freeway volumes nor modeled future projections are used as surface-street observations. Other intersections and time profiles need independent verified counts and network calibration.

Historical counts are publicly available factual observations. The underlying report is linked rather than redistributed. Existing OpenStreetMap attribution and licensing apply to the separate OSM data extract.

### Geometric reference

[OpenStreetMap bounding box](https://www.openstreetmap.org/?mlat=34.41319&mlon=-118.55986#map=17/34.41319/-118.55986) · [OSM map API extract](https://api.openstreetmap.org/api/0.6/map?bbox=-118.566,34.411,-118.558,34.417). Retrieved December 23, 2026. Central nodes: 123097332, 329168261, 3582053747, 3582053746. South centerline: 7874296662/3582053745 and 7836310588/7836310589; north: 13608283512/13608283513 and 7840742237/9844222847; west: 5767153598/10127024201 and 914096533/10127024211; east: 10125227054/10127024213. The geometry is cached as normalized coordinate observations in the engine, so there is no runtime API dependency. Source geometry © OpenStreetMap contributors, ODbL. See [OSM copyright and attribution](https://www.openstreetmap.org/copyright). Historical counts and current geometric observations refer to different dates and may differ from the 2017 road configuration.

## Recorded comparison

The checked-in [six-trial result](../results/mcbean-valencia-am-paired.json) uses the AM profile, 600 simulated seconds per trial, paired seeds 42–44, fixed-time with 0% self-driving versus queue-adaptive signaling with 50% independent autonomous vehicles. Every number below is a mean of the three recorded trials in its variant.

| Outcome | Fixed-time A | Adaptive B |
|---|---:|---:|
| Throughput (veh/h) | 2,240 | 2,094 |
| Completed-trip mean travel (s) | 205.02 | 207.81 |
| Mean stopped delay (s/entrant) | 164.07 | 171.33 |
| Peak network queue (vehicles) | 505 | 532 |
| Road-speed loss (vehicle-hours) | 48.79 | 50.56 |
| Hard-braking events | 5,439 | 3,650 |
| Capacity-blocked entrants | 66.00 | 57.67 |

The combined adaptive/AV configuration had 6.5% lower throughput, 4.4% higher stopped waiting, and 32.9% fewer hard-braking events. Its queue and delay tradeoffs matter. These results evaluate a particular model, intervention and horizon under historical weighted demand. They do not establish real-world performance or isolate the causal effect of either intervention individually. A separate matched comparison of signal changes and AV share is needed for that purpose.

[Scenario selection](screenshots/historical-scenario.png) · [Historical operations](screenshots/historical-operations.png) · [Locked baseline](screenshots/locked-baseline.png) · [Comparison](screenshots/historical-comparison.png)

## Verification

- Maven verification on the Java 21-targeted build passed 12 engine tests and 5 server API tests.
- React TypeScript production build and both Playwright integration workflows passed. The historical workflow checks observed demand initialization, visible road labels, baseline locking, strategy comparison, and restore.
- A running-server restart preserved the saved baseline ID and restored the original 5,851 veh/h fixed-signal configuration. Six repeated experimental trials were captured through the application with zero browser page errors.
- The frontend dependency audit found no known vulnerabilities. Docker/PostGIS runtime verification requires a Docker-capable environment; the local server path was verified.
