package flow.server;

import java.nio.file.*;
import java.sql.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

@Component
public class HistoryStore {
  private final ObjectMapper mapper;
  private final String url, user, password;

  HistoryStore(
      ObjectMapper mapper,
      @Value("${FLOW_DB_URL:}") String url,
      @Value("${FLOW_DB_USER:flow}") String user,
      @Value("${FLOW_DB_PASSWORD:}") String password) {
    this.mapper = mapper;
    this.url = url;
    this.user = user;
    this.password = password;
  }

  public void saveBaseline(LiveService.Baseline baseline) {
    var directory = Path.of("data");
    try {
      Files.createDirectories(directory);
      var temp = directory.resolve("locked-baseline.tmp");
      Files.writeString(temp, mapper.writeValueAsString(baseline));
      Files.move(
          temp,
          directory.resolve("locked-baseline.json"),
          StandardCopyOption.ATOMIC_MOVE,
          StandardCopyOption.REPLACE_EXISTING);
    } catch (Exception e) {
      throw new IllegalStateException("Could not save the locked baseline", e);
    }
  }

  public LiveService.Baseline loadBaseline() {
    var file = Path.of("data", "locked-baseline.json");
    if (!Files.exists(file)) return null;
    try {
      return mapper.readValue(file.toFile(), LiveService.Baseline.class);
    } catch (Exception e) {
      org.slf4j.LoggerFactory.getLogger(HistoryStore.class)
          .warn("Could not read the locked baseline; preserving the file", e);
      return null;
    }
  }

  public void save(LiveService.Job job, Object request, flow.Network network) throws Exception {
    String json = mapper.writeValueAsString(job),
        config = mapper.writeValueAsString(request),
        graph = mapper.writeValueAsString(network);
    if (url.isBlank()) {
      var directory = Path.of("data", "experiments");
      Files.createDirectories(directory);
      var temp = directory.resolve(job.id() + ".tmp");
      Files.writeString(
          temp, "{\"request\":" + config + ",\"job\":" + json + ",\"network\":" + graph + "}");
      Files.move(temp, directory.resolve(job.id() + ".json"), StandardCopyOption.ATOMIC_MOVE);
    } else {
      try (var connection = DriverManager.getConnection(url, user, password);
          var statement =
              connection.prepareStatement(
                  "INSERT INTO experiments(id, configuration, result, network, bounds) VALUES"
                      + " (?::uuid, ?::jsonb, ?::jsonb, ?::jsonb, CASE WHEN ? THEN"
                      + " ST_MakeEnvelope(?, ?, ?, ?, 4326) ELSE NULL END)")) {
        statement.setString(1, job.id());
        statement.setString(2, config);
        statement.setString(3, json);
        statement.setString(4, graph);
        boolean geographic = network.originLat != null;
        statement.setBoolean(5, geographic);
        double lat = geographic ? network.originLat : 0, lon = geographic ? network.originLon : 0;
        double scale = 111320 * Math.cos(Math.toRadians(lat));
        statement.setDouble(
            6,
            lon
                + network.junctions.values().stream()
                        .mapToDouble(flow.Network.Junction::x)
                        .min()
                        .orElse(0)
                    / scale);
        statement.setDouble(
            7,
            lat
                - network.junctions.values().stream()
                        .mapToDouble(flow.Network.Junction::y)
                        .max()
                        .orElse(0)
                    / 110540);
        statement.setDouble(
            8,
            lon
                + network.junctions.values().stream()
                        .mapToDouble(flow.Network.Junction::x)
                        .max()
                        .orElse(0)
                    / scale);
        statement.setDouble(
            9,
            lat
                - network.junctions.values().stream()
                        .mapToDouble(flow.Network.Junction::y)
                        .min()
                        .orElse(0)
                    / 110540);
        statement.executeUpdate();
      }
    }
  }

  public java.util.List<LiveService.Job> load() {
    var results = new java.util.ArrayList<LiveService.Job>();
    try {
      if (url.isBlank()) {
        var directory = Path.of("data", "experiments");
        if (!Files.exists(directory)) return results;
        try (var paths = Files.list(directory)) {
          for (var path :
              paths
                  .filter(p -> p.toString().endsWith(".json"))
                  .sorted(
                      java.util.Comparator.comparingLong((Path p) -> p.toFile().lastModified())
                          .reversed())
                  .limit(20)
                  .toList()) {
            try {
              results.add(
                  mapper.treeToValue(
                      mapper.readTree(path.toFile()).get("job"), LiveService.Job.class));
            } catch (Exception e) {
              org.slf4j.LoggerFactory.getLogger(HistoryStore.class)
                  .warn("Skipping unreadable experiment record {}", path.getFileName());
            }
          }
        }
      } else {
        DriverManager.setLoginTimeout(5);
        try (var connection = DriverManager.getConnection(url, user, password);
            var query =
                connection.prepareStatement(
                    "SELECT result::text FROM experiments ORDER BY created_at DESC LIMIT 20");
            var rows = query.executeQuery()) {
          while (rows.next()) {
            try {
              results.add(mapper.readValue(rows.getString(1), LiveService.Job.class));
            } catch (Exception e) {
              org.slf4j.LoggerFactory.getLogger(HistoryStore.class)
                  .warn("Skipping unreadable persisted experiment");
            }
          }
        }
      }
    } catch (Exception e) {
      org.slf4j.LoggerFactory.getLogger(HistoryStore.class)
          .warn("Experiment history unavailable", e);
    }
    return results;
  }
}
