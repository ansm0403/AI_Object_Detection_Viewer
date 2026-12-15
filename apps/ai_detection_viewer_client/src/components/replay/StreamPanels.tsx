'use client';

/**
 * (F14) The panes of the Stream mode around the 3D view: the row under the top
 * bar, the stream's numbers (left), the photo, the selected object, the time bar,
 * the connection chip, and the cover shown when there is no server.
 *
 * They only show what `useStream` reports; no stream logic lives here.
 *
 * Wording follows F12: names (buttons, headings, terms) stay English in both
 * languages, sentences are written twice. One exception, asked for by the user
 * (2026-12-08): the left pane's heading reads "스트리밍" in Korean.
 *
 * Honesty (Immutable Rule #6) on every pane: this is a RECORDED drive being
 * replayed — never called live — and a box that is not a label of the very
 * moment on screen says so.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { LanguageButton, useTr } from '@/components/language';
import { PANEL_CLASS, PanelHeader, ViewerLabel } from '@/components/workspace';
import { mapCategory } from '@/lib/nuscenes/parser';
import { serverLabel } from '@/lib/replay/server-address';
import type { StreamController } from './useStream';

const SPEEDS = [0.5, 1, 2] as const;

/**
 * A screen recording of the mode with a replay server running, for visitors of a site that has
 * none (`public/demo/stream.webm`, made by `scripts/guide/record_stream_demo.js`).
 */
const STREAM_DEMO_VIDEO = '/demo/stream.webm';

const secondsOf = (stream: StreamController, timeUs: number | null | undefined): number | null =>
  stream.scene && timeUs !== null && timeUs !== undefined ? (timeUs - stream.scene.startTimeUs) / 1e6 : null;
const fmt = (seconds: number | null, digits = 2): string => (seconds === null ? '—' : seconds.toFixed(digits));

