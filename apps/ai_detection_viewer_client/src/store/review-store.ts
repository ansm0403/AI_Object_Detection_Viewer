import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import {
  createEmptyReviews,
  sanitizeReviews,
  withNote,
  withReasonToggled,
  withVerdict,
  withoutReview,
  type RejectReason,
  type ReviewMap,
  type ReviewScope,
  type ReviewsByScope,
  type Verdict,
} from '@/lib/review';

/**
 * 검수 기록(F4). `viewer-store`와 따로 둔다.
 *
 * 스토어를 하나 더 둔 이유: 이 기록은 브라우저에 저장된다(검수를
 * 이어서 할 수 있도록). 반면 viewer 스토어에는 저장하면 안 되는
 * 것(현재 선택)이나 JSON으로 저장할 수 없는 것(`Set`)이 들어
 * 있다. 둘을 나누면 저장 설정이 검수 기록에만 적용된다.
 *
 * 이 스토어에는 "지금 검수 중인 박스"라는 개념이 없다. 모든 액션은 대상을 인자로
 * 받고, 페이지는 그 대상을 항상 `selectedFrameId` + `selectedObjectId`에서
 * 구한다. 선택의 단일 출처가 이 둘이기 때문이다(Immutable Rule #2).
 *
 * 기록을 바꾸는 계산 자체는 `lib/review`의 순수 함수다(Immutable Rule #3).
 * 여기 있는 액션은 scope를 고르고 결과를 저장하기만 한다.
 */

/** localStorage 키. 저장 형태가 바뀌면 키가 아니라 `STORAGE_VERSION`을 올린다. */
export const REVIEW_STORAGE_KEY = 'ai-detection-viewer.review';
const STORAGE_VERSION = 1;

type ReviewState = {
  reviews: ReviewsByScope;
  /**
   * 브라우저 저장소를 읽거나 쓰는 데 실패하고 있는 동안 true
   * (저장소가 차단됐거나 가득 찬 경우). 이번 방문에서는 검수가 그대로
   * 동작하지만 새로고침하면 사라진다. 조용히 실패하지 않고 화면에서
   * 그 사실을 알린다. 다음 저장이 성공하면 다시 false가 된다.
   */
  storageFailed: boolean;
};

type ReviewActions = {
  /** `now`를 주입할 수 있어서 테스트에서 시각을 고정할 수 있다. */
  setVerdict: (
    scope: ReviewScope,
    frameId: string,
    objectId: string,
    verdict: Verdict,
    now?: Date,
  ) => void;
  toggleReason: (
    scope: ReviewScope,
    frameId: string,
    objectId: string,
    reason: RejectReason,
  ) => void;
  setNote: (scope: ReviewScope, frameId: string, objectId: string, note: string) => void;
  /** "검수 안 함" 상태로 되돌린다. */
  clearReview: (scope: ReviewScope, frameId: string, objectId: string) => void;
  /** 한 scope의 기록을 모두 지운다(다른 scope는 건드리지 않는다). */
  resetScope: (scope: ReviewScope) => void;
  /**
   * 한 scope의 기록을 `records`로 통째로 바꾼다. 가져온 파일을
   * 적용할 때 쓴다(`planReviewImport` / `planSampleImport`가
   * 넣을 기록을 만들고, 다른 scope는 건드리지 않는다).
   * 파일에서 온 값이므로 저장된 데이터와 똑같이 검증한다. 저장
   * 형식은 전과 같다. 가져오기의 결과도 평범한 기록이다.
   */
  replaceScope: (scope: ReviewScope, records: ReviewMap) => void;
};

export type ReviewStore = ReviewState & ReviewActions;

export const createInitialReviewState = (): ReviewState => ({
  reviews: createEmptyReviews(),
  storageFailed: false,
});

/** 기록을 저장하는 곳. `undefined` = 여기에는 저장소가 없음(서버 렌더링, 테스트). */
export type StorageBackend = () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | undefined;

/**
 * 브라우저의 localStorage. window가 없으면 `undefined`다(이
 * 모듈은 서버 렌더링 중에도 실행된다). 브라우저가 저장소를
 * 차단하면 `window.localStorage`를 읽는 것만으로도 예외가
 * 날 수 있다. 그 예외는 호출하는 쪽에서 잡는다.
 */
const browserBackend: StorageBackend = () =>
  typeof window === 'undefined' ? undefined : window.localStorage;

/**
 * 저장소를 감싸서 스토어 액션 안으로 예외가 새어 나오지 않게 한다.
 *
 * 이게 없으면 zustand의 `persist`는 실패한 `setItem`의 예외(용량 초과,
 * 저장소 차단)를 `set()` 밖으로 내보낸다. 그러면 "Approve"를 눌렀을 때
 * 오류로 멈춘다. 또 시작할 때 `localStorage`가 막혀 있으면 스토어에
 * `persist` API가 생기지 않는다. 실패는 예외 대신 `onError`로 알린다.
 */
