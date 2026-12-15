package viewer.replay.playback;

import java.io.IOException;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import java.util.function.BooleanSupplier;
import java.util.function.Function;
import java.util.function.LongSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import viewer.replay.proto.ClientMessage;
import viewer.replay.proto.Clock;
import viewer.replay.proto.End;
import viewer.replay.proto.Error;
import viewer.replay.proto.ErrorCode;
import viewer.replay.proto.ServerMessage;
import viewer.replay.recording.Recording;
import viewer.replay.recording.RecordingIndex;
import viewer.replay.recording.Timeline;

/**
 * The playback of one connection: which scene, where in it, how fast, and the two threads that keep
 * it going.
 *
 * <pre>
 *   commands (open / play / pause / seek / speed)        the connection's thread
 *            │ change the state, wake the pacer
 *            ▼
 *   pacer:  "is the next message due yet?" ── no ──▶ sleep exactly until it is (or until a command)
 *            │ yes: read it from the recording, put it in the queue
 *            ▼
 *   OutboundQueue   (drops the oldest sweep / photo when the connection cannot keep up)
 *            │
 *            ▼
 *   sender: takes one message at a time and writes it to the socket (this may block; the pacer
 *           never does, so a slow connection cannot make playback itself run late)
 * </pre>
 *
 * <p>Both threads are virtual threads (cheap threads managed by the JVM, since Java 21): each
 * connection gets its own two, and "sleep until the next message" is written as plain sequential
 * code instead of timer callbacks.
 *
 * <p><b>Epoch.</b> Every Open and Seek carries a number from the browser. From that moment every
 * message is stamped with it. Changing the state, clearing the queue and queueing the new moment's
 * first messages all happen under one lock, so once a message with the new number has been queued, no
 * message with an older number is queued after it.
 *
 * <p><b>The day's limit.</b> When the server has sent as much as it may in one day (see {@link
 * DailyBudget}), a session sends no more sweeps and photos: Play is refused, a playing session is
 * paused, and a jump delivers only the labels. Each time the browser is told why, with {@link
 * ErrorCode#ERROR_CODE_DAILY_LIMIT}. Checked where recording data is about to be queued, so no
 * command order gets around it.
 *
 * <p>Nothing is stored: the state lives in memory and ends with the connection.
 *
 * <p>This class knows nothing about WebSocket — it writes to a {@link Sink} — so it is tested without
 * a network.
 */
public final class ReplaySession implements AutoCloseable {

  /** Where finished messages go. May block; may throw when the connection is gone. */
  public interface Sink {
    void send(ServerMessage message) throws IOException;
  }

  public static final double MIN_SPEED = 0.25;
  public static final double MAX_SPEED = 4.0;

  /** The clock message goes out this often, playing or paused. */
  static final long CLOCK_INTERVAL_NANOS = TimeUnit.MILLISECONDS.toNanos(250);

  /** At most this many sweeps (and this many photos) wait for a slow connection. */
  static final int FRESH_LIMIT = 2;

  /** If this many must-arrive messages wait, the connection is not reading at all: close it. */
  static final int RELIABLE_LIMIT = 256;

  private static final int MAX_SHOWN_NAME = 80;

  private static final Logger log = LoggerFactory.getLogger(ReplaySession.class);

  private final Function<String, Optional<Recording>> recordings;
  private final Sink sink;
  private final Runnable onFatal;
  private final LongSupplier nanoTime;
  private final BooleanSupplier dailyLimitReached;
  private final OutboundQueue queue = new OutboundQueue(FRESH_LIMIT, RELIABLE_LIMIT);

  private final ReentrantLock lock = new ReentrantLock();
  private final Condition changed = lock.newCondition();

  // Guarded by `lock`.
  private Recording recording;
  private Timeline timeline;
  private PlaybackClock clock;
  private int nextIndex;
  private int epoch;
  private boolean ended;

  private volatile boolean closed;
  private Thread pacer;
  private Thread sender;

  /**
   * @param recordings looks a scene up by name
   * @param sink where messages are written
   * @param onFatal called once when the connection must be closed (write failed, or it stopped
   *     reading)
   * @param nanoTime the real-time source ({@code System::nanoTime})
   * @param dailyLimitReached true while the server may send no more sweeps and photos today
   *     ({@code DailyBudget::exhausted}; {@code () -> false} for no limit)
   */
  public ReplaySession(
      Function<String, Optional<Recording>> recordings,
      Sink sink,
      Runnable onFatal,
      LongSupplier nanoTime,
      BooleanSupplier dailyLimitReached) {
    this.recordings = recordings;
    this.sink = sink;
    this.onFatal = onFatal;
    this.nanoTime = nanoTime;
    this.dailyLimitReached = dailyLimitReached;
  }

  public void start() {
    pacer = Thread.ofVirtual().name("replay-pacer").start(this::pace);
    sender = Thread.ofVirtual().name("replay-sender").start(this::drain);
  }

  // -------------------------------------------------------------------------------------------
  // Commands
  // -------------------------------------------------------------------------------------------

