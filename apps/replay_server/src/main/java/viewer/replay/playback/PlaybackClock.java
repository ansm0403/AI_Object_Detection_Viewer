package viewer.replay.playback;

/**
 * 재생이 녹화의 어디쯤에 있는지를, 실제 시간의 함수로 계산하는 시계.
 *
 * <p>위치를 틱마다 저장하지 않는다. 시계는 기준점 하나 — "실제 시각 A에 위치가 P였다" — 만
 * 기억하고 나머지는 거기서 계산한다: 재생 중에는 {@code 위치 = P + (지금 - A) × 속도}, 멈춰
 * 있으면 그냥 {@code P}. 명령(재생, 멈춤, 이동, 속도)마다 기준점을 "지금"으로 옮기므로,
 * 이동할 때 말고는 위치가 튀지 않는다.
 *
 * <p>보내는 일정을 이 시계에 맞춰 잡기 때문에("마지막 메시지 뒤 50ms 자고 보내기"가 아니다),
 * 메시지 하나가 늦어도 뒤의 메시지들이 따라 늦지 않는다: 지연이 쌓이지 않는다.
 *
 * <p>순수 코드: 실제 시간은 인자로 받는다(서버에서는 {@code System.nanoTime()}, 테스트에서는
 * 아무 숫자). 스레드 안전하지 않다. {@link ReplaySession}이 자기 잠금으로 지킨다.
 *
 * <p>단위: 위치는 nuScenes 타임스탬프(마이크로초), 실제 시간은 나노초.
 */
public final class PlaybackClock {

  private long anchorPositionUs;
  private long anchorNanos;
  private double speed = 1.0;
  private boolean playing;

  /** {@code positionUs}에 멈춰 있는 시계. */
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
    return anchorPositionUs + Math.round(elapsedUs * speed); // 기준점에서 흐른 실제 시간 × 속도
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

  /** {@code positionUs}로 이동한다. 재생 중이었으면 계속 재생한다. */
  public void seek(long positionUs, long nowNanos) {
    anchorPositionUs = positionUs;
    anchorNanos = nowNanos;
  }

  /** 지금부터의 속도를 바꾼다. 이 순간의 위치는 움직이지 않는다. */
  public void setSpeed(double newSpeed, long nowNanos) {
    anchorPositionUs = positionUs(nowNanos);
    anchorNanos = nowNanos;
    speed = newSpeed;
  }

  /**
   * 재생이 {@code targetUs}에 닿기까지 남은 실제 시간(나노초). 이미 닿았거나 지났으면 0,
   * 멈춰 있으면 {@link Long#MAX_VALUE}(스스로는 절대 닿지 않는다). 다음 sweep을 보낼 때를 이것으로 잡는다.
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