export function createSafeStorage(
  backend: StorageBackend,
  onError: (error: unknown) => void,
  /** 실제로 저장소까지 쓰기가 끝난 뒤에 호출된다. */
  onSaved?: () => void,
): StateStorage {
  const attempt = <T>(action: (storage: NonNullable<ReturnType<StorageBackend>>) => T, fallback: T): T => {
    try {
      const storage = backend();
      return storage ? action(storage) : fallback;
    } catch (error) {
      onError(error);
      return fallback;
    }
  };
  return {
    getItem: (name) => attempt((s) => s.getItem(name), null),
    setItem: (name, value) =>
      attempt((s) => {
        s.setItem(name, value);
        onSaved?.();
      }, undefined),
    removeItem: (name) => attempt((s) => s.removeItem(name), undefined),
  };
}

/**
 * `backend` 위에 검수 스토어를 만든다. 앱은 아래의 인스턴스
 * 하나를 쓰고, 테스트는 메모리 저장소로 자기 것을 따로 만든다.
 */
export function createReviewStore(backend: StorageBackend = browserBackend) {
  // 순수 함수로 된 변경을 scope 하나에 적용한다. 바뀐 것이 없으면
  // 같은 state 객체를 돌려줘서 zustand가 구독자에게 알리지 않게 한다.
  const inScope = (
    state: ReviewStore,
    scope: ReviewScope,
    change: (map: ReviewMap) => ReviewMap,
  ): ReviewStore | Pick<ReviewStore, 'reviews'> => {
    const prev = state.reviews[scope];
    const next = change(prev);
    return next === prev ? state : { reviews: { ...state.reviews, [scope]: next } };
  };

  const store = create<ReviewStore>()(
    persist(
      (set) => ({
        ...createInitialReviewState(),
        setVerdict: (scope, frameId, objectId, verdict, now = new Date()) =>
          set((state) =>
            inScope(state, scope, (map) =>
              withVerdict(map, frameId, objectId, verdict, now.toISOString()),
            ),
          ),
        toggleReason: (scope, frameId, objectId, reason) =>
          set((state) =>
            inScope(state, scope, (map) => withReasonToggled(map, frameId, objectId, reason)),
          ),
        setNote: (scope, frameId, objectId, note) =>
          set((state) => inScope(state, scope, (map) => withNote(map, frameId, objectId, note))),
        clearReview: (scope, frameId, objectId) =>
          set((state) => inScope(state, scope, (map) => withoutReview(map, frameId, objectId))),
        resetScope: (scope) =>
          set((state) =>
            inScope(state, scope, (map) => (Object.keys(map).length === 0 ? map : {})),
          ),
        replaceScope: (scope, records) =>
          set((state) =>
            inScope(state, scope, (map) => {
              if (records === map) return map; // 이미 들어 있는 그 기록이다
              const next = sanitizeReviews({ [scope]: records })[scope];
              // 빈 기록을 빈 기록으로 바꾸는 것은 변화가 아니다(저장도 알림도 없다).
              return Object.keys(next).length === 0 && Object.keys(map).length === 0 ? map : next;
            }),
          ),
      }),
      {
        name: REVIEW_STORAGE_KEY,
        version: STORAGE_VERSION,
        storage: createJSONStorage(() =>
          createSafeStorage(
            backend,
            () => {
              // 조건을 걸어 둔 이유: setState도 저장을 다시 시도하므로,
              // 이 검사가 없으면 또 실패하면서 무한히 반복된다.
              if (!store.getState().storageFailed) store.setState({ storageFailed: true });
            },
            () => {
              // 저장이 (다시) 된다. 저장할 때마다 기록 전체를 쓰므로 실패했던
              // 동안의 기록도 빠짐없이 들어간다. 이제 경고를 내려도 된다.
              if (store.getState().storageFailed) store.setState({ storageFailed: false });
            },
          ),
        ),
        // 기록만 저장한다. 실패 표시(`storageFailed`)는 저장하지 않는다.
        partialize: (state) => ({ reviews: state.reviews }),
        // 다른 버전의 데이터도 바꾸지 않고 그대로 넘긴다. 어차피 `merge`가
        // 기록을 하나하나 검증하므로 모르는 값은 들어오지 못한다.
        migrate: (persisted) => persisted as Pick<ReviewStore, 'reviews'>,
        // 저장된 데이터는 외부 입력이다. 그대로 펼쳐 넣지 않고 검증한다.
        merge: (persisted, current) => ({
          ...current,
          reviews: sanitizeReviews(
            persisted !== null && typeof persisted === 'object'
              ? (persisted as Record<string, unknown>).reviews
              : undefined,
          ),
        }),
        // 불러오기는 페이지가 마운트된 뒤에 시작한다(`rehydrate()`).
        // 그래서 서버가 만든 HTML과 브라우저의 첫 렌더가 모두 빈
        // 상태에서 출발하고, hydration 불일치가 생기지 않는다.
        skipHydration: true,
      },
    ),
  );
  return store;
}

export const useReviewStore = createReviewStore();
