package viewer.replay.recording;

import com.google.protobuf.ByteString;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.channels.ClosedByInterruptException;
import java.nio.channels.ClosedChannelException;
import java.nio.channels.FileChannel;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import viewer.replay.proto.Box;
import viewer.replay.proto.Boxes;
import viewer.replay.proto.CameraImage;
import viewer.replay.proto.CameraInfo;
import viewer.replay.proto.LidarInfo;
import viewer.replay.proto.LidarSweep;
import viewer.replay.proto.Pose;
import viewer.replay.proto.Quat;
import viewer.replay.proto.SceneInfo;
import viewer.replay.proto.ServerMessage;
import viewer.replay.proto.Vec3;

/**
 * One recorded scene: its index (in memory) and its payload file (read piece by piece).
 *
 * <p>This class turns an index entry into the message that goes on the wire. It copies values; it
 * does no coordinate math (the browser converts — Immutable Rule #3).
 *
 * <p>Reads use positional {@link FileChannel#read(ByteBuffer, long)}, which is safe to call from
 * several connections at once.
 *
 * <p>One thing about a {@code FileChannel} is not safe to share: when the thread that is reading
 * is interrupted, Java closes the channel — for every thread, for good. All connections read the
 * same recording, so a closed channel is opened again here ({@link #reopen}): the interrupted
 * reader still fails (it is going away), a reader that was only standing next to it reads again,
 * and the next connection finds the scene readable. Found on 2026-12-08: a connection closed
 * while its pacing thread was reading, and no connection could play the scene until the server
 * was restarted.
 */
public final class Recording implements AutoCloseable {

  private final RecordingIndex index;
  private final Timeline timeline;
  private final Path dataFile;
  private volatile FileChannel data;
  private volatile boolean closed;

