package viewer.replay.recording;

/**
 * A scene folder exists but its bundle cannot be used: broken JSON, another format version, messages
 * out of order, missing fields. The cause says which; the message is safe to log.
 */
public class UnreadableRecordingException extends RuntimeException {

  public UnreadableRecordingException(String scene, Throwable cause) {
    super("The recording \"" + scene + "\" cannot be opened", cause);
  }
}
