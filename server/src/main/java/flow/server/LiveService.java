package flow.server;

import flow.*;
import jakarta.annotation.PreDestroy;
import java.util.*;
import java.util.concurrent.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
public class LiveService {
  public record State(
      Network network,
      Simulation.Config config,
      Simulation.Snapshot snapshot,
      boolean running,
      double speed,
      String source,
      long generation,
      long revision) {}

  public record Frame(
      long generation,
      Simulation.Snapshot snapshot,
      boolean running,
      double speed,
      Simulation.Config config,
      long revision) {}

  public record RunRequest(Simulation.Config config, int size) {}

  public record Control(boolean running, double speed) {}

  public record ExperimentRequest(
      int ticks, int trials, long seed, double demand, double autonomy) {}

  public record CatalogRequest(String id, Simulation.Config config) {}

  public record DemandRequest(double demand) {}

  public record RoadEdit(String road, int lanes, double speed) {}

  public record Variant(String networkId, Simulation.Config config) {}

  public record PairRequest(Variant a, Variant b, int ticks, int trials, long seed) {}

  public record Baseline(String id, String source, Scenario scenario) {}

  public record BaselineRequest(int ticks, int trials, Simulation.Config config) {}

  private Baseline baseline;

  public synchronized Baseline baseline() {
    return baseline;
  }

  public synchronized Baseline captureBaseline() {
    var captured = new Baseline(UUID.randomUUID().toString(), source, scenario());
    history.saveBaseline(captured);
    baseline = captured;
    return baseline;
  }

  public synchronized State restoreBaseline() {
    if (baseline == null) throw new IllegalStateException("Capture a baseline first");
    load(baseline.scenario());
    source = baseline.source();
    return state();
  }

  public synchronized Job compareBaseline(BaselineRequest request) {
    if (baseline == null) throw new IllegalStateException("Capture a baseline first");
    if (request.ticks() < 40
        || request.ticks() > 2400
        || request.trials() < 1
        || request.trials() > 5)
      throw new IllegalArgumentException("Comparison limits: 10–600 seconds, 1–5 trials");
    var locked = baseline;
    var original = locked.scenario();
    var modified = scenario();
    if (!original.junctions().equals(modified.junctions())
        || !original.roads().equals(modified.roads())
        || !Objects.equals(original.demandMovements(), modified.demandMovements())
        || !Objects.equals(original.originLat(), modified.originLat())
        || !Objects.equals(original.originLon(), modified.originLon()))
      throw new IllegalArgumentException("Restore the baseline road network before comparing");
    var a = original.config();
    var b = request.config();
    if (b == null
        || a.demand() != b.demand()
        || !a.peakMultiplier().equals(b.peakMultiplier())
        || !a.peakStart().equals(b.peakStart())
        || !a.peakDuration().equals(b.peakDuration()))
      throw new IllegalArgumentException(
          "Use the baseline traffic volume and peak profile for a controlled comparison");
    validateLiveConfig(b);
    if (a.demand() * Math.max(1, a.peakMultiplier()) > 5)
      throw new IllegalArgumentException(
          "Comparison demand including peak must be at most 5 vehicles/s");
    var captured = network;
    return submit(
        () ->
            Experiment.compare(
                captured,
                a,
                original.incidents(),
                captured,
                b,
                modified.incidents(),
                request.ticks(),
                request.trials(),
                a.seed()),
        Map.of(
            "baseline",
            locked,
            "experiment",
            new Scenario(
                b,
                modified.junctions(),
                modified.roads(),
                modified.originLat(),
                modified.originLon(),
                modified.incidents(),
                modified.demandMovements()),
            "request",
            request),
        captured);
  }

  public record Job(
      String id,
      String status,
      List<Experiment.Trial> trials,
      String error,
      Object configuration) {}

  private Network network = Network.grid(5);
  private Simulation simulation = new Simulation(network, Simulation.Config.defaults());
  private String source = "Synthetic grid";
  private boolean running = false;
  private long generation = 0;
  private long revision;
  private Frame cachedFrame;
  private double speed = 1;
  private double tickCredit;
  private long lastAdvanceNanos;
  private final ExecutorService experiments = Executors.newSingleThreadExecutor();
  private final ConcurrentHashMap<String, Job> jobs = new ConcurrentHashMap<>();
  private final HistoryStore history;

