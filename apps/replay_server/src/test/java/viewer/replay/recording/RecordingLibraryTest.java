package viewer.replay.recording;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static viewer.replay.TestBundle.ms;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import viewer.replay.TestBundle;
import viewer.replay.proto.SceneInfo;
import viewer.replay.proto.ServerMessage;

class RecordingLibraryTest {

  @TempDir Path dir;

  @Test
  void listsOnlyFoldersThatHaveBothFiles() throws IOException {
    TestBundle.write(dir);
    Files.createDirectories(dir.resolve("scene-empty"));
    Files.writeString(Files.createDirectories(dir.resolve("scene-half")).resolve("index.json"), "{}");
    Files.writeString(dir.resolve("notes.txt"), "not a scene");

    RecordingLibrary library = new RecordingLibrary(dir.toString());

    assertThat(library.sceneNames()).containsExactly(TestBundle.SCENE);
    library.closeAll();
  }

  @Test
  void aMissingDataFolderIsAnEmptyLibraryNotACrash() {
    RecordingLibrary library = new RecordingLibrary(dir.resolve("does-not-exist").toString());

    assertThat(library.sceneNames()).isEmpty();
    assertThat(library.find(TestBundle.SCENE)).isEmpty();
  }

  @Test
  void aNameThatIsNotAListedSceneIsNeverOpened() {
    TestBundle.write(dir);
    RecordingLibrary library = new RecordingLibrary(dir.toString());

    // Names come from the browser. Only an exact folder name of the listing is accepted, so a name
    // cannot be used to reach outside the data folder.
    assertThat(library.find("../" + dir.getFileName() + "/" + TestBundle.SCENE)).isEmpty();
    assertThat(library.find("")).isEmpty();
    assertThat(library.find("scene-9999")).isEmpty();
    library.closeAll();
  }

  @Test
  void aBundleInAnotherFormatIsRefused() {
    TestBundle.write(dir, "scene-old", "ai-detection-viewer/replay-bundle@0");
    RecordingLibrary library = new RecordingLibrary(dir.toString());

    assertThatThrownBy(() -> library.find("scene-old"))
        .isInstanceOf(UnreadableRecordingException.class)
        .hasMessageContaining("scene-old")
        .hasRootCauseMessage("unsupported bundle format ai-detection-viewer/replay-bundle@0 (re-run prep_replay.py)");
  }

  @Test
  void brokenBundlesAreNamedFailuresAndDoNotHideTheGoodOnes() throws IOException {
    TestBundle.write(dir);
    TestBundle.write(dir, "scene-old", "ai-detection-viewer/replay-bundle@0");
    Path badJson = Files.createDirectories(dir.resolve("scene-badjson"));
    Files.writeString(badJson.resolve("index.json"), "{ \"format\": ");
    Files.write(badJson.resolve("data.bin"), new byte[4]);
    Path noFields = Files.createDirectories(dir.resolve("scene-nofields"));
    Files.writeString(noFields.resolve("index.json"), "{\"format\":\"" + RecordingIndex.FORMAT + "\"}");
    Files.write(noFields.resolve("data.bin"), new byte[4]);
    RecordingLibrary library = new RecordingLibrary(dir.toString());

    // The folder listing still shows all four...
    assertThat(library.sceneNames())
        .containsExactly("scene-badjson", "scene-nofields", "scene-old", TestBundle.SCENE);
    // ...but only the one that can be opened is offered.
    assertThat(library.usableRecordings())
        .extracting(r -> r.index().scene().name())
        .containsExactly(TestBundle.SCENE);
    for (String broken : List.of("scene-badjson", "scene-nofields", "scene-old")) {
      assertThatThrownBy(() -> library.find(broken)).isInstanceOf(UnreadableRecordingException.class);
    }
    library.closeAll();
  }

  @Test
  void aBundleThatIsRemadeWorksOnTheNextTry() {
    TestBundle.write(dir, TestBundle.SCENE, "ai-detection-viewer/replay-bundle@0");
    RecordingLibrary library = new RecordingLibrary(dir.toString());
    assertThatThrownBy(() -> library.find(TestBundle.SCENE))
        .isInstanceOf(UnreadableRecordingException.class);

    TestBundle.write(dir); // prep_replay.py was run again

    // The failure was not remembered.
    assertThat(library.find(TestBundle.SCENE)).isPresent();
    library.closeAll();
  }

