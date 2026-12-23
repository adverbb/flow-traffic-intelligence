package flow;

import java.util.*;
import java.util.function.ToDoubleFunction;

public final class Simulation {
  public static final double DT = 0.25, LENGTH = 4.5, SAFETY = 1.0;

  public enum Strategy {
    FIXED,
    ADAPTIVE,
    ROUTING,
    COOPERATIVE,
    PRESSURE
  }

  public record Config(
      long seed,
      double demand,
      double autonomy,
      Strategy strategy,
      double latency,
      boolean communication,
      int platoonSize,
      Double fixedGreenSeconds,
      Double peakMultiplier,
      Double peakStart,
      Double peakDuration,
      Optimization optimization) {
    public Config(
        long seed,
        double demand,
        double autonomy,
        Strategy strategy,
        double latency,
        boolean communication,
        int platoonSize,
        Double fixedGreenSeconds,
        Double peakMultiplier,
        Double peakStart,
        Double peakDuration) {
      this(
          seed,
          demand,
          autonomy,
          strategy,
          latency,
          communication,
          platoonSize,
          fixedGreenSeconds,
          peakMultiplier,
          peakStart,
          peakDuration,
          null);
    }

    public Config(
        long seed,
        double demand,
        double autonomy,
        Strategy strategy,
        double latency,
        boolean communication,
        int platoonSize) {
      this(
          seed,
          demand,
          autonomy,
          strategy,
          latency,
          communication,
          platoonSize,
          18.0,
          1.0,
          60.0,
          120.0);
    }

    public Config {
      if (optimization == null && strategy != null) optimization = Optimization.legacy(strategy);
      fixedGreenSeconds = fixedGreenSeconds == null ? 18 : fixedGreenSeconds;
      peakMultiplier = peakMultiplier == null ? 1 : peakMultiplier;
      peakStart = peakStart == null ? 60 : peakStart;
      peakDuration = peakDuration == null ? 120 : peakDuration;
      if (!Double.isFinite(demand)
          || demand < 0
          || demand > 30
          || !Double.isFinite(autonomy)
          || autonomy < 0
          || autonomy > 1
          || strategy == null
          || !Double.isFinite(latency)
          || latency < 0
          || latency > 5
          || platoonSize < 1
          || platoonSize > 12
          || !Double.isFinite(fixedGreenSeconds)
          || fixedGreenSeconds < 5
          || fixedGreenSeconds > 60
          || !Double.isFinite(peakMultiplier)
          || peakMultiplier < 0
          || peakMultiplier > 3
          || demand * peakMultiplier > 30
          || !Double.isFinite(peakStart)
          || peakStart < 0
          || peakStart > 1800
          || !Double.isFinite(peakDuration)
          || peakDuration < 0
          || peakDuration > 1800)
        throw new IllegalArgumentException("Invalid simulation configuration");
    }

    public static Config defaults() {
      return new Config(42, 1.5, 0, Strategy.FIXED, 0.1, true, 4);
    }
  }

  public record Incident(String road, double severity, boolean closed) {
    public Incident {
      if (road == null || !Double.isFinite(severity) || severity < 0 || severity > 1)
        throw new IllegalArgumentException("Invalid incident");
    }
  }

  public record VehicleView(
      long id,
      String road,
      int lane,
      double position,
      double speed,
      double acceleration,
      String destination,
      String driver,
      double waiting,
      List<String> route,
      List<String> originalRoute,
      Double gapAhead,
      String behavior,
      String stopReason,
      Long platoonLeader,
      boolean yielding,
      double routeCost,
      int expandedNodes,
      String routeReason,
      CrossingView crossing,
      Network.Turn intention,
      CrossingView recentCrossing) {}

  public record CrossingView(
      String id,
      List<Network.ShapePoint> shape,
      double length,
      double position,
      String outgoing,
      int outgoingLane) {}

  public record RoadView(
      String id,
      int vehicles,
      int queue,
      double occupancy,
      double speed,
      boolean closed,
      double severity,
      int capacity,
      long entries,
      long exits,
      double inflow,
      double outflow,
      double congestedSeconds,
      long brakingEvents,
      int maxQueue,
      Double routingWeight) {}

  public record SignalView(
      String junction,
      String green,
      boolean clearance,
      double phaseAge,
      Double phaseRemaining,
      Map<String, Double> candidateScores,
      String decision,
      String stage,
      List<String> greenRoads,
      List<String> greenLanes,
      boolean yellow,
      List<String> yellowLanes) {}

  public record Performance(
      Double meanQueue,
      Double stoppedPercent,
      Double stopsPerVehicle,
      Double congestionVehicleHours,
      Double idlingVehicleHours,
      Double laneUtilizationPercent,
      Long blockedEntrants,
      Double travelTimeSd,
      Double excessiveDelayPercent,
      Map<String, Double> maximumApproachWait,
      Double networkCongestedSeconds,
      Double speedDeficitVehicleHours,
      Double pendingVehicleHours,
      Integer peakNetworkQueue,
      Double meanCrossingTime,
      Long crossingsCompleted) {}

  public record Metrics(
      long requested,
      long entered,
      long exited,
      int active,
      int pending,
      double meanTravel,
      double medianTravel,
      double p95Travel,
      double throughput,
      double meanDelay,
      long stops,
      long hardBrakes,
      double distance,
      double congestionSeconds,
      long routeNanos,
      long processingNanos,
      long memoryBytes,
      long messages,
      double maxWait,
      Map<String, Double> groupTravel,
      Map<String, Double> roadDelay,
      Map<String, Long> travelHistogram,
      Double meanSpeed,
      Integer maxQueue,
      Long totalProcessingNanos,
      Long signalChanges,
      Long reroutes,
      Long platoonFormations,
      Long platoonDissolutions,
      Long mergeRequests,
      Long cooperativeMerges,
      Performance performance) {}

  public record Event(double time, String type, String entity, String detail) {}

  public record Snapshot(
      long tick,
      double time,
      List<VehicleView> vehicles,
      List<RoadView> roads,
      List<SignalView> signals,
      List<Incident> incidents,
      Metrics metrics,
      List<Event> events) {}

  private record Demand(long id, String from, String to, double kind, double human, double time) {}

  private static final class Vehicle {
    final Demand demand;
    final Driver driver;
    List<String> route;
    int index, lane;
    double position = LENGTH,
        speed,
        acceleration,
        waiting,
        lastChange = -10,
        lastRoute = -30,
        perceivedGap = 1e6,
        perceivedSpeed = 0,
        lastSense = -10,
        stopSince = -1,
        yieldUntil = -1,
        lastCoopEvent = -10;
    final List<String> originalRoute;
    long platoonLeader = -1;
    long mergeRequested = -1;
    int mergeRequestedLane = -1;
    double mergeRequestTime = -1;
    double routeCost;
    double freeFlow, approachWait;
    CrossingView recentCrossing;
    double recentCrossingAt = -100;
    int expandedNodes;
    String routeReason = "Initial shortest path";

    Vehicle(Demand d, Driver driver, List<String> route, int lane) {
      this.demand = d;
      this.driver = driver;
      this.route = route;
      this.originalRoute = route;
      this.lane = lane;
    }

