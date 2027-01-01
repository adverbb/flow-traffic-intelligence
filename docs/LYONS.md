# What helps traffic move on Lyons Avenue?

A queue grows when cars arrive faster than they can get through. A light can give a busy approach more green time. A driver can shorten the gap between cars. Neither change guarantees that more people will get where they are going. The next light might simply inherit a longer line.

In **Scenarios → Santa Clarita → Lyons Avenue corridor**, choose **Morning** or **Evening**. Run one of two tests.

- **Compare self-driving cars** keeps fixed signal settings on both sides. All baseline trips have human drivers. The percentage on the second side is the probability that each arriving car drives itself. At 0% the two runs should match. Try 50% and then 100%.
- **Compare signals** keeps the driver mix the same. Each of the three lights uses fixed timing in the baseline and the chosen controller on the other side. Adaptive signals respond to queues. Max pressure also considers downstream space. These are local decisions without a coordinated green wave.

Select **Play both** and **Watch both maps**. Click a junction to zoom both maps. Local counts include the four roads entering that signal. The network charts also include traffic between junctions. A trip counts once when the vehicle exits, even if it passed all three lights. Switching tests, share or controller starts over.

![Two synchronized views of Lyons Avenue during a driver comparison](screenshots/lyons-corridor.png)

## What happened in the model?

These are means across five seeds per row and period, starting empty and stopping at ten minutes. Each morning trial requested 786 trips and each evening trial requested 896. Compare each row with the first. Waiting measures seconds stopped per vehicle that entered, including active trips. Pending counts requests still outside the network at the end.

| Setup | AM finished | AM wait (s) | AM pending | PM finished | PM wait (s) | PM pending |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, human drivers | 293.8 | 154.7 | 117.0 | 296.8 | 163.5 | 195.6 |
| Fixed, 25% self-driving | 302.2 | 150.2 | 107.2 | 305.6 | 159.1 | 184.8 |
| Fixed, 50% self-driving | 312.6 | 145.5 | 99.0 | 314.4 | 154.7 | 171.6 |
| Fixed, 75% self-driving | 324.6 | 139.7 | 88.8 | 325.8 | 148.9 | 159.4 |
| Fixed, 100% self-driving | 340.8 | 131.7 | 82.8 | 349.2 | 139.5 | 146.2 |
| Adaptive, human drivers | 285.6 | 153.4 | 96.6 | 284.4 | 165.4 | 177.2 |
| Max pressure, human drivers | 280.6 | 156.2 | 95.0 | 284.6 | 165.7 | 175.6 |

At 50% self-driving, the model finished about 19 extra morning trips and 18 extra evening trips per ten minutes. Both responsive controllers admitted more drivers but finished fewer trips than fixed timing. Moving a queue inside the network can improve admission counts while leaving more unfinished trips on the roads.

## Reproduce the 70 runs

From the repository root with Java 21 and Maven, run the following commands.

```sh
mvn -B -pl engine compile
java -cp engine/target/classes examples/LyonsStudy.java
```

The [study runner](../examples/LyonsStudy.java) uses seeds 42–46, static routing, independent autonomous vehicles, no incidents and no demand pulse. The [per-run CSV](../results/lyons-study.csv) includes mean queue per directed road. For a given period and seed, trip requests and driver random draws match across treatments. Total completed trips include short side-street trips as well as end-to-end journeys. This small experiment describes the first ten minutes of loading. It cannot establish steady-state capacity or a causal effect on real traffic.

## Where the inputs come from

[LyonsCorridor](../engine/src/main/java/flow/LyonsCorridor.java) joins Wiley Canyon, Orchard Village and Newhall Avenue in a common coordinate frame. Simplified links with three through lanes in each direction at 35 mph connect the existing approach roads. Lane transitions are unsignalized. The model omits intervening driveways, side streets and other lights. See [intersection geometry and source pages](INTERSECTION_MOVEMENTS.md). Normalized coordinates derive from OpenStreetMap contributors under ODbL.

April 2017 counts at eight outer entrances supply 4,718 morning and 5,379 evening trips per hour. The local peak hours differ slightly. For through trips, the next intersection's observed turn proportions split the arriving volume recursively. Cumulative rounding preserves the number entering at each boundary. The engine samples the resulting origin and destination weights. Interior legs never generate new trips. These are modeled journey patterns, with no individual vehicle tracking in the source data.

The default independent self-driving profile samples conditions every 0.2 seconds and targets a 0.9-second time gap. The average human profile uses 0.8 and 1.3 seconds respectively. The human population also includes conservative and aggressive drivers. Acceleration, braking and standstill gaps differ by [driver profile](../engine/src/main/java/flow/Driver.java). This tests the combined assumptions of each profile. It does not isolate reaction time alone or measure a particular self-driving product.
