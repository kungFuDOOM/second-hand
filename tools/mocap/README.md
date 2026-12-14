# Soldier mocap pipeline

Turns the reference video `walk-ref.mov` into a walk clip for the soldier rig.

1. `ffmpeg -noautorotate -display_rotation 0 -i walk-ref.mov -vf scale=960:-2 frames/f%04d.jpg` (the file's rotation metadata is wrong; the raw frames are already upright).
2. `python extract_pose.py` runs MediaPipe Pose Landmarker (full) on CPU and writes `pose_raw.json`.
3. `python clean_mocap.py` drops low confidence frames, fills short gaps, smooths, and expresses limb directions in the subject's body frame (`mocap_clean.json`).
4. `python build_cycle.py` cuts the cleanest walking stretch, symmetrizes the legs and closes the loop (`walk_cycle.json`).
5. `node bake_walk.mjs walk_cycle.json ../../public/assets/models/enemy_soldier.glb ../../src/combat/walk_mocap_clip.json` bakes the captured leg swing onto the rig, keeping the authored Walk clip's hips, spine, arms and feet.

The runtime builds the clip with `src/combat/mocapClips.js`.
