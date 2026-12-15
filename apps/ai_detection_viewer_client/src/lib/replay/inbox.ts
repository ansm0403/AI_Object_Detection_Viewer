/**
 * F14 — 도착했지만 아직 처리하지 않은 메시지들, 그리고 처리가 따라가지 못할 때
 * 무엇을 버리는지의 규칙. (Worker 안에서 쓴다.)
 *
 * 서버는 앞의 sweep이 그려졌든 아니든 50ms마다 다음 sweep을 보낸다.
 * 오는 메시지를 그냥 줄 세우면 느린 순간 하나가 계속 길어지는 줄이 된다:
 * 메모리는 오르고, 화면은 점점 더 지난 순간을 보여 준다. 그래서:
 *
 *  - LiDAR sweep과 사진은 가장 새 것일 때만 쓸모가 있다.
 *    종류마다 칸이 하나뿐: 새로 온 것이 기다리던 것을 밀어내고, 밀려난 것은
 *    "버림"으로 센다.
 *  - 시계 메시지는 "지금"을 알려 준다: 가장 새 것만 남긴다(버림으로 세지 않음).
 *  - 장면 정보, 박스, 끝, 오류는 작고 잃으면 안 된다: 순서대로 줄을 서고,
 *    버리지 않는다.
 *  - 지금과 다른 epoch(재생 회차 번호)가 찍힌 메시지는 사용자가 이미 떠난 순간의
 *    것이다(이동했거나 새 장면을 열었다): 무시하고, 버림과는 따로
 *    "지난 회차"로 센다.
 *  - 예외 하나: 장면 설명. 장면을 열 때(Open)의 epoch가 찍혀 오는데, 그 장면 "안"에서
 *    이동한 뒤에도 내용은 여전히 맞다. 열자마자 이동이 이어지면(어느 순간에서
 *    Stream에 들어올 때: Open 다음 바로 Seek, 서버가 답하기 전) 장면 설명은 이미
 *    떠난 epoch로 도착한다 — 그런데 이것이 없으면 sweep을 하나도 그릴 수 없다.
 *    그래서 그 뒤로 다른 장면을 열지 않았다면 받아들인다.
 *    (다른 장면을 열었다면 그때는 지난 회차다.)
 *
 * 느린 연결에 대해서는 서버에서도 같은 규칙이 돈다
 * (`apps/replay_server` … `OutboundQueue`). 이 파일은 받는 쪽의 절반이다.
 *
 * 순수 코드: 소켓도 타이머도 없다.
 */
import type { Incoming } from './types';

type Lidar = Extract<Incoming, { kind: 'lidar' }>;
type Camera = Extract<Incoming, { kind: 'camera' }>;
type Clock = Extract<Incoming, { kind: 'clock' }>;
type Ordered = Exclude<Incoming, Lidar | Camera | Clock>;

export type InboxCounts = {
  /** 처리되기 전에 더 새 것에 밀려난 sweep / 사진의 수. */
  droppedLidar: number;
  droppedCamera: number;
  /** 지금 epoch가 아닌(지난 회차의) 메시지의 수. */
  stale: number;
};

export class Inbox {
  private epoch = 0;
  /** 마지막 Open의 epoch: 이 epoch부터 온 장면 정보가 지금 열린 장면을 설명한다. */
  private sceneEpoch = 0;
  private lidar: Lidar | null = null;
  private camera: Camera | null = null;
  private clock: Clock | null = null;
  private ordered: Ordered[] = [];
  private counts: InboxCounts = { droppedLidar: 0, droppedCamera: 0, stale: 0 };

  /**
   * 새 epoch를 시작한다(사용자가 장면을 열었거나 이동했다). 기다리던 것은 떠나는
   * 순간의 것이라 잊는다 — "버림"으로 세지 않는다.
   *
   * @param sameScene 이 epoch가 Open이 아니라, 이미 열린 장면 안에서의 이동(Seek)이다:
   *   그 장면의 설명은 그대로 유효하다.
   */
  setEpoch(epoch: number, sameScene = false): void {
    this.epoch = epoch;
    if (!sameScene) this.sceneEpoch = epoch;
    this.lidar = null;
    this.camera = null;
    this.clock = null;
    this.ordered = [];
  }

  currentEpoch(): number {
    return this.epoch;
  }

  /** 풀어 둔 메시지 하나를 받는다. 지난 회차라서 무시했으면 false. */
  accept(message: Incoming): boolean {
    if (message.epoch !== this.epoch) {
      // 열린 장면의 설명이 그 장면 안의 이동에 추월당한 경우: 내용은 여전히 맞다.
      if (message.kind === 'scene' && message.epoch >= this.sceneEpoch && message.epoch < this.epoch) {
        this.ordered.push(message);
        return true;
      }
      this.counts.stale += 1; // 떠난 순간의 메시지: 버림이 아니라 "지난 회차"로 센다
      return false;
    }
    switch (message.kind) {
      case 'lidar':
        if (this.lidar) this.counts.droppedLidar += 1; // 아직 처리 못 한 sweep이 있었다 → 밀려나므로 버림 +1
        this.lidar = message; // 쌓지 않는다: 칸 하나에 가장 새 sweep만
        break;
      case 'camera':
        if (this.camera) this.counts.droppedCamera += 1; // 사진도 같은 규칙
        this.camera = message;
        break;
      case 'clock':
        this.clock = message; // "지금"은 가장 새 것만 의미가 있다(세지 않음)
        break;
      default:
        this.ordered.push(message); // 장면 정보 · 박스 · 끝 · 오류: 버리지 않고 순서대로
    }
    return true;
  }

  /** 잃으면 안 되는 다음 메시지(장면 정보, 박스, 끝, 오류). 오래된 것부터. */
  takeOrdered(): Ordered | null {
    return this.ordered.shift() ?? null;
  }

  /** 기다리는 가장 새 sweep. 꺼내면 칸이 빈다. */
  takeLidar(): Lidar | null {
    const m = this.lidar;
    this.lidar = null;
    return m;
  }

  hasLidar(): boolean {
    return this.lidar !== null;
  }

  takeCamera(): Camera | null {
    const m = this.camera;
    this.camera = null;
    return m;
  }

  hasCamera(): boolean {
    return this.camera !== null;
  }

  takeClock(): Clock | null {
    const m = this.clock;
    this.clock = null;
    return m;
  }

  /** 기다리는 메시지 수. 상한이 있다: sweep 1 + 사진 1 + 시계 1 + 순서대로 줄 선 것. */
  size(): number {
    return (this.lidar ? 1 : 0) + (this.camera ? 1 : 0) + (this.clock ? 1 : 0) + this.ordered.length;
  }

  snapshot(): InboxCounts {
    return { ...this.counts };
  }
}
