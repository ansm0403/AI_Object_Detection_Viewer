package viewer.replay;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import tools.jackson.databind.json.JsonMapper;
import viewer.replay.recording.RecordingIndex;

/**
 * Writes a tiny made-up recording bundle in the same format {@code scripts/prep_replay.py} writes,
 * so the server can be tested without the nuScenes download (which is not in the repository).
 *
 * <p>One second long:
 *
 * <ul>
 *   <li>20 LiDAR sweeps, every 50 ms from 0 ms (4 points each; every byte of sweep n is n)
 *   <li>10 photos, every 100 ms from 0 ms (8 bytes each; every byte of photo n is 100 + n)
 *   <li>3 keyframes with boxes at 0, 400 and 800 ms (1, 2 and 3 boxes) — sent, like the real bundle,
 *       one keyframe early: at 0, 0 and 400 ms
 * </ul>
 */
public final class TestBundle {

  public static final String SCENE = "scene-test";
  public static final long START_US = 1_500_000_000_000_000L;
  public static final int SWEEPS = 20;
  public static final int PHOTOS = 10;
  public static final long[] KEYFRAMES_MS = {0, 400, 800};
  public static final long END_US = START_US + 950_000;
  public static final int POINTS_PER_SWEEP = 4;

  private TestBundle() {}

  public static long ms(long milliseconds) {
    return START_US + milliseconds * 1_000;
  }

  /** Writes {@code <dir>/scene-test/index.json} and {@code data.bin}; returns the scene folder. */
  public static Path write(Path dir) {
    return write(dir, SCENE, RecordingIndex.FORMAT);
  }

  public static Path write(Path dir, String scene, String format) {
    try {
      Path sceneDir = Files.createDirectories(dir.resolve(scene));
      ByteArrayOutputStream data = new ByteArrayOutputStream();
      List<Map<String, Object>> messages = new ArrayList<>();

      for (int n = 0; n < SWEEPS; n++) {
        byte[] payload = new byte[POINTS_PER_SWEEP * 6];
        java.util.Arrays.fill(payload, (byte) n);
        Map<String, Object> m = entry("lidar", ms(n * 50L), ms(n * 50L));
        m.put("offset", data.size());
        m.put("length", payload.length);
        m.put("pointCount", POINTS_PER_SWEEP);
        m.put("isKeyFrame", n % 8 == 0);
        m.put("egoPose", pose(n));
        messages.add(m);
        data.writeBytes(payload);
      }
      for (int n = 0; n < PHOTOS; n++) {
        byte[] payload = new byte[8];
        java.util.Arrays.fill(payload, (byte) (100 + n));
        Map<String, Object> m = entry("camera_front", ms(n * 100L), ms(n * 100L));
        m.put("offset", data.size());
        m.put("length", payload.length);
        m.put("isKeyFrame", false);
        m.put("egoPose", pose(n));
        messages.add(m);
        data.writeBytes(payload);
      }

      List<Map<String, Object>> boxes = new ArrayList<>();
      for (int k = 0; k < KEYFRAMES_MS.length; k++) {
        List<Map<String, Object>> annotations = new ArrayList<>();
        for (int b = 0; b <= k; b++) {
          Map<String, Object> a = new LinkedHashMap<>();
          a.put("instanceToken", "instance-" + b);
          a.put("category", "vehicle.car");
          a.put("translation", new double[] {10.0 + k, 20.0 + b, 1.0});
          a.put("size", new double[] {2.0, 4.5, 1.6});
          a.put("rotation", new double[] {1.0, 0.0, 0.0, 0.0});
          annotations.add(a);
        }
        Map<String, Object> keyframe = new LinkedHashMap<>();
        keyframe.put("sampleToken", "sample-" + k);
        keyframe.put("timestamp", ms(KEYFRAMES_MS[k]));
        keyframe.put("annotations", annotations);
        boxes.add(keyframe);

        long logTime = k == 0 ? START_US : ms(KEYFRAMES_MS[k - 1]);
        Map<String, Object> m = entry("boxes", ms(KEYFRAMES_MS[k]), logTime);
        m.put("boxesIndex", k);
        messages.add(m);
      }

      // Same order as prep_replay.py: sending time, then boxes → lidar → camera, then the data's time.
      Map<String, Integer> order = Map.of("boxes", 0, "lidar", 1, "camera_front", 2);
      messages.sort(
          Comparator.<Map<String, Object>>comparingLong(m -> (Long) m.get("logTime"))
              .thenComparingInt(m -> order.get((String) m.get("channel")))
              .thenComparingLong(m -> (Long) m.get("timestamp")));

      Map<String, Object> index = new LinkedHashMap<>();
      index.put("format", format);
      index.put("scene", Map.of("name", scene, "token", "token-" + scene, "description", "A test scene"));
      index.put("startTimestamp", START_US);
      index.put("endTimestamp", END_US);
      index.put(
          "lidar",
          Map.of(
              "channel", "LIDAR_TOP",
              "unit", 0.01,
              "sweeps", SWEEPS,
              "calibratedSensor", pose(0)));
      Map<String, Object> cameraCal = new LinkedHashMap<>(pose(0));
      cameraCal.put(
          "cameraIntrinsic",
          new double[][] {{1266.4, 0, 816.3}, {0, 1266.4, 491.5}, {0, 0, 1}});
      Map<String, Object> camera = new LinkedHashMap<>();
      camera.put("channel", "CAM_FRONT");
      camera.put("format", "webp");
      camera.put("width", 960);
      camera.put("height", 540);
      camera.put("sourceWidth", 1600);
      camera.put("sourceHeight", 900);
      camera.put("photos", PHOTOS);
      camera.put("calibratedSensor", cameraCal);
      index.put("camera", camera);
      index.put("dataBytes", data.size());
      index.put("boxes", boxes);
      index.put("messages", messages);

      JsonMapper.builder().build().writeValue(sceneDir.resolve("index.json").toFile(), index);
      Files.write(sceneDir.resolve("data.bin"), data.toByteArray());
      return sceneDir;
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /** The index of a bundle written by {@link #write(Path)}. */
  public static RecordingIndex readIndex(Path sceneDir) {
    return JsonMapper.builder().build()
        .readValue(sceneDir.resolve("index.json").toFile(), RecordingIndex.class);
  }

  private static Map<String, Object> entry(String channel, long timestamp, long logTime) {
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("channel", channel);
    m.put("timestamp", timestamp);
    m.put("logTime", logTime);
    return m;
  }

  private static Map<String, Object> pose(int n) {
    Map<String, Object> p = new LinkedHashMap<>();
    p.put("translation", new double[] {100.0 + n, 200.0, 0.0});
    p.put("rotation", new double[] {1.0, 0.0, 0.0, 0.0});
    return p;
  }
}
