package flow;

import java.util.*;

/** Stitch three local junction models together in a common metric frame. */
public final class LyonsCorridor {
  private static final String WEST = "Lyons West", EAST = "Lyons East";
  private static final List<String> SITES =
      List.of("Wiley Canyon", "Orchard Village", "Newhall Ave");

  private LyonsCorridor() {}

  public static final int TRIAL_MINUTES = 10;

  /** Common protocol for published batches and interactive replay. */
  public static Simulation.Config trialConfig(
      Network graph, int percent, long seed, Optimization.SignalMode mode, int share) {
    double demand =
        graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum()
            / 3600.0
            * (percent / 100.0);
    return new Simulation.Config(
        seed,
        demand,
        share / 100.0,
        Simulation.Strategy.FIXED,
        .1,
        true,
        4,
        18.,
        1.,
        60.,
        120.,
        Optimization.legacy(Simulation.Strategy.FIXED).withSignalMode(mode));
  }

  private static boolean internal(int site, String leg) {
    return (site > 0 && leg.equals(WEST)) || (site < SITES.size() - 1 && leg.equals(EAST));
  }

  private static String name(int site, Network.Junction n) {
    if (!n.terminal()) return SITES.get(site);
    if (!internal(site, n.id())) return n.id();
    return SITES.get(site) + (n.id().equals(WEST) ? " west leg" : " east leg");
  }

  public static Network build(boolean pm) {
    var sites =
        List.of(
            SantaClaritaIntersections.wileyLyons(pm),
            SantaClaritaIntersections.orchardLyons(pm),
            SantaClaritaIntersections.newhallLyons(pm));
    var origin = sites.getFirst();
    var nodes = new LinkedHashMap<String, Network.Junction>();
    var roads = new ArrayList<Network.Road>();
    var trips = new ArrayList<Network.DemandMovement>();
    double longitudeScale = 111320 * Math.cos(Math.toRadians(origin.originLat));
    for (int i = 0; i < sites.size(); i++) {
      var site = sites.get(i);
      double x = (site.originLon - origin.originLon) * longitudeScale;
      double y = (origin.originLat - site.originLat) * 110540;
      for (var n : site.junctions.values()) {
        var id = name(i, n);
        boolean boundary = n.terminal() && !internal(i, n.id());
        nodes.put(id, new Network.Junction(id, x + n.x(), y + n.y(), n.control(), boundary, 1));
        if (boundary) {
          int count =
              site.demandMovements.stream()
                  .filter(m -> m.from().equals(id))
                  .mapToInt(Network.DemandMovement::count)
                  .sum();
          distribute(sites, i, id, id, count, trips);
        }
      }
      for (var r : site.roads.values()) {
        String from = name(i, site.junctions.get(r.from())),
            to = name(i, site.junctions.get(r.to()));
        roads.add(
            new Network.Road(
                from + " > " + to,
                from,
                to,
                r.length(),
                r.speed(),
                r.lanes(),
                List.of(),
                r.priority(),
                r.laneTurns()));
      }
      if (i > 0) {
        var west = nodes.get(name(i - 1, sites.get(i - 1).junctions.get(EAST)));
        var east = nodes.get(name(i, site.junctions.get(WEST)));
        double distance = Math.hypot(east.x() - west.x(), east.y() - west.y());
        // Keep turning pockets local to each stop line. Midblock links carry through lanes only.
        for (var a : List.of(west, east)) {
          var b = a == west ? east : west;
          roads.add(
              new Network.Road(a.id() + " > " + b.id(), a.id(), b.id(), distance, 35 * .44704, 3));
        }
      }
    }
    return new Network(nodes.values(), roads, origin.originLat, origin.originLon, trips);
  }

  // Conditional turn shares form end-to-end trips. Round cumulative allocations so that
  // every upstream vehicle is assigned once, even after several downstream splits.
  private static void distribute(
      List<Network> sites,
      int i,
      String origin,
      String approach,
      int volume,
      List<Network.DemandMovement> trips) {
    var turns =
        sites.get(i).demandMovements.stream().filter(m -> m.from().equals(approach)).toList();
    int total = turns.stream().mapToInt(Network.DemandMovement::count).sum();
    int cumulative = 0, assigned = 0;
    for (var turn : turns) {
      cumulative += turn.count();
      int target = (int) Math.round((double) volume * cumulative / total);
      int count = target - assigned;
      assigned = target;
      if (count == 0) continue;
      if (!internal(i, turn.to())) trips.add(new Network.DemandMovement(origin, turn.to(), count));
      else if (turn.to().equals(EAST)) distribute(sites, i + 1, origin, WEST, count, trips);
      else distribute(sites, i - 1, origin, EAST, count, trips);
    }
  }
}
