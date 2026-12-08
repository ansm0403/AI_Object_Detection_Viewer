package viewer.replay.recording;

import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * The recordings this server can replay: one folder per scene under {@code replay.data-dir}, each
 * holding {@code index.json} and {@code data.bin} (made by {@code scripts/prep_replay.py}).
 *
 * <p>A recording is opened the first time it is asked for and then kept (its index is about 1 MB).
 * Nothing is ever written.
 *
 * <p>In NestJS terms: an {@code @Injectable()} service with one instance for the whole app.
 */
@Component
public class RecordingLibrary {

  private static final Logger log = LoggerFactory.getLogger(RecordingLibrary.class);

  private final Path dataDir;
  private final JsonMapper json = JsonMapper.builder().build();
  private final Map<String, Recording> open = new ConcurrentHashMap<>();

  public RecordingLibrary(@Value("${replay.data-dir}") String dataDir) {
    this.dataDir = Path.of(dataDir);
    log.info("Recordings are read from {} ({} found)", this.dataDir, sceneNames().size());
  }

  /** Names of the scenes that have both files, sorted. Empty when the folder does not exist. */
  public List<String> sceneNames() {
    if (!Files.isDirectory(dataDir)) {
      return List.of();
    }
    try (Stream<Path> children = Files.list(dataDir)) {
      return children
          .filter(Files::isDirectory)
          .filter(dir -> Files.isRegularFile(dir.resolve("index.json")))
          .filter(dir -> Files.isRegularFile(dir.resolve("data.bin")))
          .map(dir -> dir.getFileName().toString())
          .sorted()
          .toList();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  /**
   * The recording of a scene, or empty when there is none by that name. The name is matched
   * against the folder listing, so it can never point outside the data folder.
   *
   * @throws UnreadableRecordingException when the folder is there but its bundle cannot be used
   *     (broken JSON, another format version, messages out of order, missing fields)
   */
  public Optional<Recording> find(String scene) {
    if (!sceneNames().contains(scene)) {
      return Optional.empty();
    }
    return Optional.of(open.computeIfAbsent(scene, this::load));
  }

  /** The scenes of {@link #sceneNames()} that can actually be opened. Broken ones are logged. */
  public List<Recording> usableRecordings() {
    List<Recording> usable = new ArrayList<>();
    for (String scene : sceneNames()) {
      try {
        find(scene).ifPresent(usable::add);
      } catch (UnreadableRecordingException e) {
        log.warn("Skipping {}: {}", scene, e.getCause() == null ? e.getMessage() : e.getCause().toString());
      }
    }
    return usable;
  }

  private Recording load(String scene) {
    Path dir = dataDir.resolve(scene);
    try {
      RecordingIndex index = json.readValue(dir.resolve("index.json").toFile(), RecordingIndex.class);
      if (!RecordingIndex.FORMAT.equals(index.format())) {
        throw new IllegalStateException(
            "unsupported bundle format " + index.format() + " (re-run prep_replay.py)");
      }
      if (index.scene() == null
          || index.lidar() == null
          || index.camera() == null
          || index.boxes() == null
          || index.messages() == null) {
        throw new IllegalStateException("index.json is missing required fields");
      }
      Recording recording = new Recording(index, dir.resolve("data.bin"));
      log.info("Opened {} ({} messages)", scene, index.messages().size());
      return recording;
    } catch (RuntimeException e) {
      // Nothing is cached, so a bundle that is re-made by prep_replay.py works on the next try.
      throw new UnreadableRecordingException(scene, e);
    }
  }

  @PreDestroy
  public void closeAll() {
    open.values().forEach(Recording::close);
  }
}