    String road() {
      return route.get(index);
    }
  }

  private record Phase(List<Network.Road> roads, Set<Network.Turn> turns, String label) {}

  private static final class Signal {
    int phase, pendingPhase;
    double age;
    boolean clearance, yellow;
    final List<Phase> phases;
    final double[] red;
    double lastDecision = -10;
    Map<String, Double> scores = Map.of();
    String decision = "Initial phase";

    Signal(List<Phase> phases) {
      this.phases = List.copyOf(phases);
      red = new double[phases.size()];
    }
  }

  public final Network network;
  public final Config config;
  private final Router router;
  private final Optimization policy;
  private final double minRoadSpeed;
  private final Random rng;
  private final List<String> nodes;
  private final List<String> origins, destinations;
  private final Set<String> explicitConflictNodes;
  private final boolean terminalDemand;
  private double liveDemand;
  private final Map<String, List<List<Vehicle>>> lanes = new LinkedHashMap<>();
  private final Map<String, Signal> signals = new LinkedHashMap<>();
  private final Map<String, Incident> incidents = new LinkedHashMap<>();
  private final List<Crossing> crossings = new ArrayList<>();

  private static final class Crossing {
    final Vehicle vehicle;
    final JunctionGeometry.Connector connector;
    final double entered;
    double position;

    Crossing(
        Vehicle vehicle, JunctionGeometry.Connector connector, double position, double entered) {
      this.vehicle = vehicle;
      this.connector = connector;
      this.position = position;
      this.entered = entered;
    }
  }

  private double crossingTime, roadVehicleSeconds;
  private long crossingsCompleted;
  private final Map<String, Double> roadDelay = new LinkedHashMap<>();

  private static final class RoadStats {
    long entries, exits, brakingEvents;
    double congestedSeconds;
    int maxQueue;
  }

  private final Map<String, RoadStats> roadStats = new LinkedHashMap<>();
  private final ArrayDeque<Demand> pending = new ArrayDeque<>();
  private final ArrayDeque<Event> events = new ArrayDeque<>();
  private long signalChanges,
      reroutes,
      platoonFormations,
      platoonDissolutions,
      mergeRequests,
      cooperativeMerges;

  private void event(String type, String entity, String detail) {
    switch (type) {
      case "PHASE" -> signalChanges++;
      case "REROUTE" -> reroutes++;
      case "PLATOON_FORMED" -> platoonFormations++;
      case "PLATOON_DISSOLVED" -> platoonDissolutions++;
      case "MERGE_REQUEST" -> mergeRequests++;
      case "COOPERATIVE_MERGE" -> cooperativeMerges++;
      default -> {}
    }
    if (events.size() >= 200) events.removeFirst();
    events.addLast(new Event(time(), type, entity, detail));
  }

  private final ArrayList<Double> completed = new ArrayList<>();
  private final Map<String, double[]> groups = new TreeMap<>();
  private long tick, requested, entered, stops, brakes, messages, routeNanos, processingNanos;
  private double distance, delay, congestion, maxWait, demandCredit, vehicleSeconds;
  private long totalProcessingNanos, excessiveDelay;
  private double queueSeconds,
      idleSeconds,
      networkCongestedSeconds,
      speedDeficitSeconds,
      pendingSeconds;
  private int peakNetworkQueue;
  private final Set<Long> blockedEntrants = new HashSet<>();
  private final Map<String, Double> maximumApproachWait = new TreeMap<>();
  private final Map<String, Double> freeFlowCache = new HashMap<>();
  private final long totalCapacity, totalMovementCount;

  public Simulation(Network network, Config config) {
    this.network = Objects.requireNonNull(network);
    this.config = Objects.requireNonNull(config);
    this.router = new Router(network);
    totalCapacity = network.roads.values().stream().mapToLong(r -> roadCapacity(r.id())).sum();
    totalMovementCount =
        network.demandMovements.stream().mapToLong(Network.DemandMovement::count).sum();
    policy = config.optimization();
    minRoadSpeed = network.roads.values().stream().mapToDouble(Network.Road::speed).min().orElse(1);
    this.rng = new Random(config.seed());
    this.nodes = new ArrayList<>(network.junctions.keySet());
    var explicit = new LinkedHashSet<String>();
    network
        .junctions
        .values()
        .forEach(
            n -> {
              if (n.control() == Network.Control.STOP
                  || n.control() == Network.Control.YIELD
                  || n.control() == Network.Control.UNCONTROLLED) explicit.add(n.id());
            });
    explicitConflictNodes = Collections.unmodifiableSet(explicit);
    liveDemand = config.demand();
    var inputs = new ArrayList<String>();
    var outputs = new ArrayList<String>();
    for (var n : network.junctions.values())
      if (n.terminal()) {
        if (!network.outgoing.get(n.id()).isEmpty())
          for (int i = 0; i < n.sourceWeight(); i++) inputs.add(n.id());
        if (!network.incoming.get(n.id()).isEmpty()) outputs.add(n.id());
      }
    terminalDemand = !inputs.isEmpty() && !outputs.isEmpty();
    origins = List.copyOf(inputs);
    destinations = List.copyOf(outputs);
    for (var r : network.roads.values()) {
      var ls = new ArrayList<List<Vehicle>>();
      for (int i = 0; i < r.lanes(); i++) ls.add(new ArrayList<>());
      lanes.put(r.id(), ls);
      roadDelay.put(r.id(), 0.0);
      roadStats.put(r.id(), new RoadStats());
    }
    for (var n : nodes) {
      var neighbors = new HashSet<String>();
      network.incoming.get(n).forEach(r -> neighbors.add(r.from()));
      network.outgoing.get(n).forEach(r -> neighbors.add(r.to()));
      var control = network.junctions.get(n).control();
      if (network.incoming.get(n).size() > 1
          && (control == Network.Control.SIGNAL
              || control == Network.Control.AUTO && neighbors.size() > 2))
        signals.put(n, new Signal(phases(n)));
    }
    if (policy.signalMode() == Optimization.SignalMode.COORDINATED) configureOffsets();
  }

  private void configureOffsets() {
    var approaches = new LinkedHashMap<String, Integer>();
    for (var id : signals.keySet()) {
      var incoming = network.incoming.get(id);
      for (int i = 0; i < incoming.size(); i++) {
        var r = incoming.get(i);
        if (r.priority() >= 2
            && network.junctions.get(r.from()).x() < network.junctions.get(id).x()) {
          approaches.put(id, i);
          break;
        }
      }
    }
    if (approaches.size() < 2)
      throw new IllegalArgumentException(
          "Green-wave coordination requires at least two signalized corridor intersections");
    double origin =
        approaches.keySet().stream()
            .mapToDouble(id -> network.junctions.get(id).x())
            .min()
            .orElse(0);
    double slot = config.fixedGreenSeconds() + 4.5;
    for (var e : approaches.entrySet()) {
      var signal = signals.get(e.getKey());
      double offset = (network.junctions.get(e.getKey()).x() - origin) / policy.progressionSpeed();
      double cycle = slot * signal.red.length;
      double position = ((e.getValue() * slot + 4.5 - offset) % cycle + cycle) % cycle;
      signal.phase = (int) (position / slot);
      double within = position % slot;
      signal.clearance = within < 4.5;
      signal.age = signal.clearance ? Math.min(within, 1.5) : within - 4.5;
      signal.decision =
          "Eastbound progression offset " + String.format(Locale.ROOT, "%.1f s", offset);
    }
  }

