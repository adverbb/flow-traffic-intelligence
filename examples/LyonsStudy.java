import flow.LyonsCorridor;
import flow.Network;
import flow.Optimization;
import flow.Simulation;
import java.util.Locale;

/** Matched 10-minute trials from an empty network. Change driver share or signals separately. */
public class LyonsStudy {
  public static void main(String[] args) {
    System.out.println(
        "period,seed,signals,self_driving_pct,requested,entered,finished,pending,mean_wait_s,mean_queue_per_road");
    for (boolean evening : new boolean[] {false, true}) {
      var graph = LyonsCorridor.build(evening);
      double demand =
          graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum() / 3600.0;
      for (int seed = 42; seed <= 46; seed++) {
        for (var mode :
            new Optimization.SignalMode[] {
              Optimization.SignalMode.FIXED,
              Optimization.SignalMode.ADAPTIVE,
              Optimization.SignalMode.MAX_PRESSURE
            }) {
          for (int percent : new int[] {0, 25, 50, 75, 100}) {
            if (mode != Optimization.SignalMode.FIXED && percent > 0) continue;
            var policy = Optimization.legacy(Simulation.Strategy.FIXED).withSignalMode(mode);
            var sim =
                new Simulation(
                    graph,
                    new Simulation.Config(
                        seed,
                        demand,
                        percent / 100.0,
                        Simulation.Strategy.FIXED,
                        .1,
                        true,
                        4,
                        18.,
                        1.,
                        60.,
                        120.,
                        policy));
            sim.run((int) (600 / Simulation.DT));
            sim.assertInvariants();
            var m = sim.snapshot().metrics();
            System.out.printf(
                Locale.ROOT,
                "%s,%d,%s,%d,%d,%d,%d,%d,%.4f,%.4f%n",
                evening ? "PM" : "AM",
                seed,
                mode,
                percent,
                m.requested(),
                m.entered(),
                m.exited(),
                m.pending(),
                m.meanDelay(),
                m.performance().meanQueue());
          }
        }
      }
    }
  }
}
