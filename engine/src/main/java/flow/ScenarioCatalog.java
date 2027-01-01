package flow;

import static flow.Network.Control.*;

import java.util.*;

public final class ScenarioCatalog {
  public record Entry(
      String id,
      String name,
      String category,
      String description,
      String phenomenon,
      String complexity,
      Network network) {}

  private static final List<Entry> ENTRIES =
      List.of(
          lyons(false),
          lyons(true),
          new Entry(
              "mcbean-valencia-am",
              "McBean Parkway × Valencia Boulevard · AM",
              "Santa Clarita",
              "Historical turning counts, April 11, 2017, 7:30–8:30 AM. 5,851 vehicles/hour"
                  + " (non-U-turn movements). Simplified OSM-derived geometry, posted speed tags"
                  + " and observed lane-group totals; signal timing is modeled.",
              "Historical demand · modeled signal baseline",
              "Advanced",
              HistoricalIntersection.mcBeanValencia(false)),
          new Entry(
              "mcbean-valencia-pm",
              "McBean Parkway × Valencia Boulevard · PM",
              "Santa Clarita",
              "Historical turning counts, April 11, 2017, 4:45–5:45 PM. 7,350 vehicles/hour"
                  + " (non-U-turn movements). Simplified OSM-derived geometry, posted speed tags"
                  + " and observed lane-group totals; signal timing is modeled.",
              "Historical demand · modeled signal baseline",
              "Advanced",
              HistoricalIntersection.mcBeanValencia(true)),
          new Entry(
              "mcbean-magic-am",
              "McBean Parkway × Magic Mountain Parkway · AM",
              "Santa Clarita",
              "April 11, 2017 measured morning turning movements (4,927 veh/h), observed turn lane"
                  + " groups, simplified OSM centerlines and modeled protected signals.",
              "Historical demand · protected turn phases",
              "Advanced",
              SantaClaritaIntersections.magicMountain(false)),
          new Entry(
              "mcbean-magic-pm",
              "McBean Parkway × Magic Mountain Parkway · PM",
              "Santa Clarita",
              "April 11, 2017 evening peak movements (7,094 veh/h), observed lane groups and"
                  + " simplified OSM centerlines; signal timing is modeled.",
              "Historical demand · protected turn phases",
              "Advanced",
              SantaClaritaIntersections.magicMountain(true)),
          new Entry(
              "wiley-lyons-am",
              "Wiley Canyon Road × Lyons Avenue · AM",
              "Santa Clarita",
              "Peak hour starting at 7:30 AM on April 11, 2017. Watch right turns share lanes with"
                  + " traffic on Lyons.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.wileyLyons(false)),
          new Entry(
              "wiley-lyons-pm",
              "Wiley Canyon Road × Lyons Avenue · PM",
              "Santa Clarita",
              "Peak hour starting at 4:15 PM on April 11, 2017. Watch right turns share lanes with"
                  + " traffic on Lyons.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.wileyLyons(true)),
          new Entry(
              "orchard-lyons-am",
              "Orchard Village Road × Lyons Avenue · AM",
              "Santa Clarita",
              "Peak hour starting at 7:15 AM on April 11, 2017. Watch two left-turn lanes feed"
                  + " Lyons from Orchard Village. Valley Street forms the south approach.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.orchardLyons(false)),
          new Entry(
              "orchard-lyons-pm",
              "Orchard Village Road × Lyons Avenue · PM",
              "Santa Clarita",
              "Peak hour starting at 4:15 PM on April 11, 2017. Watch two left-turn lanes feed"
                  + " Lyons from Orchard Village. Valley Street forms the south approach.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.orchardLyons(true)),
          new Entry(
              "orchard-wiley-am",
              "Orchard Village Road × Wiley Canyon Road · AM",
              "Santa Clarita",
              "Peak hour starting at 7:15 AM on April 11, 2017. Follow the diagonal approaches and"
                  + " compare queues along Orchard Village.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.orchardWiley(false)),
          new Entry(
              "orchard-wiley-pm",
              "Orchard Village Road × Wiley Canyon Road · PM",
              "Santa Clarita",
              "Peak hour starting at 4:45 PM on April 11, 2017. Follow the diagonal approaches and"
                  + " compare queues along Orchard Village.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.orchardWiley(true)),
          new Entry(
              "newhall-lyons-am",
              "Newhall Avenue × Lyons Avenue · AM",
              "Santa Clarita",
              "Peak hour starting at 7:30 AM on April 11, 2017. See how right turns from Lyons"
                  + " compete with through traffic near Old Town.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.newhallLyons(false)),
          new Entry(
              "newhall-lyons-pm",
              "Newhall Avenue × Lyons Avenue · PM",
              "Santa Clarita",
              "Peak hour starting at 4:15 PM on April 11, 2017. See how right turns from Lyons"
                  + " compete with through traffic near Old Town.",
              "Historical demand · modeled signals",
              "Advanced",
              SantaClaritaIntersections.newhallLyons(true)),
          new Entry(
              "mcbean-newhall",
              "McBean Parkway × Newhall Ranch Road",
              "Santa Clarita",
              "OSM-derived geometry, approximate lane movement groups and posted speed tags."
                  + " Directional demand and phase timing are modeled.",
              "Synthetic demand · protected turn phases",
              "Advanced",
              SantaClaritaIntersections.newhallRanch()),
          new Entry(
              "four-way",
              "Four-way signalized",
              "Intersections",
              "Four approaches feed a single signalized junction.",
              "Signal timing and queue formation",
              "Beginner",
              crossroads(SIGNAL)),
          new Entry(
              "four-stop",
              "Four-way stop",
              "Intersections",
              "Vehicles must stop and cross in arrival order through a shared conflict zone.",
              "Stop delay and right-of-way",
              "Beginner",
              crossroads(STOP)),
          new Entry(
              "t-junction",
              "T-intersection",
              "Intersections",
              "A lower-volume side street yields to the busier main road.",
              "Priority and gap acceptance",
              "Intermediate",
              tJunction()),
          new Entry(
              "unsignalized",
              "Unsignalized intersection",
              "Intersections",
              "Approaching vehicles request the shared crossing when there is no signal.",
              "Uncontrolled arrival and conflict reservation",
              "Intermediate",
              crossroads(UNCONTROLLED)),
          new Entry(
              "roundabout",
              "Single-lane roundabout",
              "Intersections",
              "Entering vehicles yield to circulating traffic on a directed single-lane ring.",
              "Yielding and continuous circulation",
              "Intermediate",
              roundabout()),
          new Entry(
              "highway",
              "Straight highway",
              "Highways",
              "Three lanes in each direction along a straight corridor.",
              "Following distance and lane changes",
              "Beginner",
              highway()),
          new Entry(
              "merge",
              "Highway on-ramp",
              "Highways",
              "A lower-priority ramp joins a major three-lane highway.",
              "Merging pressure and bottlenecks",
              "Intermediate",
              merge()),
          new Entry(
              "lane-reduction",
              "Lane reduction",
              "Highways",
              "A three-lane approach narrows to one lane at a downstream node.",
              "Capacity restriction and queue formation",
              "Intermediate",
              reduction()),
          new Entry(
              "small-grid",
              "Small city grid",
              "Urban networks",
              "Sixteen intersections with two-lane horizontal and one-lane vertical streets.",
              "Signal coordination and route choice",
              "Intermediate",
              Network.grid(4)),
          new Entry(
              "large-grid",
              "Large city grid",
              "Urban networks",
              "A larger network of 64 intersections for district-scale comparisons.",
              "Network-wide bottlenecks",
              "Advanced",
              Network.grid(8)),
          new Entry(
              "arterial",
              "Arterial corridor",
              "Urban networks",
              "Three signalized intersections along a major road with side streets.",
              "Competing signal approaches",
              "Intermediate",
              arterial()),
          new Entry(
              "asymmetric",
              "Asymmetric city",
              "Urban networks",
              "Unequal road widths and spacing create competing routes through a district.",
              "Uneven capacities and routing",
              "Advanced",
              asymmetric()),
          new Entry(
              "phantom",
              "Phantom traffic jam",
              "Traffic phenomena",
              "A braking disturbance on a closed ring is compared across driver populations.",
              "Shockwave propagation",
              "Beginner",
              null));

  private static Entry lyons(boolean pm) {
    return new Entry(
        pm ? "lyons-corridor-pm" : "lyons-corridor-am",
        "Lyons Avenue corridor · " + (pm ? "PM" : "AM"),
        "Santa Clarita",
        "Follow traffic from Wiley Canyon through Orchard Village to Newhall Avenue. Trips are"
            + " modeled from 2017 peak counts at the eight entrances and local turning shares."
            + " Signal timing is modeled.",
        "Three connected signals · modeled trips",
        "Advanced",
        LyonsCorridor.build(pm));
  }

  private ScenarioCatalog() {}

  public static List<Entry> entries() {
    return ENTRIES;
  }

  public static Entry get(String id) {
    return ENTRIES.stream()
        .filter(e -> e.id.equals(id))
        .findFirst()
        .orElseThrow(() -> new IllegalArgumentException("Unknown scenario: " + id));
  }

  private static final class Builder {
    final Map<String, Network.Junction> nodes = new LinkedHashMap<>();
    final List<Network.Road> roads = new ArrayList<>();

    Builder junction(
        String id, double x, double y, Network.Control type, boolean terminal, int weight) {
      nodes.put(id, new Network.Junction(id, x, y, type, terminal, weight));
      return this;
    }

    Builder road(String from, String to, int lanes, double speed, int priority) {
      var a = nodes.get(from);
      var b = nodes.get(to);
      double length = Math.hypot(a.x() - b.x(), a.y() - b.y());
      roads.add(
          new Network.Road(from + ">" + to, from, to, length, speed, lanes, List.of(), priority));
      return this;
    }

    Builder both(String a, String b, int lanes, double speed, int priority) {
      return road(a, b, lanes, speed, priority).road(b, a, lanes, speed, priority);
    }

    Network build() {
      return new Network(nodes.values(), roads);
    }
  }

  private static Network crossroads(Network.Control control) {
    var b = new Builder().junction("Center", 0, 0, control, false, 1);
    for (String id : List.of("North", "East", "South", "West")) {
      double x = id.equals("East") ? 180 : id.equals("West") ? -180 : 0;
      double y = id.equals("South") ? 180 : id.equals("North") ? -180 : 0;
      b.junction(id, x, y, AUTO, true, 1).both(id, "Center", 1, 13.9, 1);
    }
    return b.build();
  }

  private static Network tJunction() {
    return new Builder()
        .junction("Center", 0, 0, YIELD, false, 1)
        .junction("West", -200, 0, AUTO, true, 3)
        .junction("East", 200, 0, AUTO, true, 3)
        .junction("Side street", 0, 150, AUTO, true, 1)
        .both("West", "Center", 1, 15, 2)
        .both("East", "Center", 1, 15, 2)
        .both("Side street", "Center", 1, 11.1, 1)
        .build();
  }

  private static Network roundabout() {
    var b = new Builder();
    String[] sides = {"North", "East", "South", "West"};
    double radius = 30;
    for (int i = 0; i < 4; i++) {
      double angle = -Math.PI / 2 + i * Math.PI / 2;
      b.junction(
          "Ring " + sides[i], radius * Math.cos(angle), radius * Math.sin(angle), YIELD, false, 1);
      b.junction(sides[i], 180 * Math.cos(angle), 180 * Math.sin(angle), AUTO, true, 1);
    }
    for (String side : sides) b.both(side, "Ring " + side, 1, 11.1, 1);
    for (int i = 0; i < 4; i++) {
      String from = "Ring " + sides[i], to = "Ring " + sides[(i + 3) % 4];
      var shape = new ArrayList<Network.ShapePoint>();
      for (int j = 0; j <= 12; j++) {
        double angle = -Math.PI / 2 + (i - j / 12.0) * Math.PI / 2;
        shape.add(new Network.ShapePoint(radius * Math.cos(angle), radius * Math.sin(angle)));
      }
      double length = 0;
      for (int j = 1; j < shape.size(); j++)
        length +=
            Math.hypot(
                shape.get(j).x() - shape.get(j - 1).x(), shape.get(j).y() - shape.get(j - 1).y());
      b.roads.add(new Network.Road(from + ">" + to, from, to, length, 8.3, 1, shape, 2));
    }
    return b.build();
  }

  private static Network highway() {
    return new Builder()
        .junction("West", 0, 0, AUTO, true, 1)
        .junction("Midpoint", 400, 0, AUTO, false, 1)
        .junction("East", 800, 0, AUTO, true, 1)
        .both("West", "Midpoint", 3, 25, 2)
        .both("Midpoint", "East", 3, 25, 2)
        .build();
  }

  private static Network merge() {
    return new Builder()
        .junction("Main highway", 0, 0, AUTO, true, 3)
        .junction("Merge", 350, 0, YIELD, false, 1)
        .junction("Exit", 750, 0, AUTO, true, 1)
        .junction("On-ramp", 130, 130, AUTO, true, 1)
        .road("Main highway", "Merge", 3, 25, 2)
        .road("On-ramp", "Merge", 1, 15, 1)
        .road("Merge", "Exit", 3, 25, 2)
        .build();
  }

  private static Network reduction() {
    return new Builder()
        .junction("Entry", 0, 0, AUTO, true, 1)
        .junction("Narrowing", 400, 0, AUTO, false, 1)
        .junction("Exit", 800, 0, AUTO, true, 1)
        .road("Entry", "Narrowing", 3, 25, 2)
        .road("Narrowing", "Exit", 1, 20, 2)
        .build();
  }

  private static Network arterial() {
    var b =
        new Builder().junction("West", 0, 0, AUTO, true, 3).junction("East", 800, 0, AUTO, true, 3);
    String previous = "West";
    for (int i = 1; i <= 3; i++) {
      String center = "Signal " + i, north = "North " + i, south = "South " + i;
      b.junction(center, i * 200, 0, SIGNAL, false, 1)
          .junction(north, i * 200, -150, AUTO, true, 1)
          .junction(south, i * 200, 150, AUTO, true, 1)
          .both(previous, center, 2, 18, 2)
          .both(north, center, 1, 11.1, 1)
          .both(south, center, 1, 11.1, 1);
      previous = center;
    }
    return b.both(previous, "East", 2, 18, 2).build();
  }

  private static Network asymmetric() {
    var b = new Builder();
    for (int y = 0; y < 3; y++)
      for (int x = 0; x < 4; x++) {
        String id = "J" + (x + 1) + "-" + (y + 1);
        b.junction(id, x * 145 + (x == 2 ? 50 : 0), y * 200 + (x == 3 ? 40 : 0), AUTO, false, 1);
      }
    for (int y = 0; y < 3; y++)
      for (int x = 0; x < 4; x++) {
        String id = "J" + (x + 1) + "-" + (y + 1);
        if (x < 3)
          b.both(
              id,
              "J" + (x + 2) + "-" + (y + 1),
              y == 1 ? 3 : 1,
              y == 1 ? 18 : 11.1,
              y == 1 ? 2 : 1);
        if (y < 2 && !(x == 1 && y == 0))
          b.both(id, "J" + (x + 1) + "-" + (y + 2), x == 3 ? 2 : 1, 13.9, 1);
      }
    return b.build();
  }
}
