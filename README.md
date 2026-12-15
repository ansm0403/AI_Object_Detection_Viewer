# AI Object Detection Viewer

자율주행 데이터(nuScenes)의 **3D 라벨을 검수하고, 탐지 모델의 결과를 채점하고, 조건으로 장면을 찾는** 웹 도구입니다.
LiDAR 점구름과 3D 박스, 카메라 6대의 사진이 한 화면에서 같은 선택을 공유합니다.

🔗 **라이브 데모** https://aidviewer.ansmoon.dev &nbsp;·&nbsp; 📖 **사용법** https://aidviewer.ansmoon.dev/guide

<sub>사용법은 실제 화면을 찍은 그림과 목차 15절로 된 한국어 페이지이고, 앱 맨 위 줄의 `가이드`로도 열립니다. 옛 주소 https://ai-object-detection-viewer-ai-detec.vercel.app 도 그대로 동작합니다.</sub>

<!-- 화면 그림은 사용법 페이지의 그림(apps/ai_detection_viewer_client/public/guide/<날짜>/)을 docs/readme/에 복사한 것이다.
     사용법 그림을 다시 찍으면 scripts/guide/README.md의 안내대로 이 복사본도 바꾼다. -->
![검수 화면: 목록, 3D 화면, 카메라 사진이 같은 선택을 공유한다](docs/readme/screen-review.webp)

<sub>검수 화면. 왼쪽 목록에서 고른 차가 가운데 3D 화면(LiDAR 점구름과 3D 박스)과 오른쪽 카메라 사진에서 함께 강조됩니다.</sub>

- **데이터** — nuScenes-mini 전체: 장면 10개, 키프레임 404개, 3D 박스 18,538개, 카메라 6대의 사진 2,424장. LiDAR로 *측정한* 3D이고 화면의 `Measured` 배지가 그 출처를 말합니다.
- **화면** — 스크롤 없는 한 장. 목록, 3D 화면, 카메라 사진, 패널, 타임라인이 선택 상태 하나(`selectedObjectId`)를 공유합니다.
- **서버** — 검수, 평가, 탐색은 서버 없이 동작합니다(정적 파일). 스트리밍 재생만 얇은 재생 서버를 씁니다(저장하는 것이 없는 서버).
- **테스트** — Vitest 1,852개(화면 쪽 순수 로직과 store), JUnit 60개(재생 서버).

