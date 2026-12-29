package flow.server;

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
  private boolean running;
  private double speed = 1;
  private long lastAdvance = System.nanoTime();
  private long lastRead = lastAdvance;
  private double credit;

  LiveSignalComparison(
      Network graph,
      Simulation.Config config,
      List<Simulation.Incident> incidents,
      Optimization.SignalMode mode) {
    if (mode != Optimization.SignalMode.ADAPTIVE && mode != Optimization.SignalMode.MAX_PRESSURE)
      throw new IllegalArgumentException("Choose adaptive or max-pressure signals");
    fixed = new Simulation(graph, withSignals(config, Optimization.SignalMode.FIXED));
    if (fixed.snapshot().signals().isEmpty())
      throw new IllegalArgumentException("Load a network with traffic signals to compare");
    optimized = new Simulation(graph, withSignals(config, mode));
    for (var incident : incidents) {
      fixed.incident(incident);
      optimized.incident(incident);
    }
  }

  private static Simulation.Config withSignals(Simulation.Config c, Optimization.SignalMode mode) {
    return new Simulation.Config(
        c.seed(),
        c.demand(),
        c.autonomy(),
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
    running = control.running() && fixed.time() < 1800;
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
    for (int i = 0; i < ticks && fixed.time() < 1800; i++) {
      fixed.step();
      optimized.step();
    }
    if (fixed.time() >= 1800) running = false;
  }

  boolean expired(long now) {
    return now - lastRead > TimeUnit.MINUTES.toNanos(2);
  }
}