  public void incident(Incident incident) {
    if (!network.roads.containsKey(incident.road()))
      throw new IllegalArgumentException("Unknown road");
    incidents.put(incident.road(), incident);
    event(
        "INCIDENT",
        incident.road(),
        incident.closed()
            ? "Road closed to entry"
            : "Reduced speed, severity " + incident.severity());
  }

  public void clearIncident(String road) {
    if (incidents.remove(road) != null) event("INCIDENT_CLEARED", road, "Normal access restored");
  }

  public double time() {
    return tick * DT;
  }

  public long tick() {
    return tick;
  }

  public void setDemand(double rate) {
    if (!Double.isFinite(rate) || rate < 0 || rate > 30 || rate * config.peakMultiplier() > 30)
      throw new IllegalArgumentException("Invalid demand");
    liveDemand = rate;
    event("DEMAND", "network", "Demand changed to " + rate + " vehicles/s");
  }

  public Config effectiveConfig() {
    return new Config(
        config.seed(),
        liveDemand,
        config.autonomy(),
        config.strategy(),
        config.latency(),
        config.communication(),
        config.platoonSize(),
        config.fixedGreenSeconds(),
        config.peakMultiplier(),
        config.peakStart(),
        config.peakDuration(),
        policy);
  }

  private boolean closed(String road) {
    var i = incidents.get(road);
    return i != null && i.closed();
  }

  private int count(String road) {
    return lanes.get(road).stream().mapToInt(List::size).sum();
  }

  private double weight(Network.Road road, boolean dynamic) {
    if (closed(road.id())) return Double.POSITIVE_INFINITY;
    var incident = incidents.get(road.id());
    double severity = incident == null || !policy.avoidIncidents() ? 0 : incident.severity();
    double occupancy = (double) count(road.id()) / roadCapacity(road.id());
    if (policy.routingMode() == Optimization.RoutingMode.STATIC_DISTANCE)
      return road.length() / minRoadSpeed * (1 + 3 * severity);
    return road.length()
        / road.speed()
        * (1
            + 3 * severity
            + (dynamic
                ? policy.congestionSensitivity() * (3 * occupancy * occupancy + occupancy)
                : 0));
  }

  private Optional<Router.Route> route(String from, String to, boolean dynamic, long id) {
    long start = System.nanoTime();
    ToDoubleFunction<Network.Road> cost =
        r ->
            weight(r, dynamic)
                * (dynamic ? 1 + 0.10 * ((id * 31 + r.id().hashCode()) & 15) / 15.0 : 1);
    var result = router.find(from, to, policy.algorithm(), cost);
    routeNanos += System.nanoTime() - start;
    return result;
  }

  private boolean dynamic() {
    return policy.dynamic();
  }

  private double roadLength(String road) {
    return network.geometry.roadLength(road);
  }

  private int roadCapacity(String road) {
    return Math.max(1, (int) (roadLength(road) / 7)) * network.roads.get(road).lanes();
  }

  private Network.Turn intention(Vehicle v) {
    return network.geometry.turn(
        v.road(), v.index + 1 < v.route.size() ? v.route.get(v.index + 1) : null);
  }

  private boolean laneAllows(String road, int lane, String next) {
    var permitted = network.roads.get(road).laneTurns().get(lane);
    return next == null
        || permitted == Network.Turn.ANY
        || permitted == network.geometry.turn(road, next);
  }

  private int preferredLane(Network.Road road, Vehicle v, String next) {
    int lanes = network.roads.get(next).lanes();
    var turn = intention(v);
    if (turn == Network.Turn.RIGHT) return Math.max(0, lanes - (road.lanes() - v.lane));
    if (turn == Network.Turn.THROUGH) {
      int first = road.laneTurns().indexOf(Network.Turn.THROUGH);
      return Math.min(lanes - 1, v.lane - Math.max(0, first));
    }
    return Math.min(lanes - 1, v.lane);
  }

  private boolean targetReserved(String road, int lane) {
    return crossings.stream()
        .anyMatch(c -> c.connector.outgoing().equals(road) && c.connector.outgoingLane() == lane);
  }

  private int entryLane(String road) {
    return entryLane(road, null, -1, Set.of());
  }

  private int entryLane(String road, String next, int preferred, Set<String> reserved) {
    if (closed(road)) return -1;
    int best = -1;
    double room = -1;
    var ls = lanes.get(road);
    for (int i = 0; i < ls.size(); i++) {
      if (!laneAllows(road, i, next)
          || targetReserved(road, i)
          || reserved.contains(road + "#" + i)) continue;
      var l = ls.get(i);
      double gap = l.isEmpty() ? roadLength(road) : l.getLast().position - LENGTH;
      double score = preferred < 0 ? gap : -Math.abs(i - preferred) * 10000 + gap;
      if (gap >= LENGTH + SAFETY && (best < 0 || score > room)) {
        best = i;
        room = score;
      }
    }
    return best;
  }

  private Driver driver(Demand d) {
    if (d.kind() < config.autonomy())
      return policy.cooperative() && d.human() < policy.cooperationParticipation()
          ? Driver.COOPERATIVE
          : Driver.AUTONOMOUS;
    return d.human() < 0.25
        ? Driver.CONSERVATIVE
        : d.human() < 0.8 ? Driver.HUMAN : Driver.AGGRESSIVE;
  }

  private void spawn() {
    if (nodes.size() < 2) return;
    double multiplier =
        time() >= config.peakStart() && time() < config.peakStart() + config.peakDuration()
            ? config.peakMultiplier()
            : 1;
    demandCredit += liveDemand * multiplier * DT;
    while (demandCredit >= 1) {
      demandCredit--;
      String from, to;
      if (totalMovementCount > 0) {
        long sample = rng.nextLong(totalMovementCount);
        var movement = network.demandMovements.getLast();
        for (var candidate : network.demandMovements) {
          sample -= candidate.count();
          if (sample < 0) {
            movement = candidate;
            break;
          }
        }
        from = movement.from();
        to = movement.to();
      } else if (terminalDemand) {
        from = origins.get(rng.nextInt(origins.size()));
        var choices = destinations.stream().filter(n -> !n.equals(from)).toList();
        if (choices.isEmpty()) continue;
        to = choices.get(rng.nextInt(choices.size()));
      } else {
        int a = rng.nextInt(nodes.size()), b = rng.nextInt(nodes.size() - 1);
        if (b >= a) b++;
        from = nodes.get(a);
        to = nodes.get(b);
      }
      pending.add(new Demand(++requested, from, to, rng.nextDouble(), rng.nextDouble(), time()));
    }
    int attempts = Math.min(100, pending.size());
    for (int i = 0; i < attempts; i++) {
      var d = pending.removeFirst();
      var path = route(d.from(), d.to(), dynamic(), d.id());
      if (path.isEmpty() || path.get().roads().isEmpty()) {
        pending.addLast(d);
        continue;
      }
      var roads = path.get().roads();
      int lane = entryLane(roads.get(0), roads.size() > 1 ? roads.get(1) : null, -1, Set.of());
      if (lane < 0) {
        if (!closed(roads.get(0))) blockedEntrants.add(d.id());
        pending.addLast(d);
        continue;
      }
      var v = new Vehicle(d, driver(d), roads, lane);
      v.freeFlow =
          freeFlowCache.computeIfAbsent(
              d.from() + "\u0000" + d.to(),
              key ->
                  router
                      .find(
                          d.from(), d.to(), Router.Algorithm.DIJKSTRA, r -> r.length() / r.speed())
                      .map(Router.Route::cost)
                      .orElse(Double.POSITIVE_INFINITY));
      v.routeCost = path.get().cost();
      v.expandedNodes = path.get().expanded();
      lanes.get(roads.get(0)).get(lane).add(v);
      roadStats.get(roads.get(0)).entries++;
      entered++;
    }
  }