  public Recording(RecordingIndex index, Path dataFile) {
    this.index = index;
    this.timeline = new Timeline(index);
    this.dataFile = dataFile;
    try {
      this.data = FileChannel.open(dataFile, StandardOpenOption.READ);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  public RecordingIndex index() {
    return index;
  }

  /** The messages in sending order, and what a jump to a given time needs. */
  public Timeline timeline() {
    return timeline;
  }

  public SceneInfo sceneInfo() {
    RecordingIndex.Lidar lidar = index.lidar();
    RecordingIndex.Camera camera = index.camera();
    RecordingIndex.CameraCalibration cal = camera.calibratedSensor();

    CameraInfo.Builder cameraInfo =
        CameraInfo.newBuilder()
            .setChannel(camera.channel())
            .setFormat(camera.format())
            .setWidth(camera.width())
            .setHeight(camera.height())
            .setSourceWidth(camera.sourceWidth())
            .setSourceHeight(camera.sourceHeight())
            .setCalibratedSensor(pose(cal.translation(), cal.rotation()))
            .setPhotos(camera.photos());
    for (double[] row : cal.cameraIntrinsic()) {
      for (double value : row) {
        cameraInfo.addIntrinsic(value);
      }
    }

    SceneInfo.Builder info =
        SceneInfo.newBuilder()
            .setName(index.scene().name())
            .setDescription(index.scene().description())
            .setStartTimeUs(timeline.startUs())
            .setEndTimeUs(index.endTimestamp())
            .setLidar(
                LidarInfo.newBuilder()
                    .setChannel(lidar.channel())
                    .setUnitM(lidar.unit())
                    .setCalibratedSensor(
                        pose(
                            lidar.calibratedSensor().translation(),
                            lidar.calibratedSensor().rotation()))
                    .setSweeps(lidar.sweeps()))
            .setCamera(cameraInfo);
    for (RecordingIndex.KeyframeBoxes keyframe : index.boxes()) {
      info.addKeyframeTimesUs(keyframe.timestamp());
    }
    return info.build();
  }

  /** Builds the wire message for one entry, reading its payload from data.bin if it has one. */
  public ServerMessage message(RecordingIndex.Entry entry, int epoch) {
    ServerMessage.Builder message = ServerMessage.newBuilder().setEpoch(epoch);
    switch (entry.channel()) {
      case "lidar" ->
          message.setLidar(
              LidarSweep.newBuilder()
                  .setTimeUs(entry.timestamp())
                  .setEgoPose(pose(entry.egoPose().translation(), entry.egoPose().rotation()))
                  .setPointCount(entry.pointCount())
                  .setPoints(payload(entry))
                  .setIsKeyFrame(entry.keyFrame()));
      case "camera_front" ->
          message.setCamera(
              CameraImage.newBuilder()
                  .setTimeUs(entry.timestamp())
                  .setEgoPose(pose(entry.egoPose().translation(), entry.egoPose().rotation()))
                  .setData(payload(entry))
                  .setIsKeyFrame(entry.keyFrame()));
      case "boxes" -> message.setBoxes(boxes(index.boxes().get(entry.boxesIndex())));
      default -> throw new IllegalStateException("unknown channel: " + entry.channel());
    }
    return message.build();
  }

  private ByteString payload(RecordingIndex.Entry entry) {
    ByteBuffer buffer = ByteBuffer.allocate(entry.length());
    FileChannel channel = data;
    try {
      try {
        readFully(channel, buffer, entry.offset());
      } catch (ClosedByInterruptException e) {
        // This thread was interrupted, and that closed the channel under everyone. Open it again
        // for the others; this reader fails (whoever interrupted it wants it to stop).
        reopen(channel);
        throw e;
      } catch (ClosedChannelException e) {
        // Another reader was interrupted (before or during this read). Not this reader's doing:
        // read again from a fresh channel.
        buffer.clear();
        readFully(reopen(channel), buffer, entry.offset());
      }
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    buffer.flip();
    // The buffer is not touched again, so it can be wrapped without another copy.
    return com.google.protobuf.UnsafeByteOperations.unsafeWrap(buffer);
  }

  private static void readFully(FileChannel channel, ByteBuffer buffer, long offset) throws IOException {
    long position = offset;
    while (buffer.hasRemaining()) {
      int read = channel.read(buffer, position);
      if (read < 0) {
        throw new IOException("data.bin ends before offset " + position);
      }
      position += read;
    }
  }

  /**
   * Replaces a channel that an interrupt closed. Several readers can notice the same closed
   * channel at once: only the first opens a new one, the rest get that one. A recording that was
   * closed on purpose ({@link #close}) is not opened again.
   */
  private synchronized FileChannel reopen(FileChannel broken) throws IOException {
    if (closed) {
      throw new ClosedChannelException();
    }
    if (data == broken) {
      data = FileChannel.open(dataFile, StandardOpenOption.READ);
    }
    return data;
  }

  private static Boxes boxes(RecordingIndex.KeyframeBoxes keyframe) {
    Boxes.Builder boxes =
        Boxes.newBuilder().setTimeUs(keyframe.timestamp()).setSampleToken(keyframe.sampleToken());
    for (RecordingIndex.Annotation a : keyframe.annotations()) {
      boxes.addBoxes(
          Box.newBuilder()
              .setInstanceToken(a.instanceToken())
              .setCategory(a.category())
              .setCenter(vec3(a.translation()))
              .setSize(vec3(a.size()))
              .setRotation(quat(a.rotation())));
    }
    return boxes.build();
  }

  private static Pose pose(double[] translation, double[] rotation) {
    return Pose.newBuilder().setTranslation(vec3(translation)).setRotation(quat(rotation)).build();
  }

  private static Vec3 vec3(double[] v) {
    return Vec3.newBuilder().setX(v[0]).setY(v[1]).setZ(v[2]).build();
  }

  /** nuScenes order: w, x, y, z. */
  private static Quat quat(double[] q) {
    return Quat.newBuilder().setW(q[0]).setX(q[1]).setY(q[2]).setZ(q[3]).build();
  }

  @Override
  public synchronized void close() {
    closed = true;
    try {
      data.close();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
