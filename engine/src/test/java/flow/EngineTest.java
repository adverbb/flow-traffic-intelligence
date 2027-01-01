package flow;

import static org.junit.jupiter.api.Assertions.*;

import org.junit.jupiter.api.Test;

class EngineTest {
  @Test
  void lyonsPreservesBoundaryDemandAndCarriesSameCarsAcrossThreeSignals() {
    for (boolean pm : new boolean[] {false, true}) {
      var graph = LyonsCorridor.build(pm);
      assertEquals(8, graph.junctions.values().stream().filter(Network.Junction::terminal).count());
      int volume = graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum();
      assertEquals(pm ? 5379 : 4718, volume);
      var sim =
          new Simulation(
              graph,
              new Simulation.Config(
                  42, volume / 3600.0, 0, Simulation.Strategy.FIXED, .1, true, 4));
      assertEquals(3, sim.snapshot().signals().size());
      var traversals = new java.util.HashMap<Long, java.util.Set<String>>();
      var reached = new java.util.HashSet<String>();
      for (int i = 0; i < 4200; i++) {
        sim.step();
        if (i % 10 != 0) continue;
        sim.assertInvariants();
        for (var v : sim.snapshot().vehicles()) {
          String origin = graph.roads.get(v.originalRoute().getFirst()).from();
          if (!(origin.equals("Lyons West") && v.destination().equals("Lyons East")
              || origin.equals("Lyons East") && v.destination().equals("Lyons West"))) continue;
          var road = graph.roads.get(v.road());
          var seen = traversals.computeIfAbsent(v.id(), k -> new java.util.HashSet<>());
          if (graph.junctions.get(road.to()).control() == Network.Control.SIGNAL)
            seen.add(road.to());
          if (road.to().equals(v.destination()) && seen.size() == 3) reached.add(origin);
        }
      }
      assertEquals(java.util.Set.of("Lyons West", "Lyons East"), reached);
    }
  }

  @Test
  void historicalPeakVolumesHaveUsableMovements() {
    var expected =
        java.util.Map.of(
            "wiley-lyons",
            new int[] {3210, 3743},
            "orchard-lyons",
            new int[] {3368, 3754},
            "orchard-wiley",
            new int[] {3289, 3240},
            "newhall-lyons",
            new int[] {2398, 2897});
    expected.forEach(
        (site, volumes) -> {
          for (int i = 0; i < 2; i++) {
            var graph = ScenarioCatalog.get(site + (i == 0 ? "-am" : "-pm")).network();
            assertEquals(
                volumes[i],
                graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum(),
                site);
            assertEquals(12, graph.demandMovements.size());
            for (var turn : graph.demandMovements)
              assertTrue(
                  graph.geometry.connections.stream()
                      .anyMatch(
                          c ->
                              graph.roads.get(c.incoming()).from().equals(turn.from())
                                  && graph.roads.get(c.outgoing()).to().equals(turn.to())),
                  turn.toString());
            for (var road : graph.roads.values()) {
              if (!road.laneTurns().contains(Network.Turn.THROUGH_RIGHT)) continue;
              assertEquals(
                  java.util.Set.of(Network.Turn.THROUGH, Network.Turn.RIGHT),
                  graph.geometry.connections.stream()
                      .filter(
                          c ->
                              c.incoming().equals(road.id())
                                  && c.incomingLane() == road.lanes() - 1)
                      .map(JunctionGeometry.Connector::turn)
                      .collect(java.util.stream.Collectors.toSet()));
            }
          }
        });
  }

  @Test
  void roadMeanQueuesIncludeEveryTickAndStartUndefined() {
    var engine = new Simulation(Network.grid(3), Simulation.Config.defaults());
    var expected = new java.util.HashMap<String, Integer>();
    assertTrue(engine.snapshot().roads().stream().allMatch(road -> road.meanQueue() == null));
    int ticks = 180;
    for (int tick = 0; tick < ticks; tick++) {
      engine.step();
      for (var road : engine.snapshot().roads())
        expected.merge(road.id(), road.queue(), Integer::sum);
    }
    assertTrue(expected.values().stream().anyMatch(sum -> sum > 0));
    for (var road : engine.snapshot().roads()) {
      assertEquals((double) expected.get(road.id()) / ticks, road.meanQueue(), 1e-9);
    }
  }

