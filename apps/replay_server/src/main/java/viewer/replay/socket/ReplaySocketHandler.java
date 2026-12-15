package viewer.replay.socket;

import com.google.protobuf.InvalidProtocolBufferException;
import java.io.IOException;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import viewer.replay.playback.DailyBudget;
import viewer.replay.playback.ReplaySession;
import viewer.replay.proto.ClientMessage;
import viewer.replay.recording.RecordingLibrary;

/**
 * The WebSocket endpoint. It only translates: bytes from a connection become a command for that
 * connection's {@link ReplaySession}, and the session's messages become bytes on the socket. All the
 * playback logic is in the session.
 *
 * <p>In NestJS terms this is the {@code @WebSocketGateway()}: Spring calls {@link
 * #afterConnectionEstablished} / {@link #handleBinaryMessage} / {@link #afterConnectionClosed} the
 * way Nest calls {@code handleConnection} / a {@code @SubscribeMessage()} method / {@code
 * handleDisconnect}. There is one handler object for all connections, so per-connection state is
 * kept in a map keyed by the connection's id.
 *
 * <p>It also counts what leaves: every message written to any connection is added to the one
 * {@link DailyBudget} ({@code replay.daily-limit}), which the sessions ask before sending sensor data.
 */
@Component
public class ReplaySocketHandler extends BinaryWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(ReplaySocketHandler.class);

  private final RecordingLibrary library;
  private final DailyBudget budget;
  private final Map<String, ReplaySession> sessions = new ConcurrentHashMap<>();

  public ReplaySocketHandler(
      RecordingLibrary library, @Value("${replay.daily-limit}") DataSize dailyLimit) {
    this.library = library;
    // The calendar day of this process's time zone (TZ in a container).
    this.budget = new DailyBudget(dailyLimit.toBytes(), LocalDate::now);
    if (budget.limitBytes() > 0) {
      log.info("At most {} MB a day leave this server", budget.limitBytes() / 1_000_000);
    }
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession socket) {
    ReplaySession session =
        new ReplaySession(
            library::find,
            // Only the session's sender thread writes, one message at a time.
            message -> {
              byte[] bytes = message.toByteArray();
              socket.sendMessage(new BinaryMessage(bytes));
              budget.add(bytes.length);
            },
            () -> close(socket, CloseStatus.SESSION_NOT_RELIABLE),
            System::nanoTime,
            budget::exhausted);
    sessions.put(socket.getId(), session);
    session.start();
    log.info("Connected {}", socket.getId());
  }

  @Override
  protected void handleBinaryMessage(WebSocketSession socket, BinaryMessage message) {
    ReplaySession session = sessions.get(socket.getId());
    if (session == null) {
      return;
    }
    try {
      session.handle(ClientMessage.parseFrom(message.getPayload()));
    } catch (InvalidProtocolBufferException e) {
      // Not one of our messages: this is not our browser code talking. Close instead of guessing.
      log.warn("Unreadable message from {}; closing", socket.getId());
      close(socket, CloseStatus.BAD_DATA);
    }
  }

  @Override
  public void afterConnectionClosed(WebSocketSession socket, CloseStatus status) {
    ReplaySession session = sessions.remove(socket.getId());
    if (session != null) {
      session.close();
    }
    log.info("Closed {} ({})", socket.getId(), status);
  }

  /** Connections open right now. */
  public int connectionCount() {
    return sessions.size();
  }

  private static void close(WebSocketSession socket, CloseStatus status) {
    try {
      socket.close(status);
    } catch (IOException | RuntimeException ignored) {
      // Already closed or closing.
    }
  }
}
