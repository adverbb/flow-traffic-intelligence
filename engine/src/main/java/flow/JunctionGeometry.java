package flow;

import static flow.Network.ShapePoint;

import java.util.*;

/** A metric representation shared by the lane followers, crossing controller and map. */
public final class JunctionGeometry {
  public static final double LANE_WIDTH = 3.2, FIRST_LANE_OFFSET = 3.3;

  public record LanePath(
      String id, int index, Network.Turn turn, List<ShapePoint> shape, double length) {}

  public record RoadPath(List<ShapePoint> shape, double length, List<LanePath> lanes) {}

  public record Connector(
      String id,
      String junction,
      String incoming,
      int incomingLane,
      String outgoing,
      int outgoingLane,
      Network.Turn turn,
      List<ShapePoint> shape,
      double length,
      double speed) {}

  private record Pose(ShapePoint point, double dx, double dy) {}

  private record Key(String incoming, int inLane, String outgoing, int outLane) {}

  private record ConflictKey(String first, String second) {}

  public final Map<String, RoadPath> roads;
  public final Map<String, Double> radii;
  public final List<Connector> connections;
  private final Network network;
  private final Map<Key, Connector> connectors = new java.util.concurrent.ConcurrentHashMap<>();
  private final Map<ConflictKey, Boolean> conflicts =
      new java.util.concurrent.ConcurrentHashMap<>();

  public JunctionGeometry(Network network) {
    this.network = network;
    var radius = new LinkedHashMap<String, Double>();
    for (var node : network.junctions.values()) {
      int lanes =
          Math.max(
              network.incoming.get(node.id()).stream()
                  .mapToInt(Network.Road::lanes)
                  .max()
                  .orElse(1),
              network.outgoing.get(node.id()).stream()
                  .mapToInt(Network.Road::lanes)
                  .max()
                  .orElse(1));
      radius.put(
          node.id(),
          node.terminal()
                  || network.incoming.get(node.id()).isEmpty()
                  || network.outgoing.get(node.id()).isEmpty()
              ? 0.0
              : FIRST_LANE_OFFSET + lanes * LANE_WIDTH + 4);
    }
    radii = Collections.unmodifiableMap(radius);
    var paths = new LinkedHashMap<String, RoadPath>();
    for (var road : network.roads.values()) {
      var raw =
          road.shape().size() >= 2 ? road.shape() : List.of(point(road.from()), point(road.to()));
      double total = length(raw);
      if (total < 0.01)
        throw new IllegalArgumentException("Degenerate road geometry: " + road.id());
      double cap = Math.min(total * .24, Math.max(0, (total - 6) / 2));
      double start = Math.min(cap, radius.get(road.from())),
          end = total - Math.min(cap, radius.get(road.to()));
      var clipped = new ArrayList<ShapePoint>();
      clipped.add(pose(raw, start, 0).point());
      double traversed = 0;
      for (int i = 1; i < raw.size() - 1; i++) {
        traversed += distance(raw.get(i - 1), raw.get(i));
        if (traversed > start && traversed < end) clipped.add(raw.get(i));
      }
      clipped.add(pose(raw, end, 0).point());
      var lanes = new ArrayList<LanePath>();
      for (int lane = 0; lane < road.lanes(); lane++) {
        var line = offsetPath(clipped, laneOffset(lane));
        lanes.add(
            new LanePath(
                road.id() + "#" + lane, lane, road.laneTurns().get(lane), line, length(line)));
      }
      paths.put(road.id(), new RoadPath(List.copyOf(clipped), length(clipped), List.copyOf(lanes)));
    }
    roads = Collections.unmodifiableMap(paths);
    var previews = new ArrayList<Connector>();
    if (roads.size() <= 100)
      for (var in : network.roads.values())
        for (var out : network.outgoing.get(in.to())) {
          var turn = turn(in.id(), out.id());
          if (turn == Network.Turn.UTURN) continue;
          for (int lane = 0; lane < in.lanes(); lane++)
            if (in.laneTurns().get(lane) == Network.Turn.ANY || in.laneTurns().get(lane) == turn)
              previews.add(connector(in.id(), lane, out.id(), preferredLane(in, lane, out.id())));
        }
    connections = List.copyOf(previews);
  }

