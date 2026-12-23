package flow;

import java.util.concurrent.TimeUnit;
import org.openjdk.jmh.annotations.*;

@BenchmarkMode(Mode.AverageTime)
@OutputTimeUnit(TimeUnit.MICROSECONDS)
@Warmup(iterations = 2, time = 1)
@Measurement(iterations = 3, time = 1)
@Fork(1)
@State(Scope.Thread)
public class RoutingBenchmark {
  @Param({"5", "20", "40"})
  public int size;

  private Router router;
  private String target;

  @Setup
  public void setup() {
    router = new Router(Network.grid(size));
    target = (size - 1) + "-" + (size - 1);
  }

  @Benchmark
  public Object dijkstra() {
    return router.find("0-0", target, Router.Algorithm.DIJKSTRA, r -> r.length() / r.speed());
  }

  @Benchmark
  public Object astar() {
    return router.find("0-0", target, Router.Algorithm.ASTAR, r -> r.length() / r.speed());
  }
}
