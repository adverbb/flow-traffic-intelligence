package flow;

import java.util.*;
import java.util.function.ToDoubleFunction;

public final class Router {
  public enum Algorithm {
    DIJKSTRA,
    ASTAR
  }

  public record Route(List<String> roads, double cost, int expanded) {}

  private record Entry(String node, double distance, double priority) {}

  private final Network network;
  private final double heuristicScale;

  public Router(Network network) {
    this.network = network;
    double scale = Double.POSITIVE_INFINITY;
    for (var r : network.roads.values()) {
      var a = network.junctions.get(r.from());
      var b = network.junctions.get(r.to());
      double d = Math.hypot(a.x() - b.x(), a.y() - b.y());
      if (d > 0) scale = Math.min(scale, r.length() / r.speed() / d);
    }
    heuristicScale = Double.isFinite(scale) ? scale : 0;
  }

  public Optional<Route> find(
      String from, String to, Algorithm algorithm, ToDoubleFunction<Network.Road> weight) {
    if (!network.junctions.containsKey(from) || !network.junctions.containsKey(to))
      return Optional.empty();
    var best = new HashMap<String, Double>();
    var previous = new HashMap<String, Network.Road>();
    var queue =
        new PriorityQueue<Entry>(
            Comparator.comparingDouble(Entry::priority).thenComparing(Entry::node));
    best.put(from, 0.0);
    queue.add(new Entry(from, 0, 0));
    int expanded = 0;
    while (!queue.isEmpty()) {
      var q = queue.remove();
      if (q.distance() != best.get(q.node())) continue;
      expanded++;
      if (q.node().equals(to)) {
        var route = new ArrayList<String>();
        String at = to;
        while (!at.equals(from)) {
          var r = previous.get(at);
          route.add(r.id());
          at = r.from();
        }
        Collections.reverse(route);
        return Optional.of(new Route(List.copyOf(route), q.distance(), expanded));
      }
      for (var r : network.outgoing.get(q.node())) {
        double w = weight.applyAsDouble(r);
        if (w == Double.POSITIVE_INFINITY) continue;
        if (!Double.isFinite(w) || w < r.length() / r.speed())
          throw new IllegalArgumentException("Weight must be at least free-flow time");
        double next = q.distance() + w;
        if (next < best.getOrDefault(r.to(), Double.POSITIVE_INFINITY)) {
          best.put(r.to(), next);
          previous.put(r.to(), r);
          double h = 0;
          if (algorithm == Algorithm.ASTAR) {
            var a = network.junctions.get(r.to());
            var b = network.junctions.get(to);
            h = heuristicScale * Math.hypot(a.x() - b.x(), a.y() - b.y());
          }
          queue.add(new Entry(r.to(), next, next + h));
        }
      }
    }
    return Optional.empty();
  }

  public List<Route> alternatives(String from, String to, ToDoubleFunction<Network.Road> weight) {
    var first = find(from, to, Algorithm.ASTAR, weight);
    if (first.isEmpty()) return List.of();
    var routes = new ArrayList<Route>();
    routes.add(first.get());
    for (String excluded : first.get().roads()) {
      find(
              from,
              to,
              Algorithm.ASTAR,
              r -> r.id().equals(excluded) ? Double.POSITIVE_INFINITY : weight.applyAsDouble(r))
          .filter(r -> routes.stream().noneMatch(existing -> existing.roads().equals(r.roads())))
          .ifPresent(routes::add);
    }
    routes.sort(Comparator.comparingDouble(Route::cost));
    return List.copyOf(routes.subList(0, Math.min(routes.size(), 3)));
  }
}
