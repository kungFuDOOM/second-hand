"""SECOND HAND offline sound design: pedalboard layering/FX, librosa transient alignment."""
import numpy as np, librosa, soundfile as sf, subprocess
from pedalboard import (Pedalboard, Compressor, Distortion, Reverb, Limiter, HighpassFilter,
                        LowpassFilter, LowShelfFilter, Gain, PeakFilter)
SR = 48000

def load(f):
    y, _ = librosa.load(f, sr=SR, mono=True); return y.astype(np.float32)

def onset(y, pre_ms=0.0):
    """Sample index of first transient (librosa onset, backtracked), refined to first sample > 10% of local peak."""
    on = librosa.onset.onset_detect(y=y, sr=SR, units='samples', backtrack=True, hop_length=128)
    i = int(on[0]) if len(on) else 0
    w = y[i:i + int(0.03 * SR)]
    thr = 0.1 * np.abs(w).max()
    j = i + int(np.argmax(np.abs(w) > thr))
    return max(0, j - int(pre_ms * SR / 1000))

def from_onset(y, n=0):
    o = onset(y) if n == 0 else n
    return y[o:]

def sub(dur, f0, f1, decay, amp=1.0):
    t = np.arange(int(dur * SR)) / SR
    f = f1 + (f0 - f1) * np.exp(-t / (dur * 0.35))
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.exp(-t / decay) * np.minimum(1, t / 0.0015)
    return (amp * np.sin(ph) * env).astype(np.float32)

def mix(*layers):
    n = max(len(l) + o for l, o, g in layers)
    out = np.zeros(n, np.float32)
    for l, o, g in layers: out[o:o + len(l)] += l * g
    return out

def fx(y, board): return board(y[None, :], SR)[0]

def finish(y, length, fade_ms, name):
    y = y[:int(length * SR)]
    f = int(fade_ms * SR / 1000); y[-f:] *= np.linspace(1, 0, f) ** 2
    y[:24] *= np.linspace(0, 1, 24)  # 0.5 ms declick, transient stays at frame 0
    y = fx(y, Pedalboard([Limiter(threshold_db=-1.5, release_ms=60)]))
    y = y / np.abs(y).max() * 10 ** (-1 / 20)
    sf.write(f'out/{name}.wav', y, SR)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'out/{name}.wav', '-ac', '1', '-ar', '48000',
                    '-c:a', 'libmp3lame', '-q:a', '3', f'out/{name}.mp3'], check=True)
    back, _ = librosa.load(f'out/{name}.mp3', sr=SR)
    first = int(np.argmax(np.abs(back) > 0.1 * np.abs(back).max()))
    print(f'{name}: {len(y)/SR:.3f}s, decoded transient at {first/SR*1000:.2f} ms')

# ---- Time shift: punchy hit on frame 0, sub drop, clockwork ratchet, distortion grit, dark room tail
shift = load('shift_eCHuWcUUYiSJpFOWjtfG.mp3')
hit_i = int(0.40 * SR); shift = shift[hit_i:]; shift = from_onset(shift)
rat = from_onset(load('ratchet_io2XHIZWS32YTbGoEnOG.mp3'))
rat = fx(rat, Pedalboard([HighpassFilter(900), PeakFilter(3200, 4, 0.9), Gain(-2)]))
grit = fx(shift, Pedalboard([HighpassFilter(120), Distortion(drive_db=18), LowpassFilter(5000), Gain(-12)]))
body = mix((shift, 0, 1.0), (grit, 0, 1.0), (sub(0.55, 90, 34, 0.18, 0.9), 0, 1.0),
           (rat, int(0.035 * SR), 0.55))
body = fx(body, Pedalboard([LowShelfFilter(80, 3.0), Compressor(threshold_db=-20, ratio=4, attack_ms=2, release_ms=140),
                            Reverb(room_size=0.32, damping=0.7, wet_level=0.12, dry_level=0.9, width=0.0),
                            LowpassFilter(12000)]))
finish(body, 1.15, 220, 'shift-impact')

# ---- Gunshot: crack + low body + mech + parallel saturation + short street slap
shot = from_onset(load('shot_ZbJ9.mp3'))
crack = from_onset(load('shot_7wtn.mp3'))[:int(0.05 * SR)]
sat = fx(shot, Pedalboard([Distortion(drive_db=14), LowpassFilter(6500), Gain(-10)]))
g = mix((shot, 0, 1.0), (crack, 0, 0.45), (sat, 0, 1.0), (sub(0.16, 120, 52, 0.05, 0.8), 0, 1.0))
g = fx(g, Pedalboard([HighpassFilter(35), Compressor(threshold_db=-16, ratio=5, attack_ms=0.5, release_ms=80),
                      Reverb(room_size=0.22, damping=0.55, wet_level=0.1, dry_level=0.95, width=0.0)]))
# The player shot is now built by weapons.py; `g` only feeds the enemy variant below.

# ---- Distant variant of the shot for enemy fire: lowpassed, more room, less transient
d = fx(g, Pedalboard([LowpassFilter(2600), HighpassFilter(90), Reverb(room_size=0.6, damping=0.6, wet_level=0.35, dry_level=0.6, width=0.0), Gain(-4)]))
finish(d, 0.75, 300, 'enemy-shot')

# ---- Body hit confirm
h = from_onset(load('hit_kLzr.mp3'))
h = mix((h, 0, 1.0), (sub(0.09, 140, 70, 0.03, 0.6), 0, 1.0))
h = fx(h, Pedalboard([Compressor(threshold_db=-14, ratio=4, attack_ms=0.5, release_ms=60), PeakFilter(2500, 3, 1.0)]))
finish(h, 0.28, 120, 'body-hit')

# ---- Reload foley: transient on frame 0, tight compression, small room so it sits near the hands
for src, name, length in [('magout_HxeYY.mp3', 'reload-mag-out', 0.5), ('magin_4c5cQ.mp3', 'reload-mag-in', 0.45),
                          ('bolt_qjZFr.mp3', 'reload-bolt', 0.5)]:
    y = from_onset(load(src))
    y = fx(y, Pedalboard([HighpassFilter(140), Compressor(threshold_db=-18, ratio=3, attack_ms=1, release_ms=60),
                          Reverb(room_size=0.12, damping=0.6, wet_level=0.06, dry_level=1.0, width=0.0)]))
    finish(y, min(length, len(y) / SR), 80, name)

# ---- Ambience loops: gentle EQ and level, equal power crossfade of tail into head for a seamless loop
def loop_amb(src, name, board, level_db):
    y = fx(load(src), board)
    xf = int(0.5 * SR); t = np.linspace(0, np.pi / 2, xf)
    head = y[:xf] * np.sin(t) + y[-xf:] * np.cos(t)
    y = np.concatenate([head, y[xf:-xf]]).astype(np.float32)
    y = y / (np.sqrt(np.mean(y ** 2)) + 1e-9) * 10 ** (level_db / 20)
    sf.write(f'out/{name}.wav', y, SR)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', f'out/{name}.wav', '-ac', '1', '-ar', '48000',
                    '-c:a', 'libmp3lame', '-b:a', '80k', f'out/{name}.mp3'], check=True)
    print(f'{name}: {len(y)/SR:.2f}s loop')
loop_amb('ambthen_lkFNa.mp3', 'amb-then', Pedalboard([HighpassFilter(60), LowpassFilter(11000)]), -26)
loop_amb('ambnow_09Jff.mp3', 'amb-now', Pedalboard([HighpassFilter(40), LowShelfFilter(120, 2), LowpassFilter(8000)]), -25)
