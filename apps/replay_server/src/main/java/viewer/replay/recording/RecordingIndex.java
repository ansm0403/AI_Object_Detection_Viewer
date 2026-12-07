package viewer.replay.recording;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/**
 * The shape of a recording bundle's {@code index.json}, exactly as {@code scripts/prep_replay.py}
 * writes it. These records only carry what was read; nothing is computed here.
 *
 * <p>Times are nuScenes timestamps in microseconds. Rotations are quaternions in nuScenes order
 * (w, x, y, z). Poses and boxes are raw copies from nuScenes.
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record RecordingIndex(
    String format,
    Scene scene,
    long startTimestamp,
    long endTimestamp,
    Lidar lidar,
    Camera camera,
    long dataBytes,
    List<KeyframeBoxes> boxes,
    List<Entry> messages) {

  /** The only bundle format this server reads. */
  public static final String FORMAT = "ai-detection-viewer/replay-bundle@1";

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Scene(String name, String token, String description) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record RawPose(double[] translation, double[] rotation) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Lidar(String channel, double unit, int sweeps, RawPose calibratedSensor) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record CameraCalibration(
      double[] translation, double[] rotation, double[][] cameraIntrinsic) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Camera(
      String channel,
      String format,
      int width,
      int height,
      int sourceWidth,
      int sourceHeight,
      int photos,
      CameraCalibration calibratedSensor) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Annotation(
      String instanceToken,
      String category,
      double[] translation,
      double[] size,
      double[] rotation) {}

  @JsonIgnoreProperties(ignoreUnknown = true)
  public record KeyframeBoxes(String sampleToken, long timestamp, List<Annotation> annotations) {}

  /**
   * One message of the recording, in sending order.
   *
   * @param channel "lidar", "camera_front" or "boxes"
   * @param timestamp the moment the data is true for
   * @param logTime the moment to SEND it (boxes are sent one keyframe early; see prep_replay.py)
   * @param offset where the payload starts in data.bin (lidar, camera)
   * @param length payload length in bytes (lidar, camera)
   * @param pointCount number of points (lidar)
   * @param keyFrame whether this sweep / photo is a nuScenes keyframe
   * @param egoPose the car at {@code timestamp} (lidar, camera)
   * @param boxesIndex which element of {@code boxes} (boxes)
   *     <p>Fields that a channel does not have are absent in the file and {@code null} here.
   */
  @JsonIgnoreProperties(ignoreUnknown = true)
  public record Entry(
      String channel,
      long timestamp,
      long logTime,
      Long offset,
      Integer length,
      Integer pointCount,
      @JsonProperty("isKeyFrame") Boolean keyFrame,
      RawPose egoPose,
      Integer boxesIndex) {}
}
