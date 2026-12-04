# 가만히 둔 3D 화면의 비용 측정

F6.5("three.js 상시 비용", 2026-11-26)의 숫자(nuScenes, 가만히 둔 상태의 JS 초당 67.7 → 15.0ms, 그리기 호출 119 → 41)를
**누구나 명령 한 줄로 다시 잴 수 있게** 만든 스크립트다. 원인과 수정은 `docs/edgecases/Edge_F#6.5.md`,
결과 기록은 `.claude/docs/post-mvp-checklist.md`의 F6.5 항목에 있다.

## 재는 방법

```bash
# 1. 배포용 빌드를 띄운다 (개발 서버는 디버그 코드 때문에 숫자가 달라진다)
npm run build
cd apps/ai_detection_viewer_client && npx next start -p 3100

# 2. 다른 터미널에서, 저장소 루트에서
node docs/perf/idle-cost/measure-idle.js              # 소프트웨어 렌더링 (F6.5 표의 "Software GL")
node docs/perf/idle-cost/measure-idle.js --gl gpu     # 내장 GPU (F6.5 표의 "Hardware GL")
node docs/perf/idle-cost/measure-idle.js --out my-run.json   # 결과를 JSON으로도 남긴다
```

스크립트가 하는 일: 화면 없는 Chromium으로 첫 화면(nuScenes, 박스 40개 프레임)을 1440×900으로 연다.
마우스를 구석에 두고 아무것도 하지 않은 채 5초 동안 CPU 프로파일을 뜬다. 이것을 3번 해서 가운데 값을 쓴다.
"선택 없음"과 "박스 하나 선택" 두 경우를 잰다. 앱 코드는 바꾸지 않는다.

## 나오는 숫자

| 열 | 뜻 |
|---|---|
| JS self ms/s | 1초 동안 JS 함수들이 직접 쓴 시간의 합. (idle) (program) (root) (garbage collector)는 뺀다. **F6.5 표의 숫자가 이것이다** |
| Scripting ms/s | Chrome이 세는 스크립트 실행 시간(CDP `ScriptDuration`). 개발자 도구 Performance 탭의 Summary에 나오는 "Scripting"과 같은 계열이라, 손으로 잰 값과 비교할 때 이 열을 본다 |
| shader ms/s | three.js의 `getParameters` + `getProgramCacheKey`가 쓴 시간. F6.5에서 없앤 비용이다 |
| draw calls | 프레임당 그리기 호출 수(three.js `renderer.info.render.calls`, 20프레임의 가운데 값) |
| fps | 2초 동안의 초당 프레임 수 |

그 아래에 JS self time이 가장 큰 함수 5개를 보여 준다(어디에 시간이 가는지 보려고).

## 고치기 전과 비교하려면

수정 커밋은 `62c015c`, 그 바로 앞(고치기 전)은 `c9101c4`이다. 두 커밋을 각각 빌드해 같은 기계에서 연달아 잰다.

```bash
git worktree add --detach C:/w65/before c9101c4    # Windows는 경로 길이 제한이 있어 짧은 경로에 만든다
git worktree add --detach C:/w65/after  62c015c
# 각 worktree에서: node_modules를 연결(또는 설치)하고 → npx next build --webpack → npx next start -p 3100 → 위의 스크립트
```

## 이 스크립트가 F6.5의 숫자를 다시 내는지 확인한 기록 (2026-12-02 KST)

두 커밋을 각각 배포용으로 빌드해 같은 기계(i7-13700HX 노트북)에서 연달아 쟀다. 소프트웨어 렌더링, 1440×900, 5초 창.
결과 파일은 [`2026-12-02/`](2026-12-02/)에 있다.

| nuScenes, 가만히 둔 상태 | F6.5 기록 (2026-11-26) | 이 스크립트 (2026-12-02) |
|---|---|---|
| 고치기 전 `c9101c4`, 선택 없음: JS self ms/s | 67.7 (57.2–71.7) | 72.0 (69.5–76.4), 3번 |
| 고치기 전, 박스 하나 선택 | 81.3 (63.2–84.7) | 77.6 (74.9–90.1), 3번 |
| 고친 뒤 `62c015c`, 선택 없음 | 15.0 (9.8–18.6) | 16.2 (14.6–24.7), 5번 |
| 고친 뒤, 박스 하나 선택 | 14.2 (10.2–18.0) | 13.1 (10.5–16.9), 5번 |
| 셰이더 계산 ms/s (선택 없음) | 29.5 → 0 | 34.9 → 0 |
| 그리기 호출 / 프레임 | 119 → 41 | 119 → 41 |
| Scripting ms/s (선택 없음) | 81.6 → 23.7 | 97.1 → 32.3 |

그리기 호출과 셰이더 계산 0은 정확히 같고, JS self는 범위 안에서 맞는다. 고치기 전 목록의 맨 위는
`getParameters`(25.5ms/s)와 `getProgramCacheKey`(10.2ms/s)였고, 고친 뒤에는 둘 다 사라졌다.

## 숫자를 읽을 때 주의

- **고친 뒤처럼 JS가 적은 화면은 창마다 ±5ms쯤 흔들린다.** 같은 고친 빌드를 3번씩 재면 가운데 값이 20.9, 그다음엔 16.2(5번)가
  나왔다. F6.5 기록의 범위(9.8–18.6)도 넓다. 흔들림을 줄이려면 `--runs 5`처럼 횟수를 늘린다. 표본 간격을 좁히는
  것(`--sample-us 100`)은 권하지 않는다. 프로파일러 자신의 부담이 값을 부풀린다(같은 빌드에서 35–47).
- **절대값은 기계, 전원 상태, 그래픽 방식에 따라 달라진다.** 비교는 같은 날 같은 기계에서 잰 전후의 비율로 한다.
- 소프트웨어 렌더링(SwiftShader)이 기본인 이유는 F6.5 이전의 모든 측정이 그것으로 했기 때문이다.
- 이 숫자는 **CPU의 JS 시간**이지 GPU 시간이나 프레임 시간이 아니다. F6.5 전후 모두 약 59fps였다.
