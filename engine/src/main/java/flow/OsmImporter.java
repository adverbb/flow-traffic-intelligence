package flow;

import java.io.*;
import java.util.*;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.*;

public final class OsmImporter {
  private static final Set<String> HIGHWAYS =
      Set.of(
          "motorway",
          "trunk",
          "primary",
          "secondary",
          "tertiary",
          "residential",
          "unclassified",
          "service",
          "living_street",
          "motorway_link",
          "trunk_link",
          "primary_link",
          "secondary_link");

  private record Geo(double lat, double lon) {}

  public static Network read(InputStream stream) throws Exception {
    var factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    var doc = factory.newDocumentBuilder().parse(stream);
    var raw = new LinkedHashMap<String, Geo>();
    var nodeList = doc.getElementsByTagName("node");
    if (nodeList.getLength() > 20000) throw new IllegalArgumentException("OSM node limit 20000");
    for (int i = 0; i < nodeList.getLength(); i++) {
      var item = (Element) nodeList.item(i);
      double lat = Double.parseDouble(item.getAttribute("lat")),
          lon = Double.parseDouble(item.getAttribute("lon"));
      if (!Double.isFinite(lat)
          || !Double.isFinite(lon)
          || Math.abs(lat) > 90
          || Math.abs(lon) > 180) throw new IllegalArgumentException("Invalid coordinate");
      raw.put(item.getAttribute("id"), new Geo(lat, lon));
    }
    if (raw.isEmpty()) throw new IllegalArgumentException("Empty OSM file");
    var origin = raw.values().iterator().next();
    var nodes = new LinkedHashMap<String, Network.Junction>();
    var roads = new ArrayList<Network.Road>();
    var ways = doc.getElementsByTagName("way");
    var occurrences = new HashMap<String, Integer>();
    for (int i = 0; i < ways.getLength(); i++) {
      var way = (Element) ways.item(i);
      if (!HIGHWAYS.contains(tags(way).getOrDefault("highway", ""))) continue;
      var refs = way.getElementsByTagName("nd");
      for (int j = 0; j < refs.getLength(); j++)
        occurrences.merge(((Element) refs.item(j)).getAttribute("ref"), 1, Integer::sum);
    }
    for (int i = 0; i < ways.getLength(); i++) {
      var way = (Element) ways.item(i);
      var tags = new HashMap<String, String>();
      var children = way.getElementsByTagName("tag");
      for (int j = 0; j < children.getLength(); j++) {
        var t = (Element) children.item(j);
        tags.put(t.getAttribute("k"), t.getAttribute("v"));
      }
      String highway = tags.get("highway");
      if (highway == null || !HIGHWAYS.contains(highway)) continue;
      String direction =
          tags.getOrDefault(
              "oneway",
              highway.startsWith("motorway") || "roundabout".equals(tags.get("junction"))
                  ? "yes"
                  : "no");
      double speed =
          highway.startsWith("motorway") ? 27.8 : highway.equals("primary") ? 16.7 : 11.1;
      try {
        String max = tags.getOrDefault("maxspeed", "");
        double val = Double.parseDouble(max.replace(" mph", "").trim());
        speed = val * (max.endsWith("mph") ? 0.44704 : 1.0 / 3.6);
      } catch (NumberFormatException ignored) {
      }
      speed = Math.max(2, Math.min(60, speed));
      int count = 1;
      try {
        count = Integer.parseInt(tags.getOrDefault("lanes", "1"));
      } catch (NumberFormatException ignored) {
      }
      count = Math.min(8, Math.max(1, direction.equals("no") ? count / 2 : count));
      var refs = way.getElementsByTagName("nd");
      var segment = new ArrayList<Network.ShapePoint>();
      String startId = null;
      for (int j = 0; j < refs.getLength(); j++) {
        String id = ((Element) refs.item(j)).getAttribute("ref");
        if (!raw.containsKey(id)) {
          segment.clear();
          startId = null;
          continue;
        }
        var point = project(id, raw.get(id), origin);
        if (startId == null) {
          startId = id;
          segment.add(new Network.ShapePoint(point.x(), point.y()));
          continue;
        }
        segment.add(new Network.ShapePoint(point.x(), point.y()));
        if (j < refs.getLength() - 1 && occurrences.getOrDefault(id, 0) < 2) continue;
        if (!id.equals(startId)) {
          double length = 0;
          for (int k = 1; k < segment.size(); k++) {
            var a = segment.get(k - 1);
            var b = segment.get(k);
            length += Math.hypot(a.x() - b.x(), a.y() - b.y());
          }
          if (length > 0.1) {
            length = Math.max(6, length);
            nodes.put(startId, project(startId, raw.get(startId), origin));
            nodes.put(id, point);
            String roadId = way.getAttribute("id") + "-" + j;
            if (!direction.equals("-1"))
              roads.add(new Network.Road(roadId + "f", startId, id, length, speed, count, segment));
            var reversed = new ArrayList<>(segment);
            Collections.reverse(reversed);
            if (!Set.of("yes", "1", "true").contains(direction))
              roads.add(
                  new Network.Road(roadId + "r", id, startId, length, speed, count, reversed));
          }
        }
        startId = id;
        segment = new ArrayList<>();
        segment.add(new Network.ShapePoint(point.x(), point.y()));
      }
    }
    if (roads.isEmpty()) throw new IllegalArgumentException("No usable roads");
    if (roads.size() > 4000) throw new IllegalArgumentException("Road limit 4000");
    return new Network(nodes.values(), roads, origin.lat(), origin.lon());
  }

  private static Map<String, String> tags(Element way) {
    var tags = new HashMap<String, String>();
    var children = way.getElementsByTagName("tag");
    for (int j = 0; j < children.getLength(); j++) {
      var t = (Element) children.item(j);
      tags.put(t.getAttribute("k"), t.getAttribute("v"));
    }
    return tags;
  }

  private static Network.Junction project(String id, Geo g, Geo origin) {
    return new Network.Junction(
        id,
        (g.lon - origin.lon) * 111320 * Math.cos(Math.toRadians(origin.lat)),
        (origin.lat - g.lat) * 110540);
  }
}