  LiveService(HistoryStore history) {
    this.history = history;
    baseline = history.loadBaseline();
    for (var job : history.load()) jobs.put(job.id(), job);
  }

  private final Map<String, LiveSignalComparison> liveComparisons = new HashMap<>();

  public synchronized LiveSignalComparison.Started startLiveComparison(
      Optimization.SignalMode mode, Double selfDrivingShare) {
    checkCapacity();
    return register(
        source,
        network,
        new LiveSignalComparison(
            network, simulation.effectiveConfig(), scenario().incidents(), mode, selfDrivingShare));
  }

  synchronized LiveSignalComparison.Started replay(LiveSignalComparison.Replay trial) {
    checkCapacity();
    var graph = trial.network();
    return register("Lyons Avenue", graph, new LiveSignalComparison(graph, trial));
  }

  private void checkCapacity() {
    if (liveComparisons.size() >= 4)
      throw new IllegalStateException(
          "Too many live comparisons. Close another comparison and retry.");
  }

  private LiveSignalComparison.Started register(
      String source, Network network, LiveSignalComparison comparison) {
    var frame = comparison.frame();
    liveComparisons.put(frame.id(), comparison);
    return new LiveSignalComparison.Started(source, network, frame);
  }

  private LiveSignalComparison liveComparison(String id) {
    var comparison = liveComparisons.get(id);
    if (comparison == null)
      throw new IllegalStateException("Comparison ended. Turn it back on to start a new run.");
    return comparison;
  }

  public synchronized LiveSignalComparison.Frame liveComparisonFrame(String id) {
    return liveComparison(id).frame();
  }

  public synchronized LiveSignalComparison.Frame controlLiveComparison(String id, Control control) {
    return liveComparison(id).control(control);
  }

  public synchronized boolean endLiveComparison(String id) {
    return liveComparisons.remove(id) != null;
  }

  public synchronized State state() {
    return new State(
        network,
        simulation.effectiveConfig(),
        simulation.snapshot(),
        running,
        speed,
        source,
        generation,
        revision);
  }

  public synchronized Frame frame() {
    if (cachedFrame != null
        && cachedFrame.generation() == generation
        && cachedFrame.revision() == revision
        && cachedFrame.snapshot().tick() == simulation.tick()
        && cachedFrame.running() == running
        && cachedFrame.speed() == speed) return cachedFrame;
    cachedFrame =
        new Frame(
            generation,
            simulation.snapshot(),
            running,
            speed,
            simulation.effectiveConfig(),
            revision);
    return cachedFrame;
  }

  public synchronized State reset(RunRequest request) {
    if (request.size() < 2
        || request.size() > 12
        || request.config() == null
        || request.config().demand() > 8
        || request.config().demand() * request.config().peakMultiplier() > 8)
      throw new IllegalArgumentException("Live limits: grid 2–12, demand 0–8");
    var graph = Network.grid(request.size());
    var replacement = new Simulation(graph, request.config());
    network = graph;
    source = "Synthetic grid";
    simulation = replacement;
    running = false;
    generation++;
    return state();
  }

  public synchronized State importNetwork(Network imported) {
    var config = simulation.effectiveConfig();
    var replacement = new Simulation(imported, config);
    network = imported;
    source = "OpenStreetMap geometry / synthetic demand";
    simulation = replacement;
    running = false;
    generation++;
    return state();
  }

  public record Scenario(
      Simulation.Config config,
      List<Network.Junction> junctions,
      List<Network.Road> roads,
      Double originLat,
      Double originLon,
      List<Simulation.Incident> incidents,
      List<Network.DemandMovement> demandMovements) {}

  public synchronized Scenario scenario() {
    return new Scenario(
        simulation.effectiveConfig(),
        List.copyOf(network.junctions.values()),
        List.copyOf(network.roads.values()),
        network.originLat,
        network.originLon,
        simulation.snapshot().incidents(),
        network.demandMovements);
  }

  private void validateLiveConfig(Simulation.Config config) {
    if (config == null || config.demand() * Math.max(1, config.peakMultiplier()) > 8)
      throw new IllegalArgumentException("Live demand including peak must be at most 8 vehicles/s");
  }

