# Matched traffic trials

The first table for each profile compares all configurations with fixed timing and human drivers. The second isolates the effect of the controller. [Methods and interpretation](README.md)

## AM · 75% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 263.4 | 129.4 | 28.8 | 4.3 | 0.0% | 0.0 s |
| Fixed, 25% | 269.9 | 125.6 | 24.7 | 4.2 | 2.5% | -3.7 s |
| Fixed, 50% | 278.7 | 120.5 | 19.8 | 4.1 | 5.8% | -8.8 s |
| Fixed, 75% | 287.8 | 114.9 | 15.2 | 3.9 | 9.3% | -14.5 s |
| Fixed, 100% | 300.9 | 107.1 | 11.4 | 3.7 | 14.2% | -22.2 s |
| Adaptive, 0% | 264.1 | 121.9 | 14.4 | 4.2 | 0.3% | -7.5 s |
| Max pressure, 0% | 263.4 | 122.6 | 12.2 | 4.2 | 0.0% | -6.8 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | 0.7 | 7.9 | 6 / 0 / 4 | -7.5 | -14.4 |
| Max pressure | 0% | 0.0 | 6.6 | 5 / 1 / 4 | -6.8 | -16.6 |

[Raw trials](reference/AM-75.csv)

## PM · 75% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 266.4 | 143.2 | 82.8 | 5.0 | 0.0% | 0.0 s |
| Fixed, 25% | 272.9 | 138.7 | 76.4 | 4.9 | 2.4% | -4.4 s |
| Fixed, 50% | 282.1 | 134.1 | 69.9 | 4.8 | 5.9% | -9.0 s |
| Fixed, 75% | 294.3 | 127.1 | 56.8 | 4.7 | 10.5% | -16.0 s |
| Fixed, 100% | 307.1 | 120.9 | 50.6 | 4.5 | 15.3% | -22.2 s |
| Adaptive, 0% | 261.9 | 139.7 | 61.2 | 5.1 | -1.7% | -3.5 s |
| Max pressure, 0% | 259.4 | 140.6 | 59.1 | 5.1 | -2.6% | -2.5 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | -4.5 | 5.2 | 2 / 1 / 7 | -3.5 | -21.6 |
| Max pressure | 0% | -7.0 | 3.3 | 0 / 0 / 10 | -2.5 | -23.7 |

[Raw trials](reference/PM-75.csv)

## AM · 100% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 286.0 | 156.8 | 116.7 | 6.2 | 0.0% | 0.0 s |
| Fixed, 25% | 294.1 | 152.6 | 107.4 | 6.2 | 2.8% | -4.1 s |
| Fixed, 50% | 304.5 | 146.8 | 98.8 | 6.0 | 6.5% | -9.9 s |
| Fixed, 75% | 319.1 | 140.7 | 89.6 | 5.8 | 11.6% | -16.1 s |
| Fixed, 100% | 338.7 | 131.9 | 83.0 | 5.5 | 18.5% | -24.9 s |
| Adaptive, 0% | 283.2 | 155.3 | 97.3 | 6.4 | -0.9% | -1.5 s |
| Adaptive, 25% | 285.7 | 154.5 | 93.3 | 6.4 | -0.1% | -2.3 s |
| Adaptive, 50% | 286.9 | 153.6 | 89.4 | 6.4 | 0.4% | -3.2 s |
| Adaptive, 75% | 290.7 | 151.9 | 84.3 | 6.3 | 1.7% | -4.9 s |
| Adaptive, 100% | 293.4 | 151.0 | 80.4 | 6.3 | 2.6% | -5.8 s |
| Max pressure, 0% | 280.0 | 157.5 | 97.6 | 6.5 | -2.0% | 0.7 s |
| Max pressure, 25% | 281.1 | 156.6 | 93.7 | 6.4 | -1.7% | -0.2 s |
| Max pressure, 50% | 285.4 | 154.9 | 88.1 | 6.4 | -0.1% | -1.8 s |
| Max pressure, 75% | 288.4 | 153.5 | 83.0 | 6.4 | 0.9% | -3.3 s |
| Max pressure, 100% | 293.5 | 151.8 | 78.7 | 6.4 | 2.7% | -5.0 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | -2.8 | 7.9 | 4 / 0 / 6 | -1.5 | -19.4 |
| Adaptive | 25% | -8.4 | 9.5 | 1 / 1 / 8 | 1.9 | -14.1 |
| Adaptive | 50% | -17.6 | 7.6 | 0 / 0 / 10 | 6.8 | -9.4 |
| Adaptive | 75% | -28.4 | 5.6 | 0 / 0 / 10 | 11.2 | -5.3 |
| Adaptive | 100% | -45.3 | 8.2 | 0 / 0 / 10 | 19.1 | -2.6 |
| Max pressure | 0% | -6.0 | 8.1 | 1 / 0 / 9 | 0.7 | -19.1 |
| Max pressure | 25% | -13.0 | 8.4 | 0 / 0 / 10 | 4.0 | -13.7 |
| Max pressure | 50% | -19.1 | 8.1 | 0 / 0 / 10 | 8.1 | -10.7 |
| Max pressure | 75% | -30.7 | 6.1 | 0 / 0 / 10 | 12.8 | -6.6 |
| Max pressure | 100% | -45.2 | 6.6 | 0 / 0 / 10 | 19.9 | -4.3 |

[Raw trials](reference/AM-100.csv)

