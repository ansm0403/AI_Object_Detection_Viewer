# F14 단계 0 — 재기와 바탕 (2026-12-08, KST)

설계 문서: [../../../F14_streaming_replay.md](../../../F14_streaming_replay.md) 5장의 단계 0.
브랜치 `feat/f14-streaming-replay`, 커밋 전.

## 1. 녹화 묶음의 실제 크기 (`scene-0916`)

`python scripts/prep_replay.py --scenes scene-0916` → `C:\data\sets\nuscenes_replay\scene-0916\` (저장소 밖). 만드는 데 62초.

| | 설계 문서의 어림 | 잰 값 |
|---|---|---|
| 길이 | 약 20초 | 19.94초 |
| LiDAR | 399번, 약 34,720점, 약 208KB, 초당 약 4.2MB | **399번, 평균 34,723점, 203KB, 초당 4.17MB** (합계 83.1MB) |
| 범위(±327.67m)를 넘어 잘린 좌표 | 모름 | **0개** |
| 앞 카메라 | 240장, 약 35KB, 초당 약 0.4MB | **240장, 평균 37.2KB, 초당 0.46MB** (합계 9.1MB) |
| 박스 | 키프레임 41개 | 키프레임 41개, 박스 2,424개 |
| `index.json` | | 0.70MB |
| 묶음 전체 | 약 100MB | 약 93MB |

어림과 잰 값이 같다. 결정 1(점을 솎지 않는다)을 바꿀 이유가 나오지 않았다.

## 2. "전" 숫자 — 지금 방식을 sweep 크기에 그대로 쓰면

`checks/before.measure.test.ts` (앱의 함수를 앱이 부르는 순서대로 부른다. 실제 sweep 100개. Node(V8)에서 쟀다 —
브라우저의 화면 그리기, `BufferGeometry` 만들기와 GPU로 올리기, React는 들어 있지 않다. 그래서 실제는 이보다 크다.)

| 단계 (sweep 하나, 평균 34,724점) | 가운데 값 | 95% | 최대 |
|---|---|---|---|
| ① `JSON.parse` (지금의 점 파일 형식이면 559KB) | 4.75ms | 11.03ms | 13.59ms |
| ② `parseNuScenesPoints`: 점마다 객체 + 좌표 변환 | 7.69ms | 18.53ms | 31.80ms |
| ③ `PointCloud`의 배열 채우기 + 색 | 1.39ms | 3.72ms | 13.27ms |
| **합계** | **14.34ms** | **32.94ms** | **48.18ms** |

- 초당 20번이면 **1초마다 화면 스레드의 약 342ms**(평균 17.09ms × 20)를 점을 푸는 데 쓴다. 화면이 한 장을 그릴 시간은
  16.7ms(초당 60장)인데, sweep 하나를 푸는 일이 그 한 장을 거의 다 쓰고 스무 번에 한 번은 두 장을 넘긴다.
- 초당 약 69만 개의 점 객체를 새로 만든다(좌표 변환의 중간 배열은 따로).
- 같은 sweep이 지금의 JSON 형식이면 559KB, 이진(16비트 정수)이면 203KB다.

이 숫자가 "Worker에서 풀고, 미리 잡은 배열에 쓴다"를 하는 근거다(HANDOFF 3.7 "먼저 재고, 느리면 바꾼다").
"후" 숫자는 단계 D에서 같은 자리에서 잰다.

## 3. 메시지 하나가 Java에서 나가 TypeScript에서 풀린다

`checks/step0.mts` — 22 / 22 (`step0_check.txt`).

- 서버(Spring Boot 4.2.0, JDK 25, 9090번)가 `Open`을 받으면 장면 정보와 채널마다 첫 메시지 하나를 보낸다.
- Node 22가 WebSocket으로 받아 **스키마에서 만든 TypeScript 코드**로 푼다.
- 받은 점을 **nuScenes 원본 파일**과 견줬다: 점 34,560개 모두, 좌표마다 0.5cm 안(1cm로 깎은 값이므로 이것이 한계다).
- 첫 키프레임의 박스 40개(앱의 1번 프레임과 같다), 박스 ID는 instance 토큰.
- 없는 장면을 열면 오류 메시지가 오고 서버는 계속 돈다.

| 메시지 | 크기 | 푸는 시간(Node, 한 번) |
|---|---|---|
| 장면 정보 | 725바이트 | 0.78ms |
| 박스(40개) | 5,403바이트 | 0.92ms |
| LiDAR(34,560점) | 207,445바이트 | **0.23ms** |
| 사진 | 23,093바이트 | 0.14ms |

LiDAR 메시지를 푸는 데 0.23ms다(점이 `bytes` 한 덩어리라 숫자 하나씩 풀지 않는다). 위 2번의 ①(4.75ms)에 해당하는 일이다.

## 4. 도구가 이 컴퓨터에서 도는가 (설계 문서 12장의 "확인 필요")

| 확인할 것 | 결과 |
|---|---|
| JDK 25 | `winget install Microsoft.OpenJDK.25` → 25.0.5. 시스템 `JAVA_HOME`이 25로 바뀌었다(17은 그대로 있다) |
| Spring Boot 4.2.0 + Gradle wrapper(9.9.3) | 빌드, 테스트, `bootRun` 모두 된다. Jackson은 3.x(`tools.jackson`)다 |
| Protobuf Gradle 플러그인 0.10.1 + `protobuf-java` 4.36.2 | `proto/`에서 Java 코드가 만들어진다 |
| `@bufbuild/protobuf` · `protoc-gen-es` 2.17.0, `@bufbuild/buf` 1.76.0 | `npx buf generate`로 TS 코드가 만들어진다. 타입 확인과 배포용 빌드 통과. 생성기는 Node 22 이상이 필요하다(생성한 코드를 커밋하므로 CI의 Node 20은 생성기를 돌리지 않는다) |
| `apps/` 아래 Gradle 폴더를 npm workspaces와 Nx가 무시하는가 | 무시한다(`npm install`, `nx run-many` 통과) |
| 서버 포트 | **8080은 쓸 수 없었다**: Windows가 8025 ~ 8124를 예약해 둔다(`netsh interface ipv4 show excludedportrange protocol=tcp`). 기본을 9090으로 했다 |

## 5. 계획과 달라진 점

- **루트 `package.json`의 NestJS 의존성 아홉 개는 지우지 못했다.** 지우면 테스트 러너가 멈춘다: 커밋돼 있던
  `package-lock.json`에 Vitest가 쓰는 `magic-string`이 NestJS 쪽 의존성으로만 적혀 있어서 함께 지워진다(잠금 파일이
  이미 어긋나 있었다). 잠금 파일을 새로 만드는 일은 이 기능의 범위가 아니라 하지 않았다. **지운 것: 폴더 둘(파일 24개),
  루트 `tsconfig.json`의 두 줄, `nx.json`의 한 줄, `.vscode/launch.json`의 설정.** 남은 것: 쓰는 곳이 없는 의존성 아홉 개.
- 서버 포트 8080 → 9090 (위 4번).
- 묶음 목록의 칸 가운데 채널마다 없는 것(`offset` 등)은 서버에서 "없을 수 있는 값"으로 읽는다(Jackson 3은 없는 값을
  숫자로 읽지 않는다).

## 6. 확인

- `npx nx run-many -t lint test build typecheck`(CI와 같은 명령) 통과: 테스트 1,737개, 린트 오류 0(경고 19개 그대로 —
  생성된 코드는 린트에서 뺐다), 빌드, 타입 확인.
- 서버: `./gradlew build` 통과(생성기가 만든 기본 테스트 하나).
- **이 세션에서만의 주의:** 환경 변수 `NX_WORKSPACE_ROOT_PATH`가 소문자 `c:\…`로 잡혀 있으면 Nx를 거친 Vitest가
  121개 파일 모두에서 "failed to find the runner"로 멈춘다(드라이브 글자가 달라 같은 모듈을 두 번 읽는다). 대문자
  `C:\…`로 바꿔 돌리면 통과한다. 앱 폴더에서 `npx vitest run`을 직접 돌릴 때는 생기지 않는다.
