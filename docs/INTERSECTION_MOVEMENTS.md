# Lane-connected intersections and optimization study

## Geometry and movement

The engine now derives a clipped road centerline and lane centerlines from each graph edge. The lane index defines a stable `road#lane` identifier; each lane has a movement permission. A junction's clipping distance depends on its largest approach width and is capped for short links. Lane paths share the road's longitudinal station, scaled to the actual lane centerline. This approximation preserves ordering across lanes but does not model detailed widening/taper geometry or exact differing arc-length vehicle speeds on bends.

`JunctionGeometry` generates sampled cubic Bézier connectors beginning at the incoming lane end and ending at the outgoing lane's vehicle-length station. Tangents at both endpoints align with the lane centerline. The engine tracks a distinct crossing state and advances it at a movement-dependent speed. It reserves downstream entry space until the vehicle arrives, checks whole-connector conflicts using segment intersection and a 2.7 m path-clearance threshold, and retains rear clearance for followers. Compatible lane movements may cross in parallel. A connector is serialized with the vehicle state and the visualization follows its arc. Reservation of the whole path is conservative; it does not calculate instantaneous swept vehicle body polygons, gap-acceptance within opposing traffic, or multiple vehicles queued within one connector. Lane changes remain discrete safe state changes with visual interpolation.

At dedicated-lane four-way signals, opposing approaches receive protected left phases and separate through/right phases. Left lanes, through lanes and right lanes restrict route admission and lane changes. Unrestricted approaches retain a single-approach green when no dedicated plan is defined. Signal changes have a modeled 3 s yellow (no new entry) and a minimum 1.5 s all-red, extended until active crossings finish. Fixed protected-left duration is 60% of the configured fixed green (minimum 5 s); through/right duration uses the configured green. Adaptive and max-pressure controllers score compatible movement queues. The phase scores retain age-based fairness, and pressure accounts for downstream storage. Timing is an engineering model, without actual municipal timing plans or protected-permissive turns.

The frontend uses the engine's clipped geometry, shared lane centerlines, junction pavement, lane-specific signal indicators, turn arrows and a toggle for permitted and active connector paths. Vehicle turn indicators are displayed on approach and in the junction. Road length/storage measurements use the clipped centerline; vehicle travel time includes admission delay and traversal time. Mean crossing duration is measured from entry to exit of the connector for completed crossings. The old `Performance` field names remain readable for historical results. Results recorded before this geometric engine revision represent the previous model and should be interpreted separately.

## Santa Clarita scenarios and provenance

| Intersection | Input demand | Lane configuration |
|---|---|---|
| McBean / Valencia AM, PM | 5,851 / 7,350 veh/h, measured April 11, 2017 | Reported approach lane groups (2L/3T/2R McBean, 2L/3T/1R Valencia) |
| McBean / Magic Mountain AM, PM | 4,927 / 7,094 veh/h, measured April 11, 2017 | Reported groups (2L/4T/1R each McBean approach, 3L/2T/1R eastbound, 2L/3T/1R westbound) |
| Wiley Canyon / Lyons | 3,210 / 3,743 veh/h | Shared through/right on both Lyons approaches |
| Orchard Village / Lyons | 3,368 / 3,754 veh/h | Two southbound left lanes. Valley Street is the southern leg |
| Orchard Village / Wiley Canyon | 3,289 / 3,240 veh/h | Shared through/right on eastbound Wiley Canyon |
| Newhall Avenue / Lyons | 2,398 / 2,897 veh/h | Shared through/right on eastbound Lyons |
| McBean / Newhall Ranch | Synthetic balanced trips, 5,000 veh/h in the study | Approximate dedicated movement groups from current OSM total lanes and turn tags |

