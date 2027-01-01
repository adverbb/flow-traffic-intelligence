# Lyons Avenue research archive

[Reference tables and raw CSVs](REFERENCE.md) · [Daily runs and downloads](https://github.com/adverbb/flow-traffic-intelligence/actions/workflows/daily-research.yml) · [Corridor model](../../docs/LYONS.md)

## What changed when demand rose?

The reference dataset contains 580 ten-minute simulations. At normal demand, all three controllers are tested at five self-driving shares. At 75% and 125% demand, seven configurations vary one factor at a time. Each profile uses ten matched seeds. Demand scales the modeled entry rate for the period. At 100%, morning traffic requests 4,718 trips per hour and evening traffic requests 5,379.

| Morning demand | Adaptive lights, change in trips | Adaptive lights, change in wait | 50% self-driving, change in trips | 50% self-driving, change in wait |
|---|---:|---:|---:|---:|
| 75% | +0.3% | −7.5 s | +5.8% | −8.8 s |
| 100% | −0.9% | −1.5 s | +6.5% | −9.9 s |
| 125% | −1.4% | +3.0 s | +7.0% | −9.9 s |

Every column compares with fixed lights and human drivers at the same demand. Adaptive timing helped waiting at lower demand but lost that advantage at the highest load. The self-driving test keeps fixed lights and changes the driver mix alone. The model assigns different reaction times, following gaps and acceleration profiles to those drivers.

**Check the backlog.** At 125% evening demand, fixed lights and 50% self-driving completed 327.6 trips on average, up from 306.0. Another 333.7 requests were still waiting outside the modeled roads. A higher completion count can coexist with heavy congestion.

## Do the two interventions work together?

At normal demand and 50% self-driving, adaptive timing completed fewer trips than fixed timing in **all ten morning pairs and all ten evening pairs**. The differences averaged 17.6 fewer morning trips and 25.7 fewer evening trips. Stopped wait increased by 6.8 and 8.7 seconds respectively. Fewer requests were waiting outside the network, so looking only at admissions would give the opposite impression.

The [paired tables](REFERENCE.md) compare each controller with fixed timing at the same self-driving share. Variation is reported as the sample standard deviation of ten paired trip differences. The model does not establish why these controllers fell behind. Phase changes, downstream blocking and trip length mix are candidates for further measurement.

## How to read the data

- Each CSV row represents one simulation from empty roads. Seeds 1000–1009 form the reference. Compare rows within the same period, demand and seed. A seed generates both the requested trips and the random draws for vehicle types.
- Trip change is the mean of the ten per-seed percentage changes in completions. Wait change is the mean paired difference in stopped seconds per admitted vehicle, including active trips. Negative wait changes mean shorter waits. Percentages are calculated before rounding.
- Requested trips equal admitted plus pending. Admitted trips equal finished plus active. Mean and P95 travel times in seconds cover only completed trips. The queue mean averages over ticks and directed roads. Peak queue is the network maximum.
- Ten minutes includes startup and leaves unfinished trips. Demand is estimated from historical boundary counts and turning shares. The measurements describe this simulator. They cannot predict actual Santa Clarita traffic or prove a cause outside the tested settings.

## Daily research and publication

[GitHub Actions](../../.github/workflows/daily-research.yml) schedules a run at 13:37 UTC. Each UTC date selects one of six profiles and ten fresh seeds, producing 150 trials at normal demand or 70 otherwise. Replaying the same date with the same engine reproduces the configuration. Each successful run uploads both CSV batches and a Markdown report for 30 days, even if no commit qualifies. The workflow summary shows the outcome.

For each treatment, the script compares today's paired effects with the last published effects for that same profile, starting with the reference. A commit requires both conditions for at least one metric.

1. The mean effect shifts by at least **5 percentage points in completed trips** or **10 seconds in average stopped wait**.
2. At least **9 of 10** current effects fall on the same side of the previous mean in the direction of that shift.

For example, a trip benefit moving from 6% to 7% skips publication. Moving from 6% to 12% clears the size threshold but still needs directional agreement. Regressions qualify too. These rules screen for changes worth reviewing. They do not establish statistical significance, correct for repeated testing or isolate the effect of code changes from sampling noise.

Only qualifying profiles get a CSV and report under `results/corridor/latest/`. Git preserves older snapshots. The daily job never rewrites the six reference files. The latest snapshots are selected for unusual changes, so use the complete reference matrix for cross-profile comparisons. Manual runs default to preview. A workflow or study-script push on main also runs in preview mode. Publishing uses the GitHub Actions bot with a normal push to main. Conflicting branch updates or branch protection can prevent publication.

## Reproduce locally

Use Java 21, Maven and Node.js 24. Run from the repository root.

```sh
mvn -B -pl engine test
node --test scripts/daily.test.mjs
node scripts/daily.mjs reference
java -cp engine/target/classes examples/CorridorTrials.java AM 100 1000
node scripts/daily.mjs 2027-01-01
```

The Java command prints 150 raw rows for one profile. Change the first argument to PM and choose 75, 100 or 125 for the second argument to reproduce the other profiles. The final command runs the daily pipeline for a chosen UTC date, writing a report and CSVs to `engine/target/daily/` and updating local snapshots only if the gate passes. Local commands never commit or push.