  @Test
  void throughGuidesRespectDedicatedLeftPockets() {
    var graph = HistoricalIntersection.mcBeanValencia(true);
    int checked = 0;
    for (var guide : graph.geometry.connections) {
      if (guide.turn() != Network.Turn.THROUGH) continue;
      var in = graph.roads.get(guide.incoming());
      var out = graph.roads.get(guide.outgoing());
      int start = in.laneTurns().indexOf(Network.Turn.THROUGH);
      if (start < 1) continue;
      assertEquals(Math.min(out.lanes() - 1, guide.incomingLane() - start), guide.outgoingLane());
      checked++;
    }
    assertTrue(checked >= 4);
  }

  @Test
  void dedicatedTurnsFollowContinuousConflictFreeConnectors() {
    var graph = HistoricalIntersection.mcBeanValencia(true);
    var sim =
        new Simulation(
            graph,
            new Simulation.Config(
                42, 7350.0 / 3600, .3, Simulation.Strategy.ADAPTIVE, .1, true, 4));
    var turns = java.util.EnumSet.noneOf(Network.Turn.class);
    var previous = new java.util.HashMap<Long, Simulation.CrossingView>();
    boolean parallel = false, yellow = false, protectedPhase = false;
    for (int tick = 0; tick < 2400; tick++) {
      sim.step();
      sim.assertInvariants();
      var snapshot = sim.snapshot();
      int active = 0;
      for (var signal : snapshot.signals()) {
        yellow |= signal.yellow();
        if (signal.stage().contains("protected left") && !signal.clearance()) {
          protectedPhase = true;
          for (String lane : signal.greenLanes()) {
            int split = lane.lastIndexOf('#');
            assertEquals(
                Network.Turn.LEFT,
                graph
                    .roads
                    .get(lane.substring(0, split))
                    .laneTurns()
                    .get(Integer.parseInt(lane.substring(split + 1))));
          }
        }
      }
      var now = new java.util.HashMap<Long, Simulation.CrossingView>();
      for (var v : snapshot.vehicles())
        if (v.crossing() != null) {
          active++;
          turns.add(v.intention());
          var c = v.crossing();
          assertEquals(v.intention(), graph.roads.get(v.road()).laneTurns().get(v.lane()));
          var endpoint = graph.geometry.roads.get(v.road()).lanes().get(v.lane()).shape().getLast();
          assertEquals(endpoint.x(), c.shape().getFirst().x(), 1e-8);
          assertEquals(endpoint.y(), c.shape().getFirst().y(), 1e-8);
          var prior = previous.get(v.id());
          if (prior != null && prior.id().equals(c.id())) {
            assertTrue(c.position() >= prior.position());
            assertTrue(c.position() - prior.position() <= 14 * Simulation.DT + 1e-6);
          }
          now.put(v.id(), c);
        }
      parallel |= active > 1;
      previous = now;
    }
    assertTrue(
        turns.containsAll(
            java.util.EnumSet.of(Network.Turn.LEFT, Network.Turn.THROUGH, Network.Turn.RIGHT)));
    assertTrue(parallel);
    assertTrue(yellow);
    assertTrue(protectedPhase);
    assertTrue(sim.snapshot().metrics().performance().crossingsCompleted() > 0);
  }

  @Test
  void historicalDemandAndPerformance() {
    var graph = HistoricalIntersection.mcBeanValencia(false);
    assertEquals(
        5851, graph.demandMovements.stream().mapToInt(Network.DemandMovement::count).sum());
    assertEquals(
        7350,
        HistoricalIntersection.mcBeanValencia(true).demandMovements.stream()
            .mapToInt(Network.DemandMovement::count)
            .sum());
    var empty =
        new Simulation(
            graph, new Simulation.Config(42, 0, 0, Simulation.Strategy.FIXED, .1, true, 4));
    empty.run(40);
    var zero = empty.snapshot().metrics().performance();
    assertNull(zero.stoppedPercent());
    assertNull(zero.travelTimeSd());
    assertEquals(0.0, zero.congestionVehicleHours());
    var sim =
        new Simulation(
            graph,
            new Simulation.Config(42, 5851.0 / 3600, 0, Simulation.Strategy.FIXED, .1, true, 4));
    sim.run(1600);
    sim.assertInvariants();
    var m = sim.snapshot().metrics();
    var performance = m.performance();
    assertTrue(m.exited() > 0);
    assertEquals(m.meanDelay() * m.entered() / 3600, performance.congestionVehicleHours(), 1e-9);
    assertTrue(performance.idlingVehicleHours() <= performance.congestionVehicleHours());
    assertTrue(performance.speedDeficitVehicleHours() >= 0);
    assertTrue(performance.pendingVehicleHours() >= 0);
    assertTrue(performance.peakNetworkQueue() >= performance.meanQueue());
    assertTrue(performance.blockedEntrants() <= m.requested());
    assertTrue(performance.stoppedPercent() >= 0 && performance.stoppedPercent() <= 100);
    assertTrue(performance.networkCongestedSeconds() <= sim.time());
    assertTrue(
        performance.excessiveDelayPercent() >= 0 && performance.excessiveDelayPercent() <= 100);
    assertEquals(performance, sim.snapshot().metrics().performance());
  }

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

