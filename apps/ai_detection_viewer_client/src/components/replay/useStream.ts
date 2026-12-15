'use client';

/**
 * (F14) The Stream mode's state for React: connection, scene, clock and the
 * numbers of the stream panel — things that change a few times a second.
 *
 * The 20-per-second path (points, boxes, photos) does not pass through here; the
 * 3D layers read it from `source` directly (see `stream-source.ts`).
 *
 * The worker lives only while the mode is on: entering Stream starts it, leaving
 * stops it (and the server's connection with it).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConnectionState } from '@/lib/replay/connection';
import type { WorkerStats } from '@/lib/replay/messages';
import { isLocalServer, sceneListUrl, whyUnreachable, type Unreachable } from '@/lib/replay/server-address';
import type { SceneInfo } from '@/lib/replay/types';
import { StreamSource, type ShownSnapshot } from './stream-source';

/**
 * Where the replay server is. Overridable at build time (the public site points at its deployed
 * server); the default is a server on this machine. An empty value counts as not set.
 */
export const REPLAY_URL = process.env.NEXT_PUBLIC_REPLAY_URL || 'ws://localhost:9090/replay';

/** How often the panels are refreshed from the fast path, ms. */
const PANEL_REFRESH_MS = 250;

export type StreamClock = {
  timeUs: number;
  playing: boolean;
  speed: number;
  serverDroppedLidar: number;
  serverDroppedCamera: number;
};

export type StreamController = {
  /** Null while the mode is off. */
  source: StreamSource | null;
  url: string;
  connection: ConnectionState;
  /** True once a connection has delivered a scene in this visit (so "gone" means "lost", not "never there"). */
  everConnected: boolean;
  scene: SceneInfo | null;
  /** Scenes the server has a recording of. */
  serverScenes: string[];
  clock: StreamClock | null;
  stats: WorkerStats | null;
  shown: ShownSnapshot | null;
  ended: boolean;
  /** The server's last error message, if any. */
  error: string | null;
  /**
   * The server has sent all it may send today (its daily limit): it delivers no sweeps or photos
   * until tomorrow. Set by the server's refusal, cleared when a new jump starts or playback runs.
   */
  dailyLimit: boolean;
  /** While nothing has connected yet: why, as far as the browser can tell. */
  unreachable: Unreachable;
  /** Times the connection was lost and came back. */
  reconnects: number;
  play(): void;
  pause(): void;
  seek(timeUs: number): void;
  setSpeed(speed: number): void;
  openScene(name: string): void;
};

/**
 * @param startUs (F14 follow-up) The moment the keyframe view shows in `preferredScene` (µs), or
 *   null. Read once, when the mode is entered: the stream opens there, paused, instead of at the
 *   scene's start. It is a moment of THAT scene, so it is dropped whenever another scene is opened.
 */
