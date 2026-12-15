package viewer.replay.playback;

import static org.assertj.core.api.Assertions.assertThat;
import static viewer.replay.TestBundle.ms;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Predicate;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import viewer.replay.TestBundle;
import viewer.replay.proto.ClientMessage;
import viewer.replay.proto.ErrorCode;
import viewer.replay.proto.Open;
import viewer.replay.proto.Pause;
import viewer.replay.proto.Play;
import viewer.replay.proto.Seek;
import viewer.replay.proto.ServerMessage;
import viewer.replay.proto.ServerMessage.PayloadCase;
import viewer.replay.proto.SetSpeed;
import viewer.replay.recording.RecordingLibrary;

/**
 * The session with real threads and real time, but no network: messages land in a list. The test
 * recording is one second long (see {@link TestBundle}).
 */
class ReplaySessionTest {

  @TempDir Path dir;

  private RecordingLibrary library;
  private ReplaySession session;
  /** Added to the real clock: a jump here is the server process having been held up for that long. */
  private final java.util.concurrent.atomic.AtomicLong skewNanos = new java.util.concurrent.atomic.AtomicLong();
  private final List<ServerMessage> received = new ArrayList<>();
  private final AtomicBoolean fatal = new AtomicBoolean();
  /** True while the server has used up what it may send today (see DailyBudget). */
  private final AtomicBoolean dailyLimitReached = new AtomicBoolean();
  /** While this latch is closed the "connection" accepts nothing — a client that stopped reading. */
  private volatile CountDownLatch gate = new CountDownLatch(0);

