package flow;

import java.util.*;

public final class Experiment {
  public record Trial(
      long seed, String strategy, double autonomy, int ticks, Simulation.Metrics metrics) {}

  public static List<Trial> run(
      Network network, int ticks, int trials, long seed, double demand, double autonomy) {
    if (ticks < 1 || ticks > 4800 || trials < 1 || trials > 5)
      throw new IllegalArgumentException("Experiment limits");
    var results = new ArrayList<Trial>();
    for (int trial = 0; trial < trials; trial++)
      for (var strategy : Simulation.Strategy.values()) {
        var sim =
            new Simulation(
                network,
                new Simulation.Config(
                    seed + trial,
                    demand,
                    strategy == Simulation.Strategy.FIXED ? 0 : autonomy,
                    strategy,
                    0.1,
                    true,
                    4));
        for (int t = 0; t < ticks; t++) {
          sim.step();
          if (t % 100 == 0) sim.assertInvariants();
        }
        sim.assertInvariants();
        results.add(
            new Trial(
                seed + trial,
                strategy.name(),
                sim.config.autonomy(),
                ticks,
                sim.snapshot().metrics()));
      }
    return List.copyOf(results);
  }

  public static void main(String[] args) {
    System.out.println(
        "seed,strategy,autonomy,requested,completed,active,pending,mean_travel_s,p95_s,throughput_vph,delay_s,hard_brakes,distance_m");
    for (var trial : run(Network.grid(4), 2400, 3, 42, 1.5, 0.6)) {
      var m = trial.metrics();
      System.out.printf(
          Locale.ROOT,
          "%d,%s,%.2f,%d,%d,%d,%d,%.3f,%.3f,%.3f,%.3f,%d,%.3f%n",
          trial.seed(),
          trial.strategy(),
          trial.autonomy(),
          m.requested(),
          m.exited(),
          m.active(),
          m.pending(),
          m.meanTravel(),
          m.p95Travel(),
          m.throughput(),
          m.meanDelay(),
          m.hardBrakes(),
          m.distance());
    }
  }
}