  private int queue(String road) {
    int q = 0;
    for (var lane : lanes.get(road)) for (var v : lane) if (v.speed < 1) q++;
    return q;
  }

  private double waiting(String road) {
    double w = 0;
    for (var lane : lanes.get(road))
      for (var v : lane) if (v.speed < 1) w += Math.min(v.waiting, 120);
    return w;
  }

  private List<Phase> phases(String node) {
    var incoming = network.incoming.get(node);
    boolean dedicated =
        incoming.size() == 4
            && incoming.stream()
                .allMatch(
                    r ->
                        r.laneTurns().contains(Network.Turn.LEFT)
                            && r.laneTurns().contains(Network.Turn.THROUGH));
    if (!dedicated)
      return incoming.stream()
          .map(r -> new Phase(List.of(r), EnumSet.allOf(Network.Turn.class), r.id()))
          .toList();
    var first = incoming.getFirst();
    var center = network.junctions.get(node);
    var a = network.junctions.get(first.from());
    var opposite =
        incoming.subList(1, 4).stream()
            .min(
                Comparator.comparingDouble(
                    r -> {
                      var b = network.junctions.get(r.from());
                      return ((a.x() - center.x()) * (b.x() - center.x())
                              + (a.y() - center.y()) * (b.y() - center.y()))
                          / Math.max(1, Math.hypot(b.x() - center.x(), b.y() - center.y()));
                    }))
            .orElseThrow();
    var pair = List.of(first, opposite);
    var other = incoming.stream().filter(r -> !pair.contains(r)).toList();
    var phases = new ArrayList<Phase>();
    for (var group : List.of(pair, other)) {
      String label = group.get(0).from() + " / " + group.get(1).from();
      phases.add(new Phase(group, EnumSet.of(Network.Turn.LEFT), label + " protected left"));
      phases.add(
          new Phase(
              group,
              EnumSet.of(Network.Turn.THROUGH, Network.Turn.RIGHT),
              label + " through + right"));
    }
    return phases;
  }

  private boolean phaseAllows(Phase phase, Network.Road road, Vehicle v) {
    return phase.roads().contains(road) && phase.turns().contains(intention(v));
  }

  private boolean green(Network.Road road, Vehicle v) {
    var signal = signals.get(road.to());
    return signal == null
        || !signal.clearance
            && !signal.yellow
            && phaseAllows(signal.phases.get(signal.phase), road, v);
  }

  private boolean freeConnector(JunctionGeometry.Connector connector, List<Crossing> newCrossings) {
    return crossings.stream().noneMatch(c -> network.geometry.conflicts(c.connector, connector))
        && newCrossings.stream().noneMatch(c -> network.geometry.conflicts(c.connector, connector));
  }

  private double tailClearance(String road, int lane, List<Crossing> additional) {
    double required = 0;
    for (var list : List.of(crossings, additional))
      for (var c : list)
        if (c.connector.incoming().equals(road) && c.connector.incomingLane() == lane)
          required = Math.max(required, LENGTH + SAFETY - c.position);
    return required;
  }

  private void advanceCrossings(List<Transfer> transfers) {
    var iterator = crossings.iterator();
    while (iterator.hasNext()) {
      var crossing = iterator.next();
      var v = crossing.vehicle;
      var c = crossing.connector;
      double old = v.speed;
      double next = Math.min(c.speed(), old + v.driver.acceleration * DT);
      double move = Math.min(c.length() - crossing.position, (old + next) * .5 * DT);
      crossing.position += move;
      v.speed = next;
      v.acceleration = (next - old) / DT;
      distance += move;
      vehicleSeconds += DT;
      speedDeficitSeconds += Math.max(0, DT - move / network.roads.get(c.incoming()).speed());
      if (v.speed < 1) {
        v.waiting += DT;
        delay += DT;
        maxWait = Math.max(maxWait, v.waiting);
      }
      if (v.speed < .5) idleSeconds += DT;
      if (crossing.position >= c.length() - 1e-7) {
        iterator.remove();
        crossingTime += time() + DT - crossing.entered;
        crossingsCompleted++;
        v.recentCrossing =
            new CrossingView(
                c.id(), c.shape(), c.length(), c.length(), c.outgoing(), c.outgoingLane());
        v.recentCrossingAt = time() + DT;
        v.index++;
        v.lane = c.outgoingLane();
        v.position = Math.min(LENGTH, roadLength(c.outgoing()));
        v.speed = Math.min(v.speed, network.roads.get(c.outgoing()).speed());
        v.approachWait = 0;
        v.stopSince = -1;
        v.lastSense = -10;
        v.mergeRequested = -1;
        v.mergeRequestedLane = -1;
        v.yieldUntil = -1;
        transfers.add(new Transfer(v, c.outgoing(), c.outgoingLane()));
      }
    }
  }

