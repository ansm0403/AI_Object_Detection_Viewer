"""
F14 — 스트리밍 재생용 "녹화 묶음"을 만드는 오프라인 준비 스크립트

목적: nuScenes-mini의 장면 하나를, 재생 서버(apps/replay_server)가 읽어 원래 찍힌 간격대로
보낼 수 있는 묶음으로 굽는다. prep_nuscenes.py 는 키프레임(초당 2번)만 꺼내지만, 이 스크립트는
키프레임 사이의 sweep(LiDAR 초당 20번, 카메라 초당 약 12장)까지 전부 꺼낸다.

  <out>/<장면>/index.json   메시지 목록(시각 순서) + 박스 + 보정값. 사람이 읽을 수 있다.
  <out>/<장면>/data.bin     점과 사진의 바이트를 이어 붙인 것. index.json 의 offset / length 로 찾는다.

묶음은 저장소에 넣지 않는다(장면 하나에 약 100MB). 기본 출력 위치는 저장소 밖이다.

의존성: 표준 라이브러리 + Pillow(사진 줄이기). prep_nuscenes.py 와 같다.

⚠️ 좌표 수학을 하지 않는다(Immutable Rule #3). 점은 LiDAR 센서 기준 그대로이고, 박스는 지도(global)
   기준 그대로다. 차 위치(ego_pose)와 보정값(calibrated_sensor)은 원본을 복사만 한다. 센서 → 차 →
   화면 좌표 변환과 박스 보간은 브라우저의 lib/replay 가 한다.
   하는 것은 둘뿐이다:
     - 점 좌표를 1cm 단위 16비트 정수로 깎는다(x, y, z 각각 round(m * 100)). ±327.67m 를 넘는
       값은 잘라 내고 그 수를 index.json 에 적는다. 깎은 값이라는 것은 lidar.unit 에 적혀 있다.
     - 사진을 줄인다(기본 960x540 WebP). 좌표계는 원본(1600x900)이고 그 크기를 함께 적는다.

박스는 키프레임에만 있다(nuScenes 의 정답 라벨). 이 스크립트는 사이를 채우지 않는다.
녹화본이므로 재생 서버가 다음 키프레임의 박스를 미리 보낼 수 있게, 박스 메시지의 logTime(보낼
시각)을 **앞 키프레임의 시각**으로 적는다. timestamp(박스가 맞는 진짜 시각)는 그대로다.

같은 입력으로 다시 돌리면 같은 파일이 나온다(실행 시각을 적지 않는다).

실행 (저장소 루트에서):
  python scripts/prep_replay.py --scenes scene-0916
  python scripts/prep_replay.py                              # 장면 전부
  python scripts/prep_replay.py --scenes scene-0916 --voxel-size 0.2 --out D:/tmp/lite   # 솎은 가벼운 묶음
"""

import argparse
import io
import json
import math
import sys
import time
from array import array
from pathlib import Path

from PIL import Image

DEFAULT_DATAROOT = r"C:\data\sets\nuscenes"
DEFAULT_VERSION = "v1.0-mini"
DEFAULT_OUT = r"C:\data\sets\nuscenes_replay"

LIDAR = "LIDAR_TOP"
CAMERA = "CAM_FRONT"

BUNDLE_FORMAT = "ai-detection-viewer/replay-bundle@1"

# LiDAR .pcd.bin 의 점 하나: float32 5개(x, y, z, intensity, ring).
LIDAR_POINT_FLOATS = 5
# 1cm 단위. int16 의 범위는 ±327.67m 다(nuScenes LiDAR 의 점은 대체로 100m 안쪽이다).
LIDAR_UNIT_M = 0.01
INT16_MAX = 32767

DEFAULT_PHOTO_WIDTH = 960
DEFAULT_PHOTO_QUALITY = 75
WEBP_METHOD = 4


def load_table(meta_dir: Path, name: str) -> list:
    with open(meta_dir / f"{name}.json", encoding="utf-8") as f:
        return json.load(f)


def index_by_token(records: list) -> dict:
    return {r["token"]: r for r in records}


def pose_of(ego: dict) -> dict:
    """ego_pose 를 복사한다. rotation 은 nuScenes 순서 [w, x, y, z] 그대로."""
    return {"translation": ego["translation"], "rotation": ego["rotation"]}