  public synchronized State catalog(CatalogRequest request) {
    var item = ScenarioCatalog.get(request.id());
    if (item.network() == null)
      throw new IllegalArgumentException("Open the ring-road experiment for this scenario");
    validateLiveConfig(request.config());
    var replacement = new Simulation(item.network(), request.config());
    network = item.network();
    simulation = replacement;
    source = item.name();
    running = false;
    generation++;
    return state();
  }

  public synchronized State configure(Simulation.Config config) {
    validateLiveConfig(config);
    var incidents = simulation.snapshot().incidents();
    var replacement = new Simulation(network, config);
    for (var incident : incidents) replacement.incident(incident);
    simulation = replacement;
    running = false;
    generation++;
    return state();
  }

  public synchronized State demand(DemandRequest request) {
    if (!Double.isFinite(request.demand())
        || request.demand() < 0
        || request.demand() * Math.max(1, simulation.config.peakMultiplier()) > 8)
      throw new IllegalArgumentException(
          "Live demand including peak must be between 0 and 8 vehicles/s");
    simulation.setDemand(request.demand());
    revision++;
    return state();
  }

  public synchronized State load(Scenario scenario) {
    if (scenario.config() == null
        || scenario.junctions() == null
        || scenario.roads() == null
        || scenario.incidents() == null
        || scenario.junctions().size() > 4000
        || scenario.roads().size() > 4000
        || scenario.incidents().size() > 4000
        || scenario.config().demand() * Math.max(1, scenario.config().peakMultiplier()) > 8)
      throw new IllegalArgumentException("Scenario exceeds resource limits");
    if ((scenario.originLat() == null) != (scenario.originLon() == null)
        || scenario.originLat() != null
            && (!Double.isFinite(scenario.originLat())
                || !Double.isFinite(scenario.originLon())
                || Math.abs(scenario.originLat()) >= 89
                || Math.abs(scenario.originLon()) > 180))
      throw new IllegalArgumentException("Invalid geographic origin");
    var graph =
        new Network(
            scenario.junctions(),
            scenario.roads(),
            scenario.originLat(),
            scenario.originLon(),
            scenario.demandMovements());
    var replacement = new Simulation(graph, scenario.config());
    for (var incident : scenario.incidents()) replacement.incident(incident);
    network = graph;
    simulation = replacement;
    source = "Saved scenario";
    running = false;
    generation++;
    return state();
  }

  public synchronized State addLane(String roadId) {
    var existing = network.roads.get(roadId);
    if (existing == null || existing.lanes() >= 8)
      throw new IllegalArgumentException("Road missing or lane limit reached");
    return editRoad(new RoadEdit(roadId, existing.lanes() + 1, existing.speed()));
  }

  public synchronized State editRoad(RoadEdit edit) {
    var existing = network.roads.get(edit.road());
    if (existing == null) throw new IllegalArgumentException("Unknown road");
    if (edit.lanes() != existing.lanes()
        && existing.laneTurns().stream().anyMatch(turn -> turn != Network.Turn.ANY))
      throw new IllegalArgumentException(
          "Dedicated lane layouts require an explicit movement assignment when changing lane"
              + " count");
    var roads = new ArrayList<>(network.roads.values());
    int index = roads.indexOf(existing);
    roads.set(
        index,
        new Network.Road(
            existing.id(),
            existing.from(),
            existing.to(),
            existing.length(),
            edit.speed(),
            edit.lanes(),
            existing.shape(),
            existing.priority(),
            edit.lanes() == existing.lanes() ? existing.laneTurns() : null));
    var config = simulation.effectiveConfig();
    var incidents = simulation.snapshot().incidents();
    var graph =
        new Network(
            network.junctions.values(),
            roads,
            network.originLat,
            network.originLon,
            network.demandMovements);
    var replacement = new Simulation(graph, config);
    for (var incident : incidents) replacement.incident(incident);
    network = graph;
    simulation = replacement;
    source = "Infrastructure variant";
    running = false;
    generation++;
    return state();
  }

  public synchronized State control(Control control) {
    if (!Double.isFinite(control.speed()) || control.speed() < 0.25 || control.speed() > 16)
      throw new IllegalArgumentException("Playback speed 0.25–16");
    if (!running || !control.running()) tickCredit = 0;
    lastAdvanceNanos = System.nanoTime();
    running = control.running();
    speed = control.speed();
    revision++;
    return state();
  }

