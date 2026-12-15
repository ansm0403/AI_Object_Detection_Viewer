package viewer.replay.playback;

import java.time.LocalDate;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * 이 서버가 하루에 보낼 수 있는 양. 모든 연결을 합친 값이다.
 *
 * <p>있는 이유: 공개 서버에서는 나가는 바이트마다 돈을 내고, 보는 사람 한 명이 초당 약 4.5MB를
 * 받으며, 출처(Origin) 검사는 다른 웹페이지만 막는다 — 스크립트는 붙을 수 있다. 연결 수 한도가
 * 속도를 묶고, 이것이 하루를 묶는다. 하루치를 다 쓰면 세션들은 날짜가 바뀔 때까지 sweep과 사진을
 * 보내지 않고 그 이유를 알린다({@link ReplaySession} 참고).
 *
 * <p>메모리의 숫자 하나다. 아무것도 저장하지 않는다: 다시 시작하면 0부터 센다. "하루"는
 * {@code today}가 알려 주는 날이다 — 서버는 자기 시간대의 날짜를 쓴다(컨테이너에서는
 * {@code TZ} 환경 변수. 공개 서버는 Asia/Seoul).
 *
 * <p>상한 0은 상한 없음이다 — 내 컴퓨터에서 돌리는 서버의 기본값.
 *
 * <p>스레드 안전: 모든 연결의 보내는 스레드가 더하고(add), 모든 속도 맞추는 스레드가 묻는다(exhausted).
 */
public final class DailyBudget {

  private static final Logger log = LoggerFactory.getLogger(DailyBudget.class);

  private final long limitBytes;
  private final Supplier<LocalDate> today;

  // Guarded by `this`.
  private LocalDate day;
  private long usedBytes;

  /**
   * @param limitBytes 하루에 보낼 바이트. 0 이하면 상한 없음
   * @param today 오늘 날짜(테스트가 날짜를 넘길 수 있게 인자로 받는다)
   */
  public DailyBudget(long limitBytes, Supplier<LocalDate> today) {
    this.limitBytes = Math.max(0, limitBytes);
    this.today = today;
    this.day = today.get();
  }

  /** 연결에 쓴 바이트를 센다. */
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

  /** 오늘치를 다 썼으면 true. 상한이 없으면 절대 true가 아니다. */
  public synchronized boolean exhausted() {
    turnThePage();
    return spent();
  }

  /** 오늘 센 바이트. */
  public synchronized long usedToday() {
    turnThePage();
    return usedBytes;
  }

  /** 하루 상한(바이트). 상한이 없으면 0. */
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
      usedBytes = 0; // 날짜가 바뀌었다: 새 하루치를 0부터 센다
    }
  }
}
