import json, glob, sys
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision
opts = vision.PoseLandmarkerOptions(
    base_options=python.BaseOptions(model_asset_path='pose_landmarker_full.task'),
    running_mode=vision.RunningMode.VIDEO, num_poses=1,
    min_pose_detection_confidence=0.4, min_tracking_confidence=0.4)
lm = vision.PoseLandmarker.create_from_options(opts)
out = []
files = sorted(glob.glob('frames/f*.jpg'))
fps = 30000/1001
for i, f in enumerate(files):
    img = mp.Image.create_from_file(f)
    res = lm.detect_for_video(img, int(i*1000/fps))
    rec = {'frame': i, 't': i/fps}
    if res.pose_landmarks:
        rec['lm'] = [[p.x, p.y, p.z, p.visibility] for p in res.pose_landmarks[0]]
        rec['world'] = [[p.x, p.y, p.z, p.visibility] for p in res.pose_world_landmarks[0]]
    out.append(rec)
json.dump({'fps': fps, 'frames': out}, open('pose_raw.json', 'w'))
det = sum(1 for r in out if 'lm' in r)
print('frames', len(out), 'detected', det)