export function useStream(
  enabled: boolean,
  preferredScene: string | null,
  selectedId: string | null,
  startUs: number | null = null,
): StreamController {
  const [source, setSource] = useState<StreamSource | null>(null);
  const [connection, setConnection] = useState<ConnectionState>({ status: 'idle' });
  const [everConnected, setEverConnected] = useState(false);
  const [scene, setScene] = useState<SceneInfo | null>(null);
  const [serverScenes, setServerScenes] = useState<string[]>([]);
  const [clock, setClock] = useState<StreamClock | null>(null);
  const [stats, setStats] = useState<WorkerStats | null>(null);
  const [shown, setShown] = useState<ShownSnapshot | null>(null);
  const [ended, setEnded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState(false);
  /** Did the server's scene list (plain HTTP) answer while the WebSocket could not connect? */
  const [answersHttp, setAnswersHttp] = useState<boolean | null>(null);
  const [reconnects, setReconnects] = useState(0);
  const requestedScene = useRef<string | null>(null);
  const wasOpen = useRef(false);
  const preferred = useRef(preferredScene);
  preferred.current = preferredScene;
  const start = useRef(startUs);
  start.current = startUs;

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    wasOpen.current = false;
    const created = new StreamSource(REPLAY_URL, (m) => {
      if (!alive) return;
      switch (m.type) {
        case 'state':
          setConnection(m.state);
          if (m.state.status === 'open') {
            if (wasOpen.current) setReconnects((n) => n + 1);
            wasOpen.current = true;
            // Which recordings does this server have? (Also tells us the scene we asked for exists.)
            fetch(sceneListUrl(REPLAY_URL))
              .then((r) => (r.ok ? r.json() : []))
              .then((list: { name: string }[]) => {
                if (!alive) return;
                const names = list.map((s) => s.name);
                setServerScenes(names);
                if (names.length > 0 && requestedScene.current && !names.includes(requestedScene.current)) {
                  requestedScene.current = names[0];
                  created.post({ type: 'open', scene: names[0] });
                }
              })
              .catch(() => undefined);
          } else if (m.state.status === 'waiting' && !wasOpen.current && !isLocalServer(REPLAY_URL)) {
            // A public server took no connection. The WebSocket does not say why, so ask its plain
            // HTTP side: an answer means the server is there but full; none means it is away.
            fetch(sceneListUrl(REPLAY_URL))
              .then((r) => r.ok)
              .catch(() => false)
              .then((ok) => {
                if (alive) setAnswersHttp(ok);
              });
          }
          break;
        case 'scene':
          setScene(m.info);
          setEverConnected(true);
          setEnded(false);
          setError(null);
          break;
        case 'epoch':
          setEnded(false);
          // A new jump: if the limit still holds, the server says so again for this one.
          setDailyLimit(false);
          break;
        case 'clock':
          setClock(m);
          if (m.playing) setDailyLimit(false);
          break;
        case 'end':
          setEnded(true);
          break;
        case 'error':
          setError(m.message);
          if (m.reason === 'daily-limit') setDailyLimit(true);
          break;
        case 'stats':
          setStats(m);
          break;
      }
    });
    setSource(created);
    const first = preferred.current ?? 'scene-0916';
    requestedScene.current = first;
    created.post({ type: 'open', scene: first });
    // (F14 follow-up) Enter at the moment the keyframe view was showing. The seek follows the open
    // at once: the connection remembers both and sends them in this order when it opens
    // (`ReplayConnection.restore`). If the server turns out not to have this scene, the open of
    // its first scene (above) forgets the moment — a time of one scene means nothing in another.
    if (preferred.current !== null && start.current !== null) {
      created.post({ type: 'seek', timeUs: start.current });
    }
    const timer = setInterval(() => setShown(created.snapshot(performance.now())), PANEL_REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(timer);
      created.dispose();
      setSource(null);
      setConnection({ status: 'idle' });
      setEverConnected(false);
      setScene(null);
      setClock(null);
      setStats(null);
      setShown(null);
      setEnded(false);
      setError(null);
      setDailyLimit(false);
      setAnswersHttp(null);
      setReconnects(0);
    };
  }, [enabled]);

  // The app's one selected object, told to the fast path so it can highlight it.
  useEffect(() => {
    source?.select(selectedId);
  }, [source, selectedId]);

  const play = useCallback(() => source?.post({ type: 'play' }), [source]);
  const pause = useCallback(() => source?.post({ type: 'pause' }), [source]);
  const seek = useCallback((timeUs: number) => source?.post({ type: 'seek', timeUs }), [source]);
  const setSpeed = useCallback((speed: number) => source?.post({ type: 'speed', speed }), [source]);
  const openScene = useCallback(
    (name: string) => {
      requestedScene.current = name;
      source?.post({ type: 'open', scene: name });
    },
    [source],
  );

  return useMemo(
    () => ({
      source, url: REPLAY_URL, connection, everConnected, scene, serverScenes, clock, stats, shown, ended, error, dailyLimit,
      unreachable: whyUnreachable(REPLAY_URL, answersHttp), reconnects, play, pause, seek, setSpeed, openScene,
    }),
    [source, connection, everConnected, scene, serverScenes, clock, stats, shown, ended, error, dailyLimit, answersHttp, reconnects, play, pause, seek, setSpeed, openScene],
  );
}