def quantize_lidar(path: Path, voxel_size: float) -> tuple[bytes, int, int]:
    """sweep 하나를 읽어 (int16 x,y,z 바이트, 점 수, 범위를 넘어 잘린 값의 수)를 돌려준다.

    voxel_size 가 0 보다 크면 그 크기의 칸마다 첫 점 하나만 남긴다(prep_nuscenes.py 와 같은 솎기).
    """
    floats = array("f")
    floats.frombytes(path.read_bytes())
    if sys.byteorder != "little":
        floats.byteswap()
    xs = floats[0::LIDAR_POINT_FLOATS]
    ys = floats[1::LIDAR_POINT_FLOATS]
    zs = floats[2::LIDAR_POINT_FLOATS]
    count = len(xs)

    if voxel_size > 0:
        inv = 1.0 / voxel_size
        seen = set()
        keep = []
        for i in range(count):
            key = (math.floor(xs[i] * inv), math.floor(ys[i] * inv), math.floor(zs[i] * inv))
            if key in seen:
                continue
            seen.add(key)
            keep.append(i)
        xs = [xs[i] for i in keep]
        ys = [ys[i] for i in keep]
        zs = [zs[i] for i in keep]
        count = len(keep)

    scale = 1.0 / LIDAR_UNIT_M
    out = array("h", bytes(count * 3 * 2))
    clamped = 0
    for axis, values in enumerate((xs, ys, zs)):
        q = [round(v * scale) for v in values]
        over = [i for i, v in enumerate(q) if v > INT16_MAX or v < -INT16_MAX]
        if over:
            clamped += len(over)
            for i in over:
                q[i] = INT16_MAX if q[i] > 0 else -INT16_MAX
        out[axis::3] = array("h", q)
    if sys.byteorder != "little":
        out.byteswap()
    return out.tobytes(), count, clamped


def shrink_photo(path: Path, width: int, quality: int) -> tuple[bytes, int, int]:
    with Image.open(path) as im:
        im = im.convert("RGB")
        height = round(im.height * width / im.width)
        small = im.resize((width, height), Image.LANCZOS)
        buf = io.BytesIO()
        small.save(buf, "WEBP", quality=quality, method=WEBP_METHOD)
        return buf.getvalue(), width, height