  private void signalUpdate() {
    for (var entry : signals.entrySet()) {
      var signal = entry.getValue();
      var phases = signal.phases;
      signal.age += DT;
      for (int i = 0; i < phases.size(); i++)
        signal.red[i] =
            !signal.clearance && !signal.yellow && i == signal.phase ? 0 : signal.red[i] + DT;
      if (signal.yellow) {
        if (signal.age >= 3) {
          signal.yellow = false;
          signal.phase = signal.pendingPhase;
          signal.clearance = true;
          signal.age = 0;
        }
        continue;
      }
      if (signal.clearance) {
        if (signal.age >= 1.5
            && crossings.stream().noneMatch(c -> c.connector.junction().equals(entry.getKey()))) {
          signal.clearance = false;
          signal.age = 0;
        }
        continue;
      }
      boolean adaptive =
          policy.signalMode() == Optimization.SignalMode.ADAPTIVE
              || policy.signalMode() == Optimization.SignalMode.LEGACY_PRESSURE
              || policy.signalMode() == Optimization.SignalMode.MAX_PRESSURE;
      double fixedDuration =
          phases.get(signal.phase).turns().equals(EnumSet.of(Network.Turn.LEFT))
              ? Math.max(5, config.fixedGreenSeconds() * .6)
              : config.fixedGreenSeconds();
      if (signal.age < (adaptive ? policy.minGreen() : fixedDuration)) continue;
      if (adaptive && time() - signal.lastDecision < policy.decisionInterval()) continue;
      signal.lastDecision = time();
      int next = (signal.phase + 1) % phases.size();
      if (adaptive) {
        double best = -Double.MAX_VALUE;
        var scores = new LinkedHashMap<String, Double>();
        for (int i = 0; i < phases.size(); i++) {
          var phase = phases.get(i);
          double score = .05 * signal.red[i];
          for (var road : phase.roads()) {
            int waiting = 0, count = 0;
            double stoppedTime = 0, downstream = 0;
            for (var lane : lanes.get(road.id()))
              for (var v : lane)
                if (phaseAllows(phase, road, v)) {
                  count++;
                  if (v.speed < 1) {
                    waiting++;
                    stoppedTime += Math.min(v.waiting, 120);
                    if (v.index + 1 < v.route.size()) {
                      var out = network.roads.get(v.route.get(v.index + 1));
                      downstream +=
                          queue(out.id())
                              * roadCapacity(road.id())
                              / (double) roadCapacity(out.id());
                    }
                  }
                }
            score +=
                policy.signalMode() == Optimization.SignalMode.MAX_PRESSURE
                    ? policy.queueWeight()
                            * road.lanes()
                            * (waiting - (waiting > 0 ? downstream / waiting : 0))
                        + .02 * stoppedTime
                    : policy.queueWeight() * waiting + .08 * stoppedTime + .2 * count;
            if (policy.signalMode() == Optimization.SignalMode.LEGACY_PRESSURE)
              score -= downstream * .05;
          }
          if (signal.red[i] >= policy.maxRed()) score += 10000 + signal.red[i];
          scores.put(phase.label(), score);
          if (i == signal.phase && signal.age >= policy.maxGreen()) continue;
          if (score > best) {
            best = score;
            next = i;
          }
        }
        signal.scores = Collections.unmodifiableMap(scores);
        signal.decision =
            "Selected "
                + phases.get(next).label()
                + " by "
                + policy.signalMode().name().toLowerCase(Locale.ROOT)
                + " score "
                + String.format(Locale.ROOT, "%.2f", best);
      } else signal.decision = "Scheduled " + phases.get(next).label();
      if (next != signal.phase) {
        signal.pendingPhase = next;
        signal.yellow = true;
        signal.age = 0;
        event("PHASE", entry.getKey(), "Yellow, all-red, then " + phases.get(next).label());
      }
    }
  }

  private boolean hasExplicitConflictRule(String junction) {
    return explicitConflictNodes.contains(junction);
  }

  /**
   * Reserve one candidate per unsignalized conflict zone before advancing any lane. Stop approaches
   * use observed stop-arrival time. Yield approaches use the configured priority and a 2.5-second
   * approach lookahead. Ties are stable by vehicle ID.
   */
  private Map<String, Long> crossingCandidates() {
    var winners = new HashMap<String, Long>();
    for (var id : explicitConflictNodes) {
      var node = network.junctions.get(id);
      Vehicle best = null;
      double bestScore = Double.NEGATIVE_INFINITY;
      for (var r : network.incoming.get(node.id()))
        for (var lane : lanes.get(r.id())) {
          if (lane.isEmpty()) continue;
          var v = lane.getFirst();
          double remaining = roadLength(r.id()) - v.position;
          if (node.control() == Network.Control.STOP
              && remaining <= 5
              && v.speed < .5
              && v.stopSince < 0) v.stopSince = time();
          if (remaining > Math.max(5, v.speed * 2.5)) continue;
          if (node.control() == Network.Control.STOP
              && (v.stopSince < 0 || time() - v.stopSince < 1)) continue;
          if (v.index + 1 < v.route.size() && entryLane(v.route.get(v.index + 1)) < 0) continue;
          double score =
              node.control() == Network.Control.STOP
                  ? -v.stopSince
                  : (node.control() == Network.Control.YIELD ? r.priority() * 100 : 0)
                      - remaining / Math.max(1, v.speed);
          if (best == null
              || score > bestScore
              || score == bestScore && v.demand.id() < best.demand.id()) {
            best = v;
            bestScore = score;
          }
        }
      if (best != null) winners.put(node.id(), best.demand.id());
    }
    return winners;
  }

  private void reroute(Vehicle v, Network.Road r) {
    if (v.index + 1 >= v.route.size()) return;
    boolean blocked = closed(v.route.get(v.index + 1));
    if (!blocked && (!dynamic() || time() - v.lastRoute < policy.rerouteInterval())) return;
    if (blocked && time() - v.lastRoute < 3) return;
    v.lastRoute = time();
    var newPath = route(r.to(), v.demand.to(), dynamic(), v.demand.id());
    if (newPath.isEmpty()
        || newPath.get().roads().isEmpty()
        || !laneAllows(r.id(), v.lane, newPath.get().roads().getFirst())) return;
    double old = 0;
    for (int i = v.index + 1; i < v.route.size(); i++)
      old += weight(network.roads.get(v.route.get(i)), dynamic());
    if (blocked || newPath.get().cost() < old * (1 - policy.minimumImprovement())) {
      var updated = new ArrayList<>(v.route.subList(0, v.index + 1));
      updated.addAll(newPath.get().roads());
      v.route = List.copyOf(updated);
      v.routeCost = newPath.get().cost();
      v.expandedNodes = newPath.get().expanded();
      v.routeReason = blocked ? "Closed downstream road" : "Lower estimated remaining-route cost";
      event(
          "REROUTE",
          Long.toString(v.demand.id()),
          blocked
              ? "Closed downstream road: route recalculated"
              : "Estimated route cost improved by "
                  + String.format(Locale.ROOT, "%.1f%%", 100 * (old - newPath.get().cost()) / old));
    }
  }

  private double gap(Vehicle v, Vehicle ahead, double boundary) {
    return ahead == null ? boundary - v.position : ahead.position - LENGTH - v.position;
  }

  private boolean communicates(Vehicle v, Vehicle other) {
    if (!config.communication()
        || config.latency() > .5
        || v.driver != Driver.COOPERATIVE
        || other.driver != Driver.COOPERATIVE) return false;
    long hash = 31L * v.demand.id() + 17L * other.demand.id() + tick * 2654435761L;
    return Math.floorMod(hash ^ (hash >>> 16), 10000) / 10000.0 < policy.reliability();
  }

  private void requestMerge(Vehicle v, Vehicle follower, double rear, double gain, int target) {
    if (!policy.cooperativeMerging()
        || follower == null
        || !communicates(v, follower)
        || gain <= .4
        || Math.abs(rear) > policy.mergeRange()
        || time() - v.lastCoopEvent < 2) return;
    // Hold an accepted request long enough for braking to open physical space.
    // The actual transfer remains subject to the same front/rear safety tests.
    follower.yieldUntil = Math.max(follower.yieldUntil, time() + 3.5);
    v.mergeRequested = follower.demand.id();
    v.mergeRequestedLane = target;
    v.mergeRequestTime = time();
    v.lastCoopEvent = time();
    messages++;
    event(
        "MERGE_REQUEST",
        Long.toString(v.demand.id()),
        "Vehicle " + follower.demand.id() + " accepted a gap-creation request");
  }

