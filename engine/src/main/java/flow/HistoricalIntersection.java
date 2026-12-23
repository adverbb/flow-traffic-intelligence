package flow;

import java.util.*;

/** Historical non-U-turn counts from the City's April 2017 study, pages 67–68. */
public final class HistoricalIntersection {
  private static final String[] APPROACHES = {
    "McBean South", "McBean North", "Valencia West", "Valencia East"
  };
  private static final int[][] DESTINATIONS = {{2, 1, 3}, {3, 0, 2}, {1, 3, 0}, {0, 2, 1}};
  private static final int[][] AM = {
    {223, 818, 348}, {137, 599, 772}, {452, 790, 123}, {369, 1169, 51}
  };
  private static final int[][] PM = {
    {177, 1017, 510}, {228, 1034, 706}, {555, 1221, 188}, {390, 1131, 193}
  };

  // Simplified centerlines from the OpenStreetMap divided road geometry. The four conflict
  // nodes are collapsed to one simulated junction. See docs/PERFORMANCE_ANALYTICS.md for node IDs.
  private static final double ORIGIN_LAT = (34.4132717 + 34.4131057 + 34.4132786 + 34.4131088) / 4;
  private static final double ORIGIN_LON =
      (-118.5597752 - 118.5597173 - 118.5600020 - 118.5599373) / 4;
  private static final Network.ShapePoint CENTER = new Network.ShapePoint(0, 0);
  private static final List<List<Network.ShapePoint>> CENTERLINES =
      List.of(
          List.of(
              midpoint(34.4119406, -118.5592448, 34.4119392, -118.5594182),
              midpoint(34.4120661, -118.5593156, 34.4121547, -118.5595286),
              CENTER),
          List.of(
              midpoint(34.4158281, -118.5609539, 34.4157184, -118.5611101),
              midpoint(34.4146999, -118.5603510, 34.4142314, -118.5603738),
              CENTER),
          List.of(
              midpoint(34.4131494, -118.5620212, 34.4130730, -118.5615228),
              midpoint(34.4132760, -118.5610790, 34.4131068, -118.5610521),
              CENTER),
          List.of(midpoint(34.4130758, -118.5582592, 34.4132384, -118.5585845), CENTER));

  static List<Network.Turn> turnLanes(int[] groups) {
    var result = new ArrayList<Network.Turn>();
    for (int i = 0; i < groups.length; i++)
      for (int j = 0; j < groups[i]; j++)
        result.add(List.of(Network.Turn.LEFT, Network.Turn.THROUGH, Network.Turn.RIGHT).get(i));
    return List.copyOf(result);
  }

  private HistoricalIntersection() {}

  private static Network.ShapePoint midpoint(double lat1, double lon1, double lat2, double lon2) {
    return new Network.ShapePoint(
        ((lon1 + lon2) / 2 - ORIGIN_LON) * 111320 * Math.cos(Math.toRadians(ORIGIN_LAT)),
        (ORIGIN_LAT - (lat1 + lat2) / 2) * 110540);
  }

  public static Network mcBeanValencia(boolean evening) {
    var nodes = new ArrayList<Network.Junction>();
    var roads = new ArrayList<Network.Road>();
    var movements = new ArrayList<Network.DemandMovement>();
    String center = "McBean / Valencia";
    nodes.add(new Network.Junction(center, 0, 0, Network.Control.SIGNAL, false, 1));
    int[][] laneGroups = {{2, 3, 2}, {2, 3, 2}, {2, 3, 1}, {2, 3, 1}};
    int[] outbound = {3, 3, 4, 3};
    double[] speedMph = {45, 45, 50, 45};
    int[][] counts = evening ? PM : AM;
    for (int i = 0; i < APPROACHES.length; i++) {
      String terminal = APPROACHES[i];
      var geometry = CENTERLINES.get(i);
      var endpoint = geometry.getFirst();
      double length = 0;
      for (int j = 1; j < geometry.size(); j++) {
        var a = geometry.get(j - 1);
        var b = geometry.get(j);
        length += Math.hypot(a.x() - b.x(), a.y() - b.y());
      }
      nodes.add(
          new Network.Junction(
              terminal, endpoint.x(), endpoint.y(), Network.Control.AUTO, true, 1));
      roads.add(
          new Network.Road(
              terminal + " > " + center,
              terminal,
              center,
              length,
              speedMph[i] * 0.44704,
              Arrays.stream(laneGroups[i]).sum(),
              geometry,
              1,
              turnLanes(laneGroups[i])));
      roads.add(
          new Network.Road(
              center + " > " + terminal,
              center,
              terminal,
              length,
              speedMph[i] * 0.44704,
              outbound[i],
              geometry.reversed()));
      for (int j = 0; j < 3; j++)
        movements.add(
            new Network.DemandMovement(terminal, APPROACHES[DESTINATIONS[i][j]], counts[i][j]));
    }
    return new Network(nodes, roads, ORIGIN_LAT, ORIGIN_LON, movements);
  }
}
