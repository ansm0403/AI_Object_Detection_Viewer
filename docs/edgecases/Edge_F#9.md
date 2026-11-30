# Edge Case Log — F9: Trajectory view (the path of the selected object)

> Cases found on 2026-11-30 while building F9. See `post-mvp-checklist.md` → F9,
> `architecture.md` → "Trajectory view (F9)", the design doc
> `docs/plan-feature/F9_trajectory_view.md` and `docs/plan-feature/assets/F9/`
> (`compare.html`, `checks/`).

## Context

- Affected modules: `lib/tracks/` (`track`, `describe`), `components/viewer-3d/` (`TrackPath`,
  `PathLegend`, `useSelectedPath`, `Scene`, `Viewer3D`), `components/box-edit/` (`BevPath`,
  `BevEditor`), `components/timeline/Timeline`, `app/page.tsx`.
- Everything was run on the **production build** (`npm run build`, `npx next start -p 3100`),
  headless Chromium (Playwright, software GL), in a browser context of the script's own.
- Step checks: `b` 50 items (3D view), `c` 26 (top-view editor). The edge script `d` (39 items)
  holds the conditions neither of those tried: a filter that hides the selected box, an object
  that is not in the frame on screen, an edit seen from review / evaluate / explore, the practice
  set, the sample check (a model box), data with a gap, a scene switch, presses without waiting
  (double click, during the camera glide, during playback, J five times), storage, a reload,
  1024 px and 390 px, the floor after all of it.
- `d` was run BEFORE anything was fixed: 4 of 38 items failed — one real problem (Case 1) and
  three wrong expectations of the script (Case 3).

---

## Case 1 — A selected box hidden by a filter kept its path (fixed)

**Symptom.** The bus selected, path on; then the class filter set to "car" only (or the distance
slider at its smallest). The bus's box left the 3D view — its row in the list was dimmed and the
panel said "Hidden by filters · reset filters to review" — but its path stayed: a line through
empty space with no box on it.

**Root cause.** The path was drawn for `selectedObjectId`, and a filter does not clear the
selection (by design: the row stays, dimmed). Nothing told the path that its box was not drawn.

**Fix.** `useSelectedPath` takes the page's own visibility rule (`visibleIds3DOf`, the function
that decides which boxes the 3D view draws) and asks it about the selected box: the box of the
frame on screen, or — in a frame the object is not in — its box of the nearest frame it is in
(`nearestPoint`, pure, tested). Hidden → no path, and the view says
`the selected box is hidden by the filters — no path` (a new `PathStatus` kind). The same rule as
the boxes, so the two cannot disagree. Checks `D-02`, `D-04`, `D-09`.

**Why "nearest frame".** In frame 10 the truck `b5b922` (frames 24 – 31) has no box at all, so
"is its box hidden?" has no answer there. Without the nearest-frame rule the class filter would
hide the truck's path in frames 24 – 31 and show it everywhere else.

## Case 2 — Playback: the box glides, the path jumps (kept, by decision)

**Observed.** While playing, a box is moved smoothly towards its next keyframe (F2), the path —
like the LiDAR points — changes only when the frame changes. For a parked car in a scene where
our car drives fast (scene-1077, up to 8 m per frame) the box visibly slides off the knot of dots
that is its path, and the path catches up at the next frame.

