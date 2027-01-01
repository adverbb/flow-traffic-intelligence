import flow.LyonsCorridor;
import flow.Network;
import flow.Optimization;
import flow.Simulation;
import java.util.Locale;
import java.util.stream.LongStream;

/** Paired, deterministic Lyons Avenue trials. Standard output contains CSV data only. */
public class CorridorTrials {
  public static void main(String[] args) {
    if (args.length != 3)
      throw new IllegalArgumentException("Expected AM|PM, demand percent, first seed");
    boolean evening =
        switch (args[0]) {
          case "AM" -> false;
          case "PM" -> true;
          default -> throw new IllegalArgumentException("Unknown period");
        };
    int percent = Integer.parseInt(args[1]);
    if (percent <= 0 || percent > 200) throw new IllegalArgumentException("Invalid demand");
    long first = Long.parseLong(args[2]);
    System.out.println(
        "period,demand_pct,seed,signals,self_driving_pct,requested,entered,finished,pending,active,mean_wait_s,mean_queue_per_road,peak_queue,mean_travel_s,p95_travel_s");
    LongStream.range(first, Math.addExact(first, 10))
        .parallel()
        .mapToObj(seed -> batch(evening, percent, seed))
        .forEachOrdered(System.out::print);
    if (System.out.checkError()) throw new IllegalStateException("CSV write failed");
  }

  static String batch(boolean evening, int percent, long seed) {
    var graph = LyonsCorridor.build(evening);
    double demand =
        graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum()
            / 3600.0
            * (percent / 100.0);
    var rows = new StringBuilder();
    for (var mode :
        new Optimization.SignalMode[] {
          Optimization.SignalMode.FIXED,
          Optimization.SignalMode.ADAPTIVE,
          Optimization.SignalMode.MAX_PRESSURE
        }) {
      for (int share : new int[] {0, 25, 50, 75, 100}) {
        boolean interaction = mode != Optimization.SignalMode.FIXED && share > 0;
        if (interaction && percent != 100) continue;
        var policy = Optimization.legacy(Simulation.Strategy.FIXED).withSignalMode(mode);
        var sim =
            new Simulation(
                graph,
                new Simulation.Config(
                    seed,
                    demand,
                    share / 100.0,
                    Simulation.Strategy.FIXED,
                    .1,
                    true,
                    4,
                    18.,
                    1.,
                    60.,
                    120.,
                    policy));
        for (int minute = 0; minute < 10; minute++) {
          sim.run((int) (60 / Simulation.DT));
          sim.assertInvariants();
        }
        var m = sim.snapshot().metrics();
        rows.append(
            String.format(
                Locale.ROOT,
                "%s,%d,%d,%s,%d,%d,%d,%d,%d,%d,%.4f,%.4f,%d,%.4f,%.4f\n",
                evening ? "PM" : "AM",
                percent,
                seed,
                mode,
                share,
                m.requested(),
                m.entered(),
                m.exited(),
                m.pending(),
                m.active(),
                m.meanDelay(),
                m.performance().meanQueue(),
                m.performance().peakNetworkQueue(),
                m.meanTravel(),
                m.p95Travel()));
      }
    }
    return rows.toString();
  }
}
