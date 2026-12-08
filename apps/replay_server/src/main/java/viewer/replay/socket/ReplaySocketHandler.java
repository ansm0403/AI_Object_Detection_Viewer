package viewer.replay.socket;

import com.google.protobuf.InvalidProtocolBufferException;
import java.io.IOException;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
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
 */
@Component
public class ReplaySocketHandler extends BinaryWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(ReplaySocketHandler.class);

  private final RecordingLibrary library;
  private final Map<String, ReplaySession> sessions = new ConcurrentHashMap<>();

  public ReplaySocketHandler(RecordingLibrary library) {
    this.library = library;
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession socket) {
    ReplaySession session =
        new ReplaySession(
            library::find,
            // Only the session's sender thread writes, one message at a time.
            message -> socket.sendMessage(new BinaryMessage(message.toByteArray())),
            () -> close(socket, CloseStatus.SESSION_NOT_RELIABLE),
            System::nanoTime);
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
