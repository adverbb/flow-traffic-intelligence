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
      Double peakDuration) {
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
      double waiting) {}

  public record RoadView(
      String id,
      int vehicles,
      int queue,
      double occupancy,
      double speed,
      boolean closed,
      double severity) {}

  public record SignalView(String junction, String green, boolean clearance, double phaseAge) {}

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
      Map<String, Long> travelHistogram) {}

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
        lastSense = -10;

    Vehicle(Demand d, Driver driver, List<String> route, int lane) {
      this.demand = d;
      this.driver = driver;
      this.route = route;
      this.lane = lane;
    }

    String road() {
      return route.get(index);
    }
  }

  private static final class Signal {
    int phase;
    double age;
    boolean clearance;
    final double[] red;

    Signal(int size) {
      red = new double[size];
    }
  }

  public final Network network;
  public final Config config;
  private final Router router;
  private final Random rng;
  private final List<String> nodes;
  private final Map<String, List<List<Vehicle>>> lanes = new LinkedHashMap<>();
  private final Map<String, Signal> signals = new LinkedHashMap<>();
  private final Map<String, Incident> incidents = new LinkedHashMap<>();
  private final Map<String, Double> crossingUntil = new HashMap<>();
  private final Map<String, Double> roadDelay = new LinkedHashMap<>();
  private final ArrayDeque<Demand> pending = new ArrayDeque<>();
  private final ArrayDeque<Event> events = new ArrayDeque<>();

  private void event(String type, String entity, String detail) {
    if (events.size() >= 200) events.removeFirst();
    events.addLast(new Event(time(), type, entity, detail));
  }

  private final ArrayList<Double> completed = new ArrayList<>();
  private final Map<String, double[]> groups = new TreeMap<>();
  private long tick, requested, entered, stops, brakes, messages, routeNanos, processingNanos;
  private double distance, delay, congestion, maxWait, demandCredit;

  public Simulation(Network network, Config config) {
    this.network = Objects.requireNonNull(network);
    this.config = Objects.requireNonNull(config);
    this.router = new Router(network);
    this.rng = new Random(config.seed());
    this.nodes = new ArrayList<>(network.junctions.keySet());
    for (var r : network.roads.values()) {
      var ls = new ArrayList<List<Vehicle>>();
      for (int i = 0; i < r.lanes(); i++) ls.add(new ArrayList<>());
      lanes.put(r.id(), ls);
      roadDelay.put(r.id(), 0.0);
    }
    for (var n : nodes) {
      var neighbors = new HashSet<String>();
      network.incoming.get(n).forEach(r -> neighbors.add(r.from()));
      network.outgoing.get(n).forEach(r -> neighbors.add(r.to()));
      if (network.incoming.get(n).size() > 1 && neighbors.size() > 2)
        signals.put(n, new Signal(network.incoming.get(n).size()));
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
    double severity = incident == null ? 0 : incident.severity();
    double occupancy = (double) count(road.id()) / road.capacity();
    return road.length()
        / road.speed()
        * (1 + 3 * severity + (dynamic ? 3 * occupancy * occupancy + occupancy : 0));
  }

  private Optional<Router.Route> route(String from, String to, boolean dynamic, long id) {
    long start = System.nanoTime();
    ToDoubleFunction<Network.Road> cost =
        r ->
            weight(r, dynamic)
                * (dynamic ? 1 + 0.10 * ((id * 31 + r.id().hashCode()) & 15) / 15.0 : 1);
    var result = router.find(from, to, Router.Algorithm.ASTAR, cost);
    routeNanos += System.nanoTime() - start;
    return result;
  }

  private boolean dynamic() {
    return config.strategy() == Strategy.ROUTING || config.strategy() == Strategy.PRESSURE;
  }

  private int entryLane(String road) {
    if (closed(road)) return -1;
    int best = -1;
    double room = -1;
    var ls = lanes.get(road);
    for (int i = 0; i < ls.size(); i++) {
      var l = ls.get(i);
      double gap =
          l.isEmpty() ? network.roads.get(road).length() : l.get(l.size() - 1).position - LENGTH;
      if (gap >= LENGTH + SAFETY && gap > room) {
        best = i;
        room = gap;
      }
    }
    return best;
  }

  private Driver driver(Demand d) {
    if (d.kind() < config.autonomy())
      return config.strategy() == Strategy.COOPERATIVE || config.strategy() == Strategy.PRESSURE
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
    demandCredit += config.demand() * multiplier * DT;
    while (demandCredit >= 1) {
      demandCredit--;
      int a = rng.nextInt(nodes.size()), b = rng.nextInt(nodes.size() - 1);
      if (b >= a) b++;
      pending.add(
          new Demand(
              ++requested, nodes.get(a), nodes.get(b), rng.nextDouble(), rng.nextDouble(), time()));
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
      int lane = entryLane(roads.get(0));
      if (lane < 0) {
        pending.addLast(d);
        continue;
      }
      lanes.get(roads.get(0)).get(lane).add(new Vehicle(d, driver(d), roads, lane));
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

  private void signalUpdate() {
    for (var e : signals.entrySet()) {
      var signal = e.getValue();
      var roads = network.incoming.get(e.getKey());
      signal.age += DT;
      for (int i = 0; i < roads.size(); i++)
        signal.red[i] = (!signal.clearance && i == signal.phase) ? 0 : signal.red[i] + DT;
      if (signal.clearance) {
        if (signal.age >= 1.5) {
          signal.clearance = false;
          signal.age = 0;
        }
        continue;
      }
      boolean adaptive =
          config.strategy() == Strategy.ADAPTIVE || config.strategy() == Strategy.PRESSURE;
      if (signal.age < (adaptive ? 7 : config.fixedGreenSeconds())) continue;
      int next = (signal.phase + 1) % roads.size();
      if (adaptive) {
        double best = -Double.MAX_VALUE;
        for (int i = 0; i < roads.size(); i++) {
          var r = roads.get(i);
          double score =
              queue(r.id()) + 0.08 * waiting(r.id()) + 0.2 * count(r.id()) + 0.05 * signal.red[i];
          if (config.strategy() == Strategy.PRESSURE) {
            double downstream = 0;
            for (var out : network.outgoing.get(r.to()))
              downstream += count(out.id()) / (double) out.capacity();
            score -= downstream * 5;
          }
          if (signal.red[i] >= 65) score += 10000 + signal.red[i];
          if (i == signal.phase && signal.age >= 30) continue;
          if (score > best) {
            best = score;
            next = i;
          }
        }
      }
      if (next != signal.phase) {
        signal.phase = next;
        signal.clearance = true;
        signal.age = 0;
        event("PHASE", e.getKey(), "All red before green on " + roads.get(next).id());
      }
    }
  }

  private boolean green(Network.Road road) {
    var s = signals.get(road.to());
    return s == null
        || !s.clearance && network.incoming.get(road.to()).get(s.phase).id().equals(road.id());
  }

  private void reroute(Vehicle v, Network.Road r) {
    if (v.index + 1 >= v.route.size()) return;
    boolean blocked = closed(v.route.get(v.index + 1));
    if (!blocked && (!dynamic() || time() - v.lastRoute < 25)) return;
    if (blocked && time() - v.lastRoute < 3) return;
    v.lastRoute = time();
    var newPath = route(r.to(), v.demand.to(), dynamic(), v.demand.id());
    if (newPath.isEmpty()) return;
    double old = 0;
    for (int i = v.index + 1; i < v.route.size(); i++)
      old += weight(network.roads.get(v.route.get(i)), dynamic());
    if (blocked || newPath.get().cost() < old * 0.85) {
      var updated = new ArrayList<>(v.route.subList(0, v.index + 1));
      updated.addAll(newPath.get().roads());
      v.route = List.copyOf(updated);
    }
  }

  private double gap(Vehicle v, Vehicle ahead, double boundary) {
    return ahead == null ? boundary - v.position : ahead.position - LENGTH - v.position;
  }

  private void changeLanes(Network.Road r) {
    var ls = lanes.get(r.id());
    if (ls.size() < 2) return;
    var candidates = new ArrayList<Vehicle>();
    for (var l : ls) candidates.addAll(l);
    for (var v : candidates) {
      if (time() - v.lastChange < 5 || r.length() - v.position < 18) continue;
      var old = ls.get(v.lane);
      int i = old.indexOf(v);
      var lead = i == 0 ? null : old.get(i - 1);
      double current =
          v.driver.idm(
              v.speed, r.speed(), gap(v, lead, 1e6), lead == null ? r.speed() : lead.speed);
      for (int target = 0; target < ls.size(); target++) {
        if (Math.abs(target - v.lane) != 1) continue;
        var dest = ls.get(target);
        int j = 0;
        while (j < dest.size() && dest.get(j).position > v.position) j++;
        var ahead = j == 0 ? null : dest.get(j - 1);
        var behind = j == dest.size() ? null : dest.get(j);
        double front = gap(v, ahead, 1e6),
            rear = behind == null ? 1e6 : v.position - LENGTH - behind.position;
        if (front < SAFETY || rear < SAFETY) continue;
        double newAccel =
            v.driver.idm(v.speed, r.speed(), front, ahead == null ? r.speed() : ahead.speed);
        double impact = 0;
        if (behind != null) {
          double after = behind.driver.idm(behind.speed, r.speed(), rear, v.speed);
          if (after < -3) continue;
          impact =
              after
                  - behind.driver.idm(
                      behind.speed,
                      r.speed(),
                      gap(behind, ahead, 1e6),
                      ahead == null ? r.speed() : ahead.speed);
        }
        if (newAccel - current + 0.3 * impact > 0.4) {
          old.remove(v);
          dest.add(j, v);
          v.lane = target;
          v.lastChange = time();
          break;
        }
      }
    }
  }

  private record Transfer(Vehicle vehicle, String road, int lane) {}

  public void step() {
    long start = System.nanoTime();
    spawn();
    signalUpdate();
    for (var r : network.roads.values()) changeLanes(r);
    var transfers = new ArrayList<Transfer>();
    var used = new HashSet<String>();
    var reserved = new HashSet<String>();
    for (var r : network.roads.values()) {
      var ls = lanes.get(r.id());
      var incident = incidents.get(r.id());
      double limit =
          r.speed() * (incident == null ? 1 : Math.max(0.15, 1 - 0.75 * incident.severity()));
      if (count(r.id()) > 0 && queue(r.id()) > 0) congestion += DT;
      for (var lane : ls) {
        Vehicle front = null;
        int platoonDepth = 0;
        var iterator = lane.iterator();
        while (iterator.hasNext()) {
          var v = iterator.next();
          reroute(v, r);
          boolean finish = v.index == v.route.size() - 1;
          String next = finish ? null : v.route.get(v.index + 1);
          int target = finish ? -1 : entryLane(next);
          boolean permit =
              green(r)
                  && time() >= crossingUntil.getOrDefault(r.to(), 0.0)
                  && !used.contains(r.to())
                  && (finish || target >= 0 && !reserved.contains(next + "#" + target));
          double boundary = permit ? r.length() + 100 : r.length();
          double separation = gap(v, front, boundary);
          double leadSpeed = front == null ? (permit ? limit : 0) : front.speed;
          if (time() - v.lastSense >= v.driver.reaction) {
            v.perceivedGap = separation;
            v.perceivedSpeed = leadSpeed;
            v.lastSense = time();
          }
          double headway = v.driver.headway;
          boolean coordinated =
              config.communication()
                  && config.latency() <= 0.5
                  && v.driver == Driver.COOPERATIVE
                  && front != null
                  && front.driver == Driver.COOPERATIVE
                  && platoonDepth < config.platoonSize()
                  && v.position + LENGTH + 40 > front.position;
          if (!coordinated && v.driver == Driver.COOPERATIVE) headway = Driver.AUTONOMOUS.headway;
          double a = v.driver.idm(v.speed, limit, v.perceivedGap, v.perceivedSpeed, headway);
          if (coordinated) {
            a = Math.max(-8, Math.min(v.driver.acceleration, a + 0.35 * front.acceleration));
            messages++;
          }
          double oldSpeed = v.speed;
          double proposed = Math.min(limit, Math.max(0, v.speed + a * DT));
          double downstreamRoom = 0;
          if (permit && !finish && front == null) {
            var dest = lanes.get(next).get(target);
            downstreamRoom =
                dest.isEmpty()
                    ? network.roads.get(next).length()
                    : dest.get(dest.size() - 1).position - LENGTH - SAFETY;
          }
          double ceiling =
              front == null
                  ? (permit ? r.length() + Math.max(0, downstreamRoom) : r.length() - 0.1)
                  : front.position - LENGTH - SAFETY;
          double move =
              Math.max(0, Math.min((v.speed + proposed) * 0.5 * DT, ceiling - v.position));
          v.position += move;
          v.speed = Math.min(proposed, Math.max(0, 2 * move / DT - oldSpeed));
          v.acceleration = (v.speed - oldSpeed) / DT;
          distance += move;
          if (v.speed < 1) {
            v.waiting += DT;
            delay += DT;
            roadDelay.merge(r.id(), DT, Double::sum);
            maxWait = Math.max(maxWait, v.waiting);
          }
          if (v.speed < 0.5 && oldSpeed >= 0.5) stops++;
          if (v.acceleration < -3 && oldSpeed >= 1) brakes++;
          if (permit && v.position >= r.length() - 1e-7 && (front == null)) {
            used.add(r.to());
            crossingUntil.put(r.to(), time() + 1.0);
            iterator.remove();
            if (finish) {
              double travel = time() + DT - v.demand.time();
              completed.add(travel);
              var g = groups.computeIfAbsent(v.driver.name(), k -> new double[2]);
              g[0] += travel;
              g[1]++;
            } else {
              reserved.add(next + "#" + target);
              // Residual movement is carried across the boundary. Rear occupancy remains
              // conservatively
              // represented by one intersection crossing per tick and the downstream entry gap.
              double residual = Math.max(0, v.position - r.length());
              transfers.add(new Transfer(v, next, target));
              v.index++;
              v.lane = target;
              v.position = residual;
              v.speed = Math.min(v.speed, network.roads.get(next).speed());
            }
          } else {
            platoonDepth =
                v.driver == Driver.COOPERATIVE ? (coordinated ? platoonDepth + 1 : 1) : 0;
            front = v;
          }
        }
      }
    }
    for (var transfer : transfers)
      lanes.get(transfer.road()).get(transfer.lane()).add(transfer.vehicle());
    tick++;
    processingNanos = System.nanoTime() - start;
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
              || v.position < 0
              || v.position > r.length() + 1e-6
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
    if (requested != entered + pending.size() || entered != active + completed.size())
      throw new IllegalStateException("Conservation");
  }

  public Snapshot snapshot() {
    var views = new ArrayList<VehicleView>();
    var streets = new ArrayList<RoadView>();
    var phases = new ArrayList<SignalView>();
    for (var r : network.roads.values()) {
      double speed = 0;
      int count = 0;
      for (var l : lanes.get(r.id()))
        for (var v : l) {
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
                  v.waiting));
          speed += v.speed;
          count++;
        }
      var incident = incidents.get(r.id());
      streets.add(
          new RoadView(
              r.id(),
              count,
              queue(r.id()),
              (double) count / r.capacity(),
              count == 0 ? r.speed() : speed / count,
              closed(r.id()),
              incident == null ? 0 : incident.severity()));
    }
    for (var e : signals.entrySet()) {
      var s = e.getValue();
      phases.add(
          new SignalView(
              e.getKey(), network.incoming.get(e.getKey()).get(s.phase).id(), s.clearance, s.age));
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
            Collections.unmodifiableMap(histogram));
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
