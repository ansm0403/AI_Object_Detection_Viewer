package viewer.replay.playback;

import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import viewer.replay.proto.ServerMessage;

/**
 * The messages that are ready to go out on one connection but have not been written to the socket
 * yet — and the rule for what happens when the connection cannot keep up.
 *
 * <p>Playback is paced by a clock, not by the network: a new LiDAR sweep is due every 50 ms whether
 * or not the previous one has been delivered. If nothing were dropped, a slow connection would make
 * this queue grow without limit and the screen would show an ever older moment. So:
 *
 * <ul>
 *   <li><b>LiDAR sweeps and photos</b> are only worth something while they are fresh. At most
 *       {@code freshLimit} of each wait here; when one more arrives, the OLDEST waiting one is
 *       thrown away and counted.
 *   <li><b>The clock</b> message describes "now", so only the newest one is kept.
 *   <li><b>Everything else</b> (scene info, boxes, end, errors) is small and must arrive. It is never
 *       dropped; if even these pile up past {@code reliableLimit}, the connection is considered dead
 *       ({@link #overflowed()}).
 * </ul>
 *
 * <p>The drop counts travel to the browser in the clock message, so the screen can say how much it
 * did not get.
 *
 * <p>Thread-safe: the pacing thread offers, the sending thread takes.
 */
public final class OutboundQueue {

  public enum Kind {
    /** Must arrive; never dropped. */
    RELIABLE,
    LIDAR,
    CAMERA,
    /** Only the newest one is kept. */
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
        case LIDAR -> droppedLidar += makeRoom(Kind.LIDAR, freshLimit);
        case CAMERA -> droppedCamera += makeRoom(Kind.CAMERA, freshLimit);
        case CLOCK -> makeRoom(Kind.CLOCK, 1);
        case RELIABLE -> {
          if (count(Kind.RELIABLE) >= reliableLimit) {
            overflowed = true;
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

  /** Removes the oldest items of {@code kind} until fewer than {@code limit} wait. Returns how many. */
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
   * Counts one sweep or photo as dropped without it ever having been queued (it was already stale
   * when its turn came, so it was not even read from the recording).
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

  /** Waits up to the timeout for the next item to send; {@code null} if none came. */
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
   * Forgets everything that waits. Used when the user jumps: what waited belongs to a moment that was
   * left, so it is not counted as dropped.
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

  /** True once a must-arrive message could not be queued: the connection should be closed. */
  public boolean overflowed() {
    lock.lock();
    try {
      return overflowed;
    } finally {
      lock.unlock();
    }
  }
}
