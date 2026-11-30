"""Compare a nuScenes detection result file with the frames this app ships.

Usage: python -I analyse_val.py <result.json> <repo_root> <subset_out.json> <tokens_out.txt>
"""
import collections
import glob
import json
import os
import sys
import time

result_path, repo, subset_out, tokens_out = sys.argv[1:5]

# ---- the app's frames, per scene
scenes = {}
for path in sorted(glob.glob(os.path.join(repo, 'apps/ai_detection_viewer_client/public/sample-data/nuscenes/scenes/*/frames.json'))):
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    scenes[data['scene']] = [frame['token'] for frame in data['frames']]
ours = {token: scene for scene, tokens in scenes.items() for token in tokens}
print(f'app: {len(scenes)} scenes, {len(ours)} frames')
with open(tokens_out, 'w', encoding='utf-8') as f:
    for token, scene in ours.items():
        f.write(f'{token} {scene}\n')

# ---- the result file
t0 = time.time()
with open(result_path, 'rb') as f:
    raw = f.read()
result = json.loads(raw)
print(f'result file: {len(raw):,} bytes, parsed by Python in {time.time() - t0:.1f} s')
print('top-level keys:', list(result.keys()))
print('meta:', json.dumps(result.get('meta')))
results = result['results']
print(f'samples in the file: {len(results):,}; boxes: {sum(len(v) for v in results.values()):,}')
per_sample = [len(v) for v in results.values()]
print(f'boxes per sample: min {min(per_sample)}, median {sorted(per_sample)[len(per_sample) // 2]}, max {max(per_sample)}')

first = next(v for v in results.values() if v)[0]
print('fields of one box:', list(first.keys()))
print('one box:', json.dumps(first))

# ---- our frames in it
print('\nper scene (frames of the app found in the file):')
subset = {}
for scene, tokens in scenes.items():
    found = [t for t in tokens if t in results]
    boxes = sum(len(results[t]) for t in found)
    print(f'  {scene}: {len(found)} / {len(tokens)} frames, {boxes:,} boxes')
    for t in found:
        subset[t] = results[t]

boxes = [b for v in subset.values() for b in v]
print(f'\nsubset: {len(subset)} frames, {len(boxes):,} boxes')
if boxes:
    names = collections.Counter(b['detection_name'] for b in boxes)
    print('detection_name:', dict(names.most_common()))
    attrs = collections.Counter(b.get('attribute_name') for b in boxes)
    print('attribute_name:', dict(attrs.most_common()))
    scores = sorted(b['detection_score'] for b in boxes)
    print(f'score: min {scores[0]:.3f}, median {scores[len(scores) // 2]:.3f}, max {scores[-1]:.3f}')
    for th in (0.05, 0.1, 0.2, 0.3, 0.5):
        n = sum(s >= th for s in scores)
        print(f'  score >= {th}: {n:,} boxes ({n / len(subset):.1f} per frame)')
    per = [len(v) for v in subset.values()]
    print(f'boxes per frame in the subset: min {min(per)}, median {sorted(per)[len(per) // 2]}, max {max(per)}')
    token_mismatch = sum(1 for t, v in subset.items() for b in v if b.get('sample_token') != t)
    print('boxes whose own sample_token differs from their key:', token_mismatch)
    out = {'meta': result.get('meta'), 'results': subset}
    text = json.dumps(out, separators=(',', ':'))
    with open(subset_out, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    print(f'subset written: {len(text.encode()):,} bytes -> {subset_out}')
    kept = {t: [b for b in v if b['detection_score'] >= 0.3] for t, v in subset.items()}
    print(f'  (the same with score >= 0.3 only would be {len(json.dumps({"meta": result.get("meta"), "results": kept}, separators=(",", ":")).encode()):,} bytes)')
