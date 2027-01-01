package flow;

import java.util.*;

public final class Network {
  public enum Control {
    AUTO,
    SIGNAL,
    STOP,
    YIELD,
    UNCONTROLLED
  }

  public record Junction(
      String id, double x, double y, Control control, Boolean terminal, Integer sourceWeight) {
    public Junction(String id, double x, double y) {
      this(id, x, y, Control.AUTO, false, 1);
    }

    public Junction {
      if (id == null || id.isBlank() || !Double.isFinite(x) || !Double.isFinite(y))
        throw new IllegalArgumentException("Invalid junction");
      if (control == null) control = Control.AUTO;
      if (terminal == null) terminal = false;
      if (sourceWeight == null || sourceWeight == 0) sourceWeight = 1;
      if (sourceWeight < 1 || sourceWeight > 10)
        throw new IllegalArgumentException("Invalid origin weight");
    }
  }

  public enum Turn {
    ANY,
    LEFT,
    THROUGH,
    RIGHT,
    THROUGH_RIGHT,
    UTURN;

    public boolean allows(Turn movement) {
      return this == ANY
          || this == movement
          || (this == THROUGH_RIGHT && (movement == THROUGH || movement == RIGHT));
    }
  }

  public record ShapePoint(double x, double y) {}

  public record Road(
      String id,
      String from,
      String to,
      double length,
      double speed,
      int lanes,
      List<ShapePoint> shape,
      Integer priority,
      List<Turn> laneTurns) {
    public Road(String id, String from, String to, double length, double speed, int lanes) {
      this(id, from, to, length, speed, lanes, List.of(), 1, null);
    }

    public Road(
        String id,
        String from,
        String to,
        double length,
        double speed,
        int lanes,
        List<ShapePoint> shape) {
      this(id, from, to, length, speed, lanes, shape, 1, null);
    }

    public Road(
        String id,
        String from,
        String to,
        double length,
        double speed,
        int lanes,
        List<ShapePoint> shape,
        Integer priority) {
      this(id, from, to, length, speed, lanes, shape, priority, null);
    }

    public Road {
      if (id == null
          || from == null
          || to == null
          || from.equals(to)
          || !Double.isFinite(length)
          || length < 6
          || !Double.isFinite(speed)
          || speed <= 0
          || speed > 60
          || lanes < 1
          || lanes > 8) throw new IllegalArgumentException("Invalid road");
      laneTurns =
          laneTurns == null || laneTurns.isEmpty()
              ? Collections.nCopies(lanes, Turn.ANY)
              : List.copyOf(laneTurns);
      if (laneTurns.size() != lanes)
        throw new IllegalArgumentException("Lane movement count must match lanes");
      shape = shape == null ? List.of() : List.copyOf(shape);
      if (priority == null || priority == 0) priority = 1;
      if (priority < 1 || priority > 3) throw new IllegalArgumentException("Invalid road priority");
      for (var p : shape)
        if (!Double.isFinite(p.x()) || !Double.isFinite(p.y()))
          throw new IllegalArgumentException("Invalid road shape");
    }

    public int capacity() {
      return Math.max(1, (int) (length / 7)) * lanes;
    }
  }

  public record DemandMovement(String from, String to, int count) {}

  public final List<DemandMovement> demandMovements;
  public final Double originLat, originLon;
  public final int weakComponents;
  public final Map<String, Junction> junctions;
  public final JunctionGeometry geometry;
  public final Map<String, Road> roads;
  public final Map<String, List<Road>> outgoing, incoming;

  public Network(Collection<Junction> nodes, Collection<Road> links) {
    this(nodes, links, null, null);
  }

  public Network(
      Collection<Junction> nodes, Collection<Road> links, Double originLat, Double originLon) {
    this(nodes, links, originLat, originLon, List.of());
  }

  public Network(
      Collection<Junction> nodes,
      Collection<Road> links,
      Double originLat,
      Double originLon,
      List<DemandMovement> movements) {
    this.originLat = originLat;
    this.originLon = originLon;
    var n = new LinkedHashMap<String, Junction>();
    var r = new LinkedHashMap<String, Road>();
    var out = new LinkedHashMap<String, List<Road>>();
    var in = new LinkedHashMap<String, List<Road>>();
    for (var node : nodes) {
      if (n.putIfAbsent(node.id(), node) != null)
        throw new IllegalArgumentException("Duplicate junction");
      out.put(node.id(), new ArrayList<>());
      in.put(node.id(), new ArrayList<>());
    }
    for (var road : links) {
      if (!n.containsKey(road.from())
          || !n.containsKey(road.to())
          || r.putIfAbsent(road.id(), road) != null)
        throw new IllegalArgumentException("Invalid road endpoints or duplicate");
      out.get(road.from()).add(road);
      in.get(road.to()).add(road);
    }
    out.replaceAll((k, v) -> List.copyOf(v));
    in.replaceAll((k, v) -> List.copyOf(v));
    demandMovements = movements == null ? List.of() : List.copyOf(movements);
    for (var movement : demandMovements) {
      if (movement.count() <= 0
          || !n.containsKey(movement.from())
          || !n.containsKey(movement.to())
          || movement.from().equals(movement.to())
          || !n.get(movement.from()).terminal()
          || !n.get(movement.to()).terminal())
        throw new IllegalArgumentException("Invalid measured demand movement");
    }
    junctions = Collections.unmodifiableMap(n);
    roads = Collections.unmodifiableMap(r);
    outgoing = Collections.unmodifiableMap(out);
    incoming = Collections.unmodifiableMap(in);
    var unseen = new HashSet<>(n.keySet());
    int components = 0;
    while (!unseen.isEmpty()) {
      components++;
      var queue = new ArrayDeque<String>();
      String root = unseen.iterator().next();
      unseen.remove(root);
      queue.add(root);
      while (!queue.isEmpty()) {
        String node = queue.remove();
        for (var road : out.get(node)) if (unseen.remove(road.to())) queue.add(road.to());
        for (var road : in.get(node)) if (unseen.remove(road.from())) queue.add(road.from());
      }
    }
    weakComponents = components;
    geometry = new JunctionGeometry(this);
  }

  public static Network grid(int size) {
    if (size < 2 || size > 60) throw new IllegalArgumentException("Grid size 2–60");
    var nodes = new ArrayList<Junction>();
    var links = new ArrayList<Road>();
    for (int y = 0; y < size; y++)
      for (int x = 0; x < size; x++) nodes.add(new Junction(x + "-" + y, x * 180, y * 180));
    for (var a : nodes)
      for (var b : nodes) {
        double d = Math.hypot(a.x() - b.x(), a.y() - b.y());
        if (d == 180)
          links.add(
              new Road(
                  a.id() + ">" + b.id(),
                  a.id(),
                  b.id(),
                  d,
                  a.y() == b.y() ? 15 : 12,
                  a.y() == b.y() ? 2 : 1));
      }
    return new Network(nodes, links);
  }
}