  @BeforeEach
  void start() {
    TestBundle.write(dir);
    library = new RecordingLibrary(dir.toString());
    session =
        new ReplaySession(
            name -> library.find(name),
            message -> {
              try {
                gate.await();
              } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                return;
              }
              synchronized (received) {
                received.add(message);
                received.notifyAll();
              }
            },
            () -> fatal.set(true),
            () -> System.nanoTime() + skewNanos.get(),
            dailyLimitReached::get);
    session.start();
  }

  @AfterEach
  void stop() {
    gate.countDown();
    session.close();
    library.closeAll();
  }

  // --- helpers -------------------------------------------------------------------------------

  private static ClientMessage open(String scene, int epoch) {
    return ClientMessage.newBuilder().setOpen(Open.newBuilder().setScene(scene).setEpoch(epoch)).build();
  }

  private static ClientMessage play() {
    return ClientMessage.newBuilder().setPlay(Play.getDefaultInstance()).build();
  }

  private static ClientMessage pause() {
    return ClientMessage.newBuilder().setPause(Pause.getDefaultInstance()).build();
  }

  private static ClientMessage seek(long timeUs, int epoch) {
    return ClientMessage.newBuilder().setSeek(Seek.newBuilder().setTimeUs(timeUs).setEpoch(epoch)).build();
  }

  private static ClientMessage speed(double value) {
    return ClientMessage.newBuilder().setSetSpeed(SetSpeed.newBuilder().setSpeed(value)).build();
  }

  /** Waits until some received message matches; fails after six seconds. */
  private ServerMessage await(Predicate<ServerMessage> match) throws InterruptedException {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(6);
    synchronized (received) {
      int seen = 0;
      while (true) {
        for (; seen < received.size(); seen++) {
          if (match.test(received.get(seen))) {
            return received.get(seen);
          }
        }
        long left = deadline - System.nanoTime();
        assertThat(left).as("timed out waiting for a message").isPositive();
        TimeUnit.NANOSECONDS.timedWait(received, left);
      }
    }
  }

  private List<ServerMessage> snapshot() {
    synchronized (received) {
      return new ArrayList<>(received);
    }
  }

  private static List<ServerMessage> of(List<ServerMessage> all, PayloadCase kind) {
    return all.stream().filter(m -> m.getPayloadCase() == kind).toList();
  }

  private static long offsetMs(long timeUs) {
    return (timeUs - TestBundle.START_US) / 1000;
  }

  // --- tests ---------------------------------------------------------------------------------

  @Test
  void openAnswersWithTheSceneAndTheFirstMomentAndStaysPaused() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    ServerMessage clock = await(m -> m.getPayloadCase() == PayloadCase.CLOCK);
    Thread.sleep(150);

    List<ServerMessage> all = snapshot();
    assertThat(all.get(0).getPayloadCase()).isEqualTo(PayloadCase.SCENE_INFO);
    assertThat(all).allMatch(m -> m.getEpoch() == 1);
    // The labels on both sides of the start, the first sweep and the first photo. Nothing else: it
    // is paused.
    assertThat(of(all, PayloadCase.BOXES)).extracting(m -> offsetMs(m.getBoxes().getTimeUs()))
        .containsExactly(0L, 400L);
    assertThat(of(all, PayloadCase.LIDAR)).extracting(m -> offsetMs(m.getLidar().getTimeUs()))
        .containsExactly(0L);
    assertThat(of(all, PayloadCase.CAMERA)).extracting(m -> offsetMs(m.getCamera().getTimeUs()))
        .containsExactly(0L);
    assertThat(clock.getClock().getPlaying()).isFalse();
    assertThat(clock.getClock().getTimeUs()).isEqualTo(TestBundle.START_US);
    assertThat(clock.getClock().getSpeed()).isEqualTo(1.0);
  }

  @Test
  void playSendsEveryMessageOnceInOrderAndEndsPaused() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    // At the recorded speed (one second). Not faster: this test counts every sweep, and a sweep
    // whose successor is already due is skipped on purpose. At 4x two sweeps are 12.5 ms apart,
    // which is less than one tick of a coarse system timer (15.6 ms on Windows when the process is
    // in the background), so the pacer can wake to find two due at once. At 1x they are 50 ms apart.
    long t0 = System.nanoTime();
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.END);
    double seconds = (System.nanoTime() - t0) / 1e9;
    ServerMessage last =
        await(m -> m.getPayloadCase() == PayloadCase.CLOCK && m.getClock().getTimeUs() == TestBundle.END_US);

    List<ServerMessage> all = snapshot();
    List<Long> sweeps = of(all, PayloadCase.LIDAR).stream().map(m -> offsetMs(m.getLidar().getTimeUs())).toList();
    List<Long> photos = of(all, PayloadCase.CAMERA).stream().map(m -> offsetMs(m.getCamera().getTimeUs())).toList();
    List<Long> boxes = of(all, PayloadCase.BOXES).stream().map(m -> offsetMs(m.getBoxes().getTimeUs())).toList();

    assertThat(sweeps).hasSize(TestBundle.SWEEPS).isSorted().doesNotHaveDuplicates();
    assertThat(photos).hasSize(TestBundle.PHOTOS).isSorted().doesNotHaveDuplicates();
    assertThat(boxes).containsExactly(0L, 400L, 800L);
    // 950 ms of recording. Generous bounds: this is not the timing test.
    assertThat(seconds).isBetween(0.9, 2.0);
    assertThat(last.getClock().getPlaying()).isFalse();
    assertThat(last.getClock().getDroppedLidar()).isZero();
    assertThat(fatal).isFalse();
  }

  @Test
  void theLabelsOfAKeyframeArriveBeforeTheSweepOfThatMoment() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play()); // at the recorded speed: it looks for two particular sweeps (see above)
    await(m -> m.getPayloadCase() == PayloadCase.END);

    List<ServerMessage> all = snapshot();
    for (long keyframe : new long[] {400, 800}) {
      int boxesAt = indexOf(all, m -> m.getPayloadCase() == PayloadCase.BOXES && offsetMs(m.getBoxes().getTimeUs()) == keyframe);
      int sweepAt = indexOf(all, m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) == keyframe);
      // Sent one keyframe early, so the gap before it can be filled in.
      assertThat(boxesAt).isLessThan(sweepAt);
    }
  }

  private static int indexOf(List<ServerMessage> all, Predicate<ServerMessage> match) {
    for (int i = 0; i < all.size(); i++) {
      if (match.test(all.get(i))) {
        return i;
      }
    }
    return -1;
  }

  @Test
  void pauseStopsTheDataAndPlayContinuesWithTheNextSweep() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) >= 200);
    session.handle(pause());
    ServerMessage paused = await(m -> m.getPayloadCase() == PayloadCase.CLOCK && !m.getClock().getPlaying() && m.getClock().getTimeUs() > TestBundle.START_US);
    Thread.sleep(100); // let anything already queued arrive
    int sweepsAtPause = of(snapshot(), PayloadCase.LIDAR).size();

    Thread.sleep(400);

    // Paused for 400 ms: no sweep arrived, and the clock (still sent, 4 times a second) did not move.
    assertThat(of(snapshot(), PayloadCase.LIDAR)).hasSize(sweepsAtPause);
    List<ServerMessage> clocks = of(snapshot(), PayloadCase.CLOCK);
    ServerMessage later = clocks.get(clocks.size() - 1);
    assertThat(later).isNotSameAs(paused);
    assertThat(later.getClock().getPlaying()).isFalse();
    assertThat(later.getClock().getTimeUs()).isEqualTo(paused.getClock().getTimeUs());

    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.END);
    List<Long> sweeps = of(snapshot(), PayloadCase.LIDAR).stream().map(m -> offsetMs(m.getLidar().getTimeUs())).toList();
    // Nothing skipped and nothing repeated across the pause.
    assertThat(sweeps).hasSize(TestBundle.SWEEPS).isSorted().doesNotHaveDuplicates();
  }

  @Test
  void seekSendsThatMomentAtOnceUnderTheNewEpochAndNothingOlderAfterIt() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) >= 100);

    session.handle(seek(ms(620), 2));
    await(m -> m.getPayloadCase() == PayloadCase.END);

    List<ServerMessage> all = snapshot();
    int firstNew = indexOf(all, m -> m.getEpoch() == 2);
    List<ServerMessage> after = all.subList(firstNew, all.size());
    // Once the new epoch has started, the old one never appears again.
    assertThat(after).allMatch(m -> m.getEpoch() == 2);
    // The moment itself first: labels on both sides of 620 ms, the newest sweep and photo before it.
    assertThat(after.subList(0, 4))
        .extracting(m -> m.getPayloadCase() + "@" + switch (m.getPayloadCase()) {
          case BOXES -> offsetMs(m.getBoxes().getTimeUs());
          case LIDAR -> offsetMs(m.getLidar().getTimeUs());
          case CAMERA -> offsetMs(m.getCamera().getTimeUs());
          default -> -1;
        })
        .containsExactly("BOXES@400", "BOXES@800", "LIDAR@600", "CAMERA@600");
    // Then playback continues from there: no sweep older than the one shown.
    List<Long> sweepsAfter = of(after, PayloadCase.LIDAR).stream().map(m -> offsetMs(m.getLidar().getTimeUs())).toList();
    assertThat(sweepsAfter).isSorted().doesNotHaveDuplicates().startsWith(600L, 650L).endsWith(950L);
  }

  @Test
  void seekWhilePausedShowsTheMomentAndStaysPaused() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(seek(ms(333), 5));
    ServerMessage clock = await(m -> m.getEpoch() == 5 && m.getPayloadCase() == PayloadCase.CLOCK);
    Thread.sleep(200);

    List<ServerMessage> after = snapshot().stream().filter(m -> m.getEpoch() == 5).toList();
    assertThat(of(after, PayloadCase.LIDAR)).extracting(m -> offsetMs(m.getLidar().getTimeUs())).containsExactly(300L);
    assertThat(of(after, PayloadCase.CAMERA)).extracting(m -> offsetMs(m.getCamera().getTimeUs())).containsExactly(300L);
    assertThat(clock.getClock().getPlaying()).isFalse();
    assertThat(clock.getClock().getTimeUs()).isEqualTo(ms(333));
  }

  @Test
  void aSeekOutsideTheRecordingGoesToItsNearestEnd() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(seek(TestBundle.END_US + 60_000_000, 2));
    ServerMessage atEnd = await(m -> m.getEpoch() == 2 && m.getPayloadCase() == PayloadCase.CLOCK);
    assertThat(atEnd.getClock().getTimeUs()).isEqualTo(TestBundle.END_US);

    session.handle(seek(0, 3));
    ServerMessage atStart = await(m -> m.getEpoch() == 3 && m.getPayloadCase() == PayloadCase.CLOCK);
    assertThat(atStart.getClock().getTimeUs()).isEqualTo(TestBundle.START_US);
  }

  @Test
  void playingFromTheEndSaysEndAgainAndASeekBackMakesItPlayable() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(speed(4.0));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.END);
    int endsBefore = of(snapshot(), PayloadCase.END).size();

    session.handle(play());
    await(m -> of(snapshot(), PayloadCase.END).size() > endsBefore);

    session.handle(seek(ms(800), 2));
    session.handle(play());
    await(m -> m.getEpoch() == 2 && m.getPayloadCase() == PayloadCase.END);
    List<Long> sweeps = snapshot().stream().filter(m -> m.getEpoch() == 2 && m.getPayloadCase() == PayloadCase.LIDAR)
        .map(m -> offsetMs(m.getLidar().getTimeUs())).toList();
    assertThat(sweeps).containsExactly(800L, 850L, 900L, 950L);
  }

  @Test
  void aConnectionThatStopsReadingLosesSweepsButTheQueueStaysSmall() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    await(m -> m.getPayloadCase() == PayloadCase.CLOCK);

    gate = new CountDownLatch(1); // the "socket" now accepts nothing
    session.handle(play());
    Thread.sleep(1_300); // the whole one-second recording plays into a blocked connection

    // 2 sweeps + 2 photos + 1 clock + the labels and End that must arrive — not the whole recording.
    assertThat(session.pending()).isLessThanOrEqualTo(2 + 2 + 1 + 3);
    assertThat(fatal).isFalse();

    gate.countDown(); // it reads again
    ServerMessage clock = await(m -> m.getPayloadCase() == PayloadCase.CLOCK && m.getClock().getDroppedLidar() > 0);
    await(m -> m.getPayloadCase() == PayloadCase.END);

    List<ServerMessage> all = snapshot();
    // It was told how much it missed, the labels still all arrived, and what did arrive is in order.
    assertThat(clock.getClock().getDroppedLidar()).isGreaterThanOrEqualTo(10);
    assertThat(clock.getClock().getDroppedCamera()).isGreaterThanOrEqualTo(4);
    assertThat(of(all, PayloadCase.BOXES)).hasSize(3);
    assertThat(of(all, PayloadCase.LIDAR).size()).isLessThan(TestBundle.SWEEPS);
    assertThat(of(all, PayloadCase.LIDAR).stream().map(m -> m.getLidar().getTimeUs()).toList()).isSorted();
  }

  @Test
  void commandsBeforeOpenAndBadValuesAreAnsweredWithAnError() throws InterruptedException {
    session.handle(play());
    ServerMessage first = await(m -> m.getPayloadCase() == PayloadCase.ERROR);
    assertThat(first.getError().getMessage()).isEqualTo("Open a scene first.");

    session.handle(open("scene-9999", 3));
    ServerMessage unknown = await(m -> m.getPayloadCase() == PayloadCase.ERROR && m.getEpoch() == 3);
    assertThat(unknown.getError().getMessage()).contains("scene-9999");

    session.handle(open(TestBundle.SCENE, 4));
    for (double bad : new double[] {0, -1, 0.1, 99, Double.NaN}) {
      int errorsBefore = of(snapshot(), PayloadCase.ERROR).size();
      session.handle(speed(bad));
      await(m -> of(snapshot(), PayloadCase.ERROR).size() > errorsBefore);
    }
    // The speed did not change and the session still works.
    ServerMessage clock = await(m -> m.getEpoch() == 4 && m.getPayloadCase() == PayloadCase.CLOCK);
    assertThat(clock.getClock().getSpeed()).isEqualTo(1.0);
    assertThat(fatal).isFalse();
  }

  @Test
  void openingAnotherSceneNameThatDoesNotExistKeepsTheCurrentOne() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(open("scene-9999", 2));
    await(m -> m.getPayloadCase() == PayloadCase.ERROR && m.getEpoch() == 2);

    session.handle(play()); // at the recorded speed: it counts sweeps (see the first play test)
    await(m -> m.getPayloadCase() == PayloadCase.END);
    // It played the scene that was open (the first sweep may have been cleared by the second Open
    // before it was written, so 19 or 20).
    assertThat(of(snapshot(), PayloadCase.LIDAR).size()).isGreaterThanOrEqualTo(TestBundle.SWEEPS - 1);
  }

  @Test
  void aBrokenBundleIsAnsweredWithAnErrorAndTheOpenSceneStays() throws Exception {
    TestBundle.write(dir, "scene-old", "ai-detection-viewer/replay-bundle@0");
    session.handle(open(TestBundle.SCENE, 1));

    session.handle(open("scene-old", 2));
    ServerMessage error = await(m -> m.getPayloadCase() == PayloadCase.ERROR && m.getEpoch() == 2);

    // The message names the scene and nothing about the server's files or exceptions.
    assertThat(error.getError().getMessage()).isEqualTo("The recording \"scene-old\" cannot be opened.");
    assertThat(fatal).isFalse();
    session.handle(speed(4.0));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.END);
  }

  @Test
  void aVeryLongNameIsNotEchoedBackInFull() throws InterruptedException {
    session.handle(open("x".repeat(5000), 1));
    ServerMessage error = await(m -> m.getPayloadCase() == PayloadCase.ERROR);

    assertThat(error.getError().getMessage()).hasSizeLessThan(120).endsWith("…\".");
  }

  @Test
  void aDataFileThatEndsEarlyGivesOneErrorAndStopsPlayback() throws Exception {
    // All 20 sweeps (480 bytes) and the first two photos are there; the photo at 200 ms is not.
    Path data = dir.resolve(TestBundle.SCENE).resolve("data.bin");
    byte[] whole = java.nio.file.Files.readAllBytes(data);
    library.closeAll();
    java.nio.file.Files.write(data, java.util.Arrays.copyOf(whole, 480 + 16));
    library = new RecordingLibrary(dir.toString());

    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    ServerMessage error = await(m -> m.getPayloadCase() == PayloadCase.ERROR);
    Thread.sleep(500); // more than enough for the rest of the one-second recording, if it went on

    List<ServerMessage> all = snapshot();
    assertThat(error.getError().getMessage()).isEqualTo("The recording could not be read. Playback stopped.");
    // One error — not one for each of the eight photos that cannot be read.
    assertThat(of(all, PayloadCase.ERROR)).hasSize(1);
    // What could be read before that point did arrive; nothing after it.
    assertThat(of(all, PayloadCase.LIDAR)).extracting(m -> offsetMs(m.getLidar().getTimeUs()))
        .containsExactly(0L, 50L, 100L, 150L, 200L);
    assertThat(of(all, PayloadCase.CAMERA)).extracting(m -> offsetMs(m.getCamera().getTimeUs()))
        .containsExactly(0L, 100L);
    List<ServerMessage> clocks = of(all, PayloadCase.CLOCK);
    assertThat(clocks.get(clocks.size() - 1).getClock().getPlaying()).isFalse();
    assertThat(of(all, PayloadCase.END)).isEmpty();
    assertThat(fatal).isFalse();
  }

  @Test
  void afterTheServerWasHeldUpItSkipsTheStaleSweepsInsteadOfSendingThem() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    ServerMessage before = await(m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) >= 100);
    int seen = snapshot().size();

    // The process "was frozen" for half a second: ten sweeps and five photos are now overdue at once.
    skewNanos.addAndGet(TimeUnit.MILLISECONDS.toNanos(500));
    session.handle(speed(1.0)); // any command wakes the pacer
    await(m -> m.getPayloadCase() == PayloadCase.END);

    List<ServerMessage> all = snapshot();
    List<Long> after = all.subList(seen, all.size()).stream()
        .filter(m -> m.getPayloadCase() == PayloadCase.LIDAR)
        .map(m -> offsetMs(m.getLidar().getTimeUs()))
        .toList();
    long last = offsetMs(before.getLidar().getTimeUs());
    // The next sweep sent is the newest overdue one — not the one right after the freeze began
    // (one sweep may already have been on its way when the clock jumped).
    assertThat(after.stream().filter(t -> t > last + 50 && t < last + 400).toList()).isEmpty();
    assertThat(after).isSorted().endsWith(950L);
    ServerMessage clock = all.stream().filter(m -> m.getPayloadCase() == PayloadCase.CLOCK).reduce((a, b) -> b).orElseThrow();
    // They were counted, and nothing is unaccounted for.
    assertThat(clock.getClock().getDroppedLidar()).isGreaterThanOrEqualTo(7);
    assertThat(clock.getClock().getDroppedCamera()).isGreaterThanOrEqualTo(3);
    assertThat(of(all, PayloadCase.LIDAR).size() + clock.getClock().getDroppedLidar()).isEqualTo(TestBundle.SWEEPS);
    // The labels are never skipped.
    assertThat(of(all, PayloadCase.BOXES)).hasSize(3);
  }

  // --- the day's limit ------------------------------------------------------------------------

  private static boolean isDailyLimit(ServerMessage m) {
    return m.getPayloadCase() == PayloadCase.ERROR && m.getError().getCode() == ErrorCode.ERROR_CODE_DAILY_LIMIT;
  }

  @Test
  void playIsRefusedOnceTheDailyLimitIsReached() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    await(m -> m.getPayloadCase() == PayloadCase.CLOCK);
    dailyLimitReached.set(true);

    session.handle(play());
    ServerMessage refusal = await(ReplaySessionTest::isDailyLimit);
    Thread.sleep(300);

    assertThat(refusal.getError().getMessage()).isNotBlank();
    List<ServerMessage> all = snapshot();
    // Only the sweep the open itself showed (the limit was not reached yet then). Nothing played.
    assertThat(of(all, PayloadCase.LIDAR)).hasSize(1);
    assertThat(of(all, PayloadCase.CLOCK)).allMatch(m -> !m.getClock().getPlaying());
    assertThat(all).filteredOn(ReplaySessionTest::isDailyLimit).hasSize(1);
    assertThat(fatal).isFalse();
  }

  @Test
  void aPlayingSessionIsPausedWhenTheDailyLimitIsReachedAndSaysSoOnce() throws InterruptedException {
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.LIDAR && offsetMs(m.getLidar().getTimeUs()) >= 200);

    dailyLimitReached.set(true);
    await(ReplaySessionTest::isDailyLimit);
    ServerMessage paused = await(m -> m.getPayloadCase() == PayloadCase.CLOCK && !m.getClock().getPlaying() && m.getClock().getTimeUs() > TestBundle.START_US);
    Thread.sleep(100); // let anything already queued arrive
    int sweepsAtStop = of(snapshot(), PayloadCase.LIDAR).size();
    Thread.sleep(400);

    List<ServerMessage> all = snapshot();
    assertThat(of(all, PayloadCase.LIDAR)).hasSize(sweepsAtStop);
    assertThat(sweepsAtStop).isLessThan(TestBundle.SWEEPS);
    // Stopped in the middle, not at the end — and told once, not on every tick of the pacer.
    assertThat(paused.getClock().getTimeUs()).isLessThan(TestBundle.END_US);
    assertThat(of(all, PayloadCase.END)).isEmpty();
    assertThat(all).filteredOn(ReplaySessionTest::isDailyLimit).hasSize(1);
  }

  @Test
  void openAndSeekSendOnlyTheLabelsOnceTheDailyLimitIsReached() throws InterruptedException {
    dailyLimitReached.set(true);

    session.handle(open(TestBundle.SCENE, 1));
    await(m -> m.getEpoch() == 1 && isDailyLimit(m));
    session.handle(seek(ms(620), 2));
    await(m -> m.getEpoch() == 2 && isDailyLimit(m));
    await(m -> m.getEpoch() == 2 && m.getPayloadCase() == PayloadCase.CLOCK);
    Thread.sleep(150);

    List<ServerMessage> all = snapshot();
    // The scene and the labels are small and still arrive: the screen can show what it is and why
    // nothing moves. The sweeps and photos — what the limit is about — do not.
    assertThat(all.get(0).getPayloadCase()).isEqualTo(PayloadCase.SCENE_INFO);
    assertThat(of(all, PayloadCase.BOXES)).extracting(m -> offsetMs(m.getBoxes().getTimeUs()))
        .containsExactly(0L, 400L, 400L, 800L);
    assertThat(of(all, PayloadCase.LIDAR)).isEmpty();
    assertThat(of(all, PayloadCase.CAMERA)).isEmpty();
    // One explanation per jump, so a jump made later the same day is answered too.
    assertThat(all).filteredOn(ReplaySessionTest::isDailyLimit).hasSize(2);
  }

  @Test
  void playWorksAgainWhenTheDayHasTurned() throws InterruptedException {
    dailyLimitReached.set(true);
    session.handle(open(TestBundle.SCENE, 1));
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.CLOCK && !m.getClock().getPlaying());
    assertThat(of(snapshot(), PayloadCase.LIDAR)).isEmpty();

    dailyLimitReached.set(false);
    session.handle(play());
    await(m -> m.getPayloadCase() == PayloadCase.END);

    // The open showed no sweep (the limit), so the first one is the first one after the start.
    List<Long> sweeps = of(snapshot(), PayloadCase.LIDAR).stream().map(m -> offsetMs(m.getLidar().getTimeUs())).toList();
    assertThat(sweeps).isSorted().doesNotHaveDuplicates().endsWith(950L);
    assertThat(sweeps.size()).isGreaterThanOrEqualTo(TestBundle.SWEEPS - 1);
  }

  @Test
  void findIsAskedOncePerOpen() {
    // The session depends only on "name → recording", not on the library class.
    List<String> asked = new ArrayList<>();
    ReplaySession other =
        new ReplaySession(
            name -> {
              asked.add(name);
              return Optional.empty();
            },
            message -> { },
            () -> { },
            System::nanoTime,
            () -> false);
    other.handle(open("a", 1));
    other.handle(open("b", 2));
    assertThat(asked).containsExactly("a", "b");
    other.close();
  }
}
