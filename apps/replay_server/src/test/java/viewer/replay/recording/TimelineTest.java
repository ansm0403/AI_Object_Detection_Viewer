package viewer.replay.recording;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static viewer.replay.TestBundle.ms;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import viewer.replay.TestBundle;

class TimelineTest {

  private RecordingIndex index;
  private Timeline timeline;

  @BeforeEach
  void load(@TempDir Path dir) {
    index = TestBundle.readIndex(TestBundle.write(dir));
    timeline = new Timeline(index);
  }

  private static List<String> describe(List<RecordingIndex.Entry> entries) {
    return entries.stream()
        .map(e -> e.channel() + "@" + (e.timestamp() - TestBundle.START_US) / 1000)
        .toList();
  }

  @Test
  void atTheStartThePrerollIsTheFirstLabelsAndTheFirstSweep() {
    Timeline.SeekPlan plan = timeline.planAt(TestBundle.START_US);

    // Boxes of the keyframes at 0 and 400 ms are both sent at time 0 (one keyframe early), so the
    // screen knows the labels on both sides of "now" from the first instant.
    assertThat(describe(plan.preroll()))
        .containsExactly("boxes@0", "boxes@400", "lidar@0", "camera_front@0");
    assertThat(timeline.get(plan.nextIndex()).channel()).isEqualTo("lidar");
    assertThat(timeline.get(plan.nextIndex()).timestamp()).isEqualTo(ms(50));
  }

  @Test
  void inTheMiddleThePrerollBracketsTheMomentWithTwoKeyframes() {
    Timeline.SeekPlan plan = timeline.planAt(ms(620));

    // 620 ms lies between the keyframes at 400 and 800 ms: those are the two box sets needed.
    // Newest sweep at or before 620 ms is the one at 600; newest photo is the one at 600.
    assertThat(describe(plan.preroll()))
        .containsExactly("boxes@400", "boxes@800", "lidar@600", "camera_front@600");
    // Sending continues with the first message after 620 ms: the sweep at 650.
    assertThat(describe(List.of(timeline.get(plan.nextIndex())))).containsExactly("lidar@650");
  }

  @Test
  void aMessageExactlyAtTheTimeBelongsToThePrerollNotToTheContinuation() {
    Timeline.SeekPlan plan = timeline.planAt(ms(600));

    assertThat(describe(plan.preroll())).contains("lidar@600");
    assertThat(timeline.get(plan.nextIndex()).timestamp()).isGreaterThan(ms(600));
  }

  @Test
  void nothingIsSentTwiceAndNothingIsSkippedAcrossAJump() {
    Timeline.SeekPlan plan = timeline.planAt(ms(333));

    List<RecordingIndex.Entry> rest = new ArrayList<>();
    for (int i = plan.nextIndex(); i < timeline.size(); i++) {
      rest.add(timeline.get(i));
    }
    // Every sweep after 333 ms follows, starting with the one at 350.
    assertThat(describe(rest.stream().filter(e -> e.channel().equals("lidar")).toList()))
        .startsWith("lidar@350")
        .hasSize(13)
        .doesNotContain("lidar@300");
    assertThat(describe(plan.preroll())).contains("lidar@300");
  }

  @Test
  void atTheEndEverythingHasBeenSent() {
    Timeline.SeekPlan plan = timeline.planAt(timeline.endUs());

    assertThat(plan.nextIndex()).isEqualTo(timeline.size());
    assertThat(describe(plan.preroll()))
        .containsExactly("boxes@400", "boxes@800", "lidar@950", "camera_front@900");
  }

