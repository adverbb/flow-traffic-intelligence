package flow.server;

import java.util.concurrent.*;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.handler.ConcurrentWebSocketSessionDecorator;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;

@Configuration
@EnableWebSocket
public class SocketConfig implements WebSocketConfigurer {
  private final LiveService service;
  private final ObjectMapper mapper;
  private final ConcurrentHashMap<String, WebSocketSession> clients = new ConcurrentHashMap<>();
  private final ExecutorService senders = Executors.newFixedThreadPool(4);
  private final ConcurrentHashMap<String, Boolean> sending = new ConcurrentHashMap<>();

  private record Delivery(LiveService.Frame frame, long time) {}

  private final ConcurrentHashMap<String, Delivery> delivered = new ConcurrentHashMap<>();
  private LiveService.Frame serializedFrame;
  private TextMessage serialized;

  SocketConfig(LiveService service, ObjectMapper mapper) {
    this.service = service;
    this.mapper = mapper;
  }

  @Override
  public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
    registry.addHandler(
        new TextWebSocketHandler() {
          @Override
          public void afterConnectionEstablished(WebSocketSession raw) throws Exception {
            synchronized (clients) {
              if (clients.size() >= 24) {
                raw.close(CloseStatus.POLICY_VIOLATION);
                return;
              }
              var session = new ConcurrentWebSocketSessionDecorator(raw, 1000, 2_000_000);
              clients.put(raw.getId(), session);
            }
          }

          @Override
          public void afterConnectionClosed(WebSocketSession s, CloseStatus status) {
            clients.remove(s.getId());
            sending.remove(s.getId());
            delivered.remove(s.getId());
          }
        },
        "/ws");
  }

  @Scheduled(fixedDelay = 100)
  public void publish() throws Exception {
    if (clients.isEmpty()) return;
    var frame = service.frame();
    if (serializedFrame != frame) {
      serializedFrame = frame;
      serialized = new TextMessage(mapper.writeValueAsString(frame));
    }
    var payload = serialized;
    for (var session : clients.values()) {
      var previous = delivered.get(session.getId());
      if (previous != null
          && previous.frame() == frame
          && System.currentTimeMillis() - previous.time() < 2000) continue;
      if (sending.putIfAbsent(session.getId(), true) == null) {
        senders.submit(
            () -> {
              try {
                if (session.isOpen()) {
                  session.sendMessage(payload);
                  if (clients.containsKey(session.getId()))
                    delivered.put(session.getId(), new Delivery(frame, System.currentTimeMillis()));
                }
              } catch (Exception e) {
                clients.remove(session.getId());
                delivered.remove(session.getId());
                try {
                  session.close();
                } catch (Exception ignored) {
                }
              } finally {
                sending.remove(session.getId());
              }
            });
      }
    }
  }

  @jakarta.annotation.PreDestroy
  void stop() {
    senders.shutdownNow();
  }
}
