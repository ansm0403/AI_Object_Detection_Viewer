# replay_server — 녹화한 주행을 원래 속도로 보내는 서버 (F14)

녹화한 nuScenes 주행(녹화 묶음)을 읽어, 각 메시지를 **원래 찍힌 간격대로** WebSocket으로 보낸다.
재생, 멈춤, 이동, 속도 명령을 받는다. 달리는 차의 실시간 데이터가 아니다(로그 재생).

얇은 서버다: 좌표 계산을 하지 않고, 아무것도 저장하지 않는다(DB 없음, 로그인 없음, 연결이 끝나면 상태도 끝난다).

- Java 25, Spring Boot 4.2, Gradle(wrapper), Protobuf
- 메시지의 약속: [`proto/replay/v1/replay.proto`](../../proto/replay/v1/replay.proto) — Java 코드는 빌드할 때 여기서 만들어진다
- 설계: [`docs/plan-feature/F14_streaming_replay.md`](../../docs/plan-feature/F14_streaming_replay.md)

## 돌리기

1. 녹화 묶음을 만든다(한 번만. nuScenes-mini 원본이 `C:\data\sets\nuscenes`에 있어야 한다).

   ```bash
   # 저장소 루트에서. 장면 하나에 약 1분, 약 93MB. 결과는 C:\data\sets\nuscenes_replay\<장면>\
   python scripts/prep_replay.py --scenes scene-0916
   ```

2. 서버를 켠다.

   ```bash
   cd apps/replay_server
   ./gradlew bootRun
   ```

   `Started ReplayServerApplication`이 보이면 `ws://localhost:9090/replay`와 `http://localhost:9090/api/scenes`가 열려 있다.

3. 확인한다(다른 터미널, 저장소 루트. Node 22 이상).

   ```bash
   node docs/plan-feature/assets/F14/checks/a.mts
   ```

## 설정 (환경 변수)

| 변수 | 기본값 | 뜻 |
|---|---|---|
| `REPLAY_PORT` | `9090` | 포트. 8080을 쓰지 않는 이유: 이 프로젝트를 만든 Windows PC에서 8080이 시스템 예약 구간에 들어 있었다 |
| `REPLAY_DATA_DIR` | `C:/data/sets/nuscenes_replay` | 녹화 묶음이 있는 폴더(장면마다 `index.json` + `data.bin`) |
| `REPLAY_ALLOWED_ORIGINS` | `http://localhost:*,http://127.0.0.1:*` | 이 서버에 붙을 수 있는 페이지의 주소. 브라우저의 다른 페이지를 막는 것이고, 이 컴퓨터의 다른 프로그램(`Origin` 머리말이 없는 연결)은 막지 않는다 |
| `REPLAY_MAX_CONNECTIONS` | `16` | 한 번에 열 수 있는 연결 수. 넘으면 연결을 열기 전에 503으로 거절한다(연결 하나가 초당 약 4MB를 받는다) |

## 테스트

```bash
./gradlew test
```

테스트는 스스로 만든 1초짜리 가짜 묶음을 쓴다(nuScenes 원본이 필요 없다). 순수 계산(재생 시계, 이동할 때 보낼 것,
쌓일 때 버리는 줄), 세션(실제 스레드, 네트워크 없음), 실제 WebSocket 왕복을 본다.

## 알아 둘 동작

- 재생은 묶음의 첫 메시지가 아니라 **LiDAR와 사진이 모두 나온 첫 순간**에서 시작한다(nuScenes에서는 앞 카메라가 약 35ms 먼저다).
- 연결이 느리면 가장 오래된 점 / 사진부터 버리고, 버린 수를 시계 메시지에 실어 보낸다. 박스는 버리지 않는다.
- **약 20초 동안 아무것도 읽지 않는 연결은 서버가 닫는다**(소켓 쓰기의 제한 시간).
- 열 수 없는 묶음(깨진 JSON, 다른 형식 버전 등)은 장면 목록에서 빠지고, 열려고 하면 오류 메시지로 답한다. 재생 중에 데이터
  파일을 읽지 못하면 오류를 **한 번** 보내고 그 자리에서 멈춘다.
- 경계 사례의 기록: [`docs/edgecases/Edge_F#14.md`](../../docs/edgecases/Edge_F%2314.md)

## 구조 (NestJS에 견주어)

| 클래스 | 하는 일 | Nest라면 |
|---|---|---|
| `socket/ReplaySocketHandler` | 연결을 받고 바이트를 명령으로 바꿔 세션에 넘긴다 | `@WebSocketGateway()` |
| `playback/ReplaySession` | 연결 하나의 재생: 장면, 위치, 속도, 보내는 스레드 둘 | 게이트웨이 안의 연결별 상태 |
| `playback/PlaybackClock` | "지금 녹화의 어디인가"를 실제 시각에서 계산한다(순수) | 순수 함수 |
| `playback/OutboundQueue` | 보낼 것의 줄. 연결이 느리면 가장 오래된 점 / 사진을 버리고 센다 | 직접 구현 |
| `recording/RecordingLibrary` | 묶음 폴더에서 장면을 찾아 연다 | `@Injectable()` 서비스 |
| `recording/Recording`, `Timeline` | 묶음을 읽어 메시지로 만든다 / 이동할 때 무엇을 보낼지 정한다 | 서비스, 순수 함수 |
| `web/SceneController` | `GET /api/scenes` | `@Controller()` |
