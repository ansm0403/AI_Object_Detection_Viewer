package viewer.replay.socket;

import static org.assertj.core.api.Assertions.assertThat;
import static viewer.replay.TestBundle.ms;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.function.Predicate;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.socket.BinaryMessage;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.WebSocketExtension;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.handler.BinaryWebSocketHandler;
import viewer.replay.TestBundle;
import viewer.replay.proto.ClientMessage;
import viewer.replay.proto.Open;
import viewer.replay.proto.Play;
import viewer.replay.proto.Seek;
import viewer.replay.proto.ServerMessage;
import viewer.replay.proto.ServerMessage.PayloadCase;
import viewer.replay.proto.SetSpeed;

/**
 * The whole server, started on a free port, talked to over a real WebSocket: bytes in, bytes out.
 * The recording is the one-second {@link TestBundle}, so no nuScenes download is needed.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ReplaySocketRoundTripTest {

  private static final Path DATA_DIR = createDataDir();

  private static Path createDataDir() {
    try {
      Path dir = Files.createTempDirectory("replay-test");
      TestBundle.write(dir);
      return dir;
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }

  @DynamicPropertySource
  static void properties(DynamicPropertyRegistry registry) {
    registry.add("replay.data-dir", DATA_DIR::toString);
    registry.add("replay.max-connections", () -> "3");
  }

  @LocalServerPort int port;

  @Autowired ReplaySocketHandler handler;

  /** A browser stand-in: collects every message the server sends. */
  private static final class Client extends BinaryWebSocketHandler {
    final BlockingQueue<ServerMessage> inbox = new LinkedBlockingQueue<>();
    final List<ServerMessage> all = new ArrayList<>();
    volatile CloseStatus closed;

    @Override
    protected void handleBinaryMessage(WebSocketSession session, BinaryMessage message)
        throws IOException {
      inbox.add(ServerMessage.parseFrom(message.getPayload()));
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
      closed = status;
    }

    ServerMessage await(Predicate<ServerMessage> match) throws InterruptedException {
      long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(8);
      while (true) {
        ServerMessage m = inbox.poll(deadline - System.nanoTime(), TimeUnit.NANOSECONDS);
        assertThat(m).as("timed out waiting for a message").isNotNull();
        all.add(m);
        if (match.test(m)) {
          return m;
        }
      }
    }
  }

  private WebSocketSession connect(Client client, String origin) throws Exception {
    return connect(client, origin, false);
  }

  private WebSocketSession connect(Client client, String origin, boolean offerCompression) throws Exception {
    WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
    if (origin != null) {
      headers.setOrigin(origin);
    }
    if (offerCompression) {
      // What every browser sends: "Sec-WebSocket-Extensions: permessage-deflate".
      headers.setSecWebSocketExtensions(List.of(new WebSocketExtension("permessage-deflate")));
    }
    return new StandardWebSocketClient()
        .execute(client, headers, URI.create("ws://localhost:" + port + "/replay"))
        .get(5, TimeUnit.SECONDS);
  }

  private static void send(WebSocketSession session, ClientMessage message) throws IOException {
    session.sendMessage(new BinaryMessage(message.toByteArray()));
  }

  private static long offsetMs(long timeUs) {
    return (timeUs - TestBundle.START_US) / 1000;
  }

  @Test
  void openPlaySeekOverARealConnection() throws Exception {
    Client client = new Client();
    WebSocketSession session = connect(client, "http://localhost:3000");

    send(session, ClientMessage.newBuilder().setOpen(Open.newBuilder().setScene(TestBundle.SCENE).setEpoch(1)).build());
    ServerMessage info = client.await(m -> m.getPayloadCase() == PayloadCase.SCENE_INFO);
    assertThat(info.getSceneInfo().getName()).isEqualTo(TestBundle.SCENE);
    assertThat(info.getSceneInfo().getKeyframeTimesUsCount()).isEqualTo(3);
    ServerMessage firstSweep = client.await(m -> m.getPayloadCase() == PayloadCase.LIDAR);
    // The payload survives the trip byte for byte (TestBundle fills sweep 0 with zeros).
    assertThat(firstSweep.getLidar().getPoints().toByteArray()).hasSize(24).containsOnly((byte) 0);

    send(session, ClientMessage.newBuilder().setSetSpeed(SetSpeed.newBuilder().setSpeed(2.0)).build());
    send(session, ClientMessage.newBuilder().setPlay(Play.getDefaultInstance()).build());
    client.await(m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) >= 200);

    send(session, ClientMessage.newBuilder().setSeek(Seek.newBuilder().setTimeUs(ms(620)).setEpoch(2)).build());
    client.await(m -> m.getEpoch() == 2 && m.getPayloadCase() == PayloadCase.END);

    List<ServerMessage> all = client.all;
    int firstNew = 0;
    while (all.get(firstNew).getEpoch() != 2) {
      firstNew++;
    }
    List<ServerMessage> after = all.subList(firstNew, all.size());
    assertThat(after).allMatch(m -> m.getEpoch() == 2);
    List<Long> sweeps =
        after.stream()
            .filter(m -> m.getPayloadCase() == PayloadCase.LIDAR)
            .map(m -> offsetMs(m.getLidar().getTimeUs()))
            .toList();
    assertThat(sweeps).containsExactly(600L, 650L, 700L, 750L, 800L, 850L, 900L, 950L);
    // Sweep 12 (600 ms) is filled with the byte 12.
    ServerMessage sweep600 =
        after.stream().filter(m -> m.getPayloadCase() == PayloadCase.LIDAR).findFirst().orElseThrow();
    assertThat(sweep600.getLidar().getPoints().toByteArray()).containsOnly((byte) 12);

    session.close();
    waitUntil(() -> handler.connectionCount() == 0);
  }

  @Test
  void aClientThatOffersCompressionIsNotGivenIt() throws Exception {
    // A browser always offers to compress WebSocket messages. Accepting would make the server
    // deflate every sweep (about 200 KB, 20 times a second) in small pieces — measured: the sender
    // then spends most of each 50 ms on one sweep and starts dropping as soon as the machine slows.
    Client client = new Client();
    WebSocketSession session = connect(client, "http://localhost:3000", true);

    assertThat(session.getExtensions()).isEmpty();

    send(session, ClientMessage.newBuilder().setOpen(Open.newBuilder().setScene(TestBundle.SCENE).setEpoch(1)).build());
    assertThat(client.await(m -> m.getPayloadCase() == PayloadCase.SCENE_INFO).getSceneInfo().getName())
        .isEqualTo(TestBundle.SCENE);
    session.close();
  }

  @Test
  void aPageFromAnOriginThatIsNotAllowedCannotConnect() {
    Client client = new Client();
    int before = handler.connectionCount();

    // The default allows http://localhost:* and http://127.0.0.1:* only.
    org.assertj.core.api.Assertions.assertThatThrownBy(() -> connect(client, "https://example.com"))
        .isInstanceOf(Exception.class);
    assertThat(handler.connectionCount()).isEqualTo(before);
  }

  @Test
  void bytesThatAreNotOneOfOurMessagesCloseTheConnection() throws Exception {
    Client client = new Client();
    WebSocketSession session = connect(client, null);

    session.sendMessage(new BinaryMessage(ByteBuffer.wrap(new byte[] {(byte) 0xff, (byte) 0xff, (byte) 0xff, 1, 2, 3})));

    waitUntil(() -> client.closed != null);
    assertThat(client.closed.getCode()).isEqualTo(CloseStatus.BAD_DATA.getCode());
    waitUntil(() -> handler.connectionCount() == 0);
  }

  @Test
  void connectionsBeyondTheLimitAreTurnedAway() throws Exception {
    waitUntil(() -> handler.connectionCount() == 0);
    List<WebSocketSession> open = new ArrayList<>();
    for (int i = 0; i < 3; i++) {
      open.add(connect(new Client(), null));
    }
    waitUntil(() -> handler.connectionCount() == 3);

    try {
      // The fourth is refused before the WebSocket is opened (HTTP 503).
      org.assertj.core.api.Assertions.assertThatThrownBy(() -> connect(new Client(), null))
          .isInstanceOf(Exception.class);
      assertThat(handler.connectionCount()).isEqualTo(3);

      // When one leaves, there is room again.
      open.remove(0).close();
      waitUntil(() -> handler.connectionCount() == 2);
      open.add(connect(new Client(), null));
      waitUntil(() -> handler.connectionCount() == 3);
    } finally {
      for (WebSocketSession session : open) {
        session.close();
      }
      waitUntil(() -> handler.connectionCount() == 0);
    }
  }

  @Test
  void sceneListIsServedAsJson() throws Exception {
    HttpResponse<String> response =
        HttpClient.newHttpClient()
            .send(
                HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/scenes"))
                    .header("Origin", "http://localhost:3000")
                    .build(),
                HttpResponse.BodyHandlers.ofString());

    assertThat(response.statusCode()).isEqualTo(200);
    assertThat(response.headers().firstValue("Access-Control-Allow-Origin")).contains("http://localhost:3000");
    assertThat(response.body())
        .contains("\"name\":\"" + TestBundle.SCENE + "\"")
        .contains("\"durationSeconds\":0.95")
        .contains("\"sweeps\":20")
        .contains("\"photos\":10")
        .contains("\"keyframes\":3");
  }

  private static void waitUntil(java.util.function.BooleanSupplier condition) throws InterruptedException {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(5);
    while (!condition.getAsBoolean()) {
      assertThat(System.nanoTime()).as("timed out").isLessThan(deadline);
      Thread.sleep(20);
    }
  }
}
