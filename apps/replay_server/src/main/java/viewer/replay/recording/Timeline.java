package viewer.replay.recording;

import java.util.ArrayList;
import java.util.List;

/**
 * The messages of a recording in sending order, with the one question a jump needs answered: "if
 * playback moves to time T, what must be sent right away, and where does sending continue?"
 *
 * <p>Pure: built from the index entries, no files, no clock.
 */
public final class Timeline {

  /** How many box messages a jump re-sends: the labelled moments on both sides of T. */
  private static final int BOXES_AROUND = 2;

  /**
   * What a jump to some time needs.
   *
   * @param preroll messages to send immediately so the screen has a complete picture of that
   *     moment even while paused: the two most recent box messages, the most recent LiDAR sweep and
   *     the most recent photo — each only if one exists at or before T. In sending order.
   * @param nextIndex the first entry that comes after T; sending continues from here
   */
  public record SeekPlan(List<RecordingIndex.Entry> preroll, int nextIndex) {}

  private final List<RecordingIndex.Entry> entries;
  private final int[] nextOfSameChannel;
  private final long startUs;
  private final long endUs;

  public Timeline(RecordingIndex index) {
    this.entries = List.copyOf(index.messages());
    this.startUs =
        Math.max(
            index.startTimestamp(),
            Math.max(firstLogTime("lidar"), firstLogTime("camera_front")));
    this.endUs = index.endTimestamp();
    for (int i = 1; i < entries.size(); i++) {
      if (entries.get(i).logTime() < entries.get(i - 1).logTime()) {
        throw new IllegalArgumentException("messages are not sorted by logTime at index " + i);
      }
    }
    this.nextOfSameChannel = new int[entries.size()];
    java.util.Map<String, Integer> seen = new java.util.HashMap<>();
    for (int i = entries.size() - 1; i >= 0; i--) {
      Integer later = seen.put(entries.get(i).channel(), i);
      nextOfSameChannel[i] = later == null ? -1 : later;
    }
  }

  /** The index of the next entry on the same channel as entry {@code i}, or -1 if it is the last. */
  public int nextOfSameChannel(int i) {
    return nextOfSameChannel[i];
  }

  public int size() {
    return entries.size();
  }

  public RecordingIndex.Entry get(int i) {
    return entries.get(i);
  }

  /**
   * Where playback starts: the first moment at which EVERY sensor has delivered something.
   *
   * <p>The sensors do not start together (in nuScenes the front camera's first photo is about 35 ms
   * before the first LiDAR sweep). Starting at the very first message would open the scene on a
   * photo with no points. Starting here, the opening picture is complete — and nothing is lost: the
   * earlier photo is still sent, as part of the opening preroll.
   */
  public long startUs() {
    return startUs;
  }

  private long firstLogTime(String channel) {
    for (RecordingIndex.Entry entry : entries) {
      if (entry.channel().equals(channel)) {
        return entry.logTime();
      }
    }
    return Long.MIN_VALUE;
  }

  public long endUs() {
    return endUs;
  }

  /** A time outside the recording is moved to its nearest end. */
  public long clamp(long timeUs) {
    return Math.max(startUs, Math.min(endUs, timeUs));
  }

  public SeekPlan planAt(long timeUs) {
    int next = firstIndexAfter(timeUs);

    // Walk back from T and pick up the newest message of each kind.
    RecordingIndex.Entry lidar = null;
    RecordingIndex.Entry camera = null;
    List<RecordingIndex.Entry> boxes = new ArrayList<>(BOXES_AROUND);
    for (int i = next - 1; i >= 0; i--) {
      RecordingIndex.Entry entry = entries.get(i);
      switch (entry.channel()) {
        case "lidar" -> lidar = lidar == null ? entry : lidar;
        case "camera_front" -> camera = camera == null ? entry : camera;
        case "boxes" -> {
          if (boxes.size() < BOXES_AROUND) {
            boxes.add(entry);
          }
        }
        default -> { }
      }
      if (lidar != null && camera != null && boxes.size() == BOXES_AROUND) {
        break;
      }
    }

    // Boxes first (oldest first), so the labels are known before the points they belong to.
    List<RecordingIndex.Entry> preroll = new ArrayList<>(BOXES_AROUND + 2);
    for (int i = boxes.size() - 1; i >= 0; i--) {
      preroll.add(boxes.get(i));
    }
    if (lidar != null) {
      preroll.add(lidar);
    }
    if (camera != null) {
      preroll.add(camera);
    }
    return new SeekPlan(List.copyOf(preroll), next);
  }

  /** Index of the first entry whose sending time is after {@code timeUs} (binary search). */
  private int firstIndexAfter(long timeUs) {
    int low = 0;
    int high = entries.size();
    while (low < high) {
      int mid = (low + high) >>> 1;
      if (entries.get(mid).logTime() <= timeUs) {
        low = mid + 1;
      } else {
        high = mid;
      }
    }
    return low;
  }
}