  public synchronized State incident(Simulation.Incident incident) {
    simulation.incident(incident);
    revision++;
    return state();
  }

  public synchronized State clear(String road) {
    simulation.clearIncident(road);
    revision++;
    return state();
  }

  public synchronized State step() {
    if (simulation.time() < 1800) simulation.step();
    return state();
  }

  @Scheduled(fixedRate = 50)
  public synchronized void advance() {
    long now = System.nanoTime();
    liveComparisons.values().removeIf(comparison -> comparison.expired(now));
    for (var comparison : liveComparisons.values()) comparison.advance(now);
    if (!running) {
      tickCredit = 0;
      lastAdvanceNanos = now;
      return;
    }
    // Accumulate real elapsed time while keeping the simulation's fixed 0.25 s step.
    double elapsed = Math.min(0.25, (now - lastAdvanceNanos) / 1_000_000_000.0);
    lastAdvanceNanos = now;
    tickCredit += elapsed * speed / Simulation.DT;
    int ticks = Math.min(16, (int) tickCredit);
    tickCredit -= ticks;
    for (int i = 0; i < ticks && simulation.time() < 1800; i++) simulation.step();
    if (simulation.time() >= 1800) {
      running = false;
      tickCredit = 0;
    }
  }

  public synchronized Job launch(ExperimentRequest request) {
    if (request.ticks() < 40
        || request.ticks() > 2400
        || request.trials() < 1
        || request.trials() > 5
        || !Double.isFinite(request.demand())
        || request.demand() < 0
        || request.demand() > 5
        || !Double.isFinite(request.autonomy())
        || request.autonomy() < 0
        || request.autonomy() > 1)
      throw new IllegalArgumentException(
          "Experiment limits: ticks 40–2400, trials 1–5, demand 0–5");
    Network captured = network;
    return submit(
        () ->
            Experiment.run(
                captured,
                request.ticks(),
                request.trials(),
                request.seed(),
                request.demand(),
                request.autonomy()),
        Map.of("request", request, "network", captured),
        captured);
  }

  private Network variantNetwork(Variant variant) {
    if (variant == null
        || variant.config() == null
        || variant.config().demand() * Math.max(1, variant.config().peakMultiplier()) > 5)
      throw new IllegalArgumentException(
          "Comparison variant demand including peak must be at most 5 vehicles/s");
    if ("current".equals(variant.networkId())) return network;
    var graph = ScenarioCatalog.get(variant.networkId()).network();
    if (graph == null)
      throw new IllegalArgumentException("Choose a road network for A/B comparison");
    return graph;
  }

  public synchronized Job launchPair(PairRequest request) {
    if (request.ticks() < 40
        || request.ticks() > 2400
        || request.trials() < 1
        || request.trials() > 5)
      throw new IllegalArgumentException("Comparison limits: ticks 40–2400 and trials 1–5");
    var a = variantNetwork(request.a());
    var b = variantNetwork(request.b());
    return submit(
        () ->
            Experiment.compare(
                a,
                request.a().config(),
                b,
                request.b().config(),
                request.ticks(),
                request.trials(),
                request.seed()),
        Map.of("request", request, "networkA", a, "networkB", b),
        a);
  }

  private Job submit(
      java.util.function.Supplier<List<Experiment.Trial>> computation,
      Object request,
      Network captured) {
    if (jobs.values().stream().anyMatch(j -> j.status().equals("running")))
      throw new IllegalStateException("An experiment is already running");
    if (jobs.size() >= 20) {
      jobs.keySet().stream().findFirst().ifPresent(jobs::remove);
    }
    var id = UUID.randomUUID().toString();
    var job = new Job(id, "running", List.of(), null, request);
    jobs.put(id, job);
    experiments.submit(
        () -> {
          try {
            var trials = computation.get();
            var complete = new Job(id, "complete", trials, null, request);
            history.save(complete, request, captured);
            jobs.put(id, complete);
          } catch (Exception e) {
            jobs.put(id, new Job(id, "failed", List.of(), e.getMessage(), request));
          }
        });
    return job;
  }

  public Job job(String id) {
    var j = jobs.get(id);
    if (j == null) throw new IllegalArgumentException("Unknown experiment");
    return j;
  }

  public Collection<Job> history() {
    return List.copyOf(jobs.values());
  }

  @PreDestroy
  void close() {
    experiments.shutdownNow();
  }
}