  public double roadLength(String road) {
    return roads.get(road).length();
  }

  public static double laneOffset(int lane) {
    return FIRST_LANE_OFFSET + LANE_WIDTH * lane;
  }

  private ShapePoint point(String node) {
    var n = network.junctions.get(node);
    return new ShapePoint(n.x(), n.y());
  }

  private static double distance(ShapePoint a, ShapePoint b) {
    return Math.hypot(a.x() - b.x(), a.y() - b.y());
  }

  private static double length(List<ShapePoint> path) {
    double total = 0;
    for (int i = 1; i < path.size(); i++) total += distance(path.get(i - 1), path.get(i));
    return total;
  }

  private static List<ShapePoint> offsetPath(List<ShapePoint> path, double offset) {
    var result = new ArrayList<ShapePoint>();
    for (int i = 0; i < path.size(); i++) {
      var a = path.get(i);
      var before = path.get(Math.max(0, i - 1));
      var after = path.get(Math.min(path.size() - 1, i + 1));
      double dx = after.x() - before.x(),
          dy = after.y() - before.y(),
          d = Math.max(1e-9, Math.hypot(dx, dy));
      result.add(new ShapePoint(a.x() - dy / d * offset, a.y() + dx / d * offset));
    }
    return List.copyOf(result);
  }

  private static Pose pose(List<ShapePoint> path, double station, double offset) {
    for (int i = 1; i < path.size(); i++) {
      var a = path.get(i - 1);
      var b = path.get(i);
      double d = distance(a, b);
      if (d < 1e-9) continue;
      if (station <= d || i == path.size() - 1) {
        double dx = (b.x() - a.x()) / d, dy = (b.y() - a.y()) / d;
        double s = Math.max(0, Math.min(d, station));
        return new Pose(
            new ShapePoint(a.x() + dx * s - dy * offset, a.y() + dy * s + dx * offset), dx, dy);
      }
      station -= d;
    }
    throw new IllegalArgumentException("Degenerate path");
  }

  public Network.Turn turn(String incoming, String outgoing) {
    if (outgoing == null) return Network.Turn.THROUGH;
    var in = roads.get(incoming);
    var out = roads.get(outgoing);
    var a = pose(in.shape(), in.length(), 0);
    var b = pose(out.shape(), 0, 0);
    double angle = Math.atan2(a.dx() * b.dy() - a.dy() * b.dx(), a.dx() * b.dx() + a.dy() * b.dy());
    if (Math.abs(angle) > Math.PI * .8) return Network.Turn.UTURN;
    if (angle > Math.PI / 4) return Network.Turn.RIGHT;
    if (angle < -Math.PI / 4) return Network.Turn.LEFT;
    return Network.Turn.THROUGH;
  }

  // Shared by preview arrows and the simulator before it checks downstream availability.
  int preferredLane(Network.Road road, int lane, String next) {
    int lanes = network.roads.get(next).lanes();
    var turn = turn(road.id(), next);
    if (turn == Network.Turn.RIGHT) return Math.max(0, lanes - (road.lanes() - lane));
    if (turn == Network.Turn.THROUGH) {
      int first = road.laneTurns().indexOf(Network.Turn.THROUGH);
      return Math.clamp(lane - Math.max(0, first), 0, lanes - 1);
    }
    return Math.min(lanes - 1, lane);
  }

  public Connector connector(String incoming, int inLane, String outgoing, int outLane) {
    return connectors.computeIfAbsent(new Key(incoming, inLane, outgoing, outLane), k -> build(k));
  }

