package viewer.replay.playback;

import java.time.LocalDate;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * How much this server may send in one day, over all connections together.
 *
 * <p>Why it exists: on a public server every byte that leaves is paid for, one viewer takes about
 * 4.5 MB a second, and the origin check only stops other web pages — a script can connect. The
 * connection limit bounds the rate; this bounds the day. Once the day's amount is used up, sessions
 * stop sending sweeps and photos (see {@link ReplaySession}) and say so, until the date changes.
 *
 * <p>It is one number in memory. Nothing is stored: a restart counts from zero again. The day is
 * whatever the {@code today} source says — the server uses the calendar day of its own time zone
 * (the {@code TZ} environment variable in a container).
 *
 * <p>A limit of 0 means no limit — the default, for a server on one's own machine.
 *
 * <p>Thread-safe: every connection's sending thread adds, every pacing thread asks.
 */
public final class DailyBudget {

  private static final Logger log = LoggerFactory.getLogger(DailyBudget.class);

  private final long limitBytes;
  private final Supplier<LocalDate> today;

  // Guarded by `this`.
  private LocalDate day;
  private long usedBytes;

  /**
   * @param limitBytes bytes a day; 0 or less means no limit
   * @param today the current calendar day (a parameter so a test can turn the page)
   */
  public DailyBudget(long limitBytes, Supplier<LocalDate> today) {
    this.limitBytes = Math.max(0, limitBytes);
    this.today = today;
    this.day = today.get();
  }

  /** Counts bytes that were written to a connection. */
  public synchronized void add(long bytes) {
    turnThePage();
    boolean before = spent();
    usedBytes += bytes;
    if (!before && spent()) {
      log.warn(
          "The daily limit of {} MB is used up: no more sweeps or photos until the date changes",
          limitBytes / 1_000_000);
    }
  }

  /** True once today's amount is used up. Never true without a limit. */
  public synchronized boolean exhausted() {
    turnThePage();
    return spent();
  }

  /** Bytes counted today. */
  public synchronized long usedToday() {
    turnThePage();
    return usedBytes;
  }

  /** Bytes a day, or 0 for no limit. */
  public long limitBytes() {
    return limitBytes;
  }

  private boolean spent() {
    return limitBytes > 0 && usedBytes >= limitBytes;
  }

  private void turnThePage() {
    LocalDate now = today.get();
    if (!now.equals(day)) {
      day = now;
      usedBytes = 0;
    }
  }
}
