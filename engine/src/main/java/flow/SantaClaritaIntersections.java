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
        "McBean",
        "McBean",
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
        "McBean",
        "McBean",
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

  // City study, Appendix E, PDF pages 73–74, 79–80, 82–83 and 88–89.
  // Rows are NB, SB, EB, WB. Columns are left, through, right.
  public static Network wileyLyons(boolean pm) {
    return build(
        "Wiley Canyon",
        "Wiley Canyon",
        "Wiley / Lyons",
        "Lyons",
        34.378751,
        -118.558354,
        new double[][] {
          {34.3775021, -118.5579901, 34.3775444, -118.5581187},
          {34.3800383, -118.5581792, 34.3800237, -118.55831},
          {34.3787698, -118.5591451, 34.3786514, -118.5591075},
          {34.3789161, -118.556668, 34.3787594, -118.5572065}
        },
        new int[][] {{1, 2, 1}, {1, 2, 1}, {2, 3, 0}, {1, 3, 0}},
        new int[] {2, 2, 3, 3},
        new double[] {35, 35, 40, 40},
        pm
            ? new int[][] {{154, 368, 242}, {169, 239, 225}, {319, 925, 108}, {145, 748, 101}}
            : new int[][] {{119, 226, 159}, {117, 354, 309}, {157, 602, 69}, {176, 811, 111}});
  }

  public static Network orchardLyons(boolean pm) {
    return build(
        "Valley St",
        "Orchard Village",
        "Orchard / Lyons",
        "Lyons",
        34.379781,
        -118.540785,
        new double[][] {
          {34.3786465, -118.5403908, 34.3786465, -118.5403908},
          {34.3811635, -118.5417533, 34.380625, -118.5413591},
          {34.3797513, -118.5423635, 34.3796183, -118.542384},
          {34.379945, -118.5392243, 34.3798006, -118.539308}
        },
        new int[][] {{1, 2, 1}, {2, 1, 1}, {2, 2, 1}, {1, 3, 1}},
        new int[] {2, 2, 3, 2},
        new double[] {30, 35, 35, 35},
        pm
            ? new int[][] {{112, 122, 118}, {355, 128, 196}, {288, 935, 126}, {98, 978, 298}}
            : new int[][] {{77, 137, 88}, {417, 87, 243}, {194, 708, 54}, {66, 891, 406}});
  }

  public static Network orchardWiley(boolean pm) {
    return build(
        "Orchard Village",
        "Orchard Village",
        "Orchard / Wiley",
        "Wiley Canyon",
        34.389809,
        -118.547606,
        new double[][] {
          {34.3888069, -118.5466927, 34.3888785, -118.5466118},
          {34.3907002, -118.548701, 34.3906882, -118.5485264},
          {34.388727, -118.5487226, 34.3889963, -118.548515},
          {34.3908153, -118.5465749, 34.3908088, -118.5464385}
        },
        new int[][] {{1, 2, 1}, {1, 2, 1}, {2, 2, 0}, {1, 2, 1}},
        new int[] {2, 2, 2, 2},
        new double[] {45, 45, 35, 35},
        pm
            ? new int[][] {{124, 723, 154}, {101, 860, 214}, {216, 309, 174}, {91, 210, 64}}
            : new int[][] {{225, 842, 161}, {53, 740, 167}, {137, 148, 297}, {153, 260, 106}});
  }

  public static Network newhallLyons(boolean pm) {
    return build(
        "Newhall",
        "Newhall",
        "Newhall / Lyons",
        "Lyons",
        34.38024,
        -118.533027,
        new double[][] {
          {34.3791436, -118.5322291, 34.3790578, -118.5321608},
          {34.3815661, -118.5340207, 34.3808056, -118.5334534},
          {34.3802153, -118.5344849, 34.3800938, -118.5344308},
          {34.3805796, -118.5314658, 34.3806514, -118.5315981}
        },
        new int[][] {{2, 1, 1}, {1, 1, 1}, {1, 3, 0}, {1, 2, 1}},
        new int[] {2, 1, 3, 2},
        new double[] {35, 35, 35, 35},
        pm
            ? new int[][] {{464, 103, 33}, {26, 125, 130}, {126, 574, 598}, {25, 661, 32}}
            : new int[][] {{397, 118, 24}, {34, 157, 171}, {114, 346, 381}, {30, 588, 38}});
  }

  private static List<Network.Turn> laneUses(int[] groups) {
    var lanes = new ArrayList<>(HistoricalIntersection.turnLanes(groups));
    // Right turns counted without a dedicated pocket use the outer through lane.
    if (groups[2] == 0) lanes.set(lanes.size() - 1, Network.Turn.THROUGH_RIGHT);
    return lanes;
  }

  private static Network build(
      String south,
      String north,
      String center,
      String cross,
      double lat,
      double lon,
      double[][] endpoints,
      int[][] groups,
      int[] outbound,
      double[] speed,
      int[][] counts) {
    String[] names = {south + " South", north + " North", cross + " West", cross + " East"};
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
              laneUses(groups[i])));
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
