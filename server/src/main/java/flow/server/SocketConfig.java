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
          }
        },
        "/ws");
  }

  @Scheduled(fixedDelay = 500)
  public void publish() throws Exception {
    if (clients.isEmpty()) return;
    var payload = new TextMessage(mapper.writeValueAsString(service.frame()));
    for (var session : clients.values())
      if (sending.putIfAbsent(session.getId(), true) == null) {
        senders.submit(
            () -> {
              try {
                if (session.isOpen()) session.sendMessage(payload);
              } catch (Exception e) {
                clients.remove(session.getId());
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

  @jakarta.annotation.PreDestroy
  void stop() {
    senders.shutdownNow();
  }
}
