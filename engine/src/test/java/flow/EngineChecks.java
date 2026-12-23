package flow;

import java.util.*;

public final class EngineChecks {
  static void check(boolean condition, String message) {
    if (!condition) throw new AssertionError(message);
  }

  public static void main(String[] args) {
    var network = Network.grid(4);
    var router = new Router(network);
    for (var a : network.junctions.keySet())
      for (var b : network.junctions.keySet()) {
        var d =
            router.find(a, b, Router.Algorithm.DIJKSTRA, r -> r.length() / r.speed()).orElseThrow();
        var s =
            router.find(a, b, Router.Algorithm.ASTAR, r -> r.length() / r.speed()).orElseThrow();
        check(Math.abs(d.cost() - s.cost()) < 1e-9, "Shortest paths disagree");
      }
    check(
        router.find("0-0", "3-3", Router.Algorithm.ASTAR, r -> Double.POSITIVE_INFINITY).isEmpty(),
        "Blocked graph");
    check(
        router.alternatives("0-0", "3-3", r -> r.length() / r.speed()).size() > 1, "Alternatives");
    var cfg = new Simulation.Config(42, 1.5, 0.6, Simulation.Strategy.PRESSURE, 0.1, true, 4);
    var left = new Simulation(network, cfg);
    var right = new Simulation(network, cfg);
    for (int i = 0; i < 1600; i++) {
      if (i == 600) {
        var incident = new Simulation.Incident("1-1>2-1", 0.8, true);
        left.incident(incident);
        right.incident(incident);
      }
      left.step();
      right.step();
      left.assertInvariants();
      right.assertInvariants();
      check(
          left.snapshot().vehicles().equals(right.snapshot().vehicles()),
          "Nondeterministic vehicles");
    }
    check(left.snapshot().metrics().exited() > 0, "No trips completed");
    var empty = new Simulation(new Network(List.of(), List.of()), Simulation.Config.defaults());
    empty.run(10);
    empty.assertInvariants();
    System.out.println(
        "Engine checks passed; completed " + left.snapshot().metrics().exited() + " trips.");
  }
}