**Decision (2026-11-30).** Kept. Shown to the user with pictures (`2026-11-30_b/B5_*`, `B7_*`);
no objection, so the recommended option stands. Gliding the path too would draw positions between
keyframes, which are not in the data (Immutable Rule #6); hiding it would take the path away during
playback. Check `B-50` locks what is drawn: one position per frame, never one in between.

## Case 3 — Three wrong expectations of the edge script (not app problems)

Recorded because each was a wrong belief about the app that a later session could repeat.

1. **A class chip means "show only this class".** The script clicked `bus` to hide the bus; that
   shows ONLY buses. To hide the bus, another class is switched on (`car`).
2. **A filtered box is not removed from the list.** Its row stays, dimmed; the panel says "Hidden by
   filters". The script expected the row to be gone.
3. **The practice set does not move a box in every frame.** In frame 12 its seven planted errors
   are six sizes and a class. A moved box: the car `219705` in frame 11 (1.5 m; the practice set
   is seeded, so this is stable). With it the check shows what the path is for: 33 of its 34 frames
   lie where the dataset has them and frame 11 stands 1.5 m off the line (`D-30`, `D-31`,
   `2026-11-30_d/D7b_*`).

## Case 4 — "46.5 m" is a distance along the ground (a number caught before it was written twice)

The design doc says the bus's boxes are 46.5 m apart in total. The first version of the test used
a helper that summed 3D distances and got 47.6 m (the box bottoms also rise and fall). The helper
was not used by the screen, so it was removed and the test computes the ground distance itself.
Lesson: say which distance a number is (along the ground / in 3D) where it is written.

## Not fixed, recorded

- **A planted SIZE error also moves the path's point** — vertically: the point is the box's bottom
  centre, and a box made taller has a lower bottom. Visible in the 3D view, not in the top view.
  It is what the data says (the box's bottom IS lower), so nothing was changed.
- **The 1 px line is thinner on a high-DPI screen** (a WebGL line is one device pixel; the dots
  scale with the pixel ratio, the line does not). Not seen here (the checks run at ratio 1).
- **At 1024 px in the split view (two views of 316 px)** the editor's legend wraps to four lines
  and the 3D legend to two. Inside their views, nothing cut — but large.

<!-- KO (move to a localized file)
# 경계 사례 기록 — F9 궤적 보기

2026-11-30, F9를 만들며 찾은 것. 배포용 빌드(3100번), 스크립트가 띄운 새 브라우저. 단계 확인 `b` 50항목, `c` 26항목.
엣지 스크립트 `d`(39항목)는 그 둘이 해 보지 않은 조건이다: 고른 박스를 가리는 필터, 지금 프레임에 없는 물체, 수정을
Review / Evaluate / Explore에서 볼 때, 연습 세트, 표본 검수(모델 박스), 빈 프레임이 있는 데이터, 장면 바꾸기, 기다리지 않고
누르기, 저장소, 새로 고침, 1024px와 390px. `d`는 **고치기 전에** 먼저 돌렸다: 38항목 가운데 4개 실패 = 진짜 문제 하나(Case 1)
+ 스크립트의 틀린 기대 셋(Case 3).

## Case 1 — 필터로 가려진 박스의 길이 남았다 (고침)
버스를 고르고 길을 켠 뒤 클래스 필터를 "car"만으로(또는 거리 슬라이더를 최소로) 하면, 버스의 박스는 3D 화면에서 사라지는데
(목록의 줄은 흐려지고 패널은 "Hidden by filters") 길은 빈 곳에 남았다. 원인: 길은 `selectedObjectId`를 따르는데 필터는 선택을
풀지 않는다. 고침: `useSelectedPath`가 페이지의 "3D 화면이 그리는 박스" 규칙(`visibleIds3DOf`)을 그대로 받아, 지금 프레임의 그
박스(그 프레임에 없으면 가장 가까운 프레임의 박스)가 가려졌는지 묻는다. 가려졌으면 길을 그리지 않고
`the selected box is hidden by the filters — no path`를 보인다. 박스와 같은 규칙이라 둘이 어긋날 수 없다.

## Case 2 — 재생 중: 박스는 미끄러지고 길은 한 번에 바뀐다 (그대로 둠, 결정)
재생하면 박스는 다음 키프레임으로 부드럽게 가고(F2), 길은 LiDAR 점처럼 프레임이 바뀔 때만 바뀐다. 우리 차가 빨리 달리는
장면의 주차된 차에서는 상자가 뭉친 점에서 미끄러져 나왔다가 다음 프레임에 맞는다. 그림을 보이고 물었고 이의가 없어 추천대로
두었다: 길까지 미끄러지게 하면 데이터에 없는 "프레임 사이의 자리"를 그리게 되고(규칙 #6), 숨기면 재생 중에 길을 볼 수 없다.

## Case 3 — 엣지 스크립트의 틀린 기대 셋 (앱 문제가 아니다)
① 클래스 칩은 "이것만 보기"다(버스를 가리려면 다른 클래스를 켠다). ② 필터로 가려진 박스의 줄은 목록에서 사라지지 않고
흐려진다. ③ 연습 세트가 모든 프레임에서 박스를 옮기는 것은 아니다(12번 프레임의 일곱은 크기 여섯과 클래스 하나). 옮겨진
박스의 예: 11번 프레임의 차 `219705`(1.5m). 이 차로 보면 34프레임 가운데 33프레임은 데이터의 자리에 있고 11번만 선에서
1.5m 벗어난다: 이 기능이 하려는 일 그대로다.

## Case 4 — "46.5m"는 바닥을 따라 잰 거리다
처음 쓴 테스트의 함수는 3D 거리를 더해 47.6m를 냈다(박스 바닥이 오르내린다). 화면에서 쓰지 않는 함수라 빼고, 테스트가 바닥
거리를 직접 계산한다. 숫자를 적을 때는 어떤 거리인지 함께 적는다.

## 고치지 않고 적어 둔 것
- 연습 세트의 "크기" 오류도 길의 점을 움직인다(위아래로: 점은 박스 바닥의 가운데라, 키가 커진 박스는 바닥이 낮다).
- 1px 선은 배율이 높은 화면에서 더 가늘다(확인은 배율 1에서 했다).
- 1024px 나란히 보기(두 화면이 316px씩)에서 편집 화면의 범례가 네 줄, 3D 화면의 범례가 두 줄이 된다. 화면 안에 있지만 크다.
-->
