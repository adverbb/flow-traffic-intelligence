package flow;

import java.util.*;

/** Simplified centerlines derived from the December 2026 OSM map observations. */
public final class SantaClaritaIntersections {
  private static final int[][] DESTINATIONS = {{2, 1, 3}, {3, 0, 2}, {1, 3, 0}, {0, 2, 1}};
  private static final int[][] MAGIC_AM = {
    {59, 918, 69}, {260, 1430, 683}, {399, 437, 81}, {51, 376, 164}
  };
  private static final int[][] MAGIC_PM = {
    {152, 1599, 162}, {315, 1582, 358}, {836, 772, 176}, {249, 524, 369}
  };

  private SantaClaritaIntersections() {}

  public static Network magicMountain(boolean evening) {
    // Paired points from opposite carriageways, averaged at the outer boundaries.
    double[][] endpoints = {
      {34.4179827, -118.5622612, 34.4179487, -118.5624786},
      {34.4217239, -118.5626253, 34.4217273, -118.5628680},
      {34.4204122, -118.5643402, 34.4200250, -118.5638049},
      {34.4192567, -118.5606534, 34.4191126, -118.5607136}
    };
    return build(
        "McBean / Magic Mountain",
        "Magic Mountain",
        34.419787225,
        -118.5627246,
        endpoints,
        new int[][] {{2, 4, 1}, {2, 4, 1}, {3, 2, 1}, {2, 3, 1}},
        new int[] {2, 4, 4, 3},
        new double[] {45, 50, 50, 45},
        evening ? MAGIC_PM : MAGIC_AM);
  }

  public static Network newhallRanch() {
    double[][] endpoints = {
      {34.4297977, -118.5591310, 34.4296306, -118.5590046},
      {34.4329566, -118.5564659, 34.4327770, -118.5565750},
      {34.4322841, -118.5589233, 34.4327329, -118.5591959},
      {34.4299533, -118.5556710, 34.4301297, -118.5555297}
    };
    // Inbound groups approximate OSM lane counts; directional demand remains hypothetical.
    return build(
        "McBean / Newhall Ranch",
        "Newhall Ranch",
        34.4313777,
        -118.557592925,
        endpoints,
        new int[][] {{2, 3, 1}, {2, 3, 1}, {2, 3, 1}, {1, 2, 1}},
        new int[] {4, 3, 3, 4},
        new double[] {50, 50, 50, 50},
        null);
  }

  private static Network build(
      String center,
      String cross,
      double lat,
      double lon,
      double[][] endpoints,
      int[][] groups,
      int[] outbound,
      double[] speed,
      int[][] counts) {
    String[] names = {"McBean South", "McBean North", cross + " West", cross + " East"};
    var nodes = new ArrayList<Network.Junction>();
    var roads = new ArrayList<Network.Road>();
    var demand = new ArrayList<Network.DemandMovement>();
    nodes.add(new Network.Junction(center, 0, 0, Network.Control.SIGNAL, false, 1));
    for (int i = 0; i < names.length; i++) {
      var e = endpoints[i];
      double x = ((e[1] + e[3]) / 2 - lon) * 111320 * Math.cos(Math.toRadians(lat));
      double y = (lat - (e[0] + e[2]) / 2) * 110540;
      double length = Math.hypot(x, y);
      var shape = List.of(new Network.ShapePoint(x, y), new Network.ShapePoint(0, 0));
      nodes.add(new Network.Junction(names[i], x, y, Network.Control.AUTO, true, 1));
      roads.add(
          new Network.Road(
              names[i] + " > " + center,
              names[i],
              center,
              length,
              speed[i] * .44704,
              Arrays.stream(groups[i]).sum(),
              shape,
              1,
              HistoricalIntersection.turnLanes(groups[i])));
      roads.add(
          new Network.Road(
              center + " > " + names[i],
              center,
              names[i],
              length,
              speed[i] * .44704,
              outbound[i],
              shape.reversed()));
      if (counts != null)
        for (int j = 0; j < 3; j++)
          demand.add(new Network.DemandMovement(names[i], names[DESTINATIONS[i][j]], counts[i][j]));
    }
    return new Network(nodes, roads, lat, lon, demand);
  }
}
