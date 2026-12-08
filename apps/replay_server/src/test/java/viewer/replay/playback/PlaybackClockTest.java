package viewer.replay.playback;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class PlaybackClockTest {

  private static final long MS = 1_000_000L; // nanoseconds in a millisecond

  @Test
  void aNewClockIsPausedAndDoesNotMove() {
    PlaybackClock clock = new PlaybackClock(5_000, 0);

    assertThat(clock.playing()).isFalse();
    assertThat(clock.positionUs(0)).isEqualTo(5_000);
    assertThat(clock.positionUs(10_000 * MS)).isEqualTo(5_000);
  }

  @Test
  void whilePlayingThePositionFollowsRealTime() {
    PlaybackClock clock = new PlaybackClock(5_000, 0);
    clock.play(100 * MS);

    // 50 ms of real time = 50,000 µs of recording
    assertThat(clock.positionUs(150 * MS)).isEqualTo(55_000);
  }

  @Test
  void pauseFreezesThePositionAndPlayContinuesFromIt() {
    PlaybackClock clock = new PlaybackClock(0, 0);
    clock.play(0);
    clock.pause(200 * MS);

    assertThat(clock.positionUs(900 * MS)).isEqualTo(200_000);

    clock.play(1_000 * MS);
    assertThat(clock.positionUs(1_050 * MS)).isEqualTo(250_000);
  }

  @Test
  void speedScalesTheRateWithoutMovingThePositionAtThatInstant() {
    PlaybackClock clock = new PlaybackClock(0, 0);
    clock.play(0);
    clock.setSpeed(2.0, 100 * MS);

    assertThat(clock.positionUs(100 * MS)).isEqualTo(100_000);
    // 100 ms more of real time at 2x = 200,000 µs more
    assertThat(clock.positionUs(200 * MS)).isEqualTo(300_000);

    clock.setSpeed(0.5, 200 * MS);
    assertThat(clock.positionUs(400 * MS)).isEqualTo(400_000);
  }

  @Test
  void seekJumpsAndKeepsThePlayingState() {
    PlaybackClock clock = new PlaybackClock(0, 0);
    clock.play(0);
    clock.seek(7_000_000, 300 * MS);

    assertThat(clock.playing()).isTrue();
    assertThat(clock.positionUs(300 * MS)).isEqualTo(7_000_000);
    assertThat(clock.positionUs(310 * MS)).isEqualTo(7_010_000);

    clock.pause(310 * MS);
    clock.seek(1_000, 500 * MS);
    assertThat(clock.playing()).isFalse();
    assertThat(clock.positionUs(900 * MS)).isEqualTo(1_000);
  }

  @Test
  void nanosUntilIsTheRealTimeLeftAtTheCurrentSpeed() {
    PlaybackClock clock = new PlaybackClock(0, 0);

    // Paused: it never gets there by itself.
    assertThat(clock.nanosUntil(50_000, 0)).isEqualTo(Long.MAX_VALUE);

    clock.play(0);
    assertThat(clock.nanosUntil(50_000, 0)).isEqualTo(50 * MS);
    assertThat(clock.nanosUntil(50_000, 20 * MS)).isEqualTo(30 * MS);
    // Already there, or past it.
    assertThat(clock.nanosUntil(50_000, 50 * MS)).isZero();
    assertThat(clock.nanosUntil(50_000, 80 * MS)).isZero();

    clock.setSpeed(2.0, 0);
    assertThat(clock.nanosUntil(50_000, 0)).isEqualTo(25 * MS);
  }

  @Test
  void aLateMessageDoesNotMakeTheNextOneLate() {
    // The schedule is "when does the clock reach this time", not "wait 50 ms after the last send".
    PlaybackClock clock = new PlaybackClock(0, 0);
    clock.play(0);

    // The sweep due at 50 ms was sent 12 ms late (at 62 ms). The one due at 100 ms is still due
    // 38 ms later — at 100 ms of real time, not at 112.
    assertThat(clock.nanosUntil(100_000, 62 * MS)).isEqualTo(38 * MS);
  }
}