def build_scene(scene: dict, ctx: dict, args) -> dict:
    dataroot = Path(args.dataroot)
    out_dir = Path(args.out) / scene["name"]
    out_dir.mkdir(parents=True, exist_ok=True)

    # 이 장면의 키프레임(sample)을 순서대로.
    samples = []
    token = scene["first_sample_token"]
    while token:
        s = ctx["samples"][token]
        samples.append(s)
        token = s["next"]
    sample_tokens = {s["token"] for s in samples}

    lidar_sd = sorted(
        (sd for sd in ctx["sd_by_channel"][LIDAR] if sd["sample_token"] in sample_tokens),
        key=lambda sd: sd["timestamp"],
    )
    cam_sd = sorted(
        (sd for sd in ctx["sd_by_channel"][CAMERA] if sd["sample_token"] in sample_tokens),
        key=lambda sd: sd["timestamp"],
    )

    start = min(lidar_sd[0]["timestamp"], cam_sd[0]["timestamp"], samples[0]["timestamp"])
    end = max(lidar_sd[-1]["timestamp"], cam_sd[-1]["timestamp"], samples[-1]["timestamp"])

    lidar_calibs = {sd["calibrated_sensor_token"] for sd in lidar_sd}
    cam_calibs = {sd["calibrated_sensor_token"] for sd in cam_sd}
    if len(lidar_calibs) != 1 or len(cam_calibs) != 1:
        raise SystemExit(f"{scene['name']}: 한 장면 안에서 보정값이 바뀐다 (lidar {len(lidar_calibs)}, camera {len(cam_calibs)})")
    lidar_calib = ctx["calibs"][next(iter(lidar_calibs))]
    cam_calib = ctx["calibs"][next(iter(cam_calibs))]

    messages = []
    offset = 0
    total_points = 0
    total_clamped = 0
    photo_size = None
    t0 = time.time()

    with open(out_dir / "data.bin", "wb") as data:
        for sd in lidar_sd:
            payload, count, clamped = quantize_lidar(dataroot / sd["filename"], args.voxel_size)
            data.write(payload)
            messages.append({
                "channel": "lidar",
                "timestamp": sd["timestamp"],
                "logTime": sd["timestamp"],
                "offset": offset,
                "length": len(payload),
                "pointCount": count,
                "isKeyFrame": sd["is_key_frame"],
                "egoPose": pose_of(ctx["ego_poses"][sd["ego_pose_token"]]),
            })
            offset += len(payload)
            total_points += count
            total_clamped += clamped
        for sd in cam_sd:
            payload, w, h = shrink_photo(dataroot / sd["filename"], args.photo_width, args.photo_quality)
            photo_size = (w, h)
            data.write(payload)
            messages.append({
                "channel": "camera_front",
                "timestamp": sd["timestamp"],
                "logTime": sd["timestamp"],
                "offset": offset,
                "length": len(payload),
                "isKeyFrame": sd["is_key_frame"],
                "egoPose": pose_of(ctx["ego_poses"][sd["ego_pose_token"]]),
            })
            offset += len(payload)

    # 박스: 키프레임마다. 지도(global) 기준 그대로 복사한다.
    boxes = []
    for i, s in enumerate(samples):
        annotations = []
        for ann_token in s_anns(ctx, s["token"]):
            ann = ctx["anns"][ann_token]
            inst = ctx["instances"][ann["instance_token"]]
            annotations.append({
                "instanceToken": ann["instance_token"],
                "category": ctx["categories"][inst["category_token"]]["name"],
                "translation": ann["translation"],
                "size": ann["size"],          # [w, l, h]
                "rotation": ann["rotation"],  # [w, x, y, z]
            })
        boxes.append({"sampleToken": s["token"], "timestamp": s["timestamp"], "annotations": annotations})
        # 다음 키프레임의 박스를 미리 알 수 있게, 앞 키프레임의 시각에 보낸다(첫 박스는 맨 처음에).
        log_time = start if i == 0 else samples[i - 1]["timestamp"]
        messages.append({
            "channel": "boxes",
            "timestamp": s["timestamp"],
            "logTime": log_time,
            "boxesIndex": i,
        })

    # 보낼 시각 순서. 같은 시각이면 박스 → LiDAR → 사진(박스가 먼저 있어야 그 순간의 점에 맞춘다).
    order = {"boxes": 0, "lidar": 1, "camera_front": 2}
    messages.sort(key=lambda m: (m["logTime"], order[m["channel"]], m["timestamp"]))

    index = {
        "format": BUNDLE_FORMAT,
        "source": {
            "dataset": "nuScenes",
            "version": args.version,
            "license": "CC BY-NC-SA 4.0",
            "url": "https://www.nuscenes.org/",
        },
        "scene": {
            "name": scene["name"],
            "token": scene["token"],
            "description": scene["description"],
        },
        "startTimestamp": start,
        "endTimestamp": end,
        "lidar": {
            "channel": LIDAR,
            "encoding": "int16-xyz-le",
            "unit": LIDAR_UNIT_M,
            "voxelSize": args.voxel_size,
            "sweeps": len(lidar_sd),
            "points": total_points,
            "clampedValues": total_clamped,
            "calibratedSensor": {
                "translation": lidar_calib["translation"],
                "rotation": lidar_calib["rotation"],
            },
        },
        "camera": {
            "channel": CAMERA,
            "format": "webp",
            "width": photo_size[0],
            "height": photo_size[1],
            "quality": args.photo_quality,
            "sourceWidth": cam_sd[0]["width"],
            "sourceHeight": cam_sd[0]["height"],
            "photos": len(cam_sd),
            "calibratedSensor": {
                "translation": cam_calib["translation"],
                "rotation": cam_calib["rotation"],
                "cameraIntrinsic": cam_calib["camera_intrinsic"],
            },
        },
        "dataBytes": offset,
        "boxes": boxes,
        "messages": messages,
    }
    with open(out_dir / "index.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(index, f, ensure_ascii=False, separators=(",", ":"))

    lidar_bytes = sum(m["length"] for m in messages if m["channel"] == "lidar")
    cam_bytes = sum(m["length"] for m in messages if m["channel"] == "camera_front")
    seconds = (end - start) / 1e6
    print(
        f"{scene['name']}: {seconds:.2f}s | lidar {len(lidar_sd)} sweeps, {total_points / len(lidar_sd):.0f} pts/sweep, "
        f"{lidar_bytes / len(lidar_sd) / 1024:.0f} KB/sweep, {lidar_bytes / 1e6:.1f} MB ({lidar_bytes / seconds / 1e6:.2f} MB/s), "
        f"clamped {total_clamped} | camera {len(cam_sd)} photos, {cam_bytes / len(cam_sd) / 1024:.1f} KB/photo, "
        f"{cam_bytes / 1e6:.1f} MB ({cam_bytes / seconds / 1e6:.2f} MB/s) | boxes {len(boxes)} keyframes, "
        f"{sum(len(b['annotations']) for b in boxes)} boxes | index.json {(out_dir / 'index.json').stat().st_size / 1e6:.2f} MB "
        f"| took {time.time() - t0:.0f}s"
    )
    return index


def s_anns(ctx: dict, sample_token: str) -> list:
    return ctx["anns_by_sample"].get(sample_token, [])


def main() -> None:
    parser = argparse.ArgumentParser(description="nuScenes 장면 → 스트리밍 재생용 녹화 묶음")
    parser.add_argument("--dataroot", default=DEFAULT_DATAROOT)
    parser.add_argument("--version", default=DEFAULT_VERSION)
    parser.add_argument("--scenes", nargs="*", help="장면 이름. 없으면 전부")
    parser.add_argument("--out", default=DEFAULT_OUT)
    parser.add_argument("--voxel-size", type=float, default=0.0, help="0 = 점을 솎지 않는다(기본). 0.2 = 0.2m 칸에 하나")
    parser.add_argument("--photo-width", type=int, default=DEFAULT_PHOTO_WIDTH)
    parser.add_argument("--photo-quality", type=int, default=DEFAULT_PHOTO_QUALITY)
    args = parser.parse_args()

    meta = Path(args.dataroot) / args.version
    scenes = load_table(meta, "scene")
    sensors = index_by_token(load_table(meta, "sensor"))
    calibs = index_by_token(load_table(meta, "calibrated_sensor"))
    sample_data = load_table(meta, "sample_data")
    anns = load_table(meta, "sample_annotation")

    sd_by_channel: dict[str, list] = {LIDAR: [], CAMERA: []}
    for sd in sample_data:
        channel = sensors[calibs[sd["calibrated_sensor_token"]]["sensor_token"]]["channel"]
        if channel in sd_by_channel:
            sd_by_channel[channel].append(sd)

    anns_by_sample: dict[str, list] = {}
    for ann in anns:
        anns_by_sample.setdefault(ann["sample_token"], []).append(ann["token"])
    for tokens in anns_by_sample.values():
        tokens.sort()  # 순서를 고정한다(다시 돌려도 같은 파일)

    ctx = {
        "samples": index_by_token(load_table(meta, "sample")),
        "ego_poses": index_by_token(load_table(meta, "ego_pose")),
        "calibs": calibs,
        "instances": index_by_token(load_table(meta, "instance")),
        "categories": index_by_token(load_table(meta, "category")),
        "anns": index_by_token(anns),
        "anns_by_sample": anns_by_sample,
        "sd_by_channel": sd_by_channel,
    }

    wanted = set(args.scenes) if args.scenes else None
    picked = [s for s in sorted(scenes, key=lambda s: s["name"]) if wanted is None or s["name"] in wanted]
    if wanted and len(picked) != len(wanted):
        missing = wanted - {s["name"] for s in picked}
        raise SystemExit(f"없는 장면: {sorted(missing)}")

    catalog = []
    for scene in picked:
        index = build_scene(scene, ctx, args)
        catalog.append({
            "name": index["scene"]["name"],
            "description": index["scene"]["description"],
            "durationSeconds": round((index["endTimestamp"] - index["startTimestamp"]) / 1e6, 3),
        })
    print(json.dumps(catalog, ensure_ascii=False))


if __name__ == "__main__":
    main()