  private void changeLanes(Network.Road r) {
    var ls = lanes.get(r.id());
    if (ls.size() < 2) return;
    var candidates = new ArrayList<Vehicle>();
    for (var l : ls) candidates.addAll(l);
    for (var v : candidates) {
      if (time() - v.lastChange < 5 || roadLength(r.id()) - v.position < 18) continue;
      if (v.mergeRequested >= 0 && time() - v.mergeRequestTime > 6) {
        v.mergeRequested = -1;
        v.mergeRequestedLane = -1;
      }
      var old = ls.get(v.lane);
      int i = old.indexOf(v);
      var lead = i == 0 ? null : old.get(i - 1);
      double current =
          v.driver.idm(
              v.speed, r.speed(), gap(v, lead, 1e6), lead == null ? r.speed() : lead.speed);
      for (int target = 0; target < ls.size(); target++) {
        if (Math.abs(target - v.lane) != 1
            || !laneAllows(
                r.id(), target, v.index + 1 < v.route.size() ? v.route.get(v.index + 1) : null)
            || targetReserved(r.id(), target) && v.position < 2 * LENGTH + SAFETY) continue;
        if (v.mergeRequested >= 0 && target != v.mergeRequestedLane) continue;
        var dest = ls.get(target);
        int j = 0;
        while (j < dest.size() && dest.get(j).position > v.position) j++;
        var ahead = j == 0 ? null : dest.get(j - 1);
        var behind = j == dest.size() ? null : dest.get(j);
        double front = gap(v, ahead, 1e6),
            rear = behind == null ? 1e6 : v.position - LENGTH - behind.position;
        if (front < SAFETY) continue;
        double newAccel =
            v.driver.idm(v.speed, r.speed(), front, ahead == null ? r.speed() : ahead.speed);
        if (rear < SAFETY
            || policy.cooperativeMerging()
                && v.driver == Driver.COOPERATIVE
                && rear < policy.mergeGap()) {
          requestMerge(v, behind, rear, newAccel - current, target);
          continue;
        }
        double impact = 0;
        if (behind != null) {
          double after = behind.driver.idm(behind.speed, r.speed(), rear, v.speed);
          if (after < -3) {
            requestMerge(v, behind, rear, newAccel - current, target);
            continue;
          }
          impact =
              after
                  - behind.driver.idm(
                      behind.speed,
                      r.speed(),
                      gap(behind, ahead, 1e6),
                      ahead == null ? r.speed() : ahead.speed);
        }
        boolean negotiated =
            v.mergeRequested >= 0
                && v.mergeRequestedLane == target
                && time() - v.mergeRequestTime <= 6;
        if (newAccel - current + 0.3 * impact > (negotiated ? 0 : 0.4)) {
          old.remove(v);
          dest.add(j, v);
          v.lane = target;
          v.lastChange = time();
          if (negotiated) {
            event(
                "COOPERATIVE_MERGE",
                Long.toString(v.demand.id()),
                "Completed a safe lane change after requesting a gap");
          }
          v.mergeRequested = -1;
          v.mergeRequestedLane = -1;
          break;
        }
      }
    }
  }

  private record Transfer(Vehicle vehicle, String road, int lane) {}

  public void step() {
    long start = System.nanoTime();
    spawn();
    pendingSeconds += pending.size() * DT;
    signalUpdate();
    for (var r : network.roads.values()) changeLanes(r);
    var candidates = crossingCandidates();
    var transfers = new ArrayList<Transfer>();
    var newCrossings = new ArrayList<Crossing>();
    var reserved = new HashSet<String>();
    for (var r : network.roads.values()) {
      var ls = lanes.get(r.id());
      var incident = incidents.get(r.id());
      double limit =
          r.speed() * (incident == null ? 1 : Math.max(0.15, 1 - 0.75 * incident.severity()));
      var stats = roadStats.get(r.id());
      double roadEnd = roadLength(r.id());
      if (queue(r.id()) > 0) {
        congestion += DT;
        stats.congestedSeconds += DT;
      }
      for (var lane : ls) {
        Vehicle front = null;
        int platoonDepth = 0;
        var iterator = lane.iterator();
        while (iterator.hasNext()) {
          var v = iterator.next();
          reroute(v, r);
          boolean finish = v.index == v.route.size() - 1;
          String next = finish ? null : v.route.get(v.index + 1);
          String following = v.index + 2 < v.route.size() ? v.route.get(v.index + 2) : null;
          int preferred = finish ? -1 : preferredLane(r, v, next);
          int target =
              finish || front != null ? -1 : entryLane(next, following, preferred, reserved);
          JunctionGeometry.Connector connector =
              target >= 0 ? network.geometry.connector(r.id(), v.lane, next, target) : null;
          double tail = tailClearance(r.id(), v.lane, newCrossings);
          boolean permit =
              front == null
                  && (finish && tail <= 0
                      || !finish
                          && green(r, v)
                          && laneAllows(r.id(), v.lane, next)
                          && (!hasExplicitConflictRule(r.to())
                              || Objects.equals(candidates.get(r.to()), v.demand.id()))
                          && connector != null
                          && freeConnector(connector, newCrossings));
          double boundary = permit ? roadEnd + 100 : roadEnd - tail;
          double separation = gap(v, front, boundary);
          double leadSpeed = front == null ? (permit ? limit : 0) : front.speed;
          double reaction =
              v.driver == Driver.COOPERATIVE
                  ? policy.autonomousReaction() / 2
                  : v.driver == Driver.AUTONOMOUS
                      ? policy.autonomousReaction()
                      : v.driver.reaction * policy.humanReactionScale();
          if (time() - v.lastSense >= reaction) {
            v.perceivedGap = separation;
            v.perceivedSpeed = leadSpeed;
            v.lastSense = time();
          }
          double headway = v.driver.headway;
          boolean coordinated =
              front != null
                  && communicates(v, front)
                  && platoonDepth < config.platoonSize()
                  && v.position + LENGTH + policy.platoonDistance() > front.position;
          if (!coordinated && v.driver == Driver.COOPERATIVE) headway = Driver.AUTONOMOUS.headway;
          double a =
              v.driver.idm(
                  v.speed,
                  limit,
                  v.perceivedGap,
                  v.perceivedSpeed,
                  headway * policy.headwayScale());
          if (coordinated) {
            a = Math.max(-8, Math.min(v.driver.acceleration, a + 0.35 * front.acceleration));
            messages++;
            if (v.platoonLeader != front.demand.id()) {
              v.platoonLeader = front.demand.id();
              event(
                  "PLATOON_FORMED",
                  Long.toString(v.demand.id()),
                  "Following cooperative vehicle " + v.platoonLeader);
            }
            if (front.acceleration < -1 && time() - v.lastCoopEvent >= 5) {
              event(
                  "COOPERATIVE_BRAKE",
                  Long.toString(v.demand.id()),
                  "Reacting to braking of vehicle " + front.demand.id());
              v.lastCoopEvent = time();
            }
          } else if (v.platoonLeader >= 0) {
            v.platoonLeader = -1;
            event(
                "PLATOON_DISSOLVED",
                Long.toString(v.demand.id()),
                "Preceding cooperative connection no longer available");
          }
          if (time() < v.yieldUntil && v.speed > 1) a = Math.min(a, -1.5);
          double oldSpeed = v.speed;
          double approachLimit =
              connector != null && roadEnd - v.position < 25
                  ? Math.min(
                      limit,
                      Math.sqrt(
                          connector.speed() * connector.speed()
                              + 2 * 2.5 * Math.max(0, roadEnd - v.position)))
                  : limit;
          double proposed = Math.min(approachLimit, Math.max(0, v.speed + a * DT));
          double ceiling =
              front == null
                  ? (permit ? roadEnd + (finish ? 0 : connector.length()) : roadEnd - 0.1 - tail)
                  : front.position - LENGTH - SAFETY;
          double move =
              Math.max(0, Math.min((v.speed + proposed) * 0.5 * DT, ceiling - v.position));
          v.position += move;
          v.speed = Math.min(proposed, Math.max(0, 2 * move / DT - oldSpeed));
          v.acceleration = (v.speed - oldSpeed) / DT;
          distance += move;
          vehicleSeconds += DT;
          roadVehicleSeconds += DT;
          speedDeficitSeconds += Math.max(0, DT - move / r.speed());
          if (v.speed < 1) {
            v.waiting += DT;
            v.approachWait += DT;
            maximumApproachWait.merge(r.id(), v.approachWait, Math::max);
            delay += DT;
            roadDelay.merge(r.id(), DT, Double::sum);
            maxWait = Math.max(maxWait, v.waiting);
          }
          if (v.speed < 0.5) idleSeconds += DT;
          if (v.speed < 0.5 && oldSpeed >= 0.5) stops++;
          if (v.acceleration < -3 && oldSpeed >= 1) {
            brakes++;
            stats.brakingEvents++;
          }
          if (permit && v.position >= roadEnd - 1e-7 && (front == null)) {
            iterator.remove();
            stats.exits++;
            if (finish) {
              double travel = time() + DT - v.demand.time();
              completed.add(travel);
              if (travel > 1.5 * v.freeFlow) excessiveDelay++;
              var g = groups.computeIfAbsent(v.driver.name(), k -> new double[2]);
              g[0] += travel;
              g[1]++;
            } else {
              reserved.add(next + "#" + target);
              double residual = Math.max(0, v.position - roadEnd);
              v.position = roadEnd;
              v.speed = Math.min(v.speed, connector.speed());
              v.platoonLeader = -1;
              newCrossings.add(
                  new Crossing(
                      v,
                      connector,
                      residual,
                      time() + DT - Math.min(DT, residual / Math.max(1, v.speed))));
            }
          } else {
            platoonDepth =
                v.driver == Driver.COOPERATIVE ? (coordinated ? platoonDepth + 1 : 1) : 0;
            front = v;
          }
        }
      }
    }
    advanceCrossings(transfers);
    crossings.addAll(newCrossings);
    for (var transfer : transfers) {
      lanes.get(transfer.road()).get(transfer.lane()).add(transfer.vehicle());
      roadStats.get(transfer.road()).entries++;
    }
    int networkQueue = 0;
    for (var road : network.roads.values()) {
      var stats = roadStats.get(road.id());
      int waiting = queue(road.id());
      networkQueue += waiting;
      stats.maxQueue = Math.max(stats.maxQueue, waiting);
    }
    queueSeconds += networkQueue * DT;
    peakNetworkQueue = Math.max(peakNetworkQueue, networkQueue);
    if (networkQueue > 0) networkCongestedSeconds += DT;
    tick++;
    processingNanos = System.nanoTime() - start;
    totalProcessingNanos += processingNanos;
  }

