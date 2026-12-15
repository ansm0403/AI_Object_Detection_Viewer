package viewer.replay.playback;

import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import viewer.replay.proto.ServerMessage;

/**
 * 연결 하나에서, 보낼 준비는 됐지만 아직 소켓에 쓰지 못한 메시지들 — 그리고 연결이 따라오지
 * 못할 때 어떻게 하는지의 규칙. (서버 쪽. 브라우저 쪽 같은 규칙은 lib/replay/inbox.ts)
 *
 * <p>재생의 속도는 네트워크가 아니라 시계가 정한다: 앞의 sweep이 전달됐든 아니든 50ms마다 새
 * LiDAR sweep을 보낼 차례가 온다. 아무것도 버리지 않으면, 느린 연결 하나가 이 큐를 끝없이
 * 키우고 화면은 점점 더 지난 순간을 보여 준다. 그래서:
 *
 * <ul>
 *   <li><b>LiDAR sweep과 사진</b>은 새로울 때만 쓸모가 있다. 종류마다 최대 {@code freshLimit}개
 *       (지금은 2개)만 여기서 기다린다. 하나 더 오면 기다리던 것 중 "가장 오래된" 것을 버리고
 *       센다.
 *   <li><b>시계</b> 메시지는 "지금"을 알려 주므로 가장 새 것 하나만 남긴다.
 *   <li><b>나머지</b>(장면 정보, 박스, 끝, 오류)는 작고 반드시 도착해야 한다. 절대 버리지 않는다.
 *       이것들조차 {@code reliableLimit}를 넘게 쌓이면 연결이 죽은 것으로 본다
 *       ({@link #overflowed()}).
 * </ul>
 *
 * <p>버린 수는 시계 메시지에 실려 브라우저로 간다. 그래서 화면이 "받지 못한 양"을 보여 줄 수
 * 있다(화면의 "Dropped by server").
 *
 * <p>스레드 안전: 속도를 맞추는 스레드가 넣고(offer), 보내는 스레드가 꺼낸다(poll).
 */
public final class OutboundQueue {

  public enum Kind {
    /** 반드시 도착해야 한다. 절대 버리지 않는다. */
    RELIABLE,
    LIDAR,
    CAMERA,
    /** 가장 새 것 하나만 남긴다. */
    CLOCK
  }

  public record Item(Kind kind, ServerMessage message) {}

  private final int freshLimit;
  private final int reliableLimit;

  private final ReentrantLock lock = new ReentrantLock();
  private final Condition notEmpty = lock.newCondition();
  private final ArrayDeque<Item> items = new ArrayDeque<>();

  private long droppedLidar;
  private long droppedCamera;
  private boolean overflowed;

  public OutboundQueue(int freshLimit, int reliableLimit) {
    this.freshLimit = freshLimit;
    this.reliableLimit = reliableLimit;
  }

  public void offer(Kind kind, ServerMessage message) {
    lock.lock();
    try {
      switch (kind) {
        case LIDAR -> droppedLidar += makeRoom(Kind.LIDAR, freshLimit); // 자리가 없으면 가장 오래된 sweep을 버리고 센다
        case CAMERA -> droppedCamera += makeRoom(Kind.CAMERA, freshLimit); // 사진도 같은 규칙
        case CLOCK -> makeRoom(Kind.CLOCK, 1); // 시계는 하나만(세지 않음)
        case RELIABLE -> {
          if (count(Kind.RELIABLE) >= reliableLimit) {
            overflowed = true; // 잃으면 안 되는 것조차 밀렸다 → 이 연결은 닫는다
            notEmpty.signalAll();
            return;
          }
        }
      }
      items.addLast(new Item(kind, message));
      notEmpty.signal();
    } finally {
      lock.unlock();
    }
  }

  /** {@code kind}의 가장 오래된 항목부터, 기다리는 수가 {@code limit}보다 적어질 때까지 지운다. 지운 수를 돌려준다. */
  private int makeRoom(Kind kind, int limit) {
    int waiting = count(kind);
    int removed = 0;
    Iterator<Item> it = items.iterator();
    while (waiting >= limit && it.hasNext()) {
      if (it.next().kind() == kind) {
        it.remove();
        waiting--;
        removed++;
      }
    }
    return removed;
  }

  private int count(Kind kind) {
    int n = 0;
    for (Item item : items) {
      if (item.kind() == kind) {
        n++;
      }
    }
    return n;
  }

  /**
   * 큐에 넣지도 않은 sweep이나 사진 하나를 버림으로 센다(차례가 왔을 때 이미 지난 것이어서
   * 녹화 파일에서 읽지도 않았다).
   */
  public void countDropped(Kind kind) {
    lock.lock();
    try {
      if (kind == Kind.LIDAR) {
        droppedLidar++;
      } else if (kind == Kind.CAMERA) {
        droppedCamera++;
      }
    } finally {
      lock.unlock();
    }
  }

  /** 다음에 보낼 항목을 timeout까지 기다린다. 오지 않으면 {@code null}. */
  public Item poll(long timeout, TimeUnit unit) throws InterruptedException {
    long nanos = unit.toNanos(timeout);
    lock.lock();
    try {
      while (items.isEmpty()) {
        if (nanos <= 0) {
          return null;
        }
        nanos = notEmpty.awaitNanos(nanos);
      }
      return items.pollFirst();
    } finally {
      lock.unlock();
    }
  }

  /**
   * 기다리는 것을 모두 잊는다. 사용자가 이동했을 때 쓴다: 기다리던 것은 떠나온 순간의 것이라
   * 버림으로 세지 않는다.
   */
  public void clear() {
    lock.lock();
    try {
      items.clear();
    } finally {
      lock.unlock();
    }
  }

  public int size() {
    lock.lock();
    try {
      return items.size();
    } finally {
      lock.unlock();
    }
  }

  public long droppedLidar() {
    lock.lock();
    try {
      return droppedLidar;
    } finally {
      lock.unlock();
    }
  }

  public long droppedCamera() {
    lock.lock();
    try {
      return droppedCamera;
    } finally {
      lock.unlock();
    }
  }

  /** 반드시 도착해야 할 메시지를 큐에 넣지 못한 적이 있으면 true: 그 연결은 닫아야 한다. */
  public boolean overflowed() {
    lock.lock();
    try {
      return overflowed;
    } finally {
      lock.unlock();
    }
  }
}
