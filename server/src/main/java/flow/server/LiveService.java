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
      int speed,
      String source,
      long generation) {}

  public record Frame(long generation, Simulation.Snapshot snapshot, boolean running, int speed) {}

  public record RunRequest(Simulation.Config config, int size) {}

  public record Control(boolean running, int speed) {}

  public record ExperimentRequest(
      int ticks, int trials, long seed, double demand, double autonomy) {}

  public record Job(String id, String status, List<Experiment.Trial> trials, String error) {}

  private Network network = Network.grid(5);
  private Simulation simulation = new Simulation(network, Simulation.Config.defaults());
  private String source = "Synthetic grid";
  private boolean running = false;
  private long generation = 0;
  private int speed = 4;
  private final ExecutorService experiments = Executors.newSingleThreadExecutor();
  private final ConcurrentHashMap<String, Job> jobs = new ConcurrentHashMap<>();
  private final HistoryStore history;

  LiveService(HistoryStore history) {
    this.history = history;
    for (var job : history.load()) jobs.put(job.id(), job);
  }

  public synchronized State state() {
    return new State(
        network, simulation.config, simulation.snapshot(), running, speed, source, generation);
  }

  public synchronized Frame frame() {
    return new Frame(generation, simulation.snapshot(), running, speed);
  }

  public synchronized State reset(RunRequest request) {
    if (request.size() < 2
        || request.size() > 12
        || request.config() == null
        || request.config().demand() > 8
        || request.config().demand() * request.config().peakMultiplier() > 8)
      throw new IllegalArgumentException("Live limits: grid 2–12, demand 0–8");
    network = Network.grid(request.size());
    source = "Synthetic grid";
    simulation = new Simulation(network, request.config());
    running = false;
    generation++;
    return state();
  }

  public synchronized State importNetwork(Network imported) {
    network = imported;
    source = "OpenStreetMap geometry / synthetic demand";
    simulation = new Simulation(imported, simulation.config);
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
      List<Simulation.Incident> incidents) {}

  public synchronized Scenario scenario() {
    return new Scenario(
        simulation.config,
        List.copyOf(network.junctions.values()),
        List.copyOf(network.roads.values()),
        network.originLat,
        network.originLon,
        simulation.snapshot().incidents());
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
            scenario.junctions(), scenario.roads(), scenario.originLat(), scenario.originLon());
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
    var roads = new ArrayList<>(network.roads.values());
    int index = roads.indexOf(existing);
    roads.set(
        index,
        new Network.Road(
            existing.id(),
            existing.from(),
            existing.to(),
            existing.length(),
            existing.speed(),
            existing.lanes() + 1,
            existing.shape()));
    network = new Network(network.junctions.values(), roads, network.originLat, network.originLon);
    simulation = new Simulation(network, simulation.config);
    source = "Infrastructure variant";
    running = false;
    generation++;
    return state();
  }

  public synchronized State control(Control control) {
    if (control.speed() < 1 || control.speed() > 16)
      throw new IllegalArgumentException("Speed 1–16");
    running = control.running();
    speed = control.speed();
    return state();
  }

  public synchronized State incident(Simulation.Incident incident) {
    simulation.incident(incident);
    return state();
  }

  public synchronized State clear(String road) {
    simulation.clearIncident(road);
    return state();
  }

  public synchronized State step() {
    if (simulation.time() < 1800) simulation.step();
    return state();
  }

  @Scheduled(fixedDelay = 250)
  public synchronized void advance() {
    if (!running) return;
    for (int i = 0; i < speed && simulation.time() < 1800; i++) simulation.step();
    if (simulation.time() >= 1800) running = false;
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
    if (jobs.values().stream().anyMatch(j -> j.status().equals("running")))
      throw new IllegalStateException("An experiment is already running");
    if (jobs.size() >= 20) {
      jobs.keySet().stream().findFirst().ifPresent(jobs::remove);
    }
    var id = UUID.randomUUID().toString();
    var job = new Job(id, "running", List.of(), null);
    jobs.put(id, job);
    Network captured = network;
    experiments.submit(
        () -> {
          try {
            var trials =
                Experiment.run(
                    captured,
                    request.ticks(),
                    request.trials(),
                    request.seed(),
                    request.demand(),
                    request.autonomy());
            var complete = new Job(id, "complete", trials, null);
            history.save(complete, request, captured);
            jobs.put(id, complete);
          } catch (Exception e) {
            jobs.put(id, new Job(id, "failed", List.of(), e.getMessage()));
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
