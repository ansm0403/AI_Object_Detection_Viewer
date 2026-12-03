import { tr, type Lang } from '@/lib/i18n';
import type { SearchHit } from './search';

/**
 * How close (in frame numbers) a hit must be to a better hit of the same scene
 * to be folded into it. Keyframes are about 0.5 s apart, so 4 frames ≈ 2 s.
 */
export const MOMENT_GAP_FRAMES = 4;

/**
 * Seconds between two keyframes, for wording only ("~2 s"). The shipped
 * keyframes are 0.40 – 0.60 s apart, median 0.50 (see `lib/tracks/describe`).
 */
const APPROX_SECONDS_PER_FRAME = 0.5;

/** One row of the value-ordered result list: the best frame of a moment, and the frames folded into it. */
export type HitMoment = {
  /** The frame shown for the moment — the one that came first in the list (the largest value). */
  hit: SearchHit;
  /** The folded hits, in list order (`hit` itself is not among them). */
  folded: SearchHit[];
  /** First and last frame the moment covers, 0-based like `SearchHit.frameIndex`. */
  firstFrame: number;
  lastFrame: number;
};

/**
 * Fold near-duplicates of a value-ordered hit list (usage finding #42).
 *
 * Sorted by value, the list was rows of the same moment: frames 0.5 s apart
 * hold nearly the same objects, so the 20 largest values were one stretch of
 * one scene. Here each hit, taken in list order, either opens a new moment or
 * — when it lies within `gap` frames of the SHOWN frame of an earlier moment of
 * the same scene — is folded into that moment. (The same idea as non-maximum
 * suppression in detection: keep the best, drop what is close to it.)
 *
 * The distance is measured to the moment's shown frame, not to its edge, so a
 * moment never grows past `gap` frames on either side. A hit close to two
 * shown frames goes to the earlier (better) one. Nothing is lost: the folded
 * hits stay in `folded`, and scene order still lists every frame.
 *
 * `hits` must already be in the order to keep (`sortHits(hits, 'value')`).
 */
export function foldMoments(
  hits: readonly SearchHit[],
  gap: number = MOMENT_GAP_FRAMES,
): HitMoment[] {
  const reach = Number.isFinite(gap) && gap > 0 ? Math.floor(gap) : 0;
  const moments: HitMoment[] = [];
  const byScene = new Map<string, HitMoment[]>();
  for (const hit of hits) {
    const inScene = byScene.get(hit.scene);
    const home = inScene?.find(
      (moment) => Math.abs(moment.hit.frameIndex - hit.frameIndex) <= reach,
    );
    // The same frame twice cannot happen in a search result; if it did, it
    // would be folded like any other close hit.
    if (home && reach > 0) {
      home.folded.push(hit);
      home.firstFrame = Math.min(home.firstFrame, hit.frameIndex);
      home.lastFrame = Math.max(home.lastFrame, hit.frameIndex);
      continue;
    }
    const moment: HitMoment = {
      hit,
      folded: [],
      firstFrame: hit.frameIndex,
      lastFrame: hit.frameIndex,
    };
    moments.push(moment);
    if (inScene) inScene.push(moment);
    else byScene.set(hit.scene, [moment]);
  }
  return moments;
}

/** The moment a frame belongs to — as its shown frame or as a folded one; `null` when it is no hit. */
export function momentOfFrame(
  moments: readonly HitMoment[],
  frameId: string | null,
): HitMoment | null {
  if (frameId === null) return null;
  return (
    moments.find(
      (moment) =>
        moment.hit.frameId === frameId || moment.folded.some((hit) => hit.frameId === frameId),
    ) ?? null
  );
}

/**
 * The shown frame of the moment `delta` rows from the frame on screen, without
 * wrapping. A frame folded into a moment counts as being ON that moment's row,
 * so stepping from it goes to the neighbouring rows — and stepping past either
 * end returns `null` (stay), not the row's own shown frame. A frame that is no
 * hit steps onto the first row (forward) or the last (backward), like `stepHit`.
 */
export function stepMoment(
  moments: readonly HitMoment[],
  currentFrameId: string | null,
  delta: number,
): SearchHit | null {
  if (moments.length === 0) return null;
  const move = Number.isFinite(delta) ? Math.trunc(delta) : 0;
  const here = momentOfFrame(moments, currentFrameId);
  if (!here) return move < 0 ? moments[moments.length - 1].hit : moments[0].hit;
  const index = moments.indexOf(here);
  const target = Math.min(moments.length - 1, Math.max(0, index + move));
  return target === index ? null : moments[target].hit;
}

const seconds = (frames: number): string => {
  const value = frames * APPROX_SECONDS_PER_FRAME;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
};

/**
 * The line above the value-ordered list: how many rows there are and what a
 * row stands for. Short on purpose — the list is 240 px wide on a small window.
 */
export function describeMoments(count: number, gap: number = MOMENT_GAP_FRAMES, lang: Lang = 'en'): string {
  return tr(
    lang,
    `${count} moment${count === 1 ? '' : 's'} · ±${gap} frames (~${seconds(gap)} s) each`,
    `순간 ${count}개 · 순간마다 ±${gap}프레임(약 ${seconds(gap)}초)`,
  );
}

/** Tooltip of that line: the rule in full. */
export function momentsTitle(gap: number = MOMENT_GAP_FRAMES, lang: Lang = 'en'): string {
  return tr(
    lang,
    `Largest value first shows one row per moment: a frame within ${gap} frames (about ${seconds(gap)} s) of a better frame of the same scene is folded into that frame's row. Scene order lists every frame.`,
    `Largest value first에서는 가까운 프레임을 한 줄로 묶습니다. 값이 가장 큰 프레임이 대표로 나오고, 같은 장면에서 앞뒤 ${gap}프레임(약 ${seconds(gap)}초) 안의 프레임은 그 줄에 들어갑니다. 모든 프레임을 보려면 Scene order를 고르세요.`,
  );
}

/** What a row says about the frames folded into it, e.g. "+8 · #3–11"; `null` when nothing is folded. */
export function describeFolded(moment: HitMoment, lang: Lang = 'en'): { text: string; title: string } | null {
  const n = moment.folded.length;
  if (n === 0) return null;
  const first = moment.firstFrame + 1;
  const last = moment.lastFrame + 1;
  return {
    text: `+${n} · #${first}–${last}`,
    title: tr(
      lang,
      `${n} more matching frame${n === 1 ? '' : 's'} of this moment (frames #${first}–#${last}) ${n === 1 ? 'is' : 'are'} folded into this row`,
      `조건에 맞는 프레임 ${n}개가 이 줄에 더 묶여 있습니다(#${first}–#${last})`,
    ),
  };
}