  public void run(int ticks) {
    if (ticks < 0) throw new IllegalArgumentException();
    for (int i = 0; i < ticks; i++) step();
  }

  public void assertInvariants() {
    int active = 0;
    var ids = new HashSet<Long>();
    for (var r : network.roads.values())
      for (var lane : lanes.get(r.id())) {
        Vehicle front = null;
        for (var v : lane) {
          if (!ids.add(v.demand.id())
              || !v.road().equals(r.id())
              || !laneAllows(
                  r.id(), v.lane, v.index + 1 < v.route.size() ? v.route.get(v.index + 1) : null)
              || v.position < 0
              || v.position > roadLength(r.id()) + 1e-6
              || v.speed < 0
              || v.speed > r.speed() + 1e-6
              || !Double.isFinite(v.position)
              || front != null && front.position - v.position < LENGTH + SAFETY - 1e-6)
            throw new IllegalStateException(
                "Movement invariant at "
                    + r.id()
                    + " vehicle "
                    + v.demand.id()
                    + " position="
                    + v.position
                    + " speed="
                    + v.speed
                    + " front="
                    + (front == null ? null : front.position));
          front = v;
          active++;
        }
      }
    for (int i = 0; i < crossings.size(); i++) {
      var c = crossings.get(i);
      if (!ids.add(c.vehicle.demand.id())
          || c.position < 0
          || c.position > c.connector.length() + 1e-6)
        throw new IllegalStateException("Crossing invariant");
      for (int j = 0; j < i; j++)
        if (network.geometry.conflicts(c.connector, crossings.get(j).connector))
          throw new IllegalStateException("Conflicting active connectors");
      active++;
    }
    if (requested != entered + pending.size() || entered != active + completed.size())
      throw new IllegalStateException("Conservation");
    for (var r : network.roads.values()) {
      var stats = roadStats.get(r.id());
      if (stats.entries - stats.exits != count(r.id()))
        throw new IllegalStateException("Road conservation " + r.id());
    }
  }