  public void handle(ClientMessage command) {
    lock.lock();
    try {
      switch (command.getCommandCase()) {
        case OPEN -> open(command.getOpen().getScene(), command.getOpen().getEpoch());
        case PLAY -> play();
        case PAUSE -> pause();
        case SEEK -> seek(command.getSeek().getTimeUs(), command.getSeek().getEpoch());
        case SET_SPEED -> setSpeed(command.getSetSpeed().getSpeed());
        case COMMAND_NOT_SET -> error("The message has no command.");
      }
      changed.signalAll();
    } finally {
      lock.unlock();
    }
  }

  private void open(String scene, int newEpoch) {
    epoch = newEpoch;
    queue.clear();
    Optional<Recording> found;
    try {
      found = recordings.apply(scene);
    } catch (RuntimeException e) {
      // The folder is there but its bundle is broken. The current scene (if any) stays open.
      log.warn("Cannot open {}: {}", shown(scene), e.getCause() == null ? e.toString() : e.getCause().toString());
      error("The recording \"" + shown(scene) + "\" cannot be opened.");
      return;
    }
    if (found.isEmpty()) {
      error("No recording named \"" + shown(scene) + "\".");
      return;
    }
    long now = nanoTime.getAsLong();
    recording = found.get();
    timeline = recording.timeline();
    clock = new PlaybackClock(timeline.startUs(), now);
    ended = false;
    reliable(ServerMessage.newBuilder().setSceneInfo(recording.sceneInfo()));
    jumpTo(timeline.startUs(), now);
    log.info("Opened {} (epoch {})", scene, newEpoch);
  }

  /** A name as it may be shown back: names come from outside, so they are cut to a sane length. */
  private static String shown(String name) {
    return name.length() <= MAX_SHOWN_NAME ? name : name.substring(0, MAX_SHOWN_NAME) + "…";
  }

  private void play() {
    if (recording == null) {
      error("Open a scene first.");
      return;
    }
    long now = nanoTime.getAsLong();
    if (ended) {
      // Already at the end: say so again instead of silently doing nothing.
      reliable(ServerMessage.newBuilder().setEnd(End.getDefaultInstance()));
    } else if (dailyLimitReached.getAsBoolean()) {
      dailyLimit();
    } else {
      clock.play(now);
    }
    offerClock(now);
  }

  private void pause() {
    if (recording == null) {
      error("Open a scene first.");
      return;
    }
    long now = nanoTime.getAsLong();
    clock.pause(now);
    offerClock(now);
  }

  private void seek(long timeUs, int newEpoch) {
    if (recording == null) {
      error("Open a scene first.");
      return;
    }
    long now = nanoTime.getAsLong();
    epoch = newEpoch;
    // What still waits belongs to the moment being left.
    queue.clear();
    ended = false;
    jumpTo(timeline.clamp(timeUs), now);
  }

  private void setSpeed(double speed) {
    if (recording == null) {
      error("Open a scene first.");
      return;
    }
    if (!(speed >= MIN_SPEED && speed <= MAX_SPEED)) {
      error("Speed must be between " + MIN_SPEED + " and " + MAX_SPEED + ".");
      return;
    }
    long now = nanoTime.getAsLong();
    clock.setSpeed(speed, now);
    offerClock(now);
  }

  /** Moves the clock and queues what the screen needs to show that moment at once. */
  private void jumpTo(long timeUs, long now) {
    clock.seek(timeUs, now);
    Timeline.SeekPlan plan = timeline.planAt(timeUs);
    nextIndex = plan.nextIndex();
    // Asked once per jump: the labels (small) always go, the sweep and the photo only within the
    // day's limit.
    boolean limited = dailyLimitReached.getAsBoolean();
    boolean leftOut = false;
    for (RecordingIndex.Entry entry : plan.preroll()) {
      if (limited && kindOf(entry) != OutboundQueue.Kind.RELIABLE) {
        leftOut = true;
        continue;
      }
      if (!offerEntry(entry)) {
        stopBecauseUnreadable(now);
        return;
      }
    }
    if (leftOut) {
      dailyLimit();
    }
    offerClock(now);
  }

  // -------------------------------------------------------------------------------------------
  // The pacer: sends each message when its time comes
  // -------------------------------------------------------------------------------------------

