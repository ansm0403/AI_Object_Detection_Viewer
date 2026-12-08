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

   **`Cannot find a Java installation … matching: {languageVersion=25 …}`가 나오면** Gradle이 JDK 25를 못 찾은 것이다.
   Gradle은 `JAVA_HOME`의 JDK로 뜨고, Windows에서는 Microsoft가 배포한 JDK를 스스로 찾아내지 못한다. JDK 25를 깔기 전에
   열려 있던 터미널(VS Code를 다시 켜지 않았다면 그 안의 새 터미널도)은 옛 `JAVA_HOME`을 본다. VS Code를 완전히 껐다 켜거나,
   그 터미널에서 한 번 지정한다:

   ```powershell
   $env:JAVA_HOME = 'C:\Program Files\Microsoft\jdk-25.0.5.103-hotspot'   # PowerShell
   ./gradlew bootRun
   ```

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
쌓일 때 버리는 줄), 세션(실제 스레드, 네트워크 없음), 실제 WebSocket 왕복을 본다. 모두 60개다.

## 알아 둘 동작

- 재생은 묶음의 첫 메시지가 아니라 **LiDAR와 사진이 모두 나온 첫 순간**에서 시작한다(nuScenes에서는 앞 카메라가 약 35ms 먼저다).
- 연결이 느리면 가장 오래된 점 / 사진부터 버리고, 버린 수를 시계 메시지에 실어 보낸다. 박스는 버리지 않는다.
- **약 20초 동안 아무것도 읽지 않는 연결은 서버가 닫는다**(소켓 쓰기의 제한 시간).
- 열 수 없는 묶음(깨진 JSON, 다른 형식 버전 등)은 장면 목록에서 빠지고, 열려고 하면 오류 메시지로 답한다. 재생 중에 데이터
  파일을 읽지 못하면 오류를 **한 번** 보내고 그 자리에서 멈춘다.
- **WebSocket 압축(permessage-deflate)을 받지 않는다**(`socket/NoCompressionFilter`). 브라우저는 늘 압축을 제안하고 Tomcat은
  기본으로 받아들인다. 그러면 서버가 sweep 하나(약 200KB)를 8KB 조각으로 나눠 압축하고 조각마다 따로 쓴다(한 번이던 쓰기가
  약 17번). 점 데이터는 67%로만 줄고 사진(JPEG)은 줄지 않는다. 컴퓨터가 조금만 느려져도 보내는 쪽이 50ms 안에 sweep 하나를
  못 끝내 버리기 시작하는 것을 재서 확인하고 껐다(2026-12-08).
- **연결이 닫힐 때 재생 스레드를 인터럽트하지 않는다.** Java는 파일을 읽는 스레드가 인터럽트되면 그 `FileChannel`을 모두에게
  닫아 버리는데, 녹화 파일은 모든 연결이 함께 쓴다. 그래서 재생 스레드는 깨워서 스스로 끝나게 하고, 그래도 채널이 닫히면
  `Recording`이 다시 연다(2026-12-08에 실제로 일어났다: 그 뒤로는 서버를 다시 켤 때까지 그 장면을 재생할 수 없었다).
- **Windows에서 보내는 시각은 타이머 한 칸(최대 약 16ms)까지 늦을 수 있다.** 서버가 "다음 메시지의 시각까지 기다리기"에 쓰는
  타이머의 정밀도를 Windows가 정하고, 화면 뒤에서 도는 프로세스에는 거친 값(15.6ms)을 줄 때가 있다(프로세스가 정밀도를 요청해도
  듣지 않는 것을 확인했다). 늦음은 쌓이지 않는다(시계에 맞춰 보내므로). 다만 두 sweep의 간격이 한 칸보다 짧아지는 빠른 재생
  (4×의 12.5ms)에서는 한 번 깰 때 둘이 함께 기한이 되어 오래된 쪽을 건너뛴다(화면도 그보다 빨리 그리지 못한다).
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
| `socket/NoCompressionFilter` | 브라우저가 제안하는 WebSocket 압축을 받지 않게 한다(요청 헤더 하나를 가린다) | Express 미들웨어 (`ws` 어댑터의 `perMessageDeflate: false`) |
| `web/SceneController` | `GET /api/scenes` | `@Controller()` |
