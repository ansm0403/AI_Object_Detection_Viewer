"""F10 step C, check helper: a practice result file for ALL TEN shipped scenes (train + val).

The shipped practice file (scripts/make_sample_results.py) covers the four validation scenes only.
The step C checks need a file that also covers scenes of the TRAINING split, to see what the app
says about them (the `train` marks, the totals per split). The real training result file of a
public model is 1.1 GB and was not downloaded.

This helper does not change the repository's script or its output: it imports that script's own
`boxes_for_frame` and runs it over every scene of the catalog. Like the shipped file, the result
is made from the labels and is NOT a model's output (`meta.synthetic` is true).

  usage: python make_all_scenes_file.py <repoRoot> <out.json>      (write <out.json> OUTSIDE the repository)
"""
import importlib.util
import json
import random
import sys
from pathlib import Path

repo = Path(sys.argv[1])
out = Path(sys.argv[2])

# Importing the repository's script must leave nothing behind in the repository
# (without this, Python writes scripts/__pycache__/ next to it).
sys.dont_write_bytecode = True

spec = importlib.util.spec_from_file_location("make_sample_results", repo / "scripts" / "make_sample_results.py")
maker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maker)

catalog = json.loads((maker.DATA_DIR / "scenes.json").read_text(encoding="utf-8"))
rng = random.Random(maker.SEED)
results = {}
for scene in catalog["scenes"]:
    frames = json.loads((maker.DATA_DIR / "scenes" / scene["name"] / "frames.json").read_text(encoding="utf-8"))["frames"]
    count = 0
    for frame in frames:
        results[frame["token"]] = maker.boxes_for_frame(frame, rng)
        count += len(results[frame["token"]])
    print(f"[scene] {scene['name']} ({scene.get('split')}): frames={len(frames)} boxes={count}")

document = {
    "meta": {
        "use_camera": False,
        "use_lidar": False,
        "use_radar": False,
        "use_map": False,
        "use_external": False,
        "synthetic": True,
        "note": "NOT a model's output. Made from the nuScenes-mini labels for the step C checks of ai-detection-viewer.",
    },
    "results": results,
}
out.write_text(json.dumps(document, separators=(",", ":"), ensure_ascii=False), encoding="utf-8", newline="\n")
print(f"[done] frames={len(results)} boxes={sum(len(v) for v in results.values())} → {out}")