  private void pace() {
    lock.lock();
    try {
      long nextClock = nanoTime.getAsLong() + CLOCK_INTERVAL_NANOS;
      while (!closed) {
        long now = nanoTime.getAsLong();
        long wait = nextClock - now;
        if (wait <= 0) {
          offerClock(now);
          nextClock = now + CLOCK_INTERVAL_NANOS;
          continue;
        }
        if (recording != null && clock.playing()) {
          if (dailyLimitReached.getAsBoolean()) {
            // The day's amount ran out while this was playing: stop here, and say why once.
            clock.pause(now);
            dailyLimit();
            offerClock(now);
            continue;
          }
          if (nextIndex < timeline.size()) {
            RecordingIndex.Entry entry = timeline.get(nextIndex);
            long due = clock.nanosUntil(entry.logTime(), now);
            if (due <= 0) {
              nextIndex++;
              if (isStale(nextIndex - 1, now)) {
                // Its successor on the same channel is due too (the server was held up: a long
                // pause of the process, a sleeping laptop). Do not even read it.
                queue.countDropped(kindOf(entry));
              } else if (!offerEntry(entry)) {
                stopBecauseUnreadable(now);
              }
              continue;
            }
            wait = Math.min(wait, due);
          } else {
            long due = clock.nanosUntil(timeline.endUs(), now);
            if (due <= 0) {
              finish(now);
              continue;
            }
            wait = Math.min(wait, due);
          }
        }
        // Sleeps until the next thing is due — or until a command changes what "next" is.
        changed.awaitNanos(wait);
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (RuntimeException e) {
      log.error("Playback stopped by an error", e);
      fatal();
    } finally {
      lock.unlock();
    }
  }

  /** The recording has been played to its end: stay there, paused, and say so. */
  private void finish(long now) {
    clock.pause(now);
    clock.seek(timeline.endUs(), now);
    ended = true;
    reliable(ServerMessage.newBuilder().setEnd(End.getDefaultInstance()));
    offerClock(now);
  }

  /** Reads one entry from the recording and queues it. False when the recording cannot be read. */
  private boolean offerEntry(RecordingIndex.Entry entry) {
    ServerMessage message;
    try {
      message = recording.message(entry, epoch);
    } catch (RuntimeException e) {
      // The data file ends early, an index entry points nowhere, the disk went away...
      log.error("Cannot read {} at {} from the recording: {}", entry.channel(), entry.timestamp(), e.toString());
      return false;
    }
    queue.offer(kindOf(entry), message);
    return true;
  }

  private static OutboundQueue.Kind kindOf(RecordingIndex.Entry entry) {
    return switch (entry.channel()) {
      case "lidar" -> OutboundQueue.Kind.LIDAR;
      case "camera_front" -> OutboundQueue.Kind.CAMERA;
      default -> OutboundQueue.Kind.RELIABLE;
    };
  }

  /**
   * True for a sweep or photo whose successor on the same channel is already due as well: sending
   * it would only put an older picture in front of a newer one.
   */
  private boolean isStale(int index, long now) {
    RecordingIndex.Entry entry = timeline.get(index);
    if (kindOf(entry) == OutboundQueue.Kind.RELIABLE) {
      return false;
    }
    int next = timeline.nextOfSameChannel(index);
    return next >= 0 && clock.nanosUntil(timeline.get(next).logTime(), now) <= 0;
  }

  /** One error, and playback stops where it is — not one error per message that cannot be read. */
  private void stopBecauseUnreadable(long now) {
    clock.pause(now);
    error("The recording could not be read. Playback stopped.");
    offerClock(now);
  }

  private void offerClock(long now) {
    Clock.Builder state =
        Clock.newBuilder()
            .setDroppedLidar(queue.droppedLidar())
            .setDroppedCamera(queue.droppedCamera());
    if (clock != null) {
      state.setTimeUs(clock.positionUs(now)).setPlaying(clock.playing()).setSpeed(clock.speed());
    }
    queue.offer(
        OutboundQueue.Kind.CLOCK, ServerMessage.newBuilder().setEpoch(epoch).setClock(state).build());
  }

  private void reliable(ServerMessage.Builder message) {
    queue.offer(OutboundQueue.Kind.RELIABLE, message.setEpoch(epoch).build());
  }

  private void error(String text) {
    reliable(ServerMessage.newBuilder().setError(Error.newBuilder().setMessage(text)));
  }

  private void dailyLimit() {
    reliable(
        ServerMessage.newBuilder()
            .setError(
                Error.newBuilder()
                    .setCode(ErrorCode.ERROR_CODE_DAILY_LIMIT)
                    .setMessage("This server has sent all it may send today. Playback is available again tomorrow.")));
  }

  // -------------------------------------------------------------------------------------------
  // The sender: writes queued messages to the socket
  // -------------------------------------------------------------------------------------------

  private void drain() {
    try {
      while (!closed) {
        OutboundQueue.Item item = queue.poll(250, TimeUnit.MILLISECONDS);
        if (queue.overflowed()) {
          log.warn("The connection stopped reading; closing it");
          fatal();
          return;
        }
        if (item != null) {
          sink.send(item.message());
        }
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    } catch (IOException | RuntimeException e) {
      if (!closed) {
        log.info("Sending failed ({}); closing the connection", e.toString());
        fatal();
      }
    }
  }

  private void fatal() {
    if (!closed) {
      closed = true;
      onFatal.run();
    }
  }

  /** How many messages wait to be written. For tests and logs. */
  public int pending() {
    return queue.size();
  }

  @Override
  public void close() {
    closed = true;
    if (sender != null) {
      sender.interrupt();
    }
    // The pacer is woken, not interrupted: it reads the recording, and an interrupt that lands
    // during a read closes the file for every connection (see Recording). It sees `closed` when
    // it wakes and ends by itself.
    lock.lock();
    try {
      changed.signalAll();
    } finally {
      lock.unlock();
    }
  }
}
