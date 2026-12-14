#!/usr/bin/env python3
"""SECOND HAND mocap pipeline, stage 3: build a looping walk cycle from the cleaned pose track.

Reads mocap_clean.json. Uses the sagittal (forward/back) swing of each thigh and shin in the
subject's own body frame, takes the cleanest walking stretch, resamples it to a fixed number of
keys, makes the two legs mirror each other half a cycle apart (single camera depth estimates are
noisy, so averaging both legs cancels part of that noise), matches the loop ends, and writes
walk_cycle.json: per key, sagittal angles in degrees for thighs, shins and upper arms.
"""
import json, math

d = json.load(open('mocap_clean.json'))
fps = d['fps']
F = {r['frame']: r for r in d['frames']}

def sag(v):  # v = [right, up, forward]; angle from straight down, positive = forward
    return math.degrees(math.atan2(v[2], -v[1]))

START, END = 52, 92   # the stretch where the subject walks toward the camera with legs visible
N = 24                # keys per cycle (plus the repeated first key at the end)

keys = [k for k in range(START, END + 1) if k in F]
sig = {name: [sag(F[k][name]) for k in keys] for name in ('thighL', 'thighR', 'shinL', 'shinR', 'upperArmL', 'upperArmR')}

def resample(vals, n):
    out = []
    m = len(vals)
    for i in range(n):
        x = i * (m - 1) / n          # periodic: sample n points over the span, end excluded
        j = int(math.floor(x)); t = x - j
        a = vals[j]; b = vals[min(j + 1, m - 1)]
        out.append(a + (b - a) * t)
    return out

def smooth(vals):
    n = len(vals)
    return [(vals[(i - 1) % n] + 2 * vals[i] + vals[(i + 1) % n]) / 4 for i in range(n)]

tl = resample(sig['thighL'], N); tr = resample(sig['thighR'], N)
sl = resample(sig['shinL'], N); sr = resample(sig['shinR'], N)
al = resample(sig['upperArmL'], N); ar = resample(sig['upperArmR'], N)
half = N // 2
# symmetrize: left leg = average of left and right shifted by half a cycle
thighL = smooth([(tl[i] + tr[(i + half) % N]) / 2 for i in range(N)])
shinL = smooth([(sl[i] + sr[(i + half) % N]) / 2 for i in range(N)])
thighR = [thighL[(i + half) % N] for i in range(N)]
shinR = [shinL[(i + half) % N] for i in range(N)]
armL = smooth(al)
armR = [armL[(i + half) % N] for i in range(N)]

# remove constant offsets so the cycle swings around the leg's neutral
def centre(v):
    m = sum(v) / len(v)
    return [x - m for x in v]
thighL, thighR, shinL, shinR = map(centre, (thighL, thighR, shinL, shinR))

cycle = []
for i in range(N + 1):
    j = i % N
    cycle.append({
        'phase': round(i / N, 4),
        'thighL': round(thighL[j], 2), 'thighR': round(thighR[j], 2),
        'shinL': round(shinL[j], 2), 'shinR': round(shinR[j], 2),
        'armL': round(armL[j], 2), 'armR': round(armR[j], 2),
    })
dur = (END - START) / fps
out = {
    'source': 'walk-ref.mov', 'extractor': 'MediaPipe Pose Landmarker (full), CPU',
    'segmentFrames': [START, END], 'segmentSeconds': round(dur, 3), 'fps': fps,
    'note': 'Sagittal angles in degrees relative to each segment mean. Positive = forward. Keys 0..N, last key repeats the first so the loop closes.',
    'keys': cycle,
}
json.dump(out, open('walk_cycle.json', 'w'), indent=1)
print('segment seconds', round(dur, 3))
for c in cycle:
    print(c['phase'], 'thighL', c['thighL'], 'shinL', c['shinL'], 'thighR', c['thighR'], 'armL', c['armL'])
