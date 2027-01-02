package flow.server;

import flow.LyonsCorridor;
import flow.Network;
import flow.Optimization;
import flow.Simulation;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

final class LiveSignalComparison {
  record Frame(
      String id,
      Simulation.Snapshot fixed,
      Simulation.Snapshot optimized,
      boolean running,
      double speed) {}

  record Started(String source, Network network, Frame frame) {}

  private final String id = UUID.randomUUID().toString();
  private final Simulation fixed;
  private final Simulation optimized;
  private final int duration;

  record Replay(
      String period,
      int demand,
      Long seed,
      Optimization.SignalMode mode,
      Integer share,
      Boolean signals) {
    Network network() {
      if (!("AM".equals(period) || "PM".equals(period))
          || !List.of(75, 100, 125).contains(demand)
          || seed == null
          || signals == null
          || share == null
          || !List.of(0, 25, 50, 75, 100).contains(share)
          || mode == null
          || !List.of(
                  Optimization.SignalMode.FIXED,
                  Optimization.SignalMode.ADAPTIVE,
                  Optimization.SignalMode.MAX_PRESSURE)
              .contains(mode)
          || (demand != 100 && mode != Optimization.SignalMode.FIXED && share != 0))
        throw new IllegalArgumentException("Unknown Lyons trial settings");
      return LyonsCorridor.build(period.equals("PM"));
    }
  }

  LiveSignalComparison(Network graph, Replay trial) {
    duration = LyonsCorridor.TRIAL_MINUTES * 60;
    fixed =
        new Simulation(
            graph,
            LyonsCorridor.trialConfig(
                graph,
                trial.demand,
                trial.seed,
                trial.signals ? Optimization.SignalMode.FIXED : trial.mode,
                trial.signals ? trial.share : 0));
    optimized =
        new Simulation(
            graph,
            LyonsCorridor.trialConfig(graph, trial.demand, trial.seed, trial.mode, trial.share));
    speed = 8;
    running = true;
    lastAdvance = System.nanoTime();
  }

  private boolean running;
  private double speed = 1;
  private long lastAdvance = System.nanoTime();
  private long lastRead = lastAdvance;
  private double credit;

  LiveSignalComparison(
      Network graph,
      Simulation.Config config,
      List<Simulation.Incident> incidents,
      Optimization.SignalMode mode,
      Double selfDrivingShare) {
    duration = 1800;
    boolean drivers = selfDrivingShare != null;
    if (drivers && mode != Optimization.SignalMode.FIXED)
      throw new IllegalArgumentException("Driver comparisons require fixed timing");
    if (!drivers
        && mode != Optimization.SignalMode.ADAPTIVE
        && mode != Optimization.SignalMode.MAX_PRESSURE)
      throw new IllegalArgumentException("Choose adaptive or max-pressure signals");
    fixed =
        new Simulation(
            graph, variant(config, Optimization.SignalMode.FIXED, drivers ? 0 : config.autonomy()));
    if (fixed.snapshot().signals().isEmpty())
      throw new IllegalArgumentException("Load a network with traffic signals to compare");
    optimized =
        new Simulation(
            graph, variant(config, mode, drivers ? selfDrivingShare : config.autonomy()));
    for (var incident : incidents) {
      fixed.incident(incident);
      optimized.incident(incident);
    }
  }

  private static Simulation.Config variant(
      Simulation.Config c, Optimization.SignalMode mode, double share) {
    return new Simulation.Config(
        c.seed(),
        c.demand(),
        share,
        c.strategy(),
        c.latency(),
        c.communication(),
        c.platoonSize(),
        c.fixedGreenSeconds(),
        c.peakMultiplier(),
        c.peakStart(),
        c.peakDuration(),
        c.optimization().withSignalMode(mode));
  }

  Frame frame() {
    lastRead = System.nanoTime();
    return new Frame(id, fixed.snapshot(), optimized.snapshot(), running, speed);
  }

  Frame control(LiveService.Control control) {
    if (!Double.isFinite(control.speed()) || control.speed() < .25 || control.speed() > 16)
      throw new IllegalArgumentException("Playback speed must be 0.25–16×");
    running = control.running() && fixed.time() < duration;
    speed = control.speed();
    credit = 0;
    lastAdvance = System.nanoTime();
    return frame();
  }

  void advance(long now) {
    if (!running) return;
    credit += Math.min(.25, (now - lastAdvance) / 1e9) * speed / Simulation.DT;
    lastAdvance = now;
    int ticks = Math.min(16, (int) credit);
    credit -= ticks;
    for (int i = 0; i < ticks && fixed.time() < duration; i++) {
      fixed.step();
      optimized.step();
    }
    if (fixed.time() >= duration) running = false;
  }

  boolean expired(long now) {
    return now - lastRead > TimeUnit.MINUTES.toNanos(2);
  }
}