  private Connector build(Key key) {
    var in = roads.get(key.incoming());
    var out = roads.get(key.outgoing());
    var inLane = in.lanes().get(key.inLane());
    var outLane = out.lanes().get(key.outLane());
    var a = pose(inLane.shape(), inLane.length(), 0);
    var b =
        pose(outLane.shape(), Math.min(1, Simulation.LENGTH / out.length()) * outLane.length(), 0);
    var turn = turn(key.incoming(), key.outgoing());
    double chord = distance(a.point(), b.point());
    double handle = Math.max(2, chord * (turn == Network.Turn.THROUGH ? .32 : .5));
    var c = new ShapePoint(a.point().x() + a.dx() * handle, a.point().y() + a.dy() * handle);
    var d = new ShapePoint(b.point().x() - b.dx() * handle, b.point().y() - b.dy() * handle);
    var points = new ArrayList<ShapePoint>();
    for (int i = 0; i <= 24; i++) {
      double t = i / 24.0, u = 1 - t;
      points.add(
          new ShapePoint(
              u * u * u * a.point().x()
                  + 3 * u * u * t * c.x()
                  + 3 * u * t * t * d.x()
                  + t * t * t * b.point().x(),
              u * u * u * a.point().y()
                  + 3 * u * u * t * c.y()
                  + 3 * u * t * t * d.y()
                  + t * t * t * b.point().y()));
    }
    double speed =
        Math.min(
            Math.min(
                network.roads.get(key.incoming()).speed(),
                network.roads.get(key.outgoing()).speed()),
            turn == Network.Turn.THROUGH ? 13.9 : turn == Network.Turn.LEFT ? 8 : 6);
    return new Connector(
        key.incoming() + "#" + key.inLane() + ">" + key.outgoing() + "#" + key.outLane(),
        network.roads.get(key.incoming()).to(),
        key.incoming(),
        key.inLane(),
        key.outgoing(),
        key.outLane(),
        turn,
        List.copyOf(points),
        length(points),
        speed);
  }

  public boolean conflicts(Connector a, Connector b) {
    if (!a.junction().equals(b.junction())) return false;
    if (a.id().equals(b.id())) return true;
    var key =
        a.id().compareTo(b.id()) < 0
            ? new ConflictKey(a.id(), b.id())
            : new ConflictKey(b.id(), a.id());
    return conflicts.computeIfAbsent(key, k -> pathsConflict(a.shape(), b.shape()));
  }

  private static boolean pathsConflict(List<ShapePoint> a, List<ShapePoint> b) {
    for (int i = 1; i < a.size(); i++)
      for (int j = 1; j < b.size(); j++) {
        var p = a.get(i - 1);
        var q = a.get(i);
        var r = b.get(j - 1);
        var s = b.get(j);
        if (intersects(p, q, r, s)
            || Math.min(
                    Math.min(segmentDistance(p, r, s), segmentDistance(q, r, s)),
                    Math.min(segmentDistance(r, p, q), segmentDistance(s, p, q)))
                < 2.7) return true;
      }
    return false;
  }

  private static double cross(ShapePoint a, ShapePoint b, ShapePoint c) {
    return (b.x() - a.x()) * (c.y() - a.y()) - (b.y() - a.y()) * (c.x() - a.x());
  }

  private static boolean intersects(ShapePoint a, ShapePoint b, ShapePoint c, ShapePoint d) {
    return cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
  }

  private static double segmentDistance(ShapePoint a, ShapePoint b, ShapePoint c) {
    double dx = c.x() - b.x(), dy = c.y() - b.y(), den = dx * dx + dy * dy;
    double t =
        den == 0
            ? 0
            : Math.max(0, Math.min(1, ((a.x() - b.x()) * dx + (a.y() - b.y()) * dy) / den));
    return Math.hypot(a.x() - b.x() - t * dx, a.y() - b.y() - t * dy);
  }
}
