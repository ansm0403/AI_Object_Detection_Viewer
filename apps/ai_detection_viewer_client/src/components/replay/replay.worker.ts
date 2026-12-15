// 폴더의 index가 아니라 파일에서 직접 가져오고, 여기서는 three.js에 닿지 않는다: 그래서
// worker의 번들이 작게 유지된다(protobuf 런타임 + 우리 코드뿐).
import type { SocketLike } from '@/lib/replay/connection';
import type { FromWorker, ToWorker } from '@/lib/replay/messages';
import { StreamReceiver } from '@/lib/replay/receiver';

/**
 * (F14) 스트림을 받는 쪽. 화면 스레드 밖(Web Worker)에서 돈다.
 *
 * 왜 Worker인가: 실제 LiDAR sweep으로 재 보니, 이 일을 키프레임 화면이 하던 방식대로
 * 화면 스레드에서 하면 1초마다 약 342ms를 쓴다(sweep 하나에 평균 17.09ms × 초당 20번.
 * docs/plan-feature/assets/F14/2026-12-08_step0/result.md). 그래서 WebSocket,
 * Protobuf 풀기, 점 좌표 계산, 사진 디코딩을 모두 이 스레드에서 하고,
 * 화면은 다 만들어진 버퍼를 받아 그리기만 한다.
 *
 * Worker 자체에는 로직이 없다. 브라우저의 WebSocket, 타이머, `createImageBitmap`,
 * `postMessage`를 `StreamReceiver`에 연결해 줄 뿐이다. 로직은 `lib/replay`의
 * 테스트되는 평범한 코드에 있다(불변 규칙 #3: 로직은 React와 store 밖에).
 */

/** 여기서 쓰는 worker 전역 객체의 일부(이 프로젝트의 TS lib가 DOM용이라 직접 적는다). */
type WorkerScope = {
  onmessage: ((event: MessageEvent<ToWorker>) => void) | null;
  postMessage: (message: FromWorker<ImageBitmap>, transfer?: Transferable[]) => void;
};
const scope = self as unknown as WorkerScope;

const receiver = new StreamReceiver<ImageBitmap>({
  createSocket: (url) => new WebSocket(url) as unknown as SocketLike,
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  post: (message, transfer) => {
    // 사진은 ImageBitmap이다: transfer로 넘기면 디코딩된 픽셀이 복사 없이 화면으로 간다.
    const moved: Transferable[] = transfer ? [...transfer] : [];
    if (message.type === 'photo') moved.push(message.photo);
    scope.postMessage(message, moved);
  },
  // 바이트는 Blob에 한 번 복사된다. 디코딩 자체도 화면 스레드 밖에서 일어난다.
  decodePhoto: (data, format) =>
    createImageBitmap(new Blob([data.slice()], { type: `image/${format}` })),
  discardPhoto: (photo) => photo.close(),
  now: () => performance.now(),
});

scope.onmessage = (event) => receiver.handle(event.data); // 화면이 보낸 명령(열기 · 재생 · 이동 · 버퍼 반납)
