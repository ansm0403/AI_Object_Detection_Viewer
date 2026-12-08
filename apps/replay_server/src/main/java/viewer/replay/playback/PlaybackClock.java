package viewer.replay.playback;

/**
 * Where playback is in the recording, as a function of real time.
 *
 * <p>The position is never stored tick by tick. The clock remembers one anchor — "at real time A the
 * position was P" — and computes everything else from it: {@code position = P + (now - A) * speed}
 * while playing, and just {@code P} while paused. Every command (play, pause, seek, speed) moves the
 * anchor to "now", so the position never jumps except on a seek.
 *
 * <p>Because sending is scheduled against this clock (not "sleep 50 ms after the last message"), a
 * late message does not make the following ones late: delays do not add up.
 *
 * <p>Pure: real time comes in as an argument ({@code System.nanoTime()} in the server, any number in
 * tests). Not thread-safe; {@link ReplaySession} guards it with its lock.
 *
 * <p>Units: positions are nuScenes timestamps in microseconds; real time is in nanoseconds.
 */
public final class PlaybackClock {

  private long anchorPositionUs;
  private long anchorNanos;
  private double speed = 1.0;
  private boolean playing;

  /** A paused clock at {@code positionUs}. */
  public PlaybackClock(long positionUs, long nowNanos) {
    this.anchorPositionUs = positionUs;
    this.anchorNanos = nowNanos;
  }

  public boolean playing() {
    return playing;
  }

  public double speed() {
    return speed;
  }

  public long positionUs(long nowNanos) {
    if (!playing) {
      return anchorPositionUs;
    }
    double elapsedUs = (nowNanos - anchorNanos) / 1_000.0;
    return anchorPositionUs + Math.round(elapsedUs * speed);
  }

  public void play(long nowNanos) {
    if (playing) {
      return;
    }
    anchorNanos = nowNanos;
    playing = true;
  }

  public void pause(long nowNanos) {
    anchorPositionUs = positionUs(nowNanos);
    anchorNanos = nowNanos;
    playing = false;
  }

  /** Jumps to {@code positionUs}. Keeps playing if it was playing. */
  public void seek(long positionUs, long nowNanos) {
    anchorPositionUs = positionUs;
    anchorNanos = nowNanos;
  }

  /** Changes the pace from now on; the position at this instant does not move. */
  public void setSpeed(double newSpeed, long nowNanos) {
    anchorPositionUs = positionUs(nowNanos);
    anchorNanos = nowNanos;
    speed = newSpeed;
  }

  /**
   * How long, in real nanoseconds, until playback reaches {@code targetUs}. 0 when it is already
   * there or past it; {@link Long#MAX_VALUE} while paused (it will never get there on its own).
   */
  public long nanosUntil(long targetUs, long nowNanos) {
    if (!playing) {
      return Long.MAX_VALUE;
    }
    long remainingUs = targetUs - positionUs(nowNanos);
    if (remainingUs <= 0) {
      return 0;
    }
    return (long) Math.ceil(remainingUs * 1_000.0 / speed);
  }
}
