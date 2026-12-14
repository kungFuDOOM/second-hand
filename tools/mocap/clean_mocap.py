#!/usr/bin/env python3
"""SECOND HAND mocap pipeline, stage 2: clean the MediaPipe pose track and cut motion cycles.

Input : pose_raw.json (from extract_pose.py: MediaPipe Pose Landmarker, world landmarks in metres,
        hip centred, image y down).
Output: mocap_clean.json with per frame, body relative data:
          - a body frame (right, up, forward) built from hips and shoulders
          - unit direction vectors of each limb segment expressed in that body frame
          - knee / elbow flexion angles
        plus the list of usable segments and the chosen walk cycle.

The source clip is a phone video of a person walking in a bedroom, filmed mostly from the front,
with the head often cropped and long stretches where the subject leaves the frame or the lens is
covered. Only frames with a confident full body detection are kept.
"""
import json, math

L = dict(nose=0, shL=11, shR=12, elL=13, elR=14, wrL=15, wrR=16,
         hipL=23, hipR=24, knL=25, knR=26, anL=27, anR=28, heelL=29, heelR=30, toeL=31, toeR=32)

def sub(a, b): return [a[i] - b[i] for i in range(3)]
def add(a, b): return [a[i] + b[i] for i in range(3)]
def mul(a, s): return [x * s for x in a]
def dot(a, b): return sum(a[i] * b[i] for i in range(3))
def norm(a):
    n = math.sqrt(dot(a, a)) or 1e-9
    return [x / n for x in a]
def cross(a, b): return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]
def mid(a, b): return mul(add(a, b), 0.5)
def angle(u, v):
    return math.degrees(math.acos(max(-1.0, min(1.0, dot(norm(u), norm(v))))))

raw = json.load(open('pose_raw.json'))
fps = raw['fps']
frames = raw['frames']

# 1. keep confident full body frames
good = {}
for r in frames:
    if 'world' not in r:
        continue
    lm = r['lm']
    core = [L['shL'], L['shR'], L['hipL'], L['hipR'], L['knL'], L['knR']]
    if min(lm[i][3] for i in core) < 0.5:
        continue
    good[r['frame']] = r

# 2. interpolate short gaps (<= 4 frames) linearly in world space
idx = sorted(good)
filled = dict(good)
for a, b in zip(idx, idx[1:]):
    if 1 < b - a <= 5:
        wa = good[a]['world']; wb = good[b]['world']
        for k in range(a + 1, b):
            t = (k - a) / (b - a)
            filled[k] = {'frame': k, 't': k / fps, 'interp': True,
                         'world': [[wa[j][c] + (wb[j][c] - wa[j][c]) * t for c in range(4)] for j in range(len(wa))],
                         'lm': good[a]['lm']}

# 3. temporal smoothing (3 frame moving average) on world landmarks
keys = sorted(filled)
smooth = {}
for k in keys:
    acc = None; n = 0
    for kk in (k - 1, k, k + 1):
        if kk in filled:
            w = filled[kk]['world']
            acc = [list(p) for p in w] if acc is None else [[acc[j][c] + w[j][c] for c in range(4)] for j in range(len(w))]
            n += 1
    smooth[k] = [[x / n for x in p] for p in acc]

out = []
for k in keys:
    w = [p[:3] for p in smooth[k]]
    hipc = mid(w[L['hipL']], w[L['hipR']])
    shc = mid(w[L['shL']], w[L['shR']])
    up = norm(sub(shc, hipc))
    right = sub(w[L['hipR']], w[L['hipL']])          # subject's left to right
    right = norm(sub(right, mul(up, dot(right, up))))
    fwd = norm(cross(right, up))                     # subject's forward
    # make sure fwd points out of the chest: use nose offset if visible
    nose = w[L['nose']]
    if dot(sub(nose, shc), fwd) < 0:
        fwd = mul(fwd, -1); right = mul(right, -1)
    def body(v):
        return [round(dot(v, right), 4), round(dot(v, up), 4), round(dot(v, fwd), 4)]
    seg = lambda a, b: body(norm(sub(w[L[b]], w[L[a]])))
    rec = {
        'frame': k, 't': round(k / fps, 4), 'interp': bool(filled[k].get('interp')),
        'thighL': seg('hipL', 'knL'), 'thighR': seg('hipR', 'knR'),
        'shinL': seg('knL', 'anL'), 'shinR': seg('knR', 'anR'),
        'footL': seg('heelL', 'toeL'), 'footR': seg('heelR', 'toeR'),
        'upperArmL': seg('shL', 'elL'), 'upperArmR': seg('shR', 'elR'),
        'forearmL': seg('elL', 'wrL'), 'forearmR': seg('elR', 'wrR'),
        'spine': body(up),
        'kneeL': round(180 - angle(sub(w[L['hipL']], w[L['knL']]), sub(w[L['anL']], w[L['knL']])), 1),
        'kneeR': round(180 - angle(sub(w[L['hipR']], w[L['knR']]), sub(w[L['anR']], w[L['knR']])), 1),
        'elbowL': round(180 - angle(sub(w[L['shL']], w[L['elL']]), sub(w[L['wrL']], w[L['elL']])), 1),
        'elbowR': round(180 - angle(sub(w[L['shR']], w[L['elR']]), sub(w[L['wrR']], w[L['elR']])), 1),
        'facingZ': round(fwd[2], 3),
    }
    out.append(rec)

# 4. contiguous segments
segs = []
start = prev = None
for rec in out:
    k = rec['frame']
    if start is None:
        start = prev = k; continue
    if k == prev + 1:
        prev = k
    else:
        segs.append([start, prev]); start = prev = k
if start is not None:
    segs.append([start, prev])
segs = [s for s in segs if s[1] - s[0] >= 8]

json.dump({'fps': fps, 'source': 'walk-ref.mov', 'segments': segs, 'frames': out}, open('mocap_clean.json', 'w'), indent=0)
print('kept frames', len(out), 'segments', segs)
for rec in out:
    if rec['frame'] % 3 == 0:
        print(rec['frame'], 'thL fwd', rec['thighL'][2], 'thR fwd', rec['thighR'][2], 'kneeL', rec['kneeL'], 'kneeR', rec['kneeR'], 'facing', rec['facingZ'])
