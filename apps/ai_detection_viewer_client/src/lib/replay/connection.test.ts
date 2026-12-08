import { fromBinary } from '@bufbuild/protobuf';
import { describe, expect, it } from 'vitest';
import { ReplayConnection, type ConnectionState, type SocketLike } from './connection';
import { ClientMessageSchema } from './gen/replay/v1/replay_pb';

/** A stand-in for the browser's WebSocket: the test opens it, closes it and reads what was sent. */
class FakeSocket implements SocketLike {
  binaryType = '';
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  closedByUs = false;

  send(data: Uint8Array): void {
    const command = fromBinary(ClientMessageSchema, data).command;
    const v = command.value as Record<string, unknown> | undefined;
    switch (command.case) {
      case 'open':
        this.sent.push(`open ${v?.scene} #${v?.epoch}`);
        break;
      case 'seek':
        this.sent.push(`seek ${v?.timeUs} #${v?.epoch}`);
        break;
      case 'setSpeed':
        this.sent.push(`speed ${v?.speed}`);
        break;
      default:
        this.sent.push(String(command.case));
    }
  }

  close(): void {
    this.closedByUs = true;
  }
}

function harness() {
  const sockets: FakeSocket[] = [];
  const states: ConnectionState[] = [];
  const timers: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  const epochs: number[] = [];
  /** The same epochs, with what kind each is: `open` (another scene) or `seek` (the same scene). */
  const epochKinds: string[] = [];
  const bytes: Uint8Array[] = [];
  let refuse = false;
  const connection = new ReplayConnection('ws://test/replay', {
    createSocket: () => {
      if (refuse) throw new Error('blocked');
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
    setTimer: (fn, ms) => {
      const timer = { fn, ms, cancelled: false };
      timers.push(timer);
      return timer;
    },
    clearTimer: (id) => {
      (id as { cancelled: boolean }).cancelled = true;
    },
    onState: (s) => states.push(s),
    onBytes: (b) => bytes.push(b),
    onEpoch: (e, sameScene) => {
      epochs.push(e);
      epochKinds.push(`${sameScene ? 'seek' : 'open'} #${e}`);
    },
  });
  return {
    connection,
    sockets,
    states,
    timers,
    epochs,
    epochKinds,
    bytes,
    last: () => sockets[sockets.length - 1],
    /** Runs the newest scheduled retry. */
    fire: () => {
      const timer = timers[timers.length - 1];
      if (!timer.cancelled) timer.fn();
    },
    refuse: (value: boolean) => {
      refuse = value;
    },
    message: (socket: FakeSocket) => socket.onmessage?.({ data: new ArrayBuffer(1) }),
  };
}

describe('ReplayConnection', () => {
  it('connects, and sends commands once it is open', () => {
    const h = harness();
    h.connection.start();
    expect(h.states).toEqual([{ status: 'connecting', attempt: 0 }]);
    expect(h.last().binaryType).toBe('arraybuffer');

    h.last().onopen?.();
    h.connection.open('scene-0916');
    h.connection.play();

    expect(h.states.at(-1)).toEqual({ status: 'open' });
    expect(h.last().sent).toEqual(['open scene-0916 #1', 'play']);
  });

  it('every open and seek starts a new epoch and says so', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    h.connection.open('scene-0916');
    h.connection.seek(5_000_000);
    h.connection.seek(9_000_000);
    h.connection.play();
    h.connection.setSpeed(2);

    expect(h.epochs).toEqual([1, 2, 3]);
    expect(h.connection.currentEpoch()).toBe(3);
    expect(h.last().sent).toEqual(['open scene-0916 #1', 'seek 5000000 #2', 'seek 9000000 #3', 'play', 'speed 2']);
  });

  it('commands given before the connection is open are not lost: they are replayed when it opens', () => {
    const h = harness();
    h.connection.start();
    h.connection.open('scene-0916');
    h.connection.setSpeed(2);
    h.connection.play();
    expect(h.last().sent).toEqual([]);

    h.last().onopen?.();

    expect(h.last().sent).toEqual(['open scene-0916 #2', 'speed 2', 'play']);
  });

  // (F14 follow-up) Stream is entered at the moment the keyframe view was showing: the screen
  // sends Open and then Seek at once, usually before the socket is open.
  it('an open and a seek given before the connection is open arrive in that order, paused', () => {
    const h = harness();
    h.connection.start();
    h.connection.open('scene-0916');
    h.connection.seek(1538984237446737);
    expect(h.last().sent).toEqual([]);

    h.last().onopen?.();

    // Open first (a seek means nothing to the server before a scene is open), no Play.
    expect(h.last().sent).toEqual(['open scene-0916 #3', 'seek 1538984237446737 #4']);
    // The owner is told which epochs keep the scene: the seeks do, the opens do not.
    expect(h.epochKinds).toEqual(['open #1', 'seek #2', 'open #3', 'seek #4']);
  });

  it('a start moment survives a failed first attempt: it is sent once a connection does open', () => {
    const h = harness();
    h.connection.start();
    h.connection.open('scene-0916');
    h.connection.seek(1538984237446737);
    h.last().onclose?.(); // no server yet
    h.fire();

    h.last().onopen?.();

    expect(h.sockets).toHaveLength(2);
    expect(h.last().sent).toEqual(['open scene-0916 #3', 'seek 1538984237446737 #4']);
  });

  it('opening another scene forgets the moment: the new scene starts at its beginning', () => {
    const h = harness();
    h.connection.start();
    h.connection.open('scene-0916');
    h.connection.seek(1538984237446737);
    // The server turned out not to have that scene, so the screen opens the first one it has.
    h.connection.open('scene-0061');

    h.last().onopen?.();

    expect(h.last().sent).toEqual(['open scene-0061 #4']);
  });

  it('when the connection drops it waits, reconnects, and puts playback back where it was', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    h.connection.open('scene-0916');
    h.connection.setSpeed(2);
    h.connection.play();
    h.message(h.last());
    h.connection.notePosition(7_350_000); // the server's clock said so

    h.last().onclose?.();

    expect(h.states.at(-1)).toEqual({ status: 'waiting', attempt: 1, retryInMs: 1000 });
    h.fire();
    expect(h.states.at(-1)).toEqual({ status: 'connecting', attempt: 1 });
    expect(h.sockets).toHaveLength(2);
    h.last().onopen?.();

    // Open the scene again, jump to where it was, same speed, keep playing — each with a fresh epoch.
    expect(h.last().sent).toEqual(['open scene-0916 #2', 'seek 7350000 #3', 'speed 2', 'play']);
    expect(h.epochs).toEqual([1, 2, 3]);
  });

  it('a paused session comes back paused', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    h.connection.open('scene-0916');
    h.connection.play();
    h.connection.pause();
    h.connection.notePosition(2_000_000);
    h.last().onclose?.();
    h.fire();
    h.last().onopen?.();

    expect(h.last().sent).toEqual(['open scene-0916 #2', 'seek 2000000 #3']);
  });

  it('after the recording ended it does not ask to play again on reconnect', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    h.connection.open('scene-0916');
    h.connection.play();
    h.connection.notePosition(19_900_000);
    h.connection.noteEnded();
    h.last().onerror?.();
    h.fire();
    h.last().onopen?.();

    expect(h.last().sent).toEqual(['open scene-0916 #2', 'seek 19900000 #3']);
  });

  it('with the server gone the waits grow: 1 s, 2 s, 4 s, 8 s, then 10 s each time', () => {
    const h = harness();
    h.connection.start();
    const waits: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      h.last().onerror?.();
      const state = h.states.at(-1);
      if (state?.status === 'waiting') waits.push(state.retryInMs);
      h.fire();
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 10_000, 10_000]);
  });

  it('a connection that delivered a message resets the waits; one that only opened does not', () => {
    const h = harness();
    h.connection.start();
    h.last().onerror?.();
    h.fire();
    h.last().onerror?.();
    h.fire(); // attempt 2 so far

    // It opens but dies before any message arrives (for example the server refuses the page).
    h.last().onopen?.();
    h.last().onclose?.();
    expect(h.states.at(-1)).toEqual({ status: 'waiting', attempt: 3, retryInMs: 4000 });
    h.fire();

    // This one works.
    h.last().onopen?.();
    h.message(h.last());
    h.last().onclose?.();
    expect(h.states.at(-1)).toEqual({ status: 'waiting', attempt: 1, retryInMs: 1000 });
  });

  it('error and close for the same socket count once', () => {
    const h = harness();
    h.connection.start();
    h.last().onerror?.();
    h.last().onclose?.();
    expect(h.states.filter((s) => s.status === 'waiting')).toHaveLength(1);
    expect(h.timers).toHaveLength(1);
  });

  it('a socket that cannot even be created is a failed attempt, not a crash', () => {
    const h = harness();
    h.refuse(true);
    h.connection.start();
    expect(h.states.at(-1)).toEqual({ status: 'waiting', attempt: 1, retryInMs: 1000 });
    h.refuse(false);
    h.fire();
    expect(h.sockets).toHaveLength(1);
  });

  it('passes server bytes on, and ignores anything that is not binary', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    h.last().onmessage?.({ data: new Uint8Array([1, 2, 3]).buffer });
    h.last().onmessage?.({ data: 'text' });
    expect(h.bytes.map((b) => Array.from(b))).toEqual([[1, 2, 3]]);
  });

  it('stop closes the socket, cancels the retry and stays stopped', () => {
    const h = harness();
    h.connection.start();
    h.last().onopen?.();
    const first = h.last();
    h.connection.stop();
    expect(first.closedByUs).toBe(true);
    expect(h.states.at(-1)).toEqual({ status: 'stopped' });
    // A late event from the closed socket changes nothing.
    first.onclose?.();
    expect(h.timers).toHaveLength(0);

    const h2 = harness();
    h2.connection.start();
    h2.last().onerror?.();
    h2.connection.stop();
    expect(h2.timers[0].cancelled).toBe(true);
    h2.timers[0].fn(); // even if the timer fires anyway
    expect(h2.sockets).toHaveLength(1);
  });

  it('events from an old socket do not disturb the new one', () => {
    const h = harness();
    h.connection.start();
    const old = h.last();
    old.onerror?.();
    h.fire();
    h.last().onopen?.();

    old.onclose?.();
    old.onmessage?.({ data: new ArrayBuffer(1) });

    expect(h.states.at(-1)).toEqual({ status: 'open' });
    expect(h.bytes).toHaveLength(0);
  });
});