  @Test
  void nextOfSameChannelSkipsOverTheOtherChannels() {
    int firstSweep = -1;
    int lastSweep = -1;
    for (int i = 0; i < timeline.size(); i++) {
      if (timeline.get(i).channel().equals("lidar")) {
        firstSweep = firstSweep < 0 ? i : firstSweep;
        lastSweep = i;
      }
    }

    int next = timeline.nextOfSameChannel(firstSweep);
    assertThat(timeline.get(next).channel()).isEqualTo("lidar");
    assertThat(timeline.get(next).timestamp()).isEqualTo(ms(50));
    // Walking the chain visits every sweep once, in order.
    int count = 1;
    for (int i = firstSweep; timeline.nextOfSameChannel(i) >= 0; i = timeline.nextOfSameChannel(i)) {
      assertThat(timeline.nextOfSameChannel(i)).isGreaterThan(i);
      count++;
    }
    assertThat(count).isEqualTo(TestBundle.SWEEPS);
    assertThat(timeline.nextOfSameChannel(lastSweep)).isEqualTo(-1);
  }

  @Test
  void clampMovesATimeOutsideTheRecordingToItsNearestEnd() {
    assertThat(timeline.clamp(TestBundle.START_US - 5_000_000)).isEqualTo(timeline.startUs());
    assertThat(timeline.clamp(TestBundle.END_US + 5_000_000)).isEqualTo(timeline.endUs());
    assertThat(timeline.clamp(ms(500))).isEqualTo(ms(500));
  }

  @Test
  void beforeTheFirstMessageThereIsNoPreroll() {
    Timeline.SeekPlan plan = timeline.planAt(TestBundle.START_US - 1);

    assertThat(plan.preroll()).isEmpty();
    assertThat(plan.nextIndex()).isZero();
  }

  @Test
  void playbackStartsWhenEverySensorHasDeliveredSomething() {
    // Like nuScenes: the camera's first photo comes 35 ms before the first sweep.
    RecordingIndex.RawPose pose = new RecordingIndex.RawPose(new double[3], new double[] {1, 0, 0, 0});
    long t0 = TestBundle.START_US;
    List<RecordingIndex.Entry> messages =
        List.of(
            new RecordingIndex.Entry("boxes", t0 + 35_000, t0, null, null, null, null, null, 0),
            new RecordingIndex.Entry("camera_front", t0, t0, 0L, 8, null, false, pose, null),
            new RecordingIndex.Entry("lidar", t0 + 35_000, t0 + 35_000, 8L, 24, 4, true, pose, null),
            new RecordingIndex.Entry("lidar", t0 + 85_000, t0 + 85_000, 32L, 24, 4, false, pose, null),
            new RecordingIndex.Entry("camera_front", t0 + 100_000, t0 + 100_000, 56L, 8, null, false, pose, null));
    RecordingIndex early =
        new RecordingIndex(
            index.format(), index.scene(), t0, t0 + 100_000, index.lidar(), index.camera(), 64,
            index.boxes(), messages);

    Timeline staggered = new Timeline(early);

    // Not the first message (the photo at 0) but the first sweep, 35 ms in.
    assertThat(staggered.startUs()).isEqualTo(t0 + 35_000);
    assertThat(staggered.clamp(t0)).isEqualTo(t0 + 35_000);
    // The opening picture is complete, and the earlier photo is part of it — nothing is lost.
    assertThat(describe(staggered.planAt(staggered.startUs()).preroll()))
        .containsExactly("boxes@35", "lidar@35", "camera_front@0");
    assertThat(staggered.planAt(staggered.startUs()).nextIndex()).isEqualTo(3);
  }

  @Test
  void anIndexThatIsNotInSendingOrderIsRejected() {
    List<RecordingIndex.Entry> shuffled = new ArrayList<>(index.messages());
    shuffled.add(0, shuffled.remove(shuffled.size() - 1));
    RecordingIndex broken =
        new RecordingIndex(
            index.format(),
            index.scene(),
            index.startTimestamp(),
            index.endTimestamp(),
            index.lidar(),
            index.camera(),
            index.dataBytes(),
            index.boxes(),
            shuffled);

    assertThatThrownBy(() -> new Timeline(broken)).isInstanceOf(IllegalArgumentException.class);
  }
}