## PM · 100% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 289.7 | 168.2 | 205.6 | 6.9 | 0.0% | 0.0 s |
| Fixed, 25% | 300.5 | 163.1 | 195.6 | 6.8 | 3.8% | -5.1 s |
| Fixed, 50% | 310.3 | 158.2 | 183.9 | 6.7 | 7.1% | -10.0 s |
| Fixed, 75% | 324.9 | 151.9 | 168.8 | 6.6 | 12.2% | -16.3 s |
| Fixed, 100% | 344.0 | 143.4 | 156.8 | 6.3 | 18.8% | -24.8 s |
| Adaptive, 0% | 281.4 | 169.0 | 183.3 | 7.2 | -2.8% | 0.8 s |
| Adaptive, 25% | 284.9 | 167.5 | 177.8 | 7.2 | -1.7% | -0.7 s |
| Adaptive, 50% | 284.6 | 166.9 | 174.7 | 7.2 | -1.7% | -1.3 s |
| Adaptive, 75% | 289.2 | 164.4 | 169.6 | 7.1 | -0.2% | -3.7 s |
| Adaptive, 100% | 289.8 | 164.0 | 167.6 | 7.1 | 0.0% | -4.2 s |
| Max pressure, 0% | 281.8 | 169.3 | 181.0 | 7.2 | -2.7% | 1.1 s |
| Max pressure, 25% | 283.3 | 168.1 | 176.4 | 7.2 | -2.2% | -0.1 s |
| Max pressure, 50% | 285.2 | 167.6 | 173.1 | 7.2 | -1.5% | -0.5 s |
| Max pressure, 75% | 287.2 | 166.3 | 169.6 | 7.2 | -0.9% | -1.9 s |
| Max pressure, 100% | 291.2 | 164.2 | 164.9 | 7.1 | 0.5% | -4.0 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | -8.3 | 4.9 | 0 / 0 / 10 | 0.8 | -22.3 |
| Adaptive | 25% | -15.6 | 5.7 | 0 / 0 / 10 | 4.3 | -17.8 |
| Adaptive | 50% | -25.7 | 8.2 | 0 / 0 / 10 | 8.7 | -9.2 |
| Adaptive | 75% | -35.7 | 10.6 | 0 / 0 / 10 | 12.5 | 0.8 |
| Adaptive | 100% | -54.2 | 7.7 | 0 / 0 / 10 | 20.6 | 10.8 |
| Max pressure | 0% | -7.9 | 5.0 | 1 / 0 / 9 | 1.1 | -24.6 |
| Max pressure | 25% | -17.2 | 5.1 | 0 / 0 / 10 | 5.0 | -19.2 |
| Max pressure | 50% | -25.1 | 5.0 | 0 / 0 / 10 | 9.5 | -10.8 |
| Max pressure | 75% | -37.7 | 8.0 | 0 / 0 / 10 | 14.3 | 0.8 |
| Max pressure | 100% | -52.8 | 5.9 | 0 / 0 / 10 | 20.8 | 8.1 |

[Raw trials](reference/PM-100.csv)

## AM · 125% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 301.3 | 175.0 | 228.7 | 7.8 | 0.0% | 0.0 s |
| Fixed, 25% | 309.6 | 171.0 | 219.1 | 7.8 | 2.8% | -4.1 s |
| Fixed, 50% | 322.3 | 165.1 | 206.5 | 7.6 | 7.0% | -9.9 s |
| Fixed, 75% | 335.9 | 160.1 | 195.9 | 7.5 | 11.5% | -14.9 s |
| Fixed, 100% | 361.8 | 149.0 | 183.3 | 7.1 | 20.1% | -26.0 s |
| Adaptive, 0% | 297.2 | 178.1 | 224.8 | 8.0 | -1.4% | 3.0 s |
| Max pressure, 0% | 294.2 | 179.4 | 226.8 | 8.1 | -2.3% | 4.4 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | -4.1 | 5.6 | 3 / 0 / 7 | 3.0 | -3.9 |
| Max pressure | 0% | -7.1 | 4.8 | 1 / 0 / 9 | 4.4 | -1.9 |

[Raw trials](reference/AM-125.csv)

## PM · 125% demand

| Signals and self-driving share | Trips finished | Wait (s) | Pending | Mean queue per road | Trip change | Wait change |
|---|---:|---:|---:|---:|---:|---:|
| Fixed, 0% | 306.0 | 184.1 | 358.3 | 8.3 | 0.0% | 0.0 s |
| Fixed, 25% | 316.6 | 180.2 | 348.1 | 8.3 | 3.5% | -3.9 s |
| Fixed, 50% | 327.6 | 176.1 | 333.7 | 8.2 | 7.1% | -8.0 s |
| Fixed, 75% | 341.4 | 169.2 | 314.0 | 8.1 | 11.6% | -14.9 s |
| Fixed, 100% | 368.0 | 159.4 | 297.1 | 7.8 | 20.3% | -24.7 s |
| Adaptive, 0% | 297.0 | 188.8 | 339.6 | 8.8 | -2.9% | 4.7 s |
| Max pressure, 0% | 299.0 | 187.1 | 335.8 | 8.7 | -2.3% | 2.9 s |

### Changing only the signals

Each row subtracts fixed timing at the **same driver mix** and seed. Positive trip counts mean more trips finished. SD shows variation in the paired trip differences. The three counts show how often trips increased, tied or fell across the ten seeds.

| Controller | Self-driving | Extra trips | Trip SD | More / tie / fewer | Wait change (s) | Pending change |
|---|---:|---:|---:|---:|---:|---:|
| Adaptive | 0% | -9.0 | 4.2 | 0 / 0 / 10 | 4.7 | -18.7 |
| Max pressure | 0% | -7.0 | 4.5 | 0 / 0 / 10 | 2.9 | -22.5 |

[Raw trials](reference/PM-125.csv)