function Chip({ tone, children, title }: { tone: 'ok' | 'warn' | 'bad' | 'info'; children: ReactNode; title?: string }) {
  const tones = {
    ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    warn: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    bad: 'border-red-500/40 bg-red-500/10 text-red-300',
    info: 'border-sky-500/40 bg-sky-500/10 text-sky-300',
  } as const;
  return (
    <span title={title} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] whitespace-nowrap ${tones[tone]}`}>
      {children}
    </span>
  );
}

/** Top bar, right end: is the replay server there? */
export function StreamStatus({ stream }: { stream: StreamController }) {
  const t = useTr();
  const c = stream.connection;
  const host = serverLabel(stream.url);
  if (c.status === 'open') {
    return (
      <span data-part="stream-status" data-status="open">
        <Chip tone="ok" title={stream.url}>● Server · {host}</Chip>
      </span>
    );
  }
  const retry = c.status === 'waiting' ? Math.round(c.retryInMs / 1000) : null;
  const attempt = c.status === 'waiting' || c.status === 'connecting' ? c.attempt : 0;
  return (
    <span data-part="stream-status" data-status={stream.everConnected ? 'lost' : 'none'}>
      <Chip tone={stream.everConnected ? 'warn' : 'bad'} title={stream.url}>
        ●{' '}
        {stream.everConnected
          ? t('Connection lost', '연결이 끊겼습니다')
          : t('No replay server', '재생 서버에 연결할 수 없습니다')}
        {retry !== null
          ? t(` · retry in ${retry} s (try ${attempt})`, ` · ${retry}초 뒤 다시 (${attempt}번째)`)
          : t(' · connecting…', ' · 연결하는 중…')}
      </Chip>
    </span>
  );
}

/** The row under the top bar: what is being replayed, and that it is a recording. */
export function StreamBar({ stream }: { stream: StreamController }) {
  const t = useTr();
  const scene = stream.scene;
  const duration = scene ? (scene.endTimeUs - scene.startTimeUs) / 1e6 : null;
  return (
    <div data-part="stream-bar" className="flex h-full items-center gap-3 px-4 py-2 lg:py-0 border-b border-zinc-800 min-w-0 overflow-hidden">
      <Chip tone="info">RECORDED DRIVE</Chip>
      <span className="text-xs text-zinc-200 whitespace-nowrap">{scene?.name ?? '—'}</span>
      {/* Below 640 px (far under the supported 1024) only the chip and the scene name fit. */}
      <span className="hidden sm:inline text-xs text-zinc-400 tabular-nums whitespace-nowrap">
        {duration !== null ? `${duration.toFixed(2)} s` : '—'} · LiDAR 20 Hz · camera 12 Hz · labels 2 Hz
      </span>
      <StreamCredit />
      <span className="flex-1" />
      {/* Below 1280 px the sentence would wrap the row (measured on the mockup); it is in the chip's place then. */}
      <span className="hidden xl:inline text-xs text-zinc-400 truncate">
        {t(
          'A recorded drive, replayed at its original pace. Not live data from a moving car.',
          '녹화한 주행을 원래 속도로 다시 보내는 화면입니다. 달리는 차의 실시간 데이터가 아닙니다.',
        )}
      </span>
    </div>
  );
}

/**
 * Whose data this is, and under which licence — on the screen that sends the recording itself.
 * nuScenes is shared under CC BY-NC-SA 4.0: credit, the licence and a note that the data was
 * changed belong next to it (README "데이터 출처 · 라이선스" has the long form).
 */
function StreamCredit() {
  const t = useTr();
  const link = 'underline decoration-zinc-600 underline-offset-2 hover:text-zinc-300';
  return (
    <span
      data-part="stream-credit"
      className="hidden md:inline text-[11px] text-zinc-500 whitespace-nowrap"
      title={t(
        'Data: nuScenes v1.0-mini (Motional), CC BY-NC-SA 4.0, non-commercial use. Modified: points rounded to 1 cm, photos resized. This project is not affiliated with or endorsed by Motional.',
        '데이터: nuScenes v1.0-mini (Motional), CC BY-NC-SA 4.0, 비상업적 이용. 가공함: 점은 1cm 단위로 깎고 사진은 줄였습니다. 이 프로젝트는 Motional과 무관하며 승인이나 후원을 받지 않았습니다.',
      )}
    >
      Data:{' '}
      <a href="https://www.nuscenes.org/nuscenes" target="_blank" rel="noreferrer" className={link}>
        nuScenes
      </a>{' '}
      ·{' '}
      <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noreferrer" className={link}>
        CC BY-NC-SA 4.0
      </a>{' '}
      · modified
    </span>
  );
}

function Row({ name, value, note, tone }: { name: string; value: string; note?: string; tone?: 'warn' }) {
  return (
    <div className="flex items-baseline justify-between gap-2 px-3 py-1.5 border-b border-zinc-800">
      <span className="text-xs text-zinc-400 whitespace-nowrap">{name}</span>
      <span className={`text-xs tabular-nums whitespace-nowrap ${tone === 'warn' ? 'text-amber-300' : 'text-zinc-100'}`}>
        {value}
        {note && <span className="hidden xl:inline ml-1.5 text-[11px] text-zinc-500">{note}</span>}
      </span>
    </div>
  );
}

/** Left pane: the stream's own numbers — what arrived, what was drawn, what was left out. */
export function StreamPanel({ stream }: { stream: StreamController }) {
  const t = useTr();
  const { stats, shown, clock } = stream;
  const connected = stream.connection.status === 'open';
  const behindMs = shown?.timeUs && clock && clock.playing ? Math.max(0, (clock.timeUs - shown.timeUs) / 1000) : null;
  const photoMs = shown?.photoOffsetUs !== null && shown?.photoOffsetUs !== undefined ? shown.photoOffsetUs / 1000 : null;
  return (
    <div
      data-part="stream-panel"
      // For the check scripts: the exact numbers behind the rounded ones shown below.
      data-drawn-total={shown?.drawnTotal ?? 0}
      data-points={shown?.points ?? 0}
      data-box-source={shown?.boxSource ?? 'none'}
      data-box-count={shown?.boxCount ?? 0}
      data-time-us={shown?.timeUs ?? ''}
      data-dropped-render={shown?.droppedAtRender ?? 0}
      data-dropped-worker={stats?.droppedLidar ?? 0}
      data-dropped-server={clock?.serverDroppedLidar ?? 0}
      data-ended={stream.ended}
      className={`flex h-full w-full flex-col ${PANEL_CLASS}`}
    >
      <PanelHeader title={t('STREAM', '스트리밍')}>
        <span className="text-[11px] text-zinc-500 truncate">{t('last second', '지난 1초')}</span>
      </PanelHeader>
      {!stream.everConnected ? (
        <p className="px-3 py-3 text-xs leading-relaxed text-zinc-500">
          {t(
            'Once connected, this shows what arrived, what was drawn and what was left out.',
            '연결되면 여기에 받은 수, 그린 수, 버린 수가 보입니다.',
          )}
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Row
            name="Received"
            value={`${(stats?.lidarPerSecond ?? 0).toFixed(1)} /s`}
            note={stats ? `${(stats.bytesPerSecond / 1e6).toFixed(1)} MB/s` : undefined}
            tone={connected ? undefined : 'warn'}
          />
          <Row name="Drawn" value={`${(shown?.drawnPerSecond ?? 0).toFixed(1)} /s`} note={shown ? `${shown.points.toLocaleString()} pts` : undefined} />
          <Row
            name="Dropped here"
            value={String((stats?.droppedLidar ?? 0) + (shown?.droppedAtRender ?? 0))}
            note={t('screen could not keep up', '화면이 못 따라가 버린 수')}
          />
          <Row name="Dropped by server" value={String(clock?.serverDroppedLidar ?? 0)} note={t('connection too slow', '연결이 느려 버린 수')} />
          <Row name="Behind" value={behindMs === null ? '—' : `${behindMs.toFixed(0)} ms`} note={t('the server’s clock', '서버 시계보다')} />
          <Row
            name="Photo"
            value={photoMs === null ? '—' : `${photoMs > 0 ? '+' : photoMs < 0 ? '−' : ''}${Math.abs(photoMs).toFixed(0)} ms`}
            note={photoMs === null ? undefined : photoMs <= 0 ? t('taken before the sweep', 'LiDAR보다 먼저 찍힘') : t('taken after the sweep', 'LiDAR보다 나중에 찍힘')}
          />
          <Row
            name="Point buffers"
            value={stats ? `${stats.poolPairs} × ${(stats.poolBytes / stats.poolPairs / 1e6).toFixed(1)} MB` : '—'}
            note={t('fixed', '고정')}
          />
          <Row name="Reconnects" value={String(stream.reconnects)} />
          <div className="px-3 pt-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Boxes</div>
          <div className="flex items-center gap-2 px-3 py-0.5 text-xs text-zinc-200">
            <span className="inline-block w-5 border-t-2 border-zinc-200" /> measured
            <span className="hidden xl:inline text-[11px] text-zinc-500">{t('a label exists at this moment (2 a second)', '라벨이 있는 순간 (초당 2번)')}</span>
          </div>
          <div className="flex items-center gap-2 px-3 py-0.5 text-xs text-zinc-200">
            <span className="inline-block w-5 border-t-2 border-dashed border-zinc-200" /> interpolated
            <span className="hidden xl:inline text-[11px] text-zinc-500">{t('filled in between two labels', '두 라벨 사이를 채운 값')}</span>
          </div>
          <p className="px-3 py-2 text-[11px] leading-relaxed text-zinc-500">
            {t(
              'No review, evaluation or box editing here: labels exist only at keyframes.',
              '이 화면에서는 검수, 평가, 박스 수정을 하지 않습니다. 라벨이 키프레임에만 있기 때문입니다.',
            )}
          </p>
        </div>
      )}
    </div>
  );
}

/** The 3D view's name tag in Stream mode. */
export const STREAM_LABEL_3D = 'LiDAR · 20 Hz · recorded drive';

/** The amber note under the 3D view's name tag: what the boxes on screen are. Null when they are labels of this moment. */
export function streamBoxNote(stream: StreamController, t: <T>(en: T, ko: T) => T): string | null {
  const shown = stream.shown;
  if (!shown || shown.boxSource === 'none' || shown.boxSource === 'measured') return null;
  const from = fmt(secondsOf(stream, shown.fromUs));
  if (shown.boxSource === 'held') {
    return t(
      `Boxes · held from the label at ${from} s (no later label)`,
      `Boxes · ${from} s의 라벨을 그대로 둠 (그 뒤의 라벨이 없음)`,
    );
  }
  const to = fmt(secondsOf(stream, shown.toUs));
  return t(`Boxes · interpolated between the labels at ${from} s and ${to} s`, `Boxes · interpolated · ${from} s와 ${to} s의 라벨 사이를 채운 값`);
}

/** The photo pane: the photo nearest in time to the sweep on screen, painted by the stream. No 2D boxes. */
export function StreamPhoto({ stream }: { stream: StreamController }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const source = stream.source;
  useEffect(() => {
    if (!source) return undefined;
    source.photoCanvas = canvas.current;
    source.repaintPhoto();
    return () => {
      source.photoCanvas = null;
    };
  }, [source]);
  const offset = stream.shown?.photoOffsetUs;
  const ms = offset === null || offset === undefined ? null : offset / 1000;
  return (
    <div data-part="stream-photo" className={`relative h-full w-full bg-black ${PANEL_CLASS}`}>
      <canvas ref={canvas} width={960} height={540} className="h-full w-full object-contain" />
      <ViewerLabel>
        CAM_FRONT{ms !== null && ` · photo ${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms).toFixed(0)} ms`}
      </ViewerLabel>
    </div>
  );
}

/** Details pane: the selected object at the moment on screen. */
export function StreamDetails({ stream, selectedId }: { stream: StreamController; selectedId: string | null }) {
  const t = useTr();
  const selected = stream.shown?.selected ?? null;
  const at = fmt(secondsOf(stream, stream.shown?.timeUs), 3);
  const from = secondsOf(stream, stream.shown?.fromUs);
  const to = secondsOf(stream, stream.shown?.toUs);
  return (
    <div data-part="stream-details" className={`flex h-full w-full flex-col ${PANEL_CLASS}`}>
      <PanelHeader title="Selected" />
      {!selected ? (
        <p className="px-3 py-3 text-xs leading-relaxed text-zinc-500">
          {selectedId
            ? t('The selected object has no box at this moment.', '고른 물체는 이 순간에 박스가 없습니다.')
            : t(
                'Click a box in the 3D view to see it here. The selection stays when you change mode.',
                '3D 화면에서 박스를 누르면 여기에 정보가 보입니다. 고른 물체는 다른 모드로 가도 그대로입니다.',
              )}
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          <Row name="Object" value={`${selected.id.slice(0, 6)} · ${mapCategory(selected.category)}`} />
          <Row name="Distance" value={`${selected.distanceM.toFixed(1)} m`} />
          <Row name="Box" value={selected.source} tone={selected.source === 'measured' ? undefined : 'warn'} />
          <p data-part="stream-box-source" className="px-3 py-2 text-xs leading-relaxed text-zinc-400">
            {selected.source === 'measured'
              ? t(`This is the label of this moment (${at} s).`, `이 순간(${at} s)의 라벨입니다.`)
              : selected.source === 'interpolated'
                ? t(
                    `There is no label at this moment (${at} s). The box is filled in on a straight line between the labels at ${fmt(from)} s and ${fmt(to)} s.`,
                    `이 순간(${at} s)에는 라벨이 없습니다. ${fmt(from)} s와 ${fmt(to)} s의 라벨 사이를 직선으로 채운 값입니다.`,
                  )
                : t(
                    `There is no label at this moment (${at} s) and none after it. The box is the label at ${fmt(from)} s, unchanged.`,
                    `이 순간(${at} s)에는 라벨이 없고 그 뒤에도 없습니다. ${fmt(from)} s의 라벨을 그대로 둔 것입니다.`,
                  )}
          </p>
          {selected.source !== 'measured' && stream.shown?.fromUs !== null && stream.shown?.fromUs !== undefined && (
            <div className="px-3 pb-2">
              <button
                type="button"
                data-part="stream-to-label"
                onClick={(event) => {
                  stream.pause();
                  if (stream.shown?.fromUs) stream.seek(stream.shown.fromUs);
                  if (event.detail > 0) event.currentTarget.blur();
                }}
                className="rounded-md border border-sky-500/40 px-2.5 py-1 text-xs text-sky-300 hover:border-sky-400 hover:text-sky-200"
                title={t('Pause and jump to the nearest earlier moment that has a label', '멈추고, 라벨이 있는 가장 가까운 앞 순간으로 갑니다')}
              >
                ◂ {t(`To the label at ${fmt(from)} s`, `${fmt(from)} s의 라벨로`)}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Bottom row: scene, play / pause, speed, and the time bar (seconds; a tick wherever a label exists). */
export function StreamTimeline({ stream }: { stream: StreamController }) {
  const t = useTr();
  const scene = stream.scene;
  const track = useRef<HTMLDivElement | null>(null);
  const lastSeek = useRef(0);
  const duration = scene ? scene.endTimeUs - scene.startTimeUs : 0;
  // The sweep on screen is the truth of "where we are"; before the first one, the server's clock.
  const nowUs = stream.shown?.timeUs ?? stream.clock?.timeUs ?? scene?.startTimeUs ?? 0;
  const fraction = scene && duration > 0 ? Math.min(1, Math.max(0, (nowUs - scene.startTimeUs) / duration)) : 0;
  const playing = stream.clock?.playing ?? false;
  const speed = stream.clock?.speed ?? 1;
  const disabled = !scene || stream.connection.status !== 'open';

  const seekTo = (clientX: number, force: boolean) => {
    if (!scene || !track.current) return;
    const now = performance.now();
    // While dragging, at most one jump every 80 ms: each jump makes the server re-send a moment.
    if (!force && now - lastSeek.current < 80) return;
    lastSeek.current = now;
    const box = track.current.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    stream.seek(scene.startTimeUs + Math.round(f * duration));
  };

  const togglePlay = () => {
    if (!scene) return;
    if (playing) stream.pause();
    else {
      // At the end the server stays paused: "play" means "from the start again".
      if (stream.ended) stream.seek(scene.startTimeUs);
      stream.play();
    }
  };

  return (
    <div data-part="stream-timeline" // Below 1024 px the three parts stack, so nothing sticks out sideways on a narrow window.
      className={`flex h-full w-full min-h-[84px] flex-col gap-2 px-3.5 py-2 lg:flex-row lg:items-center lg:gap-3.5 lg:py-0 ${PANEL_CLASS} ${disabled ? 'opacity-40' : ''}`}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
        <label className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">Scene</span>
          <select
            aria-label="Scene"
            disabled={disabled}
            value={scene?.name ?? ''}
            onChange={(event) => stream.openScene(event.target.value)}
            className="rounded-md border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 text-xs text-zinc-100"
          >
            {(stream.serverScenes.length ? stream.serverScenes : scene ? [scene.name] : ['']).map((name) => (
              <option key={name} value={name}>
                {name || '—'}
              </option>
            ))}
          </select>
        </label>
          {/* The language button lives in this row in every mode (it sits in the keyframe
              timeline elsewhere); without it there would be no way to switch language here. */}
          <LanguageButton />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-part="stream-play"
            disabled={disabled}
            aria-pressed={playing}
            onClick={(event) => {
              togglePlay();
              if (event.detail > 0) event.currentTarget.blur();
            }}
            className="rounded-md border border-sky-500/50 bg-sky-500/15 px-2.5 py-1 text-xs text-sky-200 whitespace-nowrap"
          >
            {playing ? '❙❙ Pause' : '▶ Play'}
          </button>
          {SPEEDS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={disabled}
              aria-pressed={speed === s}
              onClick={(event) => {
                stream.setSpeed(s);
                if (event.detail > 0) event.currentTarget.blur();
              }}
              className={`rounded-md border px-2 py-1 text-xs tabular-nums ${
                speed === s ? 'border-sky-500/50 bg-sky-500/15 text-sky-200' : 'border-zinc-700 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {s}×
            </button>
          ))}
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-col gap-1.5 lg:w-auto lg:flex-1">
        <div
          ref={track}
          data-part="stream-track"
          role="slider"
          aria-label="Time"
          aria-valuemin={0}
          aria-valuemax={Number((duration / 1e6).toFixed(2))}
          aria-valuenow={Number(((fraction * duration) / 1e6).toFixed(2))}
          tabIndex={-1}
          className="relative h-[26px] cursor-pointer overflow-hidden rounded-[5px] bg-zinc-800"
          onPointerDown={(event) => {
            if (disabled) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            seekTo(event.clientX, true);
          }}
          onPointerMove={(event) => {
            if (!disabled && event.buttons === 1) seekTo(event.clientX, false);
          }}
          onPointerUp={(event) => {
            if (!disabled) seekTo(event.clientX, true);
          }}
        >
          <span className="absolute inset-y-0 left-0 bg-sky-400/20" style={{ width: `${fraction * 100}%` }} />
          {scene?.keyframeTimesUs.map((time) => (
            <span key={time} className="absolute inset-y-0 w-px bg-zinc-500" style={{ left: `${((time - scene.startTimeUs) / duration) * 100}%` }} />
          ))}
          <span className="absolute -inset-y-0.5 w-0.5 bg-sky-400" style={{ left: `${fraction * 100}%` }} />
        </div>
        <div className="flex justify-between text-[11px] tabular-nums text-zinc-500">
          <span>0 s</span>
          <span>{duration ? (duration / 4e6).toFixed(0) : ''}</span>
          <span>{duration ? (duration / 2e6).toFixed(0) : ''}</span>
          <span>{duration ? ((duration * 3) / 4e6).toFixed(0) : ''}</span>
          <span>{duration ? `${(duration / 1e6).toFixed(1)} s` : ''}</span>
        </div>
      </div>
      <div className="flex flex-row items-baseline gap-3 lg:min-w-[140px] lg:flex-col lg:items-end lg:gap-1">
        <span data-part="stream-time" className="text-sm tabular-nums text-zinc-100">
          {((fraction * duration) / 1e6).toFixed(3).padStart(6, '0')} <span className="text-zinc-500">/ {(duration / 1e6).toFixed(3)} s</span>
        </span>
        <span className="text-[11px] text-zinc-500 whitespace-nowrap">
          │ {t(`${scene?.keyframeTimesUs.length ?? 0} moments with labels`, `라벨이 있는 순간 ${scene?.keyframeTimesUs.length ?? 0}개`)}
        </span>
      </div>
    </div>
  );
}