  public Snapshot snapshot() {
    var views = new ArrayList<VehicleView>();
    var streets = new ArrayList<RoadView>();
    var phases = new ArrayList<SignalView>();
    for (var r : network.roads.values()) {
      double speed = 0;
      int count = 0;
      for (var l : lanes.get(r.id())) {
        Vehicle front = null;
        for (var v : l) {
          Double gapAhead =
              front == null ? null : Math.max(0, front.position - LENGTH - v.position);
          String behavior =
              v.speed < 1
                  ? "STOPPED"
                  : time() - v.lastChange < .75
                      ? "LANE_CHANGE"
                      : v.acceleration < -1
                          ? "BRAKING"
                          : v.acceleration > 1 ? "ACCELERATING" : "MOVING";
          String stopReason = "";
          if (v.speed < 1) {
            if (gapAhead != null && gapAhead <= v.driver.gap + 3)
              stopReason = "Following a queued vehicle";
            else if (roadLength(r.id()) - v.position < 10) {
              if (v.index + 1 < v.route.size() && closed(v.route.get(v.index + 1)))
                stopReason = "Downstream road closed";
              else if (!green(r, v)) stopReason = "Red signal or all-red interval";
              else if (hasExplicitConflictRule(r.to()))
                stopReason = "Waiting for intersection right-of-way";
              else if (v.index + 1 < v.route.size() && entryLane(v.route.get(v.index + 1)) < 0)
                stopReason = "No available downstream entry space";
              else stopReason = "Waiting near crossing";
            } else stopReason = "Cause not determined from current state";
          }
          views.add(
              new VehicleView(
                  v.demand.id(),
                  r.id(),
                  v.lane,
                  v.position,
                  v.speed,
                  v.acceleration,
                  v.demand.to(),
                  v.driver.name(),
                  v.waiting,
                  List.copyOf(v.route.subList(v.index, v.route.size())),
                  v.originalRoute,
                  gapAhead,
                  behavior,
                  stopReason,
                  v.platoonLeader < 0 ? null : v.platoonLeader,
                  time() < v.yieldUntil,
                  v.routeCost,
                  v.expandedNodes,
                  v.routeReason,
                  null,
                  intention(v),
                  time() - v.recentCrossingAt <= 3 ? v.recentCrossing : null));
          speed += v.speed;
          count++;
          front = v;
        }
      }
      var incident = incidents.get(r.id());
      var stats = roadStats.get(r.id());
      streets.add(
          new RoadView(
              r.id(),
              count,
              queue(r.id()),
              (double) count / roadCapacity(r.id()),
              count == 0 ? r.speed() : speed / count,
              closed(r.id()),
              incident == null ? 0 : incident.severity(),
              roadCapacity(r.id()),
              stats.entries,
              stats.exits,
              time() > 0 ? stats.entries * 3600 / time() : 0,
              time() > 0 ? stats.exits * 3600 / time() : 0,
              stats.congestedSeconds,
              stats.brakingEvents,
              stats.maxQueue,
              closed(r.id()) ? null : Double.valueOf(weight(r, dynamic()))));
    }
    for (var crossing : crossings) {
      var v = crossing.vehicle;
      var c = crossing.connector;
      views.add(
          new VehicleView(
              v.demand.id(),
              v.road(),
              v.lane,
              v.position,
              v.speed,
              v.acceleration,
              v.demand.to(),
              v.driver.name(),
              v.waiting,
              List.copyOf(v.route.subList(v.index, v.route.size())),
              v.originalRoute,
              null,
              "CROSSING",
              "",
              null,
              false,
              v.routeCost,
              v.expandedNodes,
              v.routeReason,
              new CrossingView(
                  c.id(), c.shape(), c.length(), crossing.position, c.outgoing(), c.outgoingLane()),
              c.turn(),
              null));
    }
    for (var e : signals.entrySet()) {
      var s = e.getValue();
      Double remaining = null;
      if (s.yellow) remaining = Math.max(0, 3 - s.age);
      else if (s.clearance) remaining = Math.max(0, 1.5 - s.age);
      else if (policy.signalMode() == Optimization.SignalMode.FIXED
          || policy.signalMode() == Optimization.SignalMode.COORDINATED)
        remaining =
            Math.max(
                0,
                (s.phases.get(s.phase).turns().equals(EnumSet.of(Network.Turn.LEFT))
                        ? Math.max(5, config.fixedGreenSeconds() * .6)
                        : config.fixedGreenSeconds())
                    - s.age);
      phases.add(
          new SignalView(
              e.getKey(),
              s.phases.get(s.phase).roads().getFirst().id(),
              s.clearance || s.yellow,
              s.age,
              remaining,
              s.scores,
              s.decision,
              s.phases.get(s.phase).label(),
              s.clearance || s.yellow
                  ? List.of()
                  : s.phases.get(s.phase).roads().stream().map(Network.Road::id).toList(),
              s.clearance || s.yellow
                  ? List.of()
                  : s.phases.get(s.phase).roads().stream()
                      .flatMap(
                          r ->
                              java.util.stream.IntStream.range(0, r.lanes())
                                  .filter(
                                      i ->
                                          r.laneTurns().get(i) == Network.Turn.ANY
                                              || s.phases
                                                  .get(s.phase)
                                                  .turns()
                                                  .contains(r.laneTurns().get(i)))
                                  .mapToObj(i -> r.id() + "#" + i))
                      .toList(),
              s.yellow,
              s.yellow
                  ? s.phases.get(s.phase).roads().stream()
                      .flatMap(
                          r ->
                              java.util.stream.IntStream.range(0, r.lanes())
                                  .filter(
                                      i ->
                                          r.laneTurns().get(i) == Network.Turn.ANY
                                              || s.phases
                                                  .get(s.phase)
                                                  .turns()
                                                  .contains(r.laneTurns().get(i)))
                                  .mapToObj(i -> r.id() + "#" + i))
                      .toList()
                  : List.of()));
    }
    var sorted = new ArrayList<>(completed);
    Collections.sort(sorted);
    double mean = completed.stream().mapToDouble(Double::doubleValue).average().orElse(0);
    var group = new TreeMap<String, Double>();
    groups.forEach((k, v) -> group.put(k, v[0] / v[1]));
    var bins = new long[11];
    for (double travel : completed) bins[Math.min(10, (int) (travel / 60))]++;
    var histogram = new LinkedHashMap<String, Long>();
    for (int i = 0; i < 10; i++) histogram.put(i * 60 + "–" + (i + 1) * 60, bins[i]);
    histogram.put("600+", bins[10]);
    var runtime = Runtime.getRuntime();
    var m =
        new Metrics(
            requested,
            entered,
            completed.size(),
            views.size(),
            pending.size(),
            mean,
            percentile(sorted, 0.5),
            percentile(sorted, 0.95),
            time() == 0 ? 0 : completed.size() * 3600 / time(),
            entered == 0 ? 0 : delay / entered,
            stops,
            brakes,
            distance,
            congestion,
            routeNanos,
            processingNanos,
            runtime.totalMemory() - runtime.freeMemory(),
            messages,
            maxWait,
            Map.copyOf(group),
            Map.copyOf(roadDelay),
            Collections.unmodifiableMap(histogram),
            vehicleSeconds > 0 ? distance / vehicleSeconds : 0,
            roadStats.values().stream().mapToInt(stats -> stats.maxQueue).max().orElse(0),
            totalProcessingNanos,
            signalChanges,
            reroutes,
            platoonFormations,
            platoonDissolutions,
            mergeRequests,
            cooperativeMerges,
            new Performance(
                tick == 0 || network.roads.isEmpty()
                    ? null
                    : queueSeconds / time() / network.roads.size(),
                vehicleSeconds == 0 ? null : 100 * delay / vehicleSeconds,
                entered == 0 ? null : (double) stops / entered,
                delay / 3600,
                idleSeconds / 3600,
                tick == 0 || totalCapacity == 0
                    ? null
                    : 100 * roadVehicleSeconds / time() / totalCapacity,
                (long) blockedEntrants.size(),
                completed.size() < 2
                    ? null
                    : Math.sqrt(
                        completed.stream().mapToDouble(t -> (t - mean) * (t - mean)).sum()
                            / (completed.size() - 1)),
                completed.isEmpty() ? null : 100.0 * excessiveDelay / completed.size(),
                Map.copyOf(maximumApproachWait),
                networkCongestedSeconds,
                speedDeficitSeconds / 3600,
                pendingSeconds / 3600,
                peakNetworkQueue,
                crossingsCompleted == 0 ? null : crossingTime / crossingsCompleted,
                crossingsCompleted));
    return new Snapshot(
        tick,
        time(),
        List.copyOf(views),
        List.copyOf(streets),
        List.copyOf(phases),
        List.copyOf(incidents.values()),
        m,
        List.copyOf(events));
  }

  private double percentile(List<Double> values, double p) {
    return values.isEmpty() ? 0 : values.get(Math.max(0, (int) Math.ceil(p * values.size()) - 1));
  }
}
