package flow.server;

import static flow.Optimization.SignalMode.*;
import static org.junit.jupiter.api.Assertions.*;

import flow.server.LiveSignalComparison.Replay;
import org.junit.jupiter.api.Test;

class ReplayTest {
  private LiveSignalComparison.Frame finish(Replay request) {
    var session = new LiveSignalComparison(request.network(), request);
    session.control(new LiveService.Control(true, 16));
    long now = System.nanoTime();
    for (int i = 1; i <= 151; i++) session.advance(now + i * 250_000_000L);
    var frame = session.control(new LiveService.Control(true, 8));
    assertFalse(frame.running());
    assertEquals(600, frame.fixed().time());
    assertEquals(600, frame.optimized().time());
    assertEquals(frame.fixed().metrics().requested(), frame.optimized().metrics().requested());
    return frame;
  }

  // Seed 1003 in the published reference CSVs, rounded to four places.
  @Test
  void signalsKeepSameDrivers() {
    var frame = finish(new Replay("AM", 100, 1003L, ADAPTIVE, 50, true));
    var a = frame.fixed().metrics();
    var b = frame.optimized().metrics();
    assertEquals(311, a.exited());
    assertEquals(294, b.exited());
    assertEquals(146.2649, a.meanDelay(), .000051);
    assertEquals(155.6382, b.meanDelay(), .000051);
    assertEquals(6.3983, b.performance().meanQueue(), .000051);
  }

  @Test
  void driverComparisonKeepsTimingAndDemand() {
    var frame = finish(new Replay("PM", 125, 1003L, FIXED, 100, false));
    assertEquals(311, frame.fixed().metrics().exited());
    assertEquals(374, frame.optimized().metrics().exited());
    assertEquals(159.2838, frame.optimized().metrics().meanDelay(), .000051);
    var pressure = finish(new Replay("AM", 100, 1003L, MAX_PRESSURE, 75, false));
    assertEquals(292, pressure.fixed().metrics().exited());
    assertEquals(300, pressure.optimized().metrics().exited());
  }

  @Test
  void rejectsMissingOrUnpublishedSettings() {
    assertThrows(
        IllegalArgumentException.class,
        () -> new Replay("PM", 125, 42L, ADAPTIVE, 25, true).network());
    assertThrows(
        IllegalArgumentException.class,
        () -> new Replay("AM", 100, null, FIXED, 50, false).network());
  }
}