**목차** — [네 가지 모드](#네-가지-모드) · [구조](#구조) · [기술 스택](#기술-스택) · [카메라 탐지 평가 결과](#카메라-탐지-평가-결과-요약) · [실행 방법](#실행-방법) · [성능과 트러블슈팅](#성능-개선-기록) · [한계](#현-프로젝트의-한계점) · [라이선스](#데이터-출처--라이선스)

**무엇을 본뜬 도구인가.** 아무 데이터셋이나 받는 범용 서비스가 아니라, **한 조직이 자기 데이터와 모델 결과를 검수하고
평가하는 내부 도구**의 모양입니다. nuScenes는 그 조직의 데이터 자리에 놓은 공개 데이터입니다. 두 가지를 있는 그대로
적습니다: 이 데이터는 제가 모은 것이 아니고(nuScenes 공개 데이터), 데이터셋을 새로 넣는 일은 화면이 아니라 앱 밖의
준비 스크립트가 합니다. 화면이 밖에서 받는 것은 **실려 있는 장면에 대한 3D 탐지 결과 파일**입니다.

실무 도구의 핵심 흐름을 **1인용으로 재현**한 것입니다. 로그인과 여러 사람의 동시 작업은 없습니다. 검수, 평가, 탐색은
서버 없이 동작하고, 스트리밍 재생(Stream)만 기록을 보내 주는 얇은 재생 서버를 씁니다(저장하는 것이 없는 서버입니다).

---

## 네 가지 모드

맨 위 줄에서 모드를 고릅니다. 아래는 모드마다 그림 한 장과 요점이고, 전체 기능은 **[주요 기능 (전체)](docs/readme/FEATURES.md)** 에 있습니다.

### 검수 (Review) — 3D 라벨을 하나씩 판정하고, 틀린 박스를 고칩니다

![박스 수정 화면: 위, 옆, 앞에서 본 화면과 사진 위에 투영한 3D 박스](docs/readme/screen-edit.webp)

- 박스마다 **승인 / 반려 / 판단 불가**를 단축키로 남기고, 반려에는 사유와 메모를 붙입니다. 판정은 브라우저에 저장되고 JSON / CSV로 내보내며, 내보낸 JSON은 다시 불러올 수 있습니다.
- 반려한 박스는 **위 · 옆 · 앞에서 본 화면**에서 끌어서 고칩니다(위 그림). 고치는 동안 3D 화면과 카메라 6대의 사진 위 박스가 함께 움직입니다. 원본 라벨은 바뀌지 않고, 수정은 따로 저장해 원본 위에 덮어 보여 줍니다.
- **연습 모드**: 박스 일부를 정해진 시드로 일부러 어긋나게 만든 데이터로, 도구가 오류를 잡아내는지 채점합니다(찾음 / 놓침 / 헛짚음).

### 평가 (Evaluate) — 모델의 결과를 정답과 대조합니다

![평가 화면: 모델이 놓친 사람과 그 3D 위치](docs/readme/screen-evaluate.webp)

- 실려 있는 2D 탐지 모델(YOLOv8n)의 결과를 정답(3D 박스를 사진에 투영한 사각형)과 대조해 **찾음 / 놓침 / 헛짚음**으로 보입니다. 정답에 LiDAR로 잰 거리가 있어서, 모델이 놓친 물체가 **3D 공간의 어디에 있었는지** 볼 수 있습니다.
- **밖에서 3D 탐지 모델이 낸 결과 파일**(nuScenes 탐지 결과 형식)을 올리면 nuScenes 탐지 벤치마크의 규칙으로 채점합니다(클래스별 AP, mAP, NDS). 214MB 파일도 Web Worker에서 흘려 읽어 약 1초에 읽고, 파일은 서버로 가지 않습니다.
- 숫자를 믿어도 되는지를 함께 보입니다: 패널의 조건 한 줄, 보고서 창, 헛짚음 **표본 검수**(표본 크기와 범위가 붙은 추정).

### 탐색 (Explore) — 조건으로 프레임을 찾습니다

![탐색 화면: "밤 장면" 조건으로 찾은 프레임 목록](docs/readme/screen-explore.webp)

- "보행자가 20m 안에 5명 이상", "LiDAR 점이 없는 박스 10개 이상", "모델이 15개 이상 놓친 프레임" 같은 조건을 여러 개 함께 겁니다.
- 찾은 이유가 화면에 보입니다. 조건이 센 박스만 3D에서 색을 유지하고, 목록의 숫자와 색칠된 박스 수가 같은 함수에서 나옵니다.
- 미리 만든 색인 없이, 메모리에 올라온 박스를 화면과 같은 함수로 훑습니다(조건 하나에 404프레임 약 0.5ms, Node에서 잰 값).

### 스트리밍 (Stream) — 녹화한 주행을 원래 속도로 흘려 봅니다

![스트리밍 화면: 초당 20번의 LiDAR와 채운 박스](docs/readme/screen-stream.webp)

- 녹화한 nuScenes 주행을 **재생 서버(Java Spring)가 원래 찍힌 간격대로 보내고, 화면이 받는 대로 3D에 그립니다.** 달리는 차의 실시간 데이터가 아니라 **로그 재생**입니다(화면에도 `RECORDED DRIVE`라고 적혀 있습니다).
- 다른 모드는 라벨이 있는 순간(초당 2번)만 보이지만, 여기서는 LiDAR가 찍은 것을 모두(초당 20번, 한 번에 점 약 34,700개) 보입니다. 풀기는 Web Worker에서 하고, 못 따라가면 쌓지 않고 버립니다.
- 라이브 데모는 AWS(ECS Fargate, 서울)에 올린 재생 서버에 연결합니다. 한 번에 3명까지, 하루에 정해진 양까지만 보내고, 자리가 없거나 서버를 내려 둔 때에는 누르면 그 사정이 안내됩니다. 움직이는 모습은 [시연 영상(27초)](apps/ai_detection_viewer_client/public/demo/stream.webm)에 있습니다.

<details>
<summary><b>처음 보면 헷갈리는 것: 2D 사진과 3D 화면에서 물체의 위치가 다르게 보이는 이유</b></summary>

앱을 처음 보면 두 뷰어가 같은 물체를 표현하는데 위치·거리감이 다르게 느껴질 수 있습니다.  
**이는 버그가 아닙니다.** 두 뷰어가 완전히 다른 카메라 위치와 시야각으로 같은 공간을 찍기 때문입니다.

**에고 차량이란?**

자율주행 데이터에서 **에고(Ego) 차량**은 카메라·LiDAR 센서를 달고 실제로 주행한 *기록 차량 자체*입니다.  
3D 뷰어의 원점(0, 0, 0)이 항상 에고 차량이고, 다른 모든 물체의 위치는 "에고로부터 몇 m 앞/옆"의  
상대 좌표로 표현됩니다.

**2D 뷰어 — 에고 정면 수평 카메라**

에고 차량 앞에 달린 카메라(CAM_FRONT)가 찍은 사진입니다.  
전방 약 **70° 범위**만 담기며, 물체가 카메라에 가까울수록 이미지에서 크게 보입니다.

```
[에고 차량] ─── 카메라 시야(약 70°) ───▶

╔═══════════════════════════╗
║    나무  (도로)  나무       ║  ← 2D 뷰어에 보이는 것
║         🚗                 ║    (전방 70° 범위만)
╚═══════════════════════════╝
```

**3D 뷰어 — 에고 뒤에서 비스듬히 내려다보는 시점**

3D 뷰어의 카메라는 에고 차량보다 뒤쪽 높은 위치에서 씬 전체를 내려다봅니다.  
자동차 레이싱 게임의 **3인칭 시점(체이스 캠)** 과 비슷합니다.

```
    👁 [3D 뷰어 카메라 — 에고 뒤+위]
      ╲ (비스듬히 내려다봄)
       ╲
    ────────────────────────────
    [에고 차량] ──▶ [🚗] [🚌] [🚶]   ← 3D 뷰어에 보이는 것
    ────────────────────────────        (에고 주변 전체가 보임)
```

**같은 물체가 왜 다르게 느껴지는가**

| | 2D 뷰어 | 3D 뷰어 |
|---|---|---|
| 카메라 위치 | 에고 정면, 수평으로 찍음 | 에고 뒤+위, 비스듬히 내려다봄 |
| 보이는 범위 | 전방 70° 만 | 에고 주변 공간 전체 |
| "가깝다"의 기준 | 이미지에서 차지하는 픽셀 크기 | 3D 씬 전체에서 박스가 얼마나 두드러지는가 |

에고 **15m 앞**에 있는 물체가 **2D에서는 화면 중앙을 크게 차지**하지만,  
**3D에서는 씬 전체 중 작은 박스 하나**로 표시됩니다.  
좌표 데이터는 완전히 동일하고, 카메라 시점이 달라 같은 공간이 다르게 표현되는 것입니다.

> **예시:** 에고 앞 코너를 돌아 진입하는 차량이 2D에서는 "이미 꽤 가까이 진입"처럼 보일 때,  
> 3D에서는 "이제 막 코너를 돌아오는 중"처럼 보일 수 있습니다.  
> 두 뷰어가 보여주는 절대 거리는 같지만, **화면에 얼마나 두드러지는가의 기준이 다릅니다.**

</details>

<details>
<summary><b>COCO 모드는 화면에서 숨겼습니다 (2026-11-29)</b></summary>

**COCO 모드는 화면에서 숨겼습니다 (2026-11-29).** MVP는 COCO 사진의 2D bbox에서 3D를 *추정*해 보여 주는
모드였고(`Estimated` 배지), 이후 nuScenes와 함께 맨 위 줄의 스위처(`COCO | nuScenes`)로 오갈 수 있었습니다.
앱이 nuScenes의 검수·평가 도구가 되면서 그 스위처를 뺐습니다. **COCO의 파서, 3D 추정 로직, 테스트, 샘플
데이터는 저장소에 그대로 있습니다.** 아래에서 COCO를 다루는 대목은 그 코드와 MVP 과정에 관한 기록입니다.

</details>

---

## 구조

![아키텍처 요약: 브라우저, Next.js 클라이언트, 정적 리소스, 재생 서버, 오프라인 준비 스크립트](docs/architecture/aid-architecture.svg)

- **화면(Next.js)과 데이터가 함께 정적으로 배포됩니다.** 데이터는 오프라인 Python 스크립트가 nuScenes-mini 원본에서 미리 만든 파일이고, 화면은 필요한 장면과 프레임만 나눠 받습니다.
- **계산은 브라우저의 순수 함수가 합니다.** 좌표 변환, 3D → 2D 투영, 채점, 검색, 박스 편집은 모두 `lib/` 아래에 있고 React와 store를 모릅니다. 그래서 테스트 대부분이 React 없이 돕니다.
- **선택은 `selectedObjectId` 하나입니다**(Zustand). 검수 기록과 박스 수정은 브라우저의 localStorage에 저장하고, 파일로 내보내고 불러옵니다.
- **서버는 스트리밍 재생에만 있습니다**(Spring Boot, WebSocket + Protobuf). 녹화본을 원래 속도로 보낼 뿐 저장하는 것이 없습니다. 메시지의 약속은 [`proto/replay/v1/replay.proto`](proto/replay/v1/replay.proto) 하나입니다.
- 더 자세한 구조는 [`.claude/docs/architecture.md`](.claude/docs/architecture.md), 저장소를 읽는 순서는 [`ANALYSIS_GUIDE.md`](ANALYSIS_GUIDE.md)에 있습니다.

<details>
<summary><b>폴더 구조 (클릭하여 펼치기)</b></summary>

```
apps/ai_detection_viewer_client/
├── src/
│   ├── app/                # Next.js App Router
│   ├── components/
│   │   ├── workspace/      # 스크롤 없는 화면 틀 (영역 배치만) + 공통 패널 모양
│   │   ├── dataset/        # 데이터 받기: 장면 목차, 장면별 박스, 프레임별 점 (훅)
│   │   ├── scenes/         # 장면 고르기
│   │   ├── camera/         # 카메라 6대의 썸네일 줄, 지금 보는 카메라
│   │   ├── review/         # 3D 박스 검수 UI (판정 버튼, 근거 줄, 진행률, 내보내기 / 불러오기 메뉴와 창, 연습 채점)
│   │   ├── evaluation/     # 평가 모드: 결과 목록, 평가 패널, IoU 고르기, 보고서 창(주행 표, 거리별 낮/밤)
│   │   ├── sample-check/   # 헛짚음 표본 검수: 표본 목록, 판정 패널
│   │   ├── box-edit/       # 박스 수정: 위에서 본 화면(SVG + Canvas), 편집 줄, 숫자 패널, 편집 상태 훅
│   │   ├── explore/        # 장면 탐색: 조건 줄, 결과 목록, 검색 패널
│   │   ├── detection-results/ # 올린 3D 탐지 결과: 모델 메뉴, 확인 창 / 거절 창, 파일을 읽는 Web Worker,
│   │   │                   #   결과 목록, 패널, 올린 결과와 채점을 들고 있는 훅
│   │   ├── viewer-2d/      # SVG 오버레이 이미지 뷰어
│   │   ├── viewer-3d/      # R3F 캔버스, 포인트 클라우드, 3D bbox, Html 라벨
│   │   ├── object-list/    # 비공간 선택 경로
│   │   ├── filters/        # confidence(COCO) / 거리(nuScenes) 슬라이더 + 클래스 토글
│   │   ├── timeline/       # 프레임 썸네일 스트립 + 재생/Follow 컨트롤
│   │   ├── header/         # 앱 타이틀 + 데이터셋 스위처 + Estimated/Measured 배지
│   │   ├── analytics/      # 우측 분석 패널 컨테이너
│   │   ├── charts/         # SVG/CSS 차트 (Recharts 미사용)
│   │   └── inspector/      # 선택된 객체 정보 카드
│   ├── lib/
│   │   ├── coco/           # COCO JSON 파서 (순수 함수)
│   │   ├── nuscenes/       # nuScenes prepped-JSON 파서 + 타입 (순수 함수)
│   │   │                   #   results/: nuScenes 결과 파일 전용 — 바이트를 흘려 읽는 스캐너, 박스 검사,
│   │   │                   #   받을지 거절할지와 그 문장, 클래스 맞춤 표, 벤치마크의 규칙표
│   │   ├── detection3d/    # 3D 채점 (순수 함수, 데이터셋을 모름): 규칙표를 받아 짝짓기, AP / mAP, 오차, 종합 점수
│   │   ├── geometry/       # 2D→3D 추정, 좌표변환(global→ego→three), 3D→2D 투영,
│   │   │                   #   카메라 framing, 깊이 색상, 프레임 보간(lerp/slerp)
│   │   ├── sequence/       # 자동재생 프레임 진행 (순수 nextFrameIndex)
│   │   ├── cameras/        # 카메라 6대: 어느 카메라가 박스를 보는가, 보여 줄 카메라 고르기
│   │   ├── scenes/         # 장면을 받는 순서, 장면 하나 받기
│   │   ├── data/           # 파일 받기와 프레임 만들기, 한도가 있는 캐시
│   │   ├── review/         # 검수 로직 (순수 함수): 기록 전이, 진행률, 대기열, 단축키 해석,
│   │   │                   #   내보내기(JSON/CSV), 불러오기(파일 검증, 넣으면 어떻게 되는지 계산), 저장값 검증,
│   │   │                   #   연습용 변형과 채점
│   │   ├── evaluation/     # 채점 (순수 함수): 짝짓기, Precision / Recall, 장면·주행 단위 집계,
│   │   │                   #   거리 구간별 비교, 근처에 정답 없는 헛짚음 목록
│   │   ├── tracks/         # 궤적 보기 (순수 함수): 물체의 트랙, 지금 프레임에서 본 길, 범례의 글자
│   │   ├── editing/        # 박스 수정 (순수 함수): 숫자 7개, 위에서 본 화면의 투영, 끌기 / 키가 하는 일,
│   │   │                   #   원본과의 차이, 수정 덮어쓰기, 실행 취소 이력, 저장값 검증
│   │   ├── sampling/       # 표본 (순수 함수): 고정 시드로 뽑기, 비율의 범위(추정), 판정 요약, 내보내기 / 불러오기
│   │   ├── search/         # 장면 탐색의 조건과 검색 (순수 함수)
│   │   ├── selectors/      # 가시 detection / 거리 필터 / 히스토그램 / 클래스 카운트
│   │   ├── ui/             # 클래스별 색상 / 거리 상수 / 짧은 ID 표시
│   │   └── types/          # Frame, Detection2D/3D, Point3D, source 플래그
│   ├── store/              # Zustand store: viewer-store(UI 상태만) + review-store(검수 기록, 저장됨)
│   │                       #   + edit-store(박스 수정 기록, 따로 저장됨)
│   └── ...
├── scripts/
│   ├── generate_predictions.py   # COCO val2017 → YOLOv8n 추론 (confidence 채움)
│   ├── prep_nuscenes.py          # nuScenes 관계형 테이블 → 장면별 정적 파일 + LiDAR 디코드 + 사진 줄이기
│   ├── predict_nuscenes.py       # nuScenes 원본 사진 → YOLOv8n 추론 (장면별 예측 파일)
│   ├── make_sample_results.py    # 실려 있는 라벨 → 연습용 3D 결과 파일 (모델의 출력이 아님)
│   └── prep_replay.py            # 장면 하나 → 스트리밍 재생용 녹화 묶음 (LiDAR 전부 + 앞 카메라 + 박스. 저장소 밖에 만든다)
├── public/sample-data/
│   ├── frame_*.jpg + sample.json # COCO 10장 + YOLO 추론
│   └── nuscenes/                 # scenes.json(목차) + scenes/<장면>/ (박스, 예측, 프레임별 점, 사진 6대)
│                                 #   + sample-results/ (연습용 3D 결과 파일)
└── tests/integration/            # 선택 동기화 / 프레임 전환 / 추적 계약 테스트
```

스트리밍 재생(Stream)의 코드는 세 곳에 있습니다: 메시지의 약속 `proto/replay/v1/replay.proto`, 재생 서버
`apps/replay_server/`(Spring), 받는 쪽 `apps/ai_detection_viewer_client/src/lib/replay/`(순수 로직)와
`src/components/replay/`(Web Worker, 화면).

상세 데이터 모델과 컴포넌트 계약은 [`.claude/docs/architecture.md`](.claude/docs/architecture.md)를 참고하세요.

</details>

---

## 프로젝트 목적과 계기

자율주행 데이터를 시각화하는 프론트엔드 직무 공고를 접하면서 시작한 학습용 포트폴리오입니다.
**해당 공고는 이미 종료되었지만**, 직무에서 요구한 역량(3D 시각화, AI 데이터 도메인, 멀티뷰 동기화)을
실제로 구현해보는 것 자체가 목적으로 남았습니다.

기존 포트폴리오(호텔 예약, 쇼핑몰)에서는 다루지 못했던 **3D 렌더링**과 **AI 데이터 포맷 처리**를
직접 만져보면서, 프론트엔드의 영역을 한 단계 넓히는 것이 핵심 동기입니다.

처음에는 자율주행 데이터 전체(LiDAR / 센서 동기화 / 좌표계 변환)를 한 번에 다루기 어렵다고 판단해,
**범용 AI 데이터(COCO Object Detection)의 2D bbox에서 3D를 추정하는 것**으로 범위를 좁혀 MVP를
완성했습니다.

이후 MVP의 가장 큰 약점이었던 "*3D가 실제 측정값이 아닌 추정값*"이라는 꼬리표를 떼기 위해,
**nuScenes(자율주행 데이터셋)의 실측 3D 박스와 실측 LiDAR 점구름**을 추가했습니다.
그때는 COCO를 대체하지 않고 **데이터셋 스위처로 공존**시켜, "추정 → 실측"으로 나아간 과정을 화면에서
나란히 볼 수 있게 했습니다.

그 뒤 nuScenes 쪽이 3D 라벨 검수, 카메라 모델 평가, 장면 탐색, 박스 수정으로 커지면서 앱은 nuScenes
데이터의 품질을 보는 도구가 됐고, **2026-11-29에 COCO 모드를 화면에서 숨겼습니다.** COCO의 코드와 테스트는
지우지 않고 남겼습니다.

---

## 기술 스택

![Next JS](https://img.shields.io/badge/Next-black.svg?style=for-the-badge&logo=next.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/typescript-%23007ACC.svg?style=for-the-badge&logo=typescript&logoColor=white)<br>
![TailwindCSS](https://img.shields.io/badge/tailwindcss-%2338B2AC.svg?style=for-the-badge&logo=tailwind-css&logoColor=white)
![Threejs](https://img.shields.io/badge/threejs-black?style=for-the-badge&logo=three.js&logoColor=white)<br>
![Vitest](https://img.shields.io/badge/-Vitest-252529?style=for-the-badge&logo=vitest&logoColor=FCC72B)
![Python](https://img.shields.io/badge/python-3670A0?style=for-the-badge&logo=python&logoColor=ffdd54)<br>
![GitHub Actions](https://img.shields.io/badge/github%20actions-%232671E5.svg?style=for-the-badge&logo=githubactions&logoColor=white)
![Vercel](https://img.shields.io/badge/vercel-%23000000.svg?style=for-the-badge&logo=vercel&logoColor=white)


| 영역 | 스택 | 선택 이유 |
|---|---|---|
| 프레임워크 | Next.js 16, TypeScript 5.9 | App Router, 정적 자원 서빙, 타입 안전 |
| 3D 렌더링 | Three.js 0.184, React Three Fiber 9, @react-three/drei 10 | React 생태계와 자연스러운 연동, useEffect cleanup으로 GPU 메모리 자동 관리 |
| 상태 관리 | Zustand 5 | 4개 뷰(2D / 3D / 리스트 / 분석)가 단일 선택 상태를 공유 — boilerplate 최소 |
| 스타일 | Tailwind CSS 3.4 | 빠른 레이아웃 반복, 다크 톤 디자인 시스템 구축 |
| 2D 오버레이 | SVG (`viewBox` + `<rect>`) | bbox 좌표를 산술 없이 매핑, 브라우저가 스케일링 처리 |
| 3D 데이터 | nuScenes-mini (+ MVP의 COCO val2017) | 화면은 실측 3D(nuScenes). MVP의 추정 3D(COCO)는 화면에서 숨기고 코드와 테스트로 남김 |
| 데이터 파이프라인 | Python 3.13 (+ Pillow, 예측에는 ultralytics) | 오프라인 prep 스크립트가 nuScenes 관계형 테이블 → 장면별 정적 JSON으로 평탄화, `.pcd.bin` LiDAR를 `struct`로 디코드, 사진을 줄임 (devkit 미설치) |
| 테스트 | Vitest | 순수 함수 / Zustand store / 셀렉터 / 좌표변환·투영 / 채점·표본·검색 단위 + 통합 테스트 **1,852개** (2026-12-08. 재생 서버에는 JUnit 60개가 따로 있습니다). 평가 숫자는 저장소의 실제 파일로 계산해 고정 |
| 모노레포 | Nx 22.7 | 화면 앱의 워크스페이스. 재생 서버(Spring)는 같은 저장소에 있고 Gradle로 따로 빌드합니다 |
| 스트리밍 재생 서버 | Java 25, Spring Boot 4.2, WebSocket, Protobuf | 녹화한 주행을 원래 간격대로 보내는 얇은 서버(Stream 모드 전용). 저장하는 것이 없습니다(DB, 로그인 없음). 메시지의 약속을 스키마 파일 하나에 두고 Java와 TypeScript 코드를 각각 만듭니다 |
| 배포 | Vercel | Next.js 공식, GitHub 연동 자동 배포. 화면은 정적 서빙입니다 |
| 재생 서버 배포 | AWS ECS Fargate (서울) | 0.25 vCPU + 1GB 한 대, 로드 밸런서(HTTPS · WebSocket) 뒤. 이미지는 Docker로 만들어 ECR에 올립니다. 절차와 만든 것: [docs/deploy/replay_server_fargate.md](docs/deploy/replay_server_fargate.md) |

### 기술 선택 시 고민했던 부분

| 선택 | 이유 한 줄 |
|---|---|
| React Three Fiber (Three.js 직접 사용 대신) | 렌더링 루프, GPU 메모리 정리, 상태 동기화를 React 방식으로 다룹니다 |
| TanStack Query 미도입 | 데이터가 정적 JSON이라 캐싱 · 무효화 · 재시도가 필요 없습니다 |
| Recharts 미도입 | 차트 요소가 적어 직접 쓴 SVG / CSS로 충분했고, 의존성이 늘지 않습니다 |
| 코어 로직과 React의 분리 | 파싱, 좌표 변환, 셀렉터는 `lib/`의 순수 함수이고 컴포넌트와 store는 호출자입니다 |
| nuScenes (KITTI / Waymo 대신) | JSON 관계형 테이블, 360° 센서 구성, 정적 번들에 맞는 가벼운 mini 묶음 |
| 오프라인 prep → 정적 JSON | 스크립트는 원시 값만 내보내고, 좌표 변환과 투영은 브라우저의 TS 순수 함수가 합니다 |
| 교체가 아닌 공존, 그 뒤 COCO 숨김 | 추정(COCO)과 실측(nuScenes)을 스위처로 함께 두었다가, 도구의 쓰임이 nuScenes로 모여 숨겼습니다 |

<details>
<summary><b>일곱 가지 선택의 전체 설명 (클릭하여 펼치기)</b></summary>

### 1. Three.js 직접 사용 vs React Three Fiber

Three.js를 직접 쓰면 React 렌더링 루프 충돌, 메모리 수동 관리, Zustand 동기화 코드를 별도로
작성해야 합니다. R3F는 이 셋을 React 방식으로 흡수합니다.

**채택: R3F.** 단순한 타협이 아니라 React + 3D 조합에서 합리적인 선택이며, R3F를 배우면서
geometry / material / camera / lighting 같은 Three.js 핵심 개념도 자연스럽게 학습할 수 있다고 판단했습니다.

### 2. TanStack Query 미도입

데이터 소스가 정적 JSON입니다. 캐싱 / 무효화 / 재시도가 필요 없는 환경에서 라이브러리를
들이는 것은 명백한 오버스펙이라고 판단해 `useEffect + fetch + AbortController` 패턴만 사용했습니다.

### 3. Recharts 미도입

분석 패널의 confidence 히스토그램과 클래스 카운트 바를 처음에는 Recharts로 만들 계획이었지만,
프레임당 객체 ≤10개 / 차트 요소 ≤5개 규모에서는 **직접 작성한 SVG / CSS**로 충분했고,
의존성 / 번들 사이즈가 늘지 않는다는 이점이 컸습니다. 핸드-롤된 차트는 confidence 슬라이더와의
threshold 오버레이도 자유롭게 그릴 수 있었습니다.

### 4. 코어 로직과 React의 분리

COCO/nuScenes 파싱, 2D→3D·3D→2D 좌표 변환, 셀렉터는 모두 `lib/` 아래의 순수 함수입니다.
React 컴포넌트와 Zustand store는 이 함수들의 호출자일 뿐, 도메인 로직을 직접 들고 있지 않습니다.
이 경계 덕분에 테스트의 대부분이 React 환경 없이도 빠르게 돌아갑니다.

### 5. nuScenes 선택 (KITTI / Waymo 대신)

실측 3D 데이터셋 후보로 KITTI / Waymo / nuScenes를 비교했습니다. **nuScenes를 채택한 이유**는
(1) 어노테이션이 웹친화적인 JSON 관계형 테이블이라 기존 DB 경험을 활용하기 좋고,
(2) 360°·현대적 센서 구성이라 시각화 임팩트가 크며, (3) mini 셋이 가벼워 정적 번들에 적합하기
때문입니다. KITTI는 라벨 구조와 좌표계를 익히는 *학습용 디딤돌*로만 사용하고 실제 연동은 하지 않았습니다.

### 6. 오프라인 prep → 정적 JSON, 좌표 변환은 lib/ TS

nuScenes는 KITTI Level 1 같은 "무변환 경로"가 없습니다 — 어노테이션이 global 좌표라 박스만 그려도
`global→ego` 변환과 축 관례(z-up→y-up)가 필요합니다. 이를 **런타임 백엔드 없이** 처리하기 위해,
빌드타임 Python 스크립트가 관계형 테이블을 평탄화해 **원시 값만 담은 정적 JSON**으로 내보내고(좌표
계산 없음), **모든 좌표 변환·투영은 브라우저의 `lib/` TS 순수 함수**가 담당해 Vitest로 검증합니다.
덕분에 Vercel 정적 서빙 정체성을 그대로 유지합니다. (Immutable Rule #3)

### 7. 교체가 아닌 공존 (데이터셋 스위처)

nuScenes 실측 3D를 추가하면서 COCO를 *대체*할 수도 있었지만, 그러면 YOLO confidence /
히스토그램 / 추정 3D 같은 기존 작업이 사라집니다. 대신 **데이터셋 스위처로 공존**시켜 "추정 vs 실측"을
나란히 비교할 수 있게 했고, 한쪽 작업을 버리지 않으면서 서사를 강화했습니다.

**(2026-11-29 덧붙임) 이후 COCO 모드를 화면에서 숨겼습니다.** 검수, 평가, 탐색, 박스 수정은 모두 실측 3D가
있는 nuScenes에서만 동작해서, COCO로 바꾸면 그 기능들이 전부 사라진 화면이 나왔습니다. 도구의 쓰임이
nuScenes 하나로 모였으므로 스위처를 빼고 그 자리에 데이터 이름(`nuScenes`)만 두었습니다. 코드를 지우지 않고
숨기기만 한 이유는 변경이 작고 되돌릴 수 있기 때문입니다(`Header.tsx`의 데이터셋 목록 한 줄). 대신 COCO
화면은 더 이상 화면 확인 스크립트로 검증하지 않습니다(파서와 추정 로직의 단위 테스트는 계속 돕니다).

</details>

---

## 카메라 탐지 평가 결과 (요약)

> **읽기 전에.** 아래 숫자는 "이 조건으로 이 데이터를 채점했을 때 관찰된 값"입니다. **모델의 성능 수치가 아닙니다.**
> 조건, 주행 단위 표, 낮과 밤, 표본 검수, 한계 열 가지는 **[카메라 탐지 평가 결과 (전체)](docs/readme/EVALUATION_RESULTS.md)** 에 있습니다.

YOLOv8n(공개 가중치 그대로, nuScenes로 추가 학습하지 않음)을 nuScenes-mini의 사진 2,424장에 돌려, 3D 박스를 사진에 투영한 정답과 대조했습니다(모델 점수 0.25 이상).

| 겹침 기준 | 찾음 | 놓침 | 헛짚음 | Precision | Recall |
|---|---|---|---|---|---|
| **IoU 0.3 (이 도구의 기본)** | 6,726 | 5,292 | 3,514 | **65.7%** | **56.0%** |
| IoU 0.5 (표준 기준) | 5,462 | 6,556 | 5,231 | 51.1% | 45.4% |

- **기준 하나로 전체 숫자가 10~15%p 움직입니다.** 정답이 헐거운 사각형이라 기본을 0.3으로 두었고, 화면에서 두 값을 오갈 수 있습니다.
- **독립인 자료는 프레임 404개가 아니라 주행 8번입니다.** 채점한 정답 12,018개는 서로 다른 물체 654개가 되풀이해 찍힌 것입니다.
- **밤 장면의 Recall이 낮게 관찰됐습니다**(낮 64.1%, 밤 32.7%, IoU 0.3). 다만 밤 장면 3개는 모두 같은 주행에서 나왔고, 원인은 이 자료로 밝혀지지 않습니다.
- **"근처에 정답이 없는 헛짚음" 1,452개에서 표본 100개를 눈으로 판정했습니다.** 83개에 실제 차량이나 사람이 있었고 그 사진에 정답 박스가 없었습니다. 전체로는 약 75~89%로 추정됩니다(95% 범위. 1,452개를 센 값이 아닙니다).

---

## 실행 방법

### 요구 사항

- Node.js 20+
- npm
- (선택) Python 3.13 + Pillow(+ 예측을 다시 만들려면 ultralytics) — nuScenes 샘플 데이터를 직접
  재생성할 때만 필요. 생성된 파일은 이미 저장소에 포함되어 있어 앱 실행에는 불필요합니다.

### 로컬 개발

```bash
# 1. 저장소 클론 후 루트에서 의존성 설치
npm install

# 2. 개발 서버 실행 (Nx CLI 사용)
npx nx dev ai_detection_viewer_client
# → http://localhost:3000

# 3. 테스트 (Vitest, 1,852개)
npx nx test ai_detection_viewer_client
# 또는 앱 디렉토리에서
cd apps/ai_detection_viewer_client && npm test
```

### 프로덕션 빌드

```bash
npx nx build ai_detection_viewer_client
```

### (선택) 스트리밍 재생(Stream) 켜기

Stream 모드는 재생 서버와 녹화 묶음이 있어야 동작합니다. JDK 25와 nuScenes-mini 원본이 필요합니다.

```bash
# 1) 장면 하나의 녹화 묶음을 만든다 (약 1분, 약 93MB. 저장소 밖 C:\data\sets\nuscenes_replay 에 생긴다)
python scripts/prep_replay.py --scenes scene-0916
# 2) 재생 서버를 켠다 (ws://localhost:9090/replay)
cd apps/replay_server
./gradlew bootRun
# 3) 앱을 띄우고(npx nx dev ai_detection_viewer_client) 맨 위 줄의 Stream(한글 화면에서는 스트리밍)을 누른다
```

서버의 설정과 구조는 [`apps/replay_server/README.md`](apps/replay_server/README.md)에 있습니다.

### (선택) nuScenes 샘플 데이터 재생성

```bash
# nuScenes-mini를 로컬에 받아둔 경우에만 (저장소 루트에서 실행).
# 1) 장면 10개 전부: 목차 + 장면별 박스 파일 + 프레임별 LiDAR 점 파일 + 줄인 사진(960×540 WebP)
python scripts/prep_nuscenes.py --dataroot C:\data\sets\nuscenes
# 2) 원본 사진(1600×900)에 YOLOv8n을 돌려 장면별 예측 파일을 만든다 (CPU로 약 5분)
python scripts/predict_nuscenes.py --dataroot C:\data\sets\nuscenes
# → apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes.json + scenes/<장면>/…
#   (같은 입력으로 다시 돌리면 같은 파일이 나온다. 장면 하나만: --scenes scene-0916)
```

---

## 성능 개선 기록

| 항목 | 전 → 후 | 한 일 |
|---|---|---|
| 가만히 있을 때의 3D 비용 | JS 초당 67.7 → 15.0ms(소프트웨어 렌더링), 그리기 호출 119 → 41 | 박스마다 있던 "투명 + 양면" 클릭용 mesh를 `visible={false}`로 (레이캐스터는 `visible`을 보지 않아 클릭은 그대로) |
| 데이터 40배 (10 → 404프레임) | 첫 화면에 필요한 데이터 152MB → 210KB(압축) | 목차 → 화면의 장면 → 나머지 장면 → 프레임을 열 때 점과 사진으로 나눠 받기 |
| 스트리밍에서 화면이 느려질 때 | 화면 스레드를 6배 늦췄을 때 서버 시계보다 뒤처진 시간 2.7초(10초 만에) → 0.07초 | 가장 새 것만 그리고 나머지는 버리기, 점 버퍼 세 쌍을 돌려 쓰기 |
| GPU 메모리 누수 | 클래스 토글을 되풀이하면 geometry 12 → 49개(정리 없음), 4~12개(정리 있음) | `useEffect` cleanup에서 `geometry.dispose()` |
| 전체 장면 재채점 | 슬라이더를 움직일 때마다 70~100ms 막힘 → 멈춘 뒤 한 번 | 화면의 장면은 즉시, 전체 장면은 슬라이더가 250ms 멈춘 뒤에 |

재는 조건(빌드, 브라우저, 날짜)은 아래 전체 표에 있고, 스트리밍의 숫자는 [주요 기능](docs/readme/FEATURES.md#nuscenes--스트리밍-재생-stream)의 스트리밍 절에 있습니다.

<details>
<summary><b>전체 표 14개와 Lighthouse 측정 기록 (클릭하여 펼치기)</b></summary>

| 항목 | 문제 | 해결 |
|---|---|---|
| GPU 메모리 누수 | `BufferGeometry` / `EdgesGeometry`는 three.js 렌더러가 `dispose()` 전까지 GPU 버퍼를 붙잡아 GC로 회수되지 않아, 필터로 geometry가 교체될 때마다 GPU에 잔존 (당시 프레임 전환은 Canvas 리마운트로 WebGL 컨텍스트째 정리되는 구조 — R3F 코드 기준. 2026-05-29 클래스 토글 반복 실측: cleanup 없음 12 → 49, 있음 4~12) | `PointCloud.tsx` / `BBox3D.tsx`에 `useEffect` cleanup으로 `geometry.dispose()` 호출 (코드 리뷰에서 예방 적용 후 실측으로 검증, Edge_#4 Case 4) |
| 카메라 상태 누적 (COCO) | 프레임 전환 시 이전 프레임의 카메라 위치 / 회전이 새 씬에 그대로 적용 | `<Viewer3D key={frame.id}>` remount 패턴으로 R3F 캔버스 전체 재초기화 |
| 자동재생 카메라 바운스 (nuScenes) | remount 패턴이 자동재생 시 0.5초마다 카메라를 리셋해 화면이 튐 | nuScenes는 **stable key**로 캔버스를 유지(no-remount) + 초기 framing을 freeze → 박스만 움직이고 카메라는 고정 |
| 포인트 클라우드 필터링 | 필터 변경 시 enrich 단계의 전체 포인트가 모두 렌더링됨 | `Point3D.detectionId`로 렌더 시점에 `visibleIds` 필터, 필터 변경 시 geometry만 재빌드 |
| LiDAR 점 개수 | 1 스윕 ~34.7k점은 웹 전송/렌더에 과함 | 오프라인 **voxel-grid 데시메이션**으로 ~6.5k pts/frame(균일 밀도)로 축소, CLI 튜닝 가능 |
| nuScenes JSON 용량 | 점 배열을 pretty-print하니 파일 크기 3배 | 점 배열은 **무들여쓰기 compact dump**로 직렬화 → ~1.4MB(10프레임) |
| 깊이 색 가시성 | 고정 `[1,8]` 램프가 압축된 z 분포에서 단색처럼 보임 | 프레임별 `depthRange` fit으로 전체 램프 활용 |
| 프레임 간 box tween 비용 | ~58박스를 매 프레임 보간 | lerp+slerp는 박스당 수 연산이라 60fps에서 무시 가능 — 측정 후 전체 박스에 적용 |
| GPU 메모리 audit | 누수 의심 잔존 | 10 프레임 라운드트립 후 `WebGLRenderer.info.memory.geometries` 측정: monotonic growth 없음 확인 |
| 차트 번들 사이즈 | Recharts 도입 시 ~50KB+ 추가 | SVG / CSS로 차트 직접 작성, 의존성 0 추가 |
| 가만히 있을 때의 3D 비용 | 박스마다 있는 클릭용 mesh가 "투명 + 양면"이라 three.js가 매 프레임 두 번 그리며 셰이더 정보를 다시 따짐 | 클릭용 mesh를 `visible={false}`로(레이캐스터는 `visible`을 보지 않아 클릭은 그대로). nuScenes 박스 40개 프레임에서 JS 초당 67.7 → 15.0ms(소프트웨어 렌더링) / 114.3 → 34.1ms(내장 GPU), 그리기 호출 119 → 41 (배포용 빌드, 2026-11-26, 5초 프로파일 3회의 가운데 값. Edge_F#6.5) |
| 데이터 40배 (10 → 404프레임) | 파일 하나에 전부 넣던 구조로는 첫 화면에 152MB가 필요 | 목차 → 화면의 장면 → 나머지 장면(뒤에서) → 프레임을 열 때 점과 사진으로 나눠 받기. 첫 화면에 필요한 데이터 210KB(압축), 첫 화면 0.97초(20Mbps) / 1.62초(9Mbps), 장면 10개를 다 돈 뒤 JS 메모리 53.8MB (배포용 빌드, 헤드리스 Chromium, 2026-11-27, 3회의 가운데 값) |
| 전체 장면 재채점 | 점수 슬라이더를 움직일 때마다 사진 2,424장을 다시 채점하면 다음 화면이 막힘(한 번에 70~100ms) | 화면의 장면은 즉시, 전체 장면은 슬라이더가 250ms 멈춘 뒤에 한 번. `useDeferredValue`는 재 보니 매 칸마다 계산이 돌아 쓰지 않음 (Edge_F#7 Case 8) |
| Tailwind JIT arbitrary class | 상수 문자열에서 추출 실패로 그리드가 무너짐 | grid 클래스를 `page.tsx` JSX className에 직접 기입, JIT extraction 신뢰성 회복 |

세부 사례와 의사결정 근거는 [`docs/edgecases/`](docs/edgecases/) 하위 문서에 남겨두었습니다.

### Lighthouse 측정 기록

| 시점 | 진입 화면 | Performance | LCP | 측정 도구 | 근거 |
|---|---|---|---|---|---|
| MVP · 2026-05-29 | COCO (sample.json 14KB) | **98.8** | 0.8s | Chrome DevTools Lighthouse, 모바일 Slow 4G, 5회 평균 | 당시 로컬 작업 기록(산문)만 남아 있고 리포트 파일은 없음 |
| 2026-10-26 배포본 (nuScenes 10프레임 시점) | nuScenes (nuscenes.json 545KB 전송 + CAM_FRONT 1600×900) | **55.6** (52·65·53·61·47) | 5.6s | Lighthouse 12.8 CLI, headless Chrome, 모바일 412px, simulated Slow 4G (150ms RTT · 1.6Mbps · CPU×4), 5회 평균 | [`docs/perf/lighthouse/2026-10-26/`](docs/perf/lighthouse/2026-10-26/) (summary.json + 리포트 5개) |

nuScenes를 기본 진입으로 바꾼 뒤(F2-A) 첫 화면이 실측 이미지와 LiDAR JSON을 받게 되어 LCP가 0.8s → 5.6s로 커졌습니다.
LCP 요소는 2D 뷰어의 CAM_FRONT `<image>`, TBT는 평균 1.5s(CPU 4배 감속 기준)입니다. 두 수치는 측정 시점과 진입 화면이 다르므로 항상 함께 인용합니다.
**그 뒤 데이터를 나눠 받게 바꾸고 사진을 960×540 WebP로 줄였지만(위 표), Lighthouse는 다시 재지 않았습니다.** 지금 배포본의 점수는 이 표에 없습니다.

</details>

## 트러블슈팅

| 문제 | 원인 | 해결 |
|---|---|---|
| 3D 깊이 반전: 큰 객체가 화면 뒤로 밀려남 | 카메라가 반대 방향을 보고 있어 깊이의 뜻이 뒤집힘 | 카메라 위치 한 줄을 바꿈 |
| 겹친 2D bbox를 누르면 가려진 작은 객체가 선택됨 | SVG는 `z-index`가 아니라 그리는 순서로 클릭 대상을 정함 | 면적 오름차순으로 정렬해 큰 박스를 마지막에 그림 |
| 빈 공간을 눌러도 선택이 풀리지 않음 | drei `<Grid>`가 거대한 plane이라 거의 모든 클릭을 가로챔 | grid mesh의 `raycast`를 빈 함수로 덮어씀 |
| nuScenes 화면에 박스가 2개쯤만 보임 | COCO에 맞춘 카메라와 fog가 수십 미터 밖의 실측 박스를 가림 | 데이터셋별 카메라 framing |
| LiDAR 점구름이 박스와 어긋남 | 두 센서의 촬영 시점 사이에 차가 움직임 | `sensor → global → cam-ego`를 거쳐 정렬 |
| 깊이 색 그라데이션이 안 보임 | 고정 색 램프의 위쪽 15%만 쓰임 | 프레임별 실제 깊이 범위로 램프를 맞춤 |

<details>
<summary><b>여섯 사례의 전체 설명과 코드 링크 (클릭하여 펼치기)</b></summary>

프로젝트에서 직접 겪고 해결한 사례들입니다. root cause / 대안 분석은
[`docs/edgecases/`](docs/edgecases/) 문서에 자세히 남겨두었습니다.

### 1. 3D 깊이 반전 — 큰 객체가 화면 뒤로 밀려나던 문제

- **문제**: estimator는 z를 "카메라까지의 거리"로 인코딩(작은 z = 가까움)하지만,
  카메라가 `+z` 쪽에 있어 `-z` 방향을 응시하고 있어 깊이 의미가 정반대로 나타남.
- **해결**: 카메라 위치를 `[0, 0, +14]` → `[0, 0, -10]`로 옮겨 `+z` 방향을 응시하게 함.
  estimator·tests·spec 한 줄도 건드리지 않고 한 줄만 변경.
- **코드**: [`Viewer3D.tsx#L65`](https://github.com/ansm0403/AI_Object_Detection_Viewer/blob/982dbd8b14f403e100c4581dbd4324237fb5036e/apps/ai_detection_viewer_client/src/components/viewer-3d/Viewer3D.tsx#L65)
  (COCO 카메라. nuScenes는 같은 줄에서 실측 박스에 맞춘 위치를 씀)
  · 상세: `docs/edgecases/Edge_#4.md` Case 2

### 2. 겹친 2D bbox 클릭 우선순위 불일치

- **문제**: SVG는 CSS `z-index`를 무시하고 paint order(배열 순서)대로 hit-test 하므로,
  COCO `annotations` 배열 순서에 따라 시각적으로 앞에 있는 큰 객체를 클릭해도 가려진
  작은 객체가 선택되는 경우 발생.
- **해결**: detection 목록을 bbox 면적 오름차순으로 정렬해 큰 bbox가 마지막에 paint되어
  hit-test 스택 최상단을 차지하게 함. COCO(추정 3D)에서는 3D estimator도 "큰 면적 = 가까운 z"를
  쓰므로 두 뷰의 앞뒤 판단이 일치함. nuScenes는 3D가 실측 위치라 2D 정렬만 면적 근사.
- **한계**: 면적은 깊이의 근사라, 큰 박스 안에 완전히 들어간 작은 박스는 2D에서 클릭되지 않고
  객체 리스트로 선택함.
- **코드**: [`Viewer2D.tsx#L26-L35`](https://github.com/ansm0403/AI_Object_Detection_Viewer/blob/982dbd8b14f403e100c4581dbd4324237fb5036e/apps/ai_detection_viewer_client/src/components/viewer-2d/Viewer2D.tsx#L26-L35)
  · 상세: `docs/edgecases/Edge_#2.md` Case 1

### 3. drei `<Grid>` raycast가 "빈 공간 deselect" 깨뜨림

- **문제**: R3F의 `<Canvas onPointerMissed>`는 raycast가 *아무것도* 맞히지 않을 때만
  발화. UI 다듬기에서 추가한 drei `<Grid infiniteGrid>`는 시각적으로는 페이드되지만
  실제로는 거대한 plane mesh라 거의 모든 클릭이 grid를 맞춰 `onPointerMissed`가 발화하지
  않음 → "빈 공간 클릭 = 선택 해제" 계약이 시각적 회귀 없이 조용히 깨짐.
- **해결**: `useRef`로 grid mesh를 잡고 mount 직후 `useEffect`에서 해당 mesh의 `raycast`
  메소드를 no-op으로 덮어씀. 시각은 유지하면서 raycaster에는 "보이지 않게" 만들어
  deselect 계약을 복구.
- **코드**: [`Scene.tsx#L65-L72`](https://github.com/ansm0403/AI_Object_Detection_Viewer/blob/982dbd8b14f403e100c4581dbd4324237fb5036e/apps/ai_detection_viewer_client/src/components/viewer-3d/Scene.tsx#L65-L72)
  · 상세: `docs/edgecases/Edge_#9.5.md` Case A


### 4. nuScenes 점구름이 COCO용 카메라/fog에 가려짐

- **문제**: COCO 추정 씬에 맞춰 튜닝한 카메라(`-z` 응시)와 fog `[10, 28]`이, 수십 미터 밖
  `-z` 방향에 펼쳐진 실측 nuScenes 박스 클라우드를 **등지거나 안개로 완전히 가림** → 렌더해보니
  ~2개 박스만 보임. (rendering으로 검증해서 발견)
- **해결**: 데이터셋별 카메라 framing. nuScenes는 박스 클라우드에 맞춰 카메라를 fit(뒤+위에서
  전방 응시)하고 `far`를 600으로 넓히며 fog를 끔. COCO는 기존 튜닝을 유지(`source`로 분기).
- **코드**: `lib/geometry/camera-framing.ts` · 상세: `docs/edgecases/Edge_F#2.md` Case 3

### 5. LiDAR 점구름이 박스와 어긋남

- **문제**: 점은 **LiDAR 센서 프레임**에서 태어나고 박스는 **CAM_FRONT ego 프레임**에 있는데,
  두 센서의 촬영 시점 사이에 차가 몇 cm 움직여 단순 정렬 시 점과 박스가 어긋남.
- **해결**: `sensor → GLOBAL → cam-ego`를 경유해 정렬. GLOBAL을 거치면서 ego_pose 타임스탬프
  불일치를 흡수. (LiDAR 동심원 링이 센서 원점을 중심으로 박스를 감싸는지로 렌더 검증)
- **코드**: `lib/geometry/transforms.ts` `sensorToGlobal` · 상세: `docs/edgecases/Edge_F#2.md` Case 4

### 6. 깊이 색상 그라데이션이 안 보임

- **문제**: estimator가 COCO 객체를 z∈[7, 8]로 압축해, 고정 `[1, 8]` 색 램프의 상위 ~15%만
  사용 → 거의 단색으로 보임.
- **해결**: 프레임별 실제 z 범위로 램프를 fit(`depthRange`). "모두 비슷한 깊이"인 프레임도
  전체 램프를 채우게 됨. (트레이드오프: 같은 객체가 프레임마다 다르게 칠해질 수 있음 — 깊이는
  추정값이라 수용)
- **코드**: `lib/geometry/depth-color.ts` · 상세: `docs/edgecases/Edge_F#1.md` Case 1


</details>

---

## 현 프로젝트의 한계점

- **nuScenes-mini는 맛보기 묶음입니다.** 전체(장면 850개)의 일부이고, 레이더와 지도는 쓰지 않습니다. 검수 · 평가 · 탐색은 라벨이 있는 키프레임만 봅니다.
- **평가 숫자는 조건이 붙은 관찰입니다.** 모델의 성능 수치가 아닙니다. 이 앱은 3D 탐지 모델을 돌리지 않고, 결과 파일은 밖에서 만들어 올립니다.
- **검수는 1인용이고, 기록은 브라우저에만 있습니다.** 로그인, 작업 배정, 여러 사람의 동시 검수는 범위 밖입니다.
- **스트리밍 재생은 로그 재생이고, 서버가 필요합니다.** 달리는 차의 데이터를 실시간으로 받는 것이 아닙니다.
- **자동재생 중 박스는 보간, LiDAR 점구름은 스냅입니다.** 멈추면 실측 키프레임을 그대로 보입니다.
- **작업 화면에서 카메라 이미지는 작게 보입니다**(1440×900에서 400×225).

<details>
<summary><b>한계의 전체 설명 (숨긴 COCO 모드의 한계 포함. 클릭하여 펼치기)</b></summary>

### 1. COCO 프레임의 3D는 추정값입니다 (숨긴 모드. nuScenes는 실측)

COCO에는 깊이(depth) 정보가 없으므로, COCO 프레임의 3D 좌표는 2D bbox의 중심과 면적으로부터
추정한 값입니다. **실제 LiDAR 측정값이 아닙니다.** 반면 **nuScenes 프레임은 실측 3D**라 이 한계가
없으며, 각 프레임은 `Estimated` / `Measured` 배지로 출처를 명시합니다. COCO 모드는 2026-11-29부터
화면에서 숨겼으므로, 지금 화면에서 보는 데이터는 nuScenes의 실측 3D입니다.

### 2. nuScenes는 맛보기 묶음(mini)이고, 키프레임과 카메라·LiDAR만 씁니다

nuScenes-mini 전체(장면 10개, 키프레임 404개, 카메라 6대)를 싣지만, 전체 데이터(장면 850개)의 일부입니다.
키프레임 사이의 스윕, 레이더, 지도는 쓰지 않습니다. 밤 장면은 3개이고 모두 한 번의 주행에서 나왔습니다.

### 2-0. 평가 숫자는 조건이 붙은 관찰입니다

카메라 탐지 평가의 숫자는 모델의 성능 수치가 아닙니다. 정답이 3D 박스를 투영한 근사이고, 독립인 자료는 주행 8번이며,
헛짚음의 41%는 정체를 확인하지 않았습니다. 자세한 한계는 [카메라 탐지 평가 결과](docs/readme/EVALUATION_RESULTS.md)의
"한계"에 있습니다.

올린 3D 결과 파일의 숫자도 같습니다: "그 파일을 이 앱의 라벨과 벤치마크의 규칙으로 견준 결과"이고 표본은 실려 있는 장면
(검증용 묶음 4개의 162프레임)뿐입니다. 공식 도구의 출력과 대조하지 않았습니다. 이 앱은 **3D 탐지 모델을 돌리지 않습니다**:
결과 파일은 밖에서 만들어 올립니다. 올린 결과는 그 탭의 메모리에만 있어 새로 고치면 사라지고, 올린 결과에 대한 표본 검수와
보고서 창은 없습니다(둘 다 실려 있는 YOLOv8n의 것입니다).

### 2-1. 검수는 1인용이고, 기록은 브라우저에만 있습니다

검수 기록을 받는 서버가 없으므로 검수 기록은 그 브라우저의 localStorage에만 저장됩니다. 다른 기기나 다른 사람과
공유되지 않으며, 보관하려면 JSON / CSV로 내보내야 합니다(JSON은 같은 앱에서 다시 불러올 수 있습니다). 작업 배정, 권한, 여러 사람의 동시 검수는
범위 밖입니다. 사진으로도 LiDAR 점으로도 판단하기 어려운 박스는 "판단 불가"로 남기도록 했습니다.
화면에 그리는 LiDAR 점은 솎아낸 것이어서(0.6m 간격) 작은 물체는 박스 안에 점이 몇 개만 보입니다.
헛짚음 표본 검수의 판정도 같은 방식으로 그 브라우저에만 저장됩니다.

### 2-2. 스트리밍 재생은 로그 재생이고, 서버가 필요합니다

Stream은 녹화한 주행을 원래 속도로 다시 보내는 것이지 달리는 차의 데이터를 실시간으로 받는 것이 아닙니다. 공개 데모는
AWS에 올린 재생 서버에 붙고(동시 3명, 하루 정해진 양까지), 서버를 내려 둔 때에는 동작하지 않습니다. 내 컴퓨터에서 돌리려면 묶음을 nuScenes-mini 원본에서 만들어야 합니다. 라벨이 없는 순간의
박스는 앞뒤 라벨 사이를 채운 값입니다(점선으로 구분). 좌표는 보낼 때 1cm 단위로 깎습니다. 숫자는 GPU 없는 브라우저와
한 컴퓨터 안에서 잰 것이라, 네트워크를 건넌 값이 아닙니다. 앞 카메라 한 대만 보이고, 이 모드에서는 검수 · 평가 · 수정을 하지 않습니다.

### 3. 자동재생 중 박스는 보간, LiDAR 점구름은 스냅

자동재생 시 박스는 키프레임 사이를 lerp/slerp로 부드럽게 보간하지만, LiDAR 점구름은 키프레임
단위로 스냅합니다(박스는 미끄럽고 점은 튀는 부조화). 보간된 중간값은 측정값이 아니므로,
**재생 중에만** 보간하고 일시정지/스크럽 시에는 실측 키프레임을 그대로 보여줍니다 — 깊이 출처를
오인시키지 않기 위한 의도된 선택입니다(Immutable Rule #6). (점까지 초당 20번으로 보는 것은 Stream 모드입니다.)

### 4. COCO 프레임마다 letterbox / pillarbox 크기가 다릅니다 (숨긴 모드)

COCO val2017은 다양한 aspect ratio를 포함합니다. COCO의 카메라 칸은 4:3 고정이고 이미지를
contain 방식으로 맞추므로 프레임마다 위/아래 또는 좌/우 여백 크기가 달라 보입니다(세로 사진은
칸의 절반 폭만 채웁니다). 이미지와 bbox는 동일한 viewBox 좌표계로 정렬되므로 **bbox 정확도는
무손실**입니다.

### 5. 작업 화면에서 카메라 이미지는 작게 보입니다

한 화면에 모든 영역을 넣으면서 3D 뷰를 가장 크게 두었기 때문에, 카메라 이미지는 1440×900에서
400×225, 1280×720에서 360×203 크기입니다(이전 배치의 510×287보다 작음). 먼 객체의 2D 박스는
사진 위에서 십여 픽셀 크기라 사진만으로 확인하기 어렵습니다.

</details>

---

## 배운 점

좌표계 변환 파이프라인 · 3D → 2D 투영 · LiDAR 바이너리와 오프라인 파이프라인 · 프레임레이트 디커플링 · WebGL 메모리 모델 · 순수 함수와 React의 경계 · 선택 상태의 단일 source of truth · SVG paint order

<details>
<summary><b>여덟 가지의 전체 설명 (클릭하여 펼치기)</b></summary>

- **좌표계 변환 파이프라인** — nuScenes의 global 좌표를 `global → ego → three`로 옮기고,
  z-up→y-up 축 관례와 쿼터니언 회전을 다루면서, 3D 데이터는 "어느 프레임의 좌표인가"가
  값 자체만큼 중요하다는 것을 익혔습니다. 변환을 전부 `lib/` 순수 함수로 가두고 Vitest로 검증한
  덕에, 눈으로 안 보이는 좌표 버그를 테스트로 먼저 잡을 수 있었습니다.
- **3D→2D 투영** — 카메라 intrinsic(K 행렬)으로 3D 박스를 이미지 평면에 투영해 2D 박스를
  만들면서, 2D와 3D가 별개 데이터가 아니라 같은 객체의 두 표현임을 코드로 체감했습니다
  (같은 `instance` → 같은 id).
- **LiDAR 바이너리 + 오프라인 파이프라인** — 헤더 없는 `.pcd.bin`(점당 5×float32)을 stdlib만으로
  디코드하고 voxel-grid로 데시메이션하면서, "무거운 원시 데이터를 빌드타임에 정적 자원으로
  전처리"하는 설계 감각을 얻었습니다. 관계형 nuScenes 테이블을 평탄 JSON으로 내보내는 과정도
  DB 경험과 맞닿아 있었습니다.
- **프레임레이트 디커플링** — 씬은 ~60fps로 그려지지만 키프레임은 ~2Hz로 갱신됩니다. 이 간극을
  `useFrame`의 시간 기반 보간(lerp/slerp)으로 메우는 패턴은 처음 다뤄본 개념이었습니다.
- **WebGL 메모리 모델** — three.js 렌더러는 `dispose()` 전까지 `BufferGeometry`·`EdgesGeometry`의 GPU 버퍼를 붙잡아 GC로 회수되지 않습니다.
  `useEffect` cleanup에서 명시적으로 `.dispose()`를 호출해야 한다는 것을 메모리 누수
  audit으로 직접 확인하며 익혔습니다.
- **순수 함수와 React의 경계** — 도메인 로직을 `lib/`에 가두니 테스트 작성 비용이 크게
  줄었습니다. React 컴포넌트는 props 받는 입출력 노드로만 남았고, 통합 테스트도 store +
  selector만 검증하는 패턴이 자연스러워졌습니다.
- **선택 상태의 단일 source of truth** — 처음에는 2D / 3D 각각 selection 상태를 두려 했지만
  곧 동기화 지옥이 되리라 깨달았습니다. `selectedObjectId` 하나로 통일한 결정이 후속 작업
  (객체 리스트, 필터, 분석 패널, nuScenes 추적)에서 모두 자연스럽게 확장된 점이 가장 큰
  학습이었습니다.
- **SVG paint order = z-order** — 겹친 2D bbox의 클릭 순서를 3D 추정기의 "큰 면적 → 가까운 z"에
  맞춰 정한 경험은, 2D와 3D를 동시에 다룰 때 좌표 변환만큼이나 **렌더 순서**가 중요하다는 것을
  보여주었습니다.

</details>

---

## 향후 개선 방향

- **카메라 탐지 평가를 더 갖추기** — 점수 기준을 훑은 PR 곡선과 AP, 클래스를 무시한 짝짓기와 혼동행렬, 채점 규칙 보완
  (평가하지 않는 클래스를 제외 영역으로, 사진 안에 들어온 비율, 카메라 평면에 걸친 박스).
- **올린 3D 결과** — 공식 도구(nuscenes-devkit)의 출력과 대조하기, 새로 고친 뒤에도 올린 결과가 남게 하기(지금은 탭의
  메모리에만 있습니다), Chromium 말고 다른 브라우저에서 확인하기, nuScenes 말고 다른 결과 형식 받기(그 데이터셋의 장면과
  라벨을 받는 일이 먼저입니다).
- **다른 주행의 밤 장면** — "밤의 근거는 주행 한 번"이라는 약점에 직접 답하는 것은 데이터를 더하는 일뿐입니다.
- **radar** — 지금은 카메라 6대와 LiDAR만 씁니다.
- **카메라 follow의 거리 추적** — 현재 Follow 모드는 `target`(응시점)만 객체를 따라가고 카메라
  위치는 고정이라, 멀어지는 객체는 점점 작아집니다. 위치까지 따라가는 모드가 다음 후보입니다.
- **검수 · 평가 데이터의 API 미연동** — 검수, 평가, 탐색의 데이터는 정적 JSON입니다(서버는 스트리밍 재생에만 있습니다).
  frame API 서버를 만들고 TanStack Query를 도입하는 것이 다음 후보입니다.
- **COCO 프레임 간 추적 없음** *(숨긴 모드)* — COCO는 `Detection.id`의 프레임 간 연속성을 보장하지 않습니다.
  휴리스틱으로 흉내내는 것은 포트폴리오에서 오히려 신뢰를 깎는다고 판단해 의도적으로 제외했습니다
  (nuScenes는 `instance` 토큰으로 실제 추적 제공).

---

## 데이터 출처 · 라이선스

내장 샘플 데이터는 시연용이며, 각 데이터셋의 약관을 따릅니다.

- **nuScenes-mini (v1.0-mini) 전체** (`public/sample-data/nuscenes/`) — [nuScenes](https://www.nuscenes.org/nuscenes)
  데이터셋(Motional)의 맛보기 묶음을 가공한 것입니다: 장면 10개, 키프레임 404개, 카메라 6대의 사진 2,424장,
  3D 박스 18,538개, LiDAR 점구름.
  - **라이선스:** [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)(출처 표시 · 비상업적 이용 ·
    같은 조건으로 공유)과 [nuScenes Terms of Use](https://www.nuscenes.org/terms-of-use)를 따릅니다. 이 폴더의
    가공 파일도 같은 조건입니다(저장소의 코드와는 별개).
  - **원본에서 바꾼 것:** 키프레임만 골랐고(스윕, 레이더, 지도는 없음), 사진은 1600×900 JPEG을 960×540 WebP로
    줄였으며, LiDAR 점은 격자 솎아내기로 프레임당 약 6천 개로 줄였고, 관계형 테이블을 장면별 JSON으로 펼쳤습니다.
    박스 좌표와 카메라 보정값은 원본 값 그대로입니다.
  - **인용:** H. Caesar et al., "nuScenes: A multimodal dataset for autonomous driving", CVPR 2020.
  - 이 프로젝트는 Motional과 무관하며, Motional의 승인이나 후원을 받지 않았습니다.
  - `scenes/<장면>/predictions.json`은 원본 사진에 Ultralytics YOLOv8n을 돌린 추론 결과이며 데이터셋의 일부가 아닙니다.
  - `sample-results/synthetic_3d_results.json`은 위 라벨을 흔들어 만든 **연습용 3D 결과 파일**입니다(모델의 출력이 아닙니다.
    `scripts/make_sample_results.py`). 라벨에서 만든 데이터이므로 같은 조건(CC BY-NC-SA 4.0)을 따릅니다.
  - nuScenes가 공개한 3D 탐지 결과 파일(Megvii 등)은 **저장소에 없습니다.** 그 묶음에는 이용 조건이 적혀 있지 않아
    싣지 않았고, 개발과 확인에만 이 컴퓨터에서 썼습니다. README와 `docs/`에 적힌 그 파일의 채점 숫자는 확인의 기록입니다.
- **MS COCO val2017** (`public/sample-data/frame_*.jpg`) — 이미지 10장, 원본 주소는 `sample.json`의 `coco_url`.
  이미지 저작권은 COCO가 아닌 원저작자에게 있어 [Flickr 이용약관](https://www.flickr.com/help/terms)을
  따르고, COCO 원본 주석(`sample.gt_backup.json`)은 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)입니다
  ([COCO Terms of Use](https://cocodataset.org/#termsofuse)).
- `sample.json`의 박스와 confidence는 이 이미지들에 Ultralytics YOLOv8n을 돌린 추론 결과(COCO 형식)입니다.
