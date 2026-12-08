package viewer.replay.web;

import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import viewer.replay.recording.Recording;
import viewer.replay.recording.RecordingIndex;
import viewer.replay.recording.RecordingLibrary;

/**
 * {@code GET /api/scenes} — which recordings this server has. The browser asks once, before it opens
 * the WebSocket, to fill its scene picker (and to find out whether the server is there at all).
 *
 * <p>In NestJS terms: a {@code @Controller('api')} with one {@code @Get('scenes')} method; the
 * returned records are serialised to JSON by the framework.
 */
@RestController
public class SceneController {

  /**
   * @param durationSeconds length of the recording
   * @param sweeps LiDAR sweeps in it
   * @param photos camera photos in it
   * @param keyframes moments with hand-made labels
   */
  public record SceneSummary(
      String name, String description, double durationSeconds, int sweeps, int photos, int keyframes) {}

  private final RecordingLibrary library;

  public SceneController(RecordingLibrary library) {
    this.library = library;
  }

  @GetMapping("/api/scenes")
  public List<SceneSummary> scenes() {
    // Only the ones that can be opened: one broken bundle must not take the whole list down.
    return library.usableRecordings().stream().map(SceneController::summary).toList();
  }

  private static SceneSummary summary(Recording recording) {
    RecordingIndex index = recording.index();
    // The playable length (see Timeline.startUs), the same range SceneInfo reports.
    double seconds = (recording.timeline().endUs() - recording.timeline().startUs()) / 1_000_000.0;
    return new SceneSummary(
        index.scene().name(),
        index.scene().description(),
        Math.round(seconds * 1000) / 1000.0,
        index.lidar().sweeps(),
        index.camera().photos(),
        index.boxes().size());
  }
}
