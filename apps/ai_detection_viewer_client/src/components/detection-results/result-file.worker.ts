// 폴더의 index가 아니라 파일에서 직접 import한다. index는 그리기용
// 헬퍼도 내보내고, 그 헬퍼가 three.js를 끌어온다. Worker는 읽기만 한다.
import { readResultStream } from '@/lib/nuscenes/results/read-file';
import type { ReadMessage, ReadRequest } from './messages';

/**
 * (F10) 올린 결과 파일을 메인 스레드 밖에서 읽는다.
 *
 * Worker를 쓰는 이유: 읽기 자체는 빠르지만(214 MB 파일이
 * 1초 안쪽), 읽는 동안 페이지에 차례를 넘기지 않는다. 메인
 * 스레드에서 읽으면 3D 화면이 0.9초 동안 멈췄다. 조각
 * 하나가 16 ms밖에 안 걸렸는데도 그랬다(2026-11-30 측정).
 * 여기서는 페이지가 계속 그리면서 진행률과 결과만 받는다.
 *
 * Worker에는 자체 로직이 없다. 파일의 스트림을 순수 함수
 * `readResultStream`에 넣고 돌아온 것을 보낼 뿐이다(Immutable Rule #3
 * — 읽기와 판정은 `lib/`에 있는, 테스트된 함수다).
 */

/** Worker 전역 범위에서 쓰는 두 가지(이 프로젝트의 TS lib는 DOM용이다). */
type WorkerScope = {
  onmessage: ((event: MessageEvent<ReadRequest>) => void) | null;
  postMessage: (message: ReadMessage) => void;
};
const scope = self as unknown as WorkerScope;

/** 진행률은 많아도 이 간격마다 한 번만 보낸다. 페이지가 조각마다 받을 필요는 없다. */
const PROGRESS_EVERY_MS = 80;

scope.onmessage = (event) => {
  void read(event.data);
};

async function read({ file, frames, lang }: ReadRequest): Promise<void> {
  const started = performance.now();
  let lastPosted = 0;
  try {
    const outcome = await readResultStream(file.stream(), new Map(frames), {
      bytesTotal: file.size,
      lang,
      onProgress: ({ bytesRead }) => {
        const now = performance.now();
        if (now - lastPosted < PROGRESS_EVERY_MS) return;
        lastPosted = now;
        scope.postMessage({ type: 'progress', bytesRead, bytesTotal: file.size });
      },
    });
    scope.postMessage({ type: 'done', outcome, ms: performance.now() - started });
  } catch (error) {
    // 스트림 읽기 자체가 실패했다(디스크에서 파일이 옮겨졌거나 바뀌었다).
    scope.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
}