  @Test
  void sceneInfoCopiesTheIndex() {
    TestBundle.write(dir);
    RecordingLibrary library = new RecordingLibrary(dir.toString());

    SceneInfo info = library.find(TestBundle.SCENE).orElseThrow().sceneInfo();

    assertThat(info.getName()).isEqualTo(TestBundle.SCENE);
    assertThat(info.getStartTimeUs()).isEqualTo(TestBundle.START_US);
    assertThat(info.getEndTimeUs()).isEqualTo(TestBundle.END_US);
    assertThat(info.getKeyframeTimesUsList()).containsExactly(ms(0), ms(400), ms(800));
    assertThat(info.getLidar().getUnitM()).isEqualTo(0.01);
    assertThat(info.getLidar().getSweeps()).isEqualTo(TestBundle.SWEEPS);
    assertThat(info.getCamera().getIntrinsicList()).hasSize(9).startsWith(1266.4, 0.0, 816.3);
    assertThat(info.getCamera().getWidth()).isEqualTo(960);
    assertThat(info.getCamera().getSourceWidth()).isEqualTo(1600);
    library.closeAll();
  }

  @Test
  void aReaderThatIsInterruptedDoesNotBreakTheRecordingForTheOthers() throws Exception {
    // Java closes a FileChannel for everyone when the thread reading it is interrupted. The
    // recording is shared by all connections, so one connection going away (its threads are told
    // to stop) must not leave the scene unreadable for the next one.
    TestBundle.write(dir);
    RecordingLibrary library = new RecordingLibrary(dir.toString());
    Recording recording = library.find(TestBundle.SCENE).orElseThrow();
    RecordingIndex.Entry sweep = firstSweep(recording.timeline());

    Thread.currentThread().interrupt();
    try {
      assertThatThrownBy(() -> recording.message(sweep, 1)).isInstanceOf(UncheckedIOException.class);
    } finally {
      assertThat(Thread.interrupted()).isTrue(); // also clears the flag for the rest of the test
    }

    // The same thread, later, and another thread: both still get the sweep.
    assertThat(recording.message(sweep, 1).getLidar().getPoints().size()).isEqualTo(sweep.length());
    int[] size = new int[1];
    Thread other = Thread.ofVirtual().start(() -> size[0] = recording.message(sweep, 1).getLidar().getPoints().size());
    other.join();
    assertThat(size[0]).isEqualTo(sweep.length());
    library.closeAll();
  }

  @Test
  void aRecordingThatWasClosedStaysClosed() {
    TestBundle.write(dir);
    RecordingLibrary library = new RecordingLibrary(dir.toString());
    Recording recording = library.find(TestBundle.SCENE).orElseThrow();
    RecordingIndex.Entry sweep = firstSweep(recording.timeline());

    library.closeAll();

    // Reopening after an interrupt must not bring a closed recording back to life.
    assertThatThrownBy(() -> recording.message(sweep, 1)).isInstanceOf(UncheckedIOException.class);
  }

  private static RecordingIndex.Entry firstSweep(Timeline timeline) {
    for (int i = 0; i < timeline.size(); i++) {
      if (timeline.get(i).channel().equals("lidar")) {
        return timeline.get(i);
      }
    }
    throw new IllegalStateException("the test bundle has no sweep");
  }

  @Test
  void aMessageCarriesItsOwnPayloadFromTheDataFile() {
    TestBundle.write(dir);
    RecordingLibrary library = new RecordingLibrary(dir.toString());
    Recording recording = library.find(TestBundle.SCENE).orElseThrow();
    Timeline timeline = recording.timeline();

    for (int i = 0; i < timeline.size(); i++) {
      RecordingIndex.Entry entry = timeline.get(i);
      ServerMessage message = recording.message(entry, 42);
      assertThat(message.getEpoch()).isEqualTo(42);
      long offsetMs = (entry.timestamp() - TestBundle.START_US) / 1000;
      switch (entry.channel()) {
        case "lidar" -> {
          // TestBundle fills sweep n (at n × 50 ms) with the byte n.
          byte expected = (byte) (offsetMs / 50);
          assertThat(message.getLidar().getTimeUs()).isEqualTo(entry.timestamp());
          assertThat(message.getLidar().getPointCount()).isEqualTo(TestBundle.POINTS_PER_SWEEP);
          assertThat(message.getLidar().getPoints().toByteArray())
              .hasSize(TestBundle.POINTS_PER_SWEEP * 6)
              .containsOnly(expected);
          assertThat(message.getLidar().getEgoPose().getTranslation().getX())
              .isEqualTo(100.0 + offsetMs / 50);
        }
        case "camera_front" -> {
          byte expected = (byte) (100 + offsetMs / 100);
          assertThat(message.getCamera().getData().toByteArray()).hasSize(8).containsOnly(expected);
        }
        default -> {
          // Keyframe k has k + 1 boxes; ids are the instance tokens, unchanged.
          int k = entry.boxesIndex();
          assertThat(message.getBoxes().getTimeUs()).isEqualTo(entry.timestamp());
          assertThat(message.getBoxes().getBoxesCount()).isEqualTo(k + 1);
          assertThat(message.getBoxes().getBoxes(0).getInstanceToken()).isEqualTo("instance-0");
          assertThat(message.getBoxes().getBoxes(0).getRotation().getW()).isEqualTo(1.0);
        }
      }
    }
    library.closeAll();
  }
}
