/**
 * F14 — the connection to the replay server as a small state machine: connect,
 * notice when it is gone, wait, connect again, and put playback back where it was.
 *
 * The rule that makes reconnecting simple: this object remembers what the user
 * ASKED for (which scene, playing or paused, speed) and where playback last was.
 * Commands update that memory first and are sent only if a connection is open.
 * Whenever a connection opens — the first time or the tenth — the memory is
 * replayed to the server: Open, Seek to the last position, speed, Play. So a
 * dropped connection needs no special case: the same code path that starts
 * playback resumes it.
 *
 * Epochs: every Open and Seek gets the next number. `onEpoch` tells the owner to
 * forget what it holds for the older epoch (see `Inbox.setEpoch`), and whether
 * the scene is still the same one (a Seek) or another (an Open).
 *
 * Pure in the sense that matters for testing: the socket and the timer come in
 * through `deps`, so tests drive it with fakes — no network, no real time.
 */
import { DEFAULT_BACKOFF, retryDelayMs, type BackoffOptions } from './backoff';
import { encodeCommand } from './codec';
import type { Command } from './types';

/** The part of the browser's WebSocket this module uses. */
export type SocketLike = {
  binaryType: string;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
  send(data: Uint8Array): void;
  close(): void;
};

export type ConnectionState =
  | { status: 'idle' }
  | { status: 'connecting'; attempt: number }
  | { status: 'open' }
  /** Not connected; the next try is scheduled. `attempt` counts tries since the last working connection. */
  | { status: 'waiting'; attempt: number; retryInMs: number }
  | { status: 'stopped' };

export type ConnectionDeps = {
  createSocket(url: string): SocketLike;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(id: unknown): void;
  onState(state: ConnectionState): void;
  /** Raw bytes of one server message. */
  onBytes(bytes: Uint8Array): void;
  /**
   * A new epoch has started: forget what belongs to older ones. `sameScene`: it is a
   * jump inside the open scene (a Seek), so what is known ABOUT that scene still holds.
   */
  onEpoch(epoch: number, sameScene: boolean): void;
  backoff?: BackoffOptions;
};

type Desired = {
  scene: string | null;
  playing: boolean;
  speed: number;
  /** Where playback last was (from the server's clock). Null: at the scene's start. */
  positionUs: number | null;
};

export class ReplayConnection {
  private socket: SocketLike | null = null;
  private timer: unknown = null;
  private attempt = 0;
  private epoch = 0;
  private stopped = false;
  private state: ConnectionState = { status: 'idle' };
  private readonly desired: Desired = { scene: null, playing: false, speed: 1, positionUs: null };

  constructor(
    private readonly url: string,
    private readonly deps: ConnectionDeps,
  ) {}

  currentState(): ConnectionState {
    return this.state;
  }

  currentEpoch(): number {
    return this.epoch;
  }

  /** Starts connecting (and keeps reconnecting until `stop`). */
  start(): void {
    this.stopped = false;
    this.connect();
  }

  /** Closes the connection and stops retrying. */
  stop(): void {
    this.stopped = true;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    this.timer = null;
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.onerror = null;
      socket.onmessage = null;
      socket.close();
    }
    this.setState({ status: 'stopped' });
  }

  // --- what the user asks for ---------------------------------------------------------------

  open(scene: string): void {
    this.desired.scene = scene;
    this.desired.playing = false;
    this.desired.positionUs = null;
    this.sendNow({ type: 'open', scene, epoch: this.nextEpoch(false) });
  }

  play(): void {
    this.desired.playing = true;
    this.sendNow({ type: 'play' });
  }

  pause(): void {
    this.desired.playing = false;
    this.sendNow({ type: 'pause' });
  }

  seek(timeUs: number): void {
    this.desired.positionUs = timeUs;
    this.sendNow({ type: 'seek', timeUs, epoch: this.nextEpoch(true) });
  }

  setSpeed(speed: number): void {
    this.desired.speed = speed;
    this.sendNow({ type: 'speed', speed });
  }

  // --- what the server reports --------------------------------------------------------------

  /** The server's playback position, from its clock message: where to resume after a reconnect. */
  notePosition(timeUs: number): void {
    this.desired.positionUs = timeUs;
  }

  /** The recording reached its end: the server paused, so "playing" is no longer what is wanted. */
  noteEnded(): void {
    this.desired.playing = false;
  }

  // --- internals ----------------------------------------------------------------------------

  private nextEpoch(sameScene: boolean): number {
    this.epoch += 1;
    this.deps.onEpoch(this.epoch, sameScene);
    return this.epoch;
  }

  private sendNow(command: Command): void {
    if (this.socket && this.state.status === 'open') {
      this.socket.send(encodeCommand(command));
    }
    // Not open: the command already changed `desired`; it is replayed when a connection opens.
  }

  private connect(): void {
    if (this.stopped) return;
    this.timer = null;
    this.setState({ status: 'connecting', attempt: this.attempt });
    let socket: SocketLike;
    try {
      socket = this.deps.createSocket(this.url);
    } catch {
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    socket.binaryType = 'arraybuffer';
    let gone = false;
    const lost = () => {
      if (gone || this.socket !== socket) return;
      gone = true;
      this.socket = null;
      this.scheduleRetry();
    };
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.setState({ status: 'open' });
      this.restore();
    };
    socket.onmessage = (event) => {
      if (this.socket !== socket || !(event.data instanceof ArrayBuffer)) return;
      // A message means the connection really works: the next failure starts the waits over.
      this.attempt = 0;
      this.deps.onBytes(new Uint8Array(event.data));
    };
    socket.onclose = lost;
    socket.onerror = lost;
  }

  /** Replays what was asked for onto a fresh connection. */
  private restore(): void {
    const { scene, positionUs, speed, playing } = this.desired;
    if (!scene || !this.socket) return;
    const send = (command: Command) => this.socket?.send(encodeCommand(command));
    send({ type: 'open', scene, epoch: this.nextEpoch(false) });
    if (positionUs !== null) send({ type: 'seek', timeUs: positionUs, epoch: this.nextEpoch(true) });
    if (speed !== 1) send({ type: 'speed', speed });
    if (playing) send({ type: 'play' });
  }

  private scheduleRetry(): void {
    if (this.stopped) return;
    this.attempt += 1;
    const retryInMs = retryDelayMs(this.attempt, this.deps.backoff ?? DEFAULT_BACKOFF);
    this.setState({ status: 'waiting', attempt: this.attempt, retryInMs });
    this.timer = this.deps.setTimer(() => this.connect(), retryInMs);
  }

  private setState(state: ConnectionState): void {
    this.state = state;
    this.deps.onState(state);
  }
}
