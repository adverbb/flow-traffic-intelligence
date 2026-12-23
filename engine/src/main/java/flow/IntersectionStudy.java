package flow;

import java.util.*;

/** Reproducible, headless strategy evaluation using the same network, OD distribution and seed. */
public final class IntersectionStudy {
  private record Variant(
      String name, double av, Optimization.SignalMode mode, boolean cooperative) {}

  private static final List<Variant> VARIANTS =
      List.of(
          new Variant("fixed", 0, Optimization.SignalMode.FIXED, false),
          new Variant("adaptive", 0, Optimization.SignalMode.ADAPTIVE, false),
          new Variant("max-pressure", 0, Optimization.SignalMode.MAX_PRESSURE, false),
          new Variant("fixed-av50", .5, Optimization.SignalMode.FIXED, false),
          new Variant("fixed-cooperative50", .5, Optimization.SignalMode.FIXED, true),
          new Variant("adaptive-cooperative50", .5, Optimization.SignalMode.ADAPTIVE, true));

  public static void main(String[] args) {
    System.out.println(
        "scenario,seed,seconds,requested_vph,variant,requested,entered,completed,pending,active,throughput_vph,waiting_s,mean_travel_s,peak_queue,road_loss_vehicle_h,pending_vehicle_h,hard_brakes,mean_crossing_s,crossings");
    for (String id :
        List.of(
            "mcbean-valencia-am",
            "mcbean-valencia-pm",
            "mcbean-magic-am",
            "mcbean-magic-pm",
            "mcbean-newhall")) {
      var graph = ScenarioCatalog.get(id).network();
      double rate =
          graph.demandMovements.isEmpty()
              ? 5000.0
              : graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum();
      for (int seed = 42; seed <= 44; seed++)
        for (var variant : VARIANTS) {
          var policy =
              Optimization.standard(
                  variant.mode(),
                  Optimization.RoutingMode.STATIC_TIME,
                  Router.Algorithm.ASTAR,
                  variant.cooperative(),
                  false);
          var cfg =
              new Simulation.Config(
                  seed,
                  rate / 3600,
                  variant.av(),
                  Simulation.Strategy.FIXED,
                  .1,
                  true,
                  4,
                  18.,
                  1.,
                  60.,
                  120.,
                  policy);
          var sim = new Simulation(graph, cfg);
          for (int tick = 0; tick < 2400; tick++) {
            sim.step();
            if (tick % 100 == 0) sim.assertInvariants();
          }
          sim.assertInvariants();
          var m = sim.snapshot().metrics();
          var p = m.performance();
          System.out.printf(
              Locale.ROOT,
              "%s,%d,600,%.0f,%s,%d,%d,%d,%d,%d,%.3f,%.3f,%.3f,%d,%.4f,%.4f,%d,%.3f,%d%n",
              id,
              seed,
              rate,
              variant.name(),
              m.requested(),
              m.entered(),
              m.exited(),
              m.pending(),
              m.active(),
              m.throughput(),
              m.meanDelay(),
              m.meanTravel(),
              p.peakNetworkQueue(),
              p.speedDeficitVehicleHours(),
              p.pendingVehicleHours(),
              m.hardBrakes(),
              p.meanCrossingTime(),
              p.crossingsCompleted());
        }
    }
  }
}
