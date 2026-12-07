package viewer.replay.socket;

import com.google.protobuf.InvalidProtocolBufferException;
import java.io.IOException;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import viewer.replay.proto.ClientMessage;
import viewer.replay.proto.Error;
import viewer.replay.proto.ServerMessage;
import viewer.replay.recording.Recording;
import viewer.replay.recording.RecordingIndex;
import viewer.replay.recording.RecordingLibrary;

/**
 * The WebSocket endpoint: receives the browser's commands and sends the recording.
 *
 * <p>In NestJS terms this is the {@code @WebSocketGateway()}: Spring calls {@link
 * #handleBinaryMessage} for every message a connection sends, the way Nest calls a
 * {@code @SubscribeMessage()} method.
 *
 * <p><b>Step 0 (this version):</b> it only proves the path end to end. {@code Open} is answered
 * with the scene's info and the first message of each channel. Playing at the recorded pace,
 * pausing, seeking and dropping for slow connections are step A.
 */
@Component
public class ReplaySocketHandler extends BinaryWebSocketHandler {

  private static final Logger log = LoggerFactory.getLogger(ReplaySocketHandler.class);

  private final RecordingLibrary library;

  public ReplaySocketHandler(RecordingLibrary library) {
    this.library = library;
  }

  @Override
  public void afterConnectionEstablished(WebSocketSession session) {
    log.info("Connected {}", session.getId());
  }

  @Override
  protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message)
      throws IOException {
    ClientMessage command;
    try {
      command = ClientMessage.parseFrom(message.getPayload());
    } catch (InvalidProtocolBufferException e) {
      send(session, error(0, "The message could not be read."));
      return;
    }

    if (command.getCommandCase() == ClientMessage.CommandCase.OPEN) {
      open(session, command.getOpen().getScene(), command.getOpen().getEpoch());
    } else {
      send(session, error(0, "Not supported yet: " + command.getCommandCase()));
    }
  }

  private void open(WebSocketSession session, String scene, int epoch) throws IOException {
    Optional<Recording> found = library.find(scene);
    if (found.isEmpty()) {
      send(session, error(epoch, "No recording named \"" + scene + "\"."));
      return;
    }
    Recording recording = found.get();
    send(
        session,
        ServerMessage.newBuilder().setEpoch(epoch).setSceneInfo(recording.sceneInfo()).build());

    // Step 0 only: the first message of each channel, so the receiving side can be checked.
    for (String channel : new String[] {"boxes", "lidar", "camera_front"}) {
      for (RecordingIndex.Entry entry : recording.entries()) {
        if (entry.channel().equals(channel)) {
          send(session, recording.message(entry, epoch));
          break;
        }
      }
    }
  }

  private static ServerMessage error(int epoch, String text) {
    return ServerMessage.newBuilder()
        .setEpoch(epoch)
        .setError(Error.newBuilder().setMessage(text))
        .build();
  }

  private static void send(WebSocketSession session, ServerMessage message) throws IOException {
    session.sendMessage(new BinaryMessage(message.toByteArray()));
  }

  @Override
  public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
    log.info("Closed {} ({})", session.getId(), status);
  }
}
