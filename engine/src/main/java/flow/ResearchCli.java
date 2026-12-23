package flow;

import java.nio.file.*;
import java.util.*;

public final class ResearchCli {
  public static void main(String[] args) throws Exception {
    switch (args[0]) {
      case "ring" -> {
        System.out.println(
            "seed,autonomy,coordination,mean_speed_mps,speed_sd_mps,throughput_vph,hard_brakes,distance_m,lap_estimate_s");
        for (int seed = 42; seed <= 44; seed++)
          for (double adoption : new double[] {0, .5, 1}) {
            var cfg =
                new RingExperiment.Config(seed, 32, 400, adoption, .8, 4, 1, .1, 100, adoption > 0);
            var r = RingExperiment.run(cfg);
            System.out.printf(
                Locale.ROOT,
                "%d,%.2f,%b,%.4f,%.4f,%.2f,%d,%.2f,%.2f%n",
                seed,
                adoption,
                adoption > 0,
                r.meanSpeed(),
                r.speedDeviation(),
                r.throughput(),
                r.hardBrakes(),
                r.distance(),
                r.lapTimeEstimate());
          }
      }
      case "osm" -> {
        try (var stream = Files.newInputStream(Path.of(args[1]))) {
          var graph = OsmImporter.read(stream);
          var sim = new Simulation(graph, Simulation.Config.defaults());
          for (int i = 0; i < 800; i++) {
            sim.step();
            sim.assertInvariants();
          }
          var m = sim.snapshot().metrics();
          System.out.printf(
              "junctions=%d roads=%d weak_components=%d requested=%d exited=%d active=%d"
                  + " pending=%d%n",
              graph.junctions.size(),
              graph.roads.size(),
              graph.weakComponents,
              m.requested(),
              m.exited(),
              m.active(),
              m.pending());
        }
      }
      case "scale" -> {
        System.out.println(
            "target,grid_size,demand,warmup_ticks,active_start,active_end,mean_tick_ms,p95_tick_ms,jvm_heap_bytes,requested,pending");
        int[] targets = {100, 1000, 10000}, sizes = {4, 12, 28}, warm = {400, 1200, 2400};
        double[] rates = {1, 5, 30};
        for (int i = 0; i < targets.length; i++) {
          var s =
              new Simulation(
                  Network.grid(sizes[i]),
                  new Simulation.Config(42, rates[i], 0, Simulation.Strategy.FIXED, .1, true, 4));
          s.run(warm[i]);
          s.assertInvariants();
          int activeStart = s.snapshot().metrics().active();
          double[] times = new double[200];
          for (int t = 0; t < times.length; t++) {
            long start = System.nanoTime();
            s.step();
            times[t] = (System.nanoTime() - start) / 1e6;
          }
          s.assertInvariants();
          Arrays.sort(times);
          var m = s.snapshot().metrics();
          System.out.printf(
              Locale.ROOT,
              "%d,%d,%.1f,%d,%d,%d,%.3f,%.3f,%d,%d,%d%n",
              targets[i],
              sizes[i],
              rates[i],
              warm[i],
              activeStart,
              m.active(),
              Arrays.stream(times).average().orElse(0),
              times[189],
              m.memoryBytes(),
              m.requested(),
              m.pending());
        }
      }
      case "optimization" -> pairedTrials();
      default -> throw new IllegalArgumentException("ring | osm <file> | scale | optimization");
    }
  }

  private static Simulation.Config variant(
      double autonomy,
      Optimization.SignalMode signals,
      Optimization.RoutingMode routing,
      boolean cooperative,
      boolean merging) {
    return new Simulation.Config(
        42,
        2,
        autonomy,
        Simulation.Strategy.FIXED,
        .1,
        true,
        4,
        18.0,
        1.0,
        60.0,
        120.0,
        Optimization.standard(signals, routing, Router.Algorithm.ASTAR, cooperative, merging));
  }

  private static void pairedTrials() {
    var fixed = Optimization.SignalMode.FIXED;
    var staticTime = Optimization.RoutingMode.STATIC_TIME;
    var comparisons =
        List.of(
            new Comparison(
                "pressure",
                "four-way",
                variant(0, fixed, staticTime, false, false),
                variant(0, Optimization.SignalMode.MAX_PRESSURE, staticTime, false, false)),
            new Comparison(
                "routing",
                "small-grid",
                variant(0, fixed, staticTime, false, false),
                variant(0, fixed, Optimization.RoutingMode.DYNAMIC, false, false)),
            new Comparison(
                "cooperative",
                "highway",
                variant(1, fixed, staticTime, false, false),
                variant(1, fixed, staticTime, true, false)),
            new Comparison(
                "merging",
                "merge",
                variant(1, fixed, staticTime, true, false),
                variant(1, fixed, staticTime, true, true)),
            new Comparison(
                "green-wave",
                "arterial",
                variant(0, fixed, staticTime, false, false),
                variant(0, Optimization.SignalMode.COORDINATED, staticTime, false, false)));
    System.out.println(
        "experiment,network,variant,seed,requested,completed,active,pending,mean_travel_s,mean_delay_s,throughput_vph,congestion_road_s,max_queue,hard_brakes,compute_ms,signal_changes,reroutes,platoon_formations,platoon_dissolutions,merge_requests,cooperative_merges");
    for (var comparison : comparisons) {
      var graph = ScenarioCatalog.get(comparison.network()).network();
      for (var trial :
          Experiment.compare(graph, comparison.a(), graph, comparison.b(), 2400, 3, 42)) {
        var m = trial.metrics();
        System.out.printf(
            Locale.ROOT,
            "%s,%s,%s,%d,%d,%d,%d,%d,%.3f,%.3f,%.3f,%.3f,%d,%d,%.3f,%d,%d,%d,%d,%d,%d%n",
            comparison.name(),
            comparison.network(),
            trial.variant(),
            trial.seed(),
            m.requested(),
            m.exited(),
            m.active(),
            m.pending(),
            m.meanTravel(),
            m.meanDelay(),
            m.throughput(),
            m.congestionSeconds(),
            m.maxQueue(),
            m.hardBrakes(),
            m.totalProcessingNanos() / 1e6,
            m.signalChanges(),
            m.reroutes(),
            m.platoonFormations(),
            m.platoonDissolutions(),
            m.mergeRequests(),
            m.cooperativeMerges());
      }
    }
  }

  private record Comparison(
      String name, String network, Simulation.Config a, Simulation.Config b) {}
}