  @Test
  void catalogPhysicalInvariants() {
    for (var item : ScenarioCatalog.entries()) {
      if (item.network() == null) continue;
      var sim =
          new Simulation(
              item.network(),
              new Simulation.Config(42, 1.5, .4, Simulation.Strategy.ADAPTIVE, .1, true, 4));
      for (int i = 0; i < 800; i++) {
        sim.step();
        sim.assertInvariants();
      }
      var m = sim.snapshot().metrics();
      assertTrue(m.exited() > 0, item.name() + " never completed a trip");
      assertEquals(1, item.network().weakComponents, item.name() + " disconnected");
    }
  }

  @Test
  void liveDemandKeepsVehicleAccounting() {
    var sim =
        new Simulation(
            Network.grid(3),
            new Simulation.Config(7, 0, 0, Simulation.Strategy.FIXED, .1, true, 4));
    sim.run(20);
    assertEquals(0, sim.snapshot().metrics().requested());
    sim.setDemand(2);
    sim.run(40);
    assertEquals(20, sim.snapshot().metrics().requested());
    assertEquals(2, sim.effectiveConfig().demand());
    sim.assertInvariants();
  }

  private Optimization policy(Optimization.SignalMode mode, boolean merging, double reliability) {
    return new Optimization(
        mode,
        Optimization.RoutingMode.DYNAMIC,
        Router.Algorithm.DIJKSTRA,
        true,
        merging,
        5,
        20,
        40,
        .5,
        1,
        2,
        10,
        .15,
        true,
        1,
        reliability,
        40,
        1.2,
        .3,
        1,
        3,
        20,
        15);
  }

  @Test
  void independentPoliciesAndPressureScores() {
    var opt = policy(Optimization.SignalMode.MAX_PRESSURE, false, 1);
    var cfg =
        new Simulation.Config(
            42, 2, .75, Simulation.Strategy.FIXED, .1, true, 5, 18.0, 1.0, 60.0, 120.0, opt);
    var sim = new Simulation(ScenarioCatalog.get("four-way").network(), cfg);
    for (int i = 0; i < 800; i++) {
      sim.step();
      sim.assertInvariants();
    }
    assertTrue(sim.snapshot().metrics().exited() > 0);
    assertFalse(sim.snapshot().signals().getFirst().candidateScores().isEmpty());
    assertTrue(sim.snapshot().events().stream().anyMatch(e -> e.type().equals("PHASE")));
  }

  @Test
  void greenWaveAndCooperativeSafety() {
    var opt = policy(Optimization.SignalMode.COORDINATED, false, 1);
    var cfg =
        new Simulation.Config(
            42, 2, .5, Simulation.Strategy.FIXED, .1, true, 4, 18.0, 1.0, 60.0, 120.0, opt);
    var sim = new Simulation(ScenarioCatalog.get("arterial").network(), cfg);
    for (int i = 0; i < 600; i++) {
      sim.step();
      sim.assertInvariants();
    }
    assertTrue(sim.snapshot().metrics().exited() > 0);
    assertThrows(
        IllegalArgumentException.class,
        () -> new Simulation(ScenarioCatalog.get("roundabout").network(), cfg));
    var mergeCfg =
        new Simulation.Config(
            42,
            3,
            1,
            Simulation.Strategy.FIXED,
            .1,
            true,
            5,
            18.0,
            1.0,
            60.0,
            120.0,
            policy(Optimization.SignalMode.FIXED, true, .75));
    var merge = new Simulation(ScenarioCatalog.get("merge").network(), mergeCfg);
    for (int i = 0; i < 800; i++) {
      merge.step();
      merge.assertInvariants();
    }
    assertTrue(merge.snapshot().metrics().messages() > 0);
  }
}
