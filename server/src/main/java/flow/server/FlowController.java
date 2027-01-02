package flow.server;

import flow.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api")
public class FlowController {
  private final LiveService service;
  private final Semaphore ringLimit = new Semaphore(1);

  FlowController(LiveService service) {
    this.service = service;
  }

  public record LiveComparisonRequest(Optimization.SignalMode mode, Double selfDrivingShare) {}

  @PostMapping("/live-comparisons")
  public LiveSignalComparison.Started startLiveComparison(
      @RequestBody LiveComparisonRequest request) {
    return service.startLiveComparison(request.mode(), request.selfDrivingShare());
  }

  @PostMapping("/live-comparisons/replay")
  public LiveSignalComparison.Started replay(@RequestBody LiveSignalComparison.Replay trial) {
    return service.replay(trial);
  }

  @GetMapping("/live-comparisons/{id}")
  public LiveSignalComparison.Frame liveComparison(@PathVariable("id") String id) {
    return service.liveComparisonFrame(id);
  }

  @PostMapping("/live-comparisons/{id}/control")
  public LiveSignalComparison.Frame controlLiveComparison(
      @PathVariable("id") String id, @RequestBody LiveService.Control control) {
    return service.controlLiveComparison(id, control);
  }

  @DeleteMapping("/live-comparisons/{id}")
  public boolean endLiveComparison(@PathVariable("id") String id) {
    return service.endLiveComparison(id);
  }

  @GetMapping("/state")
  public LiveService.State state() {
    return service.state();
  }

  @GetMapping("/catalog")
  public java.util.List<ScenarioCatalog.Entry> catalog() {
    return ScenarioCatalog.entries();
  }

  @PostMapping("/catalog")
  public LiveService.State catalog(@RequestBody LiveService.CatalogRequest request) {
    return service.catalog(request);
  }

  @PostMapping("/configure")
  public LiveService.State configure(@RequestBody Simulation.Config config) {
    return service.configure(config);
  }

  @PostMapping("/demand")
  public LiveService.State demand(@RequestBody LiveService.DemandRequest request) {
    return service.demand(request);
  }

  @PostMapping("/infrastructure/edit")
  public LiveService.State editRoad(@RequestBody LiveService.RoadEdit request) {
    return service.editRoad(request);
  }

  @GetMapping("/baseline")
  public ResponseEntity<LiveService.Baseline> baseline() {
    return ResponseEntity.ok(service.baseline());
  }

  @PostMapping("/baseline")
  public LiveService.Baseline captureBaseline() {
    return service.captureBaseline();
  }

  @PostMapping("/baseline/restore")
  public LiveService.State restoreBaseline() {
    return service.restoreBaseline();
  }

  @PostMapping("/baseline/compare")
  public LiveService.Job compareBaseline(@RequestBody LiveService.BaselineRequest request) {
    return service.compareBaseline(request);
  }

  @PostMapping("/compare")
  public LiveService.Job compare(@RequestBody LiveService.PairRequest request) {
    return service.launchPair(request);
  }

  @PostMapping("/reset")
  public LiveService.State reset(@RequestBody LiveService.RunRequest request) {
    return service.reset(request);
  }

  @GetMapping("/scenario")
  public LiveService.Scenario scenario() {
    return service.scenario();
  }

  @PostMapping("/scenario")
  public LiveService.State load(@RequestBody LiveService.Scenario scenario) {
    return service.load(scenario);
  }

  @PostMapping("/infrastructure")
  public LiveService.State infrastructure(@RequestParam("road") String road) {
    return service.addLane(road);
  }

  @PostMapping("/control")
  public LiveService.State control(@RequestBody LiveService.Control control) {
    return service.control(control);
  }

  @PostMapping("/step")
  public LiveService.State step() {
    return service.step();
  }

  @PostMapping("/incidents")
  public LiveService.State incident(@RequestBody Simulation.Incident incident) {
    return service.incident(incident);
  }

  @DeleteMapping("/incidents")
  public LiveService.State clear(@RequestParam("road") String road) {
    return service.clear(road);
  }

  @PostMapping("/osm")
  public LiveService.State osm(@RequestParam("file") MultipartFile file) throws Exception {
    if (file.isEmpty() || file.getSize() > 5_000_000)
      throw new IllegalArgumentException("Upload OSM XML up to 5 MB");
    try (var stream = file.getInputStream()) {
      return service.importNetwork(OsmImporter.read(stream));
    }
  }

  @PostMapping("/experiments")
  public LiveService.Job launch(@RequestBody LiveService.ExperimentRequest request) {
    return service.launch(request);
  }

  @GetMapping("/experiments/{id}")
  public LiveService.Job job(@PathVariable("id") String id) {
    return service.job(id);
  }

  @GetMapping("/experiments")
  public Collection<LiveService.Job> history() {
    return service.history();
  }

  @PostMapping("/ring")
  public RingExperiment.Result ring(@RequestBody RingExperiment.Config config) {
    if (!ringLimit.tryAcquire()) throw new IllegalStateException("Ring experiment already running");
    try {
      return RingExperiment.run(config);
    } finally {
      ringLimit.release();
    }
  }

  @ExceptionHandler({
    IllegalArgumentException.class,
    IllegalStateException.class,
    org.xml.sax.SAXException.class
  })
  public ResponseEntity<Map<String, String>> bad(Exception e) {
    return ResponseEntity.badRequest()
        .body(Map.of("error", Objects.toString(e.getMessage(), "Invalid request")));
  }
}
