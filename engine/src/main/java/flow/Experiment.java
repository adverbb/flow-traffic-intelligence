package flow;

import java.util.*;

public final class Experiment {
  public record Trial(
      long seed,
      String strategy,
      double autonomy,
      int ticks,
      Simulation.Metrics metrics,
      String variant,
      Double demand) {
    public Trial(
        long seed, String strategy, double autonomy, int ticks, Simulation.Metrics metrics) {
      this(seed, strategy, autonomy, ticks, metrics, null, null);
    }
  }

  public static List<Trial> compare(
      Network a,
      Simulation.Config first,
      Network b,
      Simulation.Config second,
      int ticks,
      int trials,
      long seed) {
    return compare(a, first, List.of(), b, second, List.of(), ticks, trials, seed);
  }

  public static List<Trial> compare(
      Network a,
      Simulation.Config first,
      List<Simulation.Incident> incidentsA,
      Network b,
      Simulation.Config second,
      List<Simulation.Incident> incidentsB,
      int ticks,
      int trials,
      long seed) {
    if (ticks < 1 || ticks > 4800 || trials < 1 || trials > 5)
      throw new IllegalArgumentException("Experiment limits");
    var results = new ArrayList<Trial>();
    for (int i = 0; i < trials; i++) {
      results.add(runVariant(a, first, incidentsA, ticks, seed + i, "A"));
      results.add(runVariant(b, second, incidentsB, ticks, seed + i, "B"));
    }
    return List.copyOf(results);
  }

  private static Trial runVariant(
      Network network,
      Simulation.Config config,
      List<Simulation.Incident> incidents,
      int ticks,
      long seed,
      String variant) {
    var sim =
        new Simulation(
            network,
            new Simulation.Config(
                seed,
                config.demand(),
                config.autonomy(),
                config.strategy(),
                config.latency(),
                config.communication(),
                config.platoonSize(),
                config.fixedGreenSeconds(),
                config.peakMultiplier(),
                config.peakStart(),
                config.peakDuration(),
                config.optimization()));
    incidents.forEach(sim::incident);
    for (int t = 0; t < ticks; t++) {
      sim.step();
      if (t % 100 == 0) sim.assertInvariants();
    }
    sim.assertInvariants();
    return new Trial(
        seed,
        config.strategy().name(),
        config.autonomy(),
        ticks,
        sim.snapshot().metrics(),
        variant,
        config.demand());
  }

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
