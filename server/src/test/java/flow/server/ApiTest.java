package flow.server;

import static org.junit.jupiter.api.Assertions.*;

import flow.Simulation;
import java.net.URI;
import java.net.http.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApiTest {
  @LocalServerPort int port;
  @Autowired ObjectMapper mapper;
  @Autowired HistoryStore history;
  private final HttpClient client = HttpClient.newHttpClient();

  private HttpResponse<String> get(String path) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).GET().build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private HttpResponse<String> post(String path, Object body) throws Exception {
    return client.send(
        HttpRequest.newBuilder(URI.create("http://localhost:" + port + path))
            .header("Content-Type", "application/json")
            .POST(
                HttpRequest.BodyPublishers.ofString(
                    body == null ? "" : mapper.writeValueAsString(body)))
            .build(),
        HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void lockedBaselineAndControlledComparison() throws Exception {
    var original = new Simulation.Config(42, 1, 0, Simulation.Strategy.FIXED, .1, true, 4);
    var changed = new Simulation.Config(7, 1, .5, Simulation.Strategy.ADAPTIVE, .1, true, 4);
    assertEquals(
        200,
        post("/api/catalog", new LiveService.CatalogRequest("four-way", original)).statusCode());
    var locked = post("/api/baseline", null);
    assertEquals(200, locked.statusCode());
    String id = mapper.readTree(locked.body()).get("id").asText();
    assertEquals(id, history.loadBaseline().id());
    assertEquals(original, history.loadBaseline().scenario().config());
    assertEquals(200, post("/api/configure", changed).statusCode());
    assertEquals(id, mapper.readTree(get("/api/baseline").body()).get("id").asText());
    var differentDemand =
        new Simulation.Config(7, 2, .5, Simulation.Strategy.ADAPTIVE, .1, true, 4);
    assertEquals(
        400,
        post("/api/baseline/compare", new LiveService.BaselineRequest(40, 1, differentDemand))
            .statusCode());
    var started = post("/api/baseline/compare", new LiveService.BaselineRequest(40, 1, changed));
    assertEquals(200, started.statusCode(), started.body());
    String jobId = mapper.readTree(started.body()).get("id").asText();
    for (int i = 0; i < 50; i++) {
      var job = mapper.readTree(get("/api/experiments/" + jobId).body());
      assertNotEquals("failed", job.get("status").asText(), job.toString());
      if (job.get("status").asText().equals("complete")) {
        assertEquals(42, job.get("trials").get(0).get("seed").asLong());
        assertEquals(42, job.get("trials").get(1).get("seed").asLong());
        var restored = post("/api/baseline/restore", null);
        assertEquals(200, restored.statusCode());
        assertEquals(0, mapper.readTree(restored.body()).get("config").get("autonomy").asDouble());
        return;
      }
      Thread.sleep(100);
    }
    fail("Controlled experiment timed out");
  }

  @Test
  void stateResetStepAndIncident() throws Exception {
    var response = get("/api/state");
    assertEquals(200, response.statusCode());
    assertTrue(response.body().contains("junctions"));
    var config = new Simulation.Config(7, 1, 0, Simulation.Strategy.FIXED, .1, true, 4);
    response = post("/api/reset", new LiveService.RunRequest(config, 3));
    assertEquals(200, response.statusCode());
    response = post("/api/step", null);
    assertEquals(200, response.statusCode());
    assertTrue(response.body().contains("\"tick\":1"));
    response = post("/api/incidents", new Simulation.Incident("0-0>1-0", 1, true));
    assertEquals(200, response.statusCode());
    assertTrue(response.body().contains("\"closed\":true"));
    assertEquals(400, post("/api/reset", new LiveService.RunRequest(config, 50)).statusCode());
    var scenario = get("/api/scenario");
    assertEquals(200, scenario.statusCode());
    assertEquals(200, post("/api/scenario", mapper.readTree(scenario.body())).statusCode());
    var slow = post("/api/control", new LiveService.Control(false, 0.25));
    assertEquals(200, slow.statusCode());
    assertEquals(0.25, mapper.readTree(slow.body()).get("speed").asDouble());
    assertEquals(400, post("/api/control", new LiveService.Control(false, 0.1)).statusCode());
    assertEquals(200, post("/api/control", new LiveService.Control(false, 1)).statusCode());
  }

  @Test
  void socketPublishesAndReconnects() throws Exception {
    for (int attempt = 0; attempt < 2; attempt++) {
      var message = new java.util.concurrent.CompletableFuture<String>();
      var listener =
          new WebSocket.Listener() {
            private final StringBuilder buffer = new StringBuilder();

            @Override
            public void onOpen(WebSocket socket) {
              socket.request(1);
            }

            @Override
            public java.util.concurrent.CompletionStage<?> onText(
                WebSocket socket, CharSequence data, boolean last) {
              buffer.append(data);
              if (last) message.complete(buffer.toString());
              socket.request(1);
              return java.util.concurrent.CompletableFuture.completedFuture(null);
            }
          };
      var socket =
          client
              .newWebSocketBuilder()
              .buildAsync(URI.create("ws://localhost:" + port + "/ws"), listener)
              .get(5, java.util.concurrent.TimeUnit.SECONDS);
      String frame = message.get(5, java.util.concurrent.TimeUnit.SECONDS);
      assertTrue(frame.contains("generation"));
      assertTrue(frame.contains("snapshot"));
      socket
          .sendClose(WebSocket.NORMAL_CLOSURE, "test")
          .get(5, java.util.concurrent.TimeUnit.SECONDS);
    }
  }

  @Test
  void experimentsAndParameterizedEndpoints() throws Exception {
    var config = new Simulation.Config(8, 1, 0, Simulation.Strategy.FIXED, .1, true, 4);
    assertEquals(200, post("/api/reset", new LiveService.RunRequest(config, 3)).statusCode());
    assertEquals(
        200, post("/api/incidents", new Simulation.Incident("0-0>1-0", .8, true)).statusCode());
    var delete =
        client.send(
            HttpRequest.newBuilder(
                    URI.create("http://localhost:" + port + "/api/incidents?road=0-0%3E1-0"))
                .DELETE()
                .build(),
            HttpResponse.BodyHandlers.ofString());
    assertEquals(200, delete.statusCode());
    assertEquals(200, post("/api/infrastructure?road=0-0%3E1-0", null).statusCode());
    var launched = post("/api/experiments", new LiveService.ExperimentRequest(40, 1, 42, 1, .6));
    assertEquals(200, launched.statusCode());
    String id = mapper.readTree(launched.body()).get("id").asText();
    for (int i = 0; i < 50; i++) {
      var response = get("/api/experiments/" + id);
      assertEquals(200, response.statusCode());
      var job = mapper.readTree(response.body());
      if (job.get("status").asText().equals("complete")) {
        assertEquals(5, job.get("trials").size());
        return;
      }
      assertFalse(job.get("status").asText().equals("failed"), response.body());
      Thread.sleep(100);
    }
    fail("Experiment did not complete");
  }

  @Test
  void catalogLiveDemandAndPairComparison() throws Exception {
    var cfg = new Simulation.Config(42, 1.5, 0, Simulation.Strategy.FIXED, .1, true, 4);
    var catalog = get("/api/catalog");
    assertEquals(200, catalog.statusCode());
    assertTrue(catalog.body().contains("Four-way stop"));
    assertEquals(
        200, post("/api/catalog", new LiveService.CatalogRequest("four-stop", cfg)).statusCode());
    var demand = post("/api/demand", new LiveService.DemandRequest(3));
    assertEquals(200, demand.statusCode());
    assertEquals(3, mapper.readTree(demand.body()).get("config").get("demand").asDouble());
    var same = post("/api/configure", cfg);
    assertEquals(200, same.statusCode());
    assertTrue(same.body().contains("Four-way stop"));
    var edited = post("/api/infrastructure/edit", new LiveService.RoadEdit("North>Center", 2, 15));
    assertEquals(200, edited.statusCode());
    assertEquals(
        2,
        mapper
            .readTree(edited.body())
            .get("network")
            .get("roads")
            .get("North>Center")
            .get("lanes")
            .asInt());
    var response =
        post(
            "/api/compare",
            new LiveService.PairRequest(
                new LiveService.Variant("four-way", cfg),
                new LiveService.Variant("roundabout", cfg),
                80,
                1,
                42));
    assertEquals(200, response.statusCode());
    var id = mapper.readTree(response.body()).get("id").asText();
    for (int i = 0; i < 50; i++) {
      var job = mapper.readTree(get("/api/experiments/" + id).body());
      String status = job.get("status").asText();
      if (status.equals("complete")) {
        assertEquals(2, job.get("trials").size());
        assertEquals("A", job.get("trials").get(0).get("variant").asText());
        return;
      }
      assertFalse(status.equals("failed"));
      Thread.sleep(100);
    }
    fail("Pair comparison did not complete");
  }
}
