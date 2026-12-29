package flow;

import java.util.Objects;

/** Configurable policies. The simulation retains sole ownership of movement safety and state. */
public record Optimization(
    SignalMode signalMode,
    RoutingMode routingMode,
    Router.Algorithm algorithm,
    boolean cooperative,
    boolean cooperativeMerging,
    double minGreen,
    double maxGreen,
    double maxRed,
    double decisionInterval,
    double queueWeight,
    double congestionSensitivity,
    double rerouteInterval,
    double minimumImprovement,
    boolean avoidIncidents,
    double cooperationParticipation,
    double reliability,
    double platoonDistance,
    double humanReactionScale,
    double autonomousReaction,
    double headwayScale,
    double mergeGap,
    double mergeRange,
    double progressionSpeed) {

  public enum SignalMode {
    FIXED,
    ADAPTIVE,
    LEGACY_PRESSURE,
    MAX_PRESSURE,
    COORDINATED
  }

  public enum RoutingMode {
    STATIC_TIME,
    STATIC_DISTANCE,
    DYNAMIC
  }

  public Optimization {
    Objects.requireNonNull(signalMode, "Signal mode");
    Objects.requireNonNull(routingMode, "Routing mode");
    Objects.requireNonNull(algorithm, "Routing algorithm");
    range("minimum green", minGreen, 3, 30);
    range("maximum green", maxGreen, minGreen, 90);
    range("maximum red", maxRed, 20, 180);
    range("decision interval", decisionInterval, .25, 10);
    range("queue weight", queueWeight, .1, 10);
    range("congestion sensitivity", congestionSensitivity, 0, 10);
    range("rerouting interval", rerouteInterval, 3, 120);
    range("minimum route improvement", minimumImprovement, 0, .8);
    range("participation", cooperationParticipation, 0, 1);
    range("reliability", reliability, 0, 1);
    range("platoon distance", platoonDistance, 5, 100);
    range("human reaction scale", humanReactionScale, .25, 3);
    range("AV response", autonomousReaction, .05, 2);
    range("headway scale", headwayScale, .5, 2);
    range("merge gap", mergeGap, 1, 12);
    range("merge range", mergeRange, 3, 60);
    range("progression speed", progressionSpeed, 3, 30);
    if (cooperativeMerging && !cooperative)
      throw new IllegalArgumentException("Cooperative merging requires cooperative driving");
  }

  private static void range(String name, double value, double min, double max) {
    if (!Double.isFinite(value) || value < min || value > max)
      throw new IllegalArgumentException("Invalid " + name + " (range " + min + "–" + max + ")");
  }

  public static Optimization legacy(Simulation.Strategy strategy) {
    return standard(
        strategy == Simulation.Strategy.ADAPTIVE
            ? SignalMode.ADAPTIVE
            : strategy == Simulation.Strategy.PRESSURE
                ? SignalMode.LEGACY_PRESSURE
                : SignalMode.FIXED,
        strategy == Simulation.Strategy.ROUTING || strategy == Simulation.Strategy.PRESSURE
            ? RoutingMode.DYNAMIC
            : RoutingMode.STATIC_TIME,
        Router.Algorithm.ASTAR,
        strategy == Simulation.Strategy.COOPERATIVE || strategy == Simulation.Strategy.PRESSURE,
        false);
  }

  public static Optimization standard(
      SignalMode signalMode,
      RoutingMode routingMode,
      Router.Algorithm algorithm,
      boolean cooperative,
      boolean cooperativeMerging) {
    return new Optimization(
        signalMode,
        routingMode,
        algorithm,
        cooperative,
        cooperativeMerging,
        7,
        30,
        65,
        .25,
        1,
        1,
        25,
        .15,
        true,
        1,
        1,
        40,
        1,
        .2,
        1,
        1,
        20,
        15);
  }

  public Optimization withSignalMode(SignalMode mode) {
    return new Optimization(
        mode,
        routingMode,
        algorithm,
        cooperative,
        cooperativeMerging,
        minGreen,
        maxGreen,
        maxRed,
        decisionInterval,
        queueWeight,
        congestionSensitivity,
        rerouteInterval,
        minimumImprovement,
        avoidIncidents,
        cooperationParticipation,
        reliability,
        platoonDistance,
        humanReactionScale,
        autonomousReaction,
        headwayScale,
        mergeGap,
        mergeRange,
        progressionSpeed);
  }

  public boolean dynamic() {
    return routingMode == RoutingMode.DYNAMIC;
  }
}
