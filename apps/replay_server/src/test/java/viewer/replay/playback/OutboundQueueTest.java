package viewer.replay.playback;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import viewer.replay.playback.OutboundQueue.Kind;
import viewer.replay.proto.CameraImage;
import viewer.replay.proto.Clock;
import viewer.replay.proto.End;
import viewer.replay.proto.LidarSweep;
import viewer.replay.proto.ServerMessage;

class OutboundQueueTest {

  private static ServerMessage lidar(long time) {
    return ServerMessage.newBuilder().setLidar(LidarSweep.newBuilder().setTimeUs(time)).build();
  }

  private static ServerMessage camera(long time) {
    return ServerMessage.newBuilder().setCamera(CameraImage.newBuilder().setTimeUs(time)).build();
  }

  private static ServerMessage clock(long time) {
    return ServerMessage.newBuilder().setClock(Clock.newBuilder().setTimeUs(time)).build();
  }

  private static ServerMessage end() {
    return ServerMessage.newBuilder().setEnd(End.getDefaultInstance()).build();
  }

  /** Everything that waits, in the order it would be sent. */
  private static List<String> drain(OutboundQueue queue) throws InterruptedException {
    List<String> out = new ArrayList<>();
    OutboundQueue.Item item;
    while ((item = queue.poll(0, TimeUnit.MILLISECONDS)) != null) {
      ServerMessage m = item.message();
      out.add(
          switch (m.getPayloadCase()) {
            case LIDAR -> "lidar@" + m.getLidar().getTimeUs();
            case CAMERA -> "camera@" + m.getCamera().getTimeUs();
            case CLOCK -> "clock@" + m.getClock().getTimeUs();
            default -> m.getPayloadCase().name().toLowerCase();
          });
    }
    return out;
  }

  @Test
  void messagesLeaveInTheOrderTheyCame() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    queue.offer(Kind.RELIABLE, end());
    queue.offer(Kind.LIDAR, lidar(1));
    queue.offer(Kind.CAMERA, camera(1));

    assertThat(drain(queue)).containsExactly("end", "lidar@1", "camera@1");
    assertThat(queue.droppedLidar()).isZero();
  }

  @Test
  void whenSweepsPileUpTheOldestIsDroppedAndCounted() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    for (int t = 1; t <= 5; t++) {
      queue.offer(Kind.LIDAR, lidar(t));
    }

    // Only the two newest wait; three were thrown away.
    assertThat(drain(queue)).containsExactly("lidar@4", "lidar@5");
    assertThat(queue.droppedLidar()).isEqualTo(3);
    assertThat(queue.droppedCamera()).isZero();
  }

  @Test
  void sweepsAndPhotosAreLimitedSeparately() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    queue.offer(Kind.LIDAR, lidar(1));
    queue.offer(Kind.CAMERA, camera(1));
    queue.offer(Kind.LIDAR, lidar(2));
    queue.offer(Kind.CAMERA, camera(2));
    queue.offer(Kind.CAMERA, camera(3));

    // A third photo pushes out the oldest photo, never a sweep.
    assertThat(drain(queue)).containsExactly("lidar@1", "lidar@2", "camera@2", "camera@3");
    assertThat(queue.droppedLidar()).isZero();
    assertThat(queue.droppedCamera()).isEqualTo(1);
  }

  @Test
  void onlyTheNewestClockIsKeptAndThatIsNotCountedAsADrop() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    queue.offer(Kind.CLOCK, clock(1));
    queue.offer(Kind.LIDAR, lidar(1));
    queue.offer(Kind.CLOCK, clock(2));

    assertThat(drain(queue)).containsExactly("lidar@1", "clock@2");
    assertThat(queue.droppedLidar()).isZero();
  }

  @Test
  void mustArriveMessagesAreNeverDroppedByFreshOnes() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(1, 10);
    queue.offer(Kind.RELIABLE, end());
    for (int t = 1; t <= 50; t++) {
      queue.offer(Kind.LIDAR, lidar(t));
      queue.offer(Kind.CAMERA, camera(t));
    }

    assertThat(drain(queue)).containsExactly("end", "lidar@50", "camera@50");
  }

  @Test
  void theQueueStaysSmallNoMatterHowLongTheConnectionStalls() {
    OutboundQueue queue = new OutboundQueue(2, 10);
    for (int t = 1; t <= 10_000; t++) {
      queue.offer(Kind.LIDAR, lidar(t));
      queue.offer(Kind.CAMERA, camera(t));
      queue.offer(Kind.CLOCK, clock(t));
    }

    // 2 sweeps + 2 photos + 1 clock.
    assertThat(queue.size()).isEqualTo(5);
    assertThat(queue.droppedLidar()).isEqualTo(9_998);
    assertThat(queue.overflowed()).isFalse();
  }

  @Test
  void tooManyMustArriveMessagesMeanTheConnectionIsDead() {
    OutboundQueue queue = new OutboundQueue(2, 3);
    for (int i = 0; i < 3; i++) {
      queue.offer(Kind.RELIABLE, end());
    }
    assertThat(queue.overflowed()).isFalse();

    queue.offer(Kind.RELIABLE, end());

    assertThat(queue.overflowed()).isTrue();
    assertThat(queue.size()).isEqualTo(3);
  }

  @Test
  void clearForgetsWhatWaitsWithoutCountingItAsDropped() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    queue.offer(Kind.LIDAR, lidar(1));
    queue.offer(Kind.RELIABLE, end());

    queue.clear();

    assertThat(drain(queue)).isEmpty();
    assertThat(queue.droppedLidar()).isZero();
  }

  @Test
  void somethingSkippedBeforeItWasQueuedIsCountedAsDroppedToo() {
    OutboundQueue queue = new OutboundQueue(2, 10);
    queue.countDropped(Kind.LIDAR);
    queue.countDropped(Kind.LIDAR);
    queue.countDropped(Kind.CAMERA);
    queue.countDropped(Kind.RELIABLE); // must-arrive messages are never "dropped"
    queue.countDropped(Kind.CLOCK);

    assertThat(queue.droppedLidar()).isEqualTo(2);
    assertThat(queue.droppedCamera()).isEqualTo(1);
    assertThat(queue.size()).isZero();
  }

  @Test
  void pollWaitsForAMessageFromAnotherThread() throws InterruptedException {
    OutboundQueue queue = new OutboundQueue(2, 10);
    Thread.ofVirtual()
        .start(
            () -> {
              try {
                Thread.sleep(50);
              } catch (InterruptedException ignored) {
                return;
              }
              queue.offer(Kind.LIDAR, lidar(7));
            });

    OutboundQueue.Item item = queue.poll(2, TimeUnit.SECONDS);

    assertThat(item).isNotNull();
    assertThat(item.message().getLidar().getTimeUs()).isEqualTo(7);
    assertThat(queue.poll(10, TimeUnit.MILLISECONDS)).isNull();
  }
}
