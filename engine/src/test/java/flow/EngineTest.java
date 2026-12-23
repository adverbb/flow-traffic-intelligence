package flow;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class EngineTest {
  @Test
  void deterministicAndRouting() {
    EngineChecks.main(new String[0]);
  }

  @Test
  void ring() {
    var config = new RingExperiment.Config(42, 32, 400, 0.5, 0.8, 4, 1, 0.1, 60, true);
    var a = RingExperiment.run(config);
    assertEquals(a, RingExperiment.run(config));
    assertTrue(a.meanSpeed() > 0);
  }

  @Test
  void invalidConfiguration() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new Simulation.Config(42, -1, 0, Simulation.Strategy.FIXED, 0, true, 4));
  }

  @Test
  void disconnected() {
    var graph =
        new Network(
            java.util.List.of(new Network.Junction("a", 0, 0), new Network.Junction("b", 100, 0)),
            java.util.List.of());
    var s = new Simulation(graph, Simulation.Config.defaults());
    s.run(120);
    s.assertInvariants();
    assertEquals(0, s.snapshot().metrics().entered());
  }

  @Test
  void demandPulseAndSimultaneousClosures() {
    var graph = Network.grid(3);
    var cfg =
        new Simulation.Config(
            21, 1, .5, Simulation.Strategy.ROUTING, .1, true, 4, 18.0, 2.0, 5.0, 10.0);
    var sim = new Simulation(graph, cfg);
    for (var road : graph.roads.values()) sim.incident(new Simulation.Incident(road.id(), 1, true));
    sim.run(80);
    sim.assertInvariants();
    assertEquals(30, sim.snapshot().metrics().requested());
    assertEquals(30, sim.snapshot().metrics().pending());
    for (var road : graph.roads.values()) sim.clearIncident(road.id());
    sim.run(400);
    sim.assertInvariants();
    assertTrue(sim.snapshot().metrics().exited() > 0);
  }

  @Test
  void communicationFallback() {
    var a = new RingExperiment.Config(42, 20, 400, 1, .8, 4, 1, 1, 40, true);
    var b = new RingExperiment.Config(42, 20, 400, 1, .8, 4, 1, 1, 40, false);
    assertEquals(RingExperiment.run(a).trajectories(), RingExperiment.run(b).trajectories());
  }

  @Test
  void osmDirectionAndMalformation() throws Exception {
    String xml =
        "<osm><node id='1' lat='34' lon='-118'/><node id='2' lat='34' lon='-117.999'/><way"
            + " id='3'><nd ref='1'/><nd ref='2'/><tag k='highway' v='primary'/><tag k='oneway'"
            + " v='yes'/></way></osm>";
    var graph =
        OsmImporter.read(
            new java.io.ByteArrayInputStream(
                xml.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    assertEquals(1, graph.roads.size());
    assertEquals("1", graph.roads.values().iterator().next().from());
    assertEquals(1, graph.weakComponents);
    assertThrows(
        IllegalArgumentException.class,
        () ->
            OsmImporter.read(
                new java.io.ByteArrayInputStream(
                    xml.replace("lat='34'", "lat='100'")
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8))));
    assertThrows(
        Exception.class,
        () ->
            OsmImporter.read(
                new java.io.ByteArrayInputStream(
                    "<!DOCTYPE osm [<!ENTITY leak SYSTEM 'file:///nope'>]><osm>&leak;</osm>"
                        .getBytes(java.nio.charset.StandardCharsets.UTF_8))));
  }
}