Counts for McBean/Valencia are from pages 67–68 of the [City transportation study](https://santaclarita.gov/wp-content/uploads/sites/42/migration/Appendix%20E_TIS_11-20.pdf#page=67); Magic Mountain counts are National Data & Surveying Services project 17-5217-005, [pages 70–71](https://santaclarita.gov/wp-content/uploads/sites/42/migration/Appendix%20E_TIS_11-20.pdf#page=70), AM 7:30–8:30 and PM 16:45–17:45. Both use non-U-turn directional peak-hour counts. Historical movement shares are sampled with a seeded random generator at the measured aggregate arrival rate. A [2024 public works notice](https://files.ceqanet.lci.ca.gov/299892-1/attachment/1kyJIj_M2YeVKszL8fECR-hmhffTLv31PO8R_cjs2F7GchmiktpQITRbGn5BlSqfnncl7pf-RKhOlOVQ0#page=1) identifies the McBean/Newhall location. Intersection-specific turning counts for Newhall are unavailable in this dataset; its modeled demand is explicitly synthetic.

OSM centerline references retrieved December 23, 2026: [McBean/Magic Mountain extract](https://api.openstreetmap.org/api/0.6/map?bbox=-118.568,34.416,-118.557,34.423), junction nodes 13608262433–13608262436; [McBean/Newhall Ranch extract](https://api.openstreetmap.org/api/0.6/map?bbox=-118.562,34.428,-118.553,34.435), junction nodes 13608257032–13608257035. The normalized boundary coordinates average paired carriageway observations. The graph uses simplified straight centerlines through the collapsed junctions and observed or approximate lane totals and speed tags. Current OSM observations and 2017 surveyed approach counts refer to different dates. Lane pockets extend along the modeled approach; exact pocket taper, separate right-turn slip lanes, U-turns and pedestrian phases are future calibration work. Source coordinates © OpenStreetMap contributors, ODbL ([attribution](https://www.openstreetmap.org/copyright)); the raw extracts, including edit metadata, are not distributed.

The four additional sites use April 11, 2017 peak-hour movement tables in the same City study. PDF pages 73–74 cover Wiley Canyon / Lyons, 79–80 Orchard Village / Lyons, 82–83 Orchard Village / Wiley Canyon and 88–89 Newhall Avenue / Lyons. Each period uses its own observed peak start. Where right turns were counted with zero dedicated right lanes, FLOW allows both movements from the outer through lane during the same green. This preserves approach lane totals. The shared lane assignment, receiving widths and speeds where tags are missing are modeling assumptions.

The centerlines use simplified [western Lyons](https://api.openstreetmap.org/api/0.6/map?bbox=-118.559,34.377,-118.545,34.389), [eastern Lyons](https://api.openstreetmap.org/api/0.6/map?bbox=-118.545,34.373,-118.525,34.387) and [Orchard Village](https://api.openstreetmap.org/api/0.6/map?bbox=-118.560,34.389,-118.541,34.402) OSM observations. These single-junction scenarios run independently. The [Lyons corridor](LYONS.md) separately connects the three sites on Lyons Avenue. Adjacent signals and their platoons are omitted. The four additions are outside the original experiment below.

## Six-strategy controlled experiment

Each scenario runs 600 simulated seconds from an empty network for seeds 42, 43, 44, using identical demand rate, OD distribution and random vehicle draws across variants. Six variants are fixed-time human traffic, queue-adaptive human traffic, movement-group max-pressure human traffic, fixed-time with 50% independent AV, fixed-time with 50% cooperative AV, and adaptive with 50% cooperative AV. Routing stays static shortest-time because each isolated intersection has one ordinary route per OD pair. The combined AV/control intervention does not isolate interaction effects beyond the individual fixed-time AV and signal variants. The study comprises **90 actual trials**. All checked physical and conservation invariants passed at regular intervals. The following comparison uses the highest-throughput variant for each scenario, with averages across three seeds.

| Scenario | Highest throughput variant | Fixed veh/h | Variant veh/h | Throughput change | Stopped waiting change | Peak network queue change | Combined modeled time loss change |
|---|---|---:|---:|---:|---:|---:|---:|
| Valencia AM | Adaptive + 50% cooperative AV | 2,074 | 2,308 | +11.3% | −10.2% | −4.6% | −7.4% |
| Valencia PM | Adaptive + 50% cooperative AV | 2,136 | 2,412 | +12.9% | −9.2% | −3.6% | −5.9% |
| Magic Mountain AM | Adaptive + 50% cooperative AV | 1,616 | 1,904 | +17.8% | −14.1% | −4.2% | −9.5% |
| Magic Mountain PM | Adaptive + 50% cooperative AV | 1,824 | 2,070 | +13.5% | −10.2% | +1.5% | −5.1% |
| Newhall Ranch (modeled) | Fixed + 50% cooperative AV | 1,704 | 1,738 | +2.0% | −2.2% | +3.4% | −1.6% |

Combined time loss adds modeled road-speed deficit and pending entry waiting vehicle-hours. This is an exploratory ideal-speed measure including acceleration, signals and route-entry delays. Throughput improvements do not imply reduced queues at every location, as the Magic Mountain PM and modeled Newhall results illustrate. Four historical-demand cases favor the combined adaptive/cooperative strategy for throughput and waiting; for individual signal-only policies, movement max-pressure led at Valencia AM/PM and Magic Mountain AM, and queue-adaptive led at Magic Mountain PM. The results are descriptive across three seeds and one episode length; exact real-world congestion reductions require measured signal plans, lane geometry, empirical calibration, warm-up/drain analysis, and more repetitions. The experiment uses the same redesigned geometry in both baseline and intervention.

- [Raw trial measurements](../results/intersection-movement-study.csv)
- [Grouped strategy means](../results/intersection-movement-summary.csv)
- Reproduce after Maven compile: `java -cp engine/target/classes flow.IntersectionStudy`
- [Valencia intersection](screenshots/junction-mcbean-valencia-am.png) · [Magic Mountain intersection](screenshots/junction-mcbean-magic-pm.png) · [Newhall Ranch intersection](screenshots/junction-mcbean-newhall.png)

## Verification

- Maven passed 13 engine and 5 API tests, including continuous connector endpoint alignment, all three permitted turning movements, multiple compatible active connectors, signal yellow intervals, and protected-left lane permissions. Catalog invariant checks run all graph scenarios under traffic.
- Both Playwright workflows passed, including live connector traversal, path toggle, 8× and 0.5× playback, pause stability, matched comparisons and baseline restoration.
- Each of the 17 graph-backed scenarios and the ring laboratory was opened in the browser and visually reviewed; the capture run reported zero page errors. See the [complete visual catalog](screenshots/junction-catalog.png) and [close-up lane and connector rendering](screenshots/junction-closeup.png).
- TypeScript production build and frontend dependency audit passed. A separate headless OSM extract run completed 800 invariant-checked steps (132 junctions, 323 roads, 37 completed trips, 174 active, 89 pending, and four weak components).
- The existing Docker/PostGIS runtime requires a Docker-capable environment; the local Java server and browser workflows were verified.

The complete headless 90-trial study was rerun after the final engine changes, producing byte-identical CSV results. A separate six-trial locked-baseline comparison was also run through the application API using the Valencia morning profile; its three pairs agree with the corresponding study rows. The connector overlay displays representative permitted lane paths for smaller networks and exact active connectors; full movement-specific previews are intentionally bounded for large graphs.