/**
 * Over the 3D view when there is nothing to draw: why, and what the visitor can do.
 *
 *  - nothing has connected yet, and the address is this machine → how to start the server here;
 *  - nothing has connected yet, and the address is a public server → it is away, or it is full
 *    (the visitor cannot start it; the screen keeps trying, and there is a recording to watch);
 *  - connected, but the server has sent all it may send today → say so (no sweeps will come).
 */
export function StreamCover({ stream }: { stream: StreamController }) {
  const t = useTr();
  const limited = stream.dailyLimit;
  if (stream.everConnected && !limited) return null;
  const c = stream.connection;
  const why = limited ? 'daily-limit' : stream.unreachable;
  const title = {
    local: t('No replay server to connect to', '재생 서버에 연결할 수 없습니다'),
    'no-answer': t('The replay server is not answering', '재생 서버가 답하지 않습니다'),
    refused: t('The replay server is full right now', '지금은 재생 서버에 자리가 없습니다'),
    'daily-limit': t('Today’s amount is used up', '오늘 보낼 수 있는 양을 다 썼습니다'),
  }[why];
  const body = {
    local: t(
      'Stream needs a server that sends a recorded drive. This site does not run one. Start it on your own computer and this screen connects by itself.',
      '스트리밍은 녹화한 주행을 보내 주는 서버가 있어야 동작합니다. 이 사이트에는 서버가 올라가 있지 않습니다. 내 컴퓨터에서 서버를 켜면 이 화면이 스스로 연결합니다.',
    ),
    'no-answer': t(
      'Stream needs a server that sends a recorded drive. The server of this site is not answering right now; it may be switched off. This screen keeps trying by itself.',
      '스트리밍은 녹화한 주행을 보내 주는 서버가 있어야 동작합니다. 이 사이트의 서버가 지금 답하지 않습니다. 꺼져 있을 수 있습니다. 이 화면이 스스로 다시 시도합니다.',
    ),
    refused: t(
      'The server takes only a few viewers at once, and every place is taken. This screen connects by itself when one is free.',
      '이 서버는 한 번에 몇 명만 받는데, 지금 자리가 모두 찼습니다. 자리가 나면 이 화면이 스스로 연결합니다.',
    ),
    'daily-limit': t(
      'This server sends only a set amount of data a day, and today’s is used up. Playback works again tomorrow.',
      '이 서버는 하루에 정해진 양까지만 보냅니다. 오늘 양을 다 써서 더 재생할 수 없습니다. 내일 다시 볼 수 있습니다.',
    ),
  }[why];
  return (
    <div data-part="stream-cover" data-why={why} className="absolute inset-0 z-20 flex items-center justify-center rounded-lg bg-zinc-950/95 p-6">
      <div className="max-w-[520px]">
        <h2 className="mb-2 text-[15px] font-semibold text-zinc-100">{title}</h2>
        <p className="text-[12.5px] leading-relaxed text-zinc-400">{body}</p>
        {why === 'local' && (
          <pre className="my-3 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2.5 text-xs leading-relaxed text-zinc-200">
            {'python scripts/prep_replay.py --scenes scene-0916\ncd apps/replay_server\n./gradlew bootRun'}
          </pre>
        )}
        {!limited && (
          <p className={`text-xs text-zinc-500 ${why === 'local' ? '' : 'mt-3'}`}>
            {stream.url} ·{' '}
            {c.status === 'waiting'
              ? t(`trying again in ${Math.round(c.retryInMs / 1000)} s`, `${Math.round(c.retryInMs / 1000)}초 뒤 다시 시도`)
              : t('connecting…', '연결하는 중…')}
          </p>
        )}
        {/* What the mode looks like with a server: a screen recording kept in public/demo
            (made by scripts/guide/record_stream_demo.js), and the guide's section about it. */}
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          <a
            data-part="stream-demo-link"
            href={STREAM_DEMO_VIDEO}
            target="_blank"
            rel="noreferrer"
            className="text-sky-300 underline underline-offset-2 hover:text-sky-200"
          >
            {t('Watch a screen recording (about 25 s)', '시연 영상 보기 (약 25초)')}
          </a>
          <a
            href="/guide#stream"
            target="_blank"
            rel="noreferrer"
            className="text-sky-300 underline underline-offset-2 hover:text-sky-200"
          >
            {t('How Stream works (guide, in Korean)', '사용법에서 스트리밍 보기')}
          </a>
        </p>
      </div>
    </div>
  );
}
