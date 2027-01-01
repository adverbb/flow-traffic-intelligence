package flow;

import static org.junit.jupiter.api.Assertions.*;

import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

class CorridorTest {
  record Case(boolean pm, int demand, Optimization.SignalMode signal, int share) {
    Simulation simulation(long seed) {
      var graph = LyonsCorridor.build(pm);
      var policy = Optimization.legacy(Simulation.Strategy.FIXED).withSignalMode(signal);
      return new Simulation(
          graph,
          new Simulation.Config(
              seed,
              rate(),
              share / 100.,
              Simulation.Strategy.FIXED,
              .1,
              true,
              4,
              18.,
              1.,
              60.,
              120.,
              policy));
    }

    double rate() {
      return (pm ? 5379 : 4718) / 3600.0 * demand / 100.;
    }
  }

  private static final List<Optimization.SignalMode> MODES =
      List.of(
          Optimization.SignalMode.FIXED,
          Optimization.SignalMode.ADAPTIVE,
          Optimization.SignalMode.MAX_PRESSURE);

  static Stream<Case> conditions() {
    return Stream.of(false, true)
        .flatMap(
            pm ->
                Stream.of(75, 100, 125)
                    .flatMap(
                        demand ->
                            MODES.stream()
                                .flatMap(
                                    mode ->
                                        Stream.of(0, 25, 50, 75, 100)
                                            .map(share -> new Case(pm, demand, mode, share)))));
  }

  @ParameterizedTest
  @MethodSource("conditions")
  void accountingAndPhysicalConstraints(Case c) {
    var sim = c.simulation(716);
    for (int seconds = 15; seconds <= 120; seconds += 15) {
      sim.run((int) (15 / Simulation.DT));
      sim.assertInvariants();
      var frame = sim.snapshot();
      var m = frame.metrics();
      assertEquals(seconds, frame.time());
      assertEquals((long) Math.floor(seconds * c.rate()), m.requested());
      assertEquals(m.requested(), m.entered() + m.pending());
      assertEquals(m.entered(), m.exited() + m.active());
      assertEquals(m.active(), frame.vehicles().size());
      assertEquals(3, frame.signals().size());
      assertTrue(m.meanDelay() >= 0 && m.meanDelay() <= seconds);
      assertEquals(
          frame.roads().stream()
              .mapToDouble(Simulation.RoadView::meanQueue)
              .average()
              .orElseThrow(),
          m.performance().meanQueue(),
          1e-8);
      for (var signal : frame.signals()) {
        if (signal.clearance() || signal.yellow()) assertTrue(signal.greenLanes().isEmpty());
      }
      for (var vehicle : frame.vehicles()) {
        if (c.share == 0) assertNotEquals("AUTONOMOUS", vehicle.driver());
        if (c.share == 100) assertEquals("AUTONOMOUS", vehicle.driver());
        assertFalse(vehicle.originalRoute().isEmpty());
        assertTrue(Double.isFinite(vehicle.speed()));
      }
    }
    assertTrue(sim.snapshot().metrics().exited() > 0);
  }

  static Stream<Case> replayCases() {
    return conditions().filter(c -> c.share == 50 && c.demand == 125);
  }

  @ParameterizedTest
  @MethodSource("replayCases")
  void sameSeedReplaysPhysicalState(Case c) {
    var a = c.simulation(918);
    var b = c.simulation(918);
    a.run(500);
    b.run(500);
    var left = a.snapshot();
    var right = b.snapshot();
    assertEquals(left.vehicles(), right.vehicles());
    assertEquals(left.roads(), right.roads());
    assertEquals(left.signals(), right.signals());
    assertEquals(left.metrics().performance(), right.metrics().performance());
  }

  @ParameterizedTest
  @MethodSource("replayCases")
  void changingControllerAndDriversPreservesRequestedTrips(Case c) {
    var original = new Case(c.pm, c.demand, Optimization.SignalMode.FIXED, 0).simulation(109);
    var changed = c.simulation(109);
    var trips = new java.util.HashMap<Long, List<String>>();
    int matched = 0;
    for (int i = 0; i < 24; i++) {
      original.run(20);
      changed.run(20);
      var a = original.snapshot();
      var b = changed.snapshot();
      assertEquals(a.metrics().requested(), b.metrics().requested());
      for (var v : a.vehicles()) trips.put(v.id(), v.originalRoute());
      for (var v : b.vehicles())
        if (trips.containsKey(v.id())) {
          assertEquals(trips.get(v.id()), v.originalRoute());
          matched++;
        }
    }
    assertTrue(matched > 100);
  }
}
