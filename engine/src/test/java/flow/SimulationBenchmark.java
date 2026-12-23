package flow;

import java.util.concurrent.TimeUnit;
import org.openjdk.jmh.annotations.*;

@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.MILLISECONDS)
@Warmup(iterations = 2, time = 1)
@Measurement(iterations = 3, time = 1)
@Fork(1)
@State(Scope.Thread)
public class SimulationBenchmark {
  @Param({"1", "5", "10"})
  public int demand;

  private Simulation sim;

  @Setup(Level.Iteration)
  public void setup() {
    sim =
        new Simulation(
            Network.grid(12),
            new Simulation.Config(42, demand, .5, Simulation.Strategy.PRESSURE, .1, true, 4));
    sim.run(1200);
  }

  @Benchmark
  public Object runTicks() {
    sim.run(10);
    return sim.snapshot().metrics().active();
  }
}
