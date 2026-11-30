"""연습용 3D 탐지 결과 파일을 만든다 (F10).

  ** 이 파일은 모델의 출력이 아니다. **
  앱에 실려 있는 정답 라벨(frames.json)을 일부러 흔들어 만든 것이다: 위치·크기·방향을 조금
  옮기고, 일부를 빼고, 헛것을 더하고, 점수를 붙인다. 숫자(정밀도, 재현율, AP)에는 아무 뜻이 없다.
  쓰임은 하나다: 방문자가 "결과 파일을 올리면 채점된다"를 직접 해 볼 수 있게 하는 것.
  남의 모델이 낸 실제 결과 파일은 이용 조건이 확인되지 않아 저장소에 싣지 않는다
  (docs/plan-feature/F10_3d_detection_results.md 결정 4).

형식은 nuScenes 탐지 결과 파일 그대로다(nuscenes-devkit eval/detection/README.md 의 "Results format"):
  {"meta": {...}, "results": {sample_token: [{sample_token, translation, size, rotation, velocity,
                                               detection_name, detection_score, attribute_name}, ...]}}
meta 에는 공식 키 다섯에 더해 이 파일이 만들어진 것임을 밝히는 키를 넣는다. 앱은 그 키를 보고
화면에 "synthetic" 표시를 띄운다.

입력은 저장소 안의 파일뿐이다(원본 nuScenes 가 없어도 다시 만들 수 있다). 난수 씨앗이 고정돼 있어
같은 입력이면 같은 파일이 나온다. 외부 패키지를 쓰지 않는다.

  python scripts/make_sample_results.py            # 검증용 묶음의 네 장면
  python scripts/make_sample_results.py --check    # 쓰지 않고, 지금 있는 파일과 같은지만 본다
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
DATA_DIR = REPO_ROOT / "apps" / "ai_detection_viewer_client" / "public" / "sample-data" / "nuscenes"
OUT_PATH = DATA_DIR / "sample-results" / "synthetic_3d_results.json"
SEED = 20261130

# nuScenes 의 23개 이름 → 탐지 과제의 10개 이름 (devkit eval/detection/utils.py 의
# category_to_detection_name 과 같은 표). 여기에 없는 이름의 라벨에서는 박스를 만들지 않는다.
DETECTION_NAME = {
    "movable_object.barrier": "barrier",
    "vehicle.bicycle": "bicycle",
    "vehicle.bus.bendy": "bus",
    "vehicle.bus.rigid": "bus",
    "vehicle.car": "car",
    "vehicle.construction": "construction_vehicle",
    "vehicle.motorcycle": "motorcycle",
    "human.pedestrian.adult": "pedestrian",
    "human.pedestrian.child": "pedestrian",
    "human.pedestrian.construction_worker": "pedestrian",
    "human.pedestrian.police_officer": "pedestrian",
    "movable_object.trafficcone": "traffic_cone",
    "vehicle.trailer": "trailer",
    "vehicle.truck": "truck",
}
# 클래스마다 쓸 수 있는 속성 (devkit 의 detection_name_to_rel_attributes). 첫 번째가 기본값.
ATTRIBUTES = {
    "pedestrian": ["pedestrian.moving", "pedestrian.standing", "pedestrian.sitting_lying_down"],
    "bicycle": ["cycle.without_rider", "cycle.with_rider"],
    "motorcycle": ["cycle.without_rider", "cycle.with_rider"],
    "car": ["vehicle.parked", "vehicle.moving", "vehicle.stopped"],
    "bus": ["vehicle.moving", "vehicle.parked", "vehicle.stopped"],
    "construction_vehicle": ["vehicle.parked", "vehicle.moving", "vehicle.stopped"],
    "trailer": ["vehicle.parked", "vehicle.moving", "vehicle.stopped"],
    "truck": ["vehicle.parked", "vehicle.moving", "vehicle.stopped"],
    "barrier": [],
    "traffic_cone": [],
}
# 헷갈리기 쉬운 짝: 가끔 이쪽 이름으로 잘못 붙인다.
CONFUSED_WITH = {"car": "truck", "truck": "car", "bicycle": "motorcycle", "motorcycle": "bicycle", "bus": "truck"}

MAX_DISTANCE = 58.0      # 이보다 먼 라벨에서는 박스를 만들지 않는다(벤치마크의 가장 먼 채점 거리는 50 m)
FALSE_ALARMS_PER_FRAME = 3.0
MIN_SCORE = 0.10


def clamp(value, low, high):
    return max(low, min(high, value))


def quat_multiply(a, b):
    """쿼터니언 곱 a·b ([w, x, y, z])."""
    aw, ax, ay, az = a
    bw, bx, by, bz = b
    return [
        aw * bw - ax * bx - ay * by - az * bz,
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
    ]


def turned(rotation, yaw):
    """방향을 전역 z축(위쪽) 둘레로 yaw 라디안 더 돌린다."""
    return quat_multiply([math.cos(yaw / 2), 0.0, 0.0, math.sin(yaw / 2)], rotation)


def poisson(rng, mean):
    """평균이 mean 인 포아송 난수 (Knuth 의 방법 — random 모듈에 없다)."""
    limit = math.exp(-mean)
    count, product = 0, rng.random()
    while product > limit:
        count += 1
        product *= rng.random()
    return count


def result_box(token, translation, size, rotation, name, score, attribute):
    return {
        "sample_token": token,
        "translation": [round(v, 3) for v in translation],
        "size": [round(max(0.05, v), 3) for v in size],       # [폭, 길이, 높이]
        "rotation": [round(v, 5) for v in rotation],          # [w, x, y, z]
        "velocity": [0.0, 0.0],                               # 속도는 만들지 않는다
        "detection_name": name,
        "detection_score": round(clamp(score, MIN_SCORE, 0.99), 3),
        "attribute_name": attribute,
    }


def boxes_for_frame(frame, rng):
    token = frame["token"]
    ego = frame["egoPose"]["translation"]
    boxes = []
    usable = []
    for ann in frame["annotations"]:
        name = DETECTION_NAME.get(ann["category"])
        if name is None:
            continue
        distance = math.hypot(ann["translation"][0] - ego[0], ann["translation"][1] - ego[1])
        if distance > MAX_DISTANCE:
            continue
        usable.append((ann, name, distance))

        # 1) 찾을 것인가: 멀수록, LiDAR 점이 적을수록 덜 찾는다.
        few_points = ann.get("numLidarPts", 0) < 5
        p_found = clamp(0.97 - 0.006 * distance - (0.40 if few_points else 0.0), 0.05, 0.97)
        if rng.random() > p_found:
            continue

        # 2) 어긋남: 멀수록 크다.
        sigma = 0.08 + 0.006 * distance
        translation = [
            ann["translation"][0] + rng.gauss(0, sigma),
            ann["translation"][1] + rng.gauss(0, sigma),
            ann["translation"][2] + rng.gauss(0, 0.05),
        ]
        size = [v * (1 + rng.gauss(0, 0.05)) for v in ann["size"]]
        yaw = rng.gauss(0, 0.06) + (math.pi if rng.random() < 0.03 else 0.0)  # 가끔 앞뒤를 뒤집는다
        rotation = turned(ann["rotation"], yaw)

        # 3) 이름과 속성: 가끔 틀린다.
        reported = CONFUSED_WITH[name] if name in CONFUSED_WITH and rng.random() < 0.02 else name
        choices = ATTRIBUTES[reported]
        attribute = ""
        if choices:
            attribute = ann.get("attribute") if ann.get("attribute") in choices else choices[0]
            if rng.random() < 0.10:
                attribute = rng.choice(choices)

        # 4) 점수: 가깝고 점이 많은 것이 높다.
        score = 0.93 - 0.007 * distance - (0.25 if few_points else 0.0) + rng.gauss(0, 0.10)
        boxes.append(result_box(token, translation, size, rotation, reported, score, attribute))

        # 5) 같은 물체에 낮은 점수의 박스 하나 더(겹친 답을 다 지우지 못한 모델처럼).
        if rng.random() < 0.15:
            angle = rng.uniform(0, 2 * math.pi)
            offset = rng.uniform(0.5, 1.5)
            twin = [translation[0] + offset * math.cos(angle), translation[1] + offset * math.sin(angle), translation[2]]
            boxes.append(result_box(token, twin, size, rotation, reported, rng.uniform(0.10, 0.30), attribute))

    # 6) 헛것: 라벨 근처의 빈 곳에, 낮은 점수로.
    if usable:
        for _ in range(poisson(rng, FALSE_ALARMS_PER_FRAME)):
            ann, name, _distance = rng.choice(usable)
            angle = rng.uniform(0, 2 * math.pi)
            offset = rng.uniform(4.0, 9.0)
            translation = [
                ann["translation"][0] + offset * math.cos(angle),
                ann["translation"][1] + offset * math.sin(angle),
                ann["translation"][2] + rng.gauss(0, 0.1),
            ]
            size = [v * (1 + rng.gauss(0, 0.10)) for v in ann["size"]]
            rotation = turned(ann["rotation"], rng.uniform(-math.pi, math.pi))
            choices = ATTRIBUTES[name]
            boxes.append(
                result_box(token, translation, size, rotation, name, rng.uniform(0.10, 0.50), choices[0] if choices else "")
            )

    boxes.sort(key=lambda b: -b["detection_score"])
    return boxes


def build():
    catalog = json.loads((DATA_DIR / "scenes.json").read_text(encoding="utf-8"))
    scenes = [s for s in catalog["scenes"] if s.get("split") == "val"]
    if not scenes:
        raise SystemExit("scenes.json 에 split 이 'val' 인 장면이 없다. prep_nuscenes.py(형식 1.4)로 다시 만든다.")
    rng = random.Random(SEED)
    results = {}
    per_scene = []
    for scene in scenes:
        frames = json.loads((DATA_DIR / "scenes" / scene["name"] / "frames.json").read_text(encoding="utf-8"))["frames"]
        count = 0
        for frame in frames:
            results[frame["token"]] = boxes_for_frame(frame, rng)
            count += len(results[frame["token"]])
        per_scene.append((scene["name"], len(frames), count))
    document = {
        "meta": {
            # 공식 키 다섯: 어떤 입력도 쓰지 않았다(모델이 아니다).
            "use_camera": False,
            "use_lidar": False,
            "use_radar": False,
            "use_map": False,
            "use_external": False,
            # 이 앱이 읽는 표시. 공식 채점 도구는 meta 의 다른 키를 검사하지 않는다.
            "synthetic": True,
            "note": "NOT a model's output. Made from the nuScenes-mini labels by perturbing them "
                    "(scripts/make_sample_results.py of ai-detection-viewer). The numbers it scores mean nothing.",
            "source": "nuScenes v1.0-mini labels, CC BY-NC-SA 4.0",
        },
        "results": results,
    }
    return document, per_scene


def main():
    parser = argparse.ArgumentParser(description="연습용 3D 탐지 결과 파일(모델의 출력이 아님)")
    parser.add_argument("--check", action="store_true", help="쓰지 않고, 지금 있는 파일과 같은지만 본다")
    args = parser.parse_args()
    document, per_scene = build()
    text = json.dumps(document, separators=(",", ":"), ensure_ascii=False)
    total = sum(count for _, _, count in per_scene)
    frames = sum(n for _, n, _ in per_scene)
    for name, n, count in per_scene:
        print(f"[scene] {name}: frames={n} boxes={count}")
    print(f"[done] frames={frames} boxes={total} ({total / frames:.1f} per frame) bytes={len(text.encode('utf-8')):,}")
    if args.check:
        same = OUT_PATH.exists() and OUT_PATH.read_text(encoding="utf-8") == text
        print(f"[check] {'같다' if same else '다르다'}: {OUT_PATH}")
        sys.exit(0 if same else 1)
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(text, encoding="utf-8", newline="\n")
    print(f"[done] → {OUT_PATH}")


if __name__ == "__main__":
    main()
