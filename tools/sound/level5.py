#!/usr/bin/env python3
"""Offline synthesis of the two level 5 set piece samples (original, seeded).

Writes sfx-grid-down.mp3 and sfx-copy-done.mp3 into the directory given as the first argument
(public/assets/audio). Needs numpy, scipy and ffmpeg. Loudness target of the shipped sfx: -17 to -20 LUFS.
"""
import pathlib
import re
import subprocess
import sys

import numpy as np
from scipy import signal

SR = 44100
OUT = pathlib.Path(sys.argv[1])


def ax(n):
    return np.arange(n) / SR


def filt(x, kind, freq, order=2):
    return signal.sosfilt(signal.butter(order, freq, kind, fs=SR, output='sos'), x, axis=-1)


def put(buf, x, at, gain, pan=0.0):
    """Adds mono `x` to the stereo buffer, equal power panned (-1 left, 1 right)."""
    i = int(at * SR)
    m = min(len(x), buf.shape[1] - i)
    a = (pan + 1) * np.pi / 4
    buf[0, i:i + m] += gain * np.cos(a) * np.sqrt(2) * x[:m]
    buf[1, i:i + m] += gain * np.sin(a) * np.sqrt(2) * x[:m]


def strike(rng, dur, modes, tau, click=1.0, scale=1.0):
    """A heavy steel contact: inharmonic modes that ring out, with a noise tick on top."""
    n = int(dur * SR)
    t = ax(n)
    y = np.zeros(n)
    for k, (f, g) in enumerate(modes):
        y += g * np.sin(2 * np.pi * f * scale * t + rng.uniform(0, 0.4)) * np.exp(-t / (tau / (1 + 0.35 * k)))
    y += click * filt(rng.uniform(-1, 1, n), 'highpass', 1800) * np.exp(-t / 0.004)
    y += click * 0.8 * filt(rng.uniform(-1, 1, n), 'bandpass', [250, 1600]) * np.exp(-t / 0.03)
    return y * np.minimum(1, t / 0.0003)


def fall(n, f0, f1, tau):
    return 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-ax(n) / tau)) / SR


def hall(rng, x, rt, low, high, wet, pre=0.012):
    n = int(rt * 1.2 * SR)
    ir = rng.normal(0, 1, (2, n)) * np.exp(-6.9 * ax(n) / rt)
    ir = filt(filt(ir, 'lowpass', high), 'highpass', low)
    ir /= np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))
    wetsig = np.stack([signal.fftconvolve(x[c], ir[c])[:x.shape[1]] for c in (0, 1)])
    d = int(pre * SR)
    wetsig = np.concatenate([np.zeros((2, d)), wetsig[:, :-d]], axis=1)
    return x + wet * wetsig


BREAKER = [(74, 0.9), (131, 1.0), (207, 0.8), (388, 0.55), (611, 0.4), (946, 0.3), (1493, 0.2), (2310, 0.12)]


def grid_down():
    rng = np.random.default_rng(2650)
    n = int(5.4 * SR)
    t = ax(n)
    x = np.zeros((2, n))
    # The main breaker, on frame 0, and its second contact.
    put(x, strike(rng, 0.9, BREAKER, 0.22), 0, 0.62)
    put(x, strike(rng, 0.6, BREAKER, 0.12, scale=1.18), 0.052, 0.34, 0.15)
    # Chest: a falling sub.
    put(x, np.tanh(1.6 * np.sin(fall(n, 104, 31, 0.16))) * np.exp(-t / 0.42) * np.minimum(1, t / 0.002), 0, 0.72)
    # Transformers run down: mains hum with its harmonics, sinking in pitch while it dies.
    ph = fall(n, 100, 17, 1.05)
    for det, pan in ((1.0, -0.45), (1.013, 0.45)):
        hum = sum(np.sin(k * ph * det + k) / k ** 0.85 * np.exp(-t * (0.55 + 0.16 * k)) for k in range(1, 13))
        put(x, np.tanh(1.3 * hum) * np.minimum(1, t / 0.03) * np.clip((4.3 - t) / 1.6, 0, 1), 0.02, 0.12, pan)
    # The same breakers further and further down the line: tier after tier.
    far = np.zeros((2, n))
    for i, at in enumerate((0.55, 0.98, 1.34, 1.66, 1.94, 2.2)):
        hit = filt(strike(rng, 0.7, BREAKER, 0.15, click=0.6, scale=1 - 0.045 * i), 'lowpass', 2600 * 0.74 ** i)
        put(far, hit, at, 0.34 * 0.74 ** i, (-0.6 if i % 2 else 0.6) * (1 - 0.1 * i))
    x += hall(rng, far, 2.6, 60, 1500, 1.1)
    # The room settling: low rumble.
    rumble = filt(rng.normal(0, 1, n), 'bandpass', [28, 110])
    put(x, rumble / np.max(np.abs(rumble)) * np.minimum(1, t / 0.08) * np.exp(-t / 1.5), 0, 0.3)
    x = hall(rng, x, 2.2, 70, 3200, 0.3)
    x *= np.clip((5.4 - t) / 1.3, 0, 1) ** 1.4
    return filt(x, 'highpass', 26)


def copy_done():
    rng = np.random.default_rng(2411)
    n = int(1.5 * SR)
    t = ax(n)
    x = np.zeros((2, n))
    relay = [(690, 0.5), (1240, 0.7), (2180, 0.5), (3650, 0.3)]
    # The drive spins down and its relay drops.
    spin = np.sin(fall(n, 520, 90, 0.11)) + 0.5 * np.sin(2.01 * fall(n, 520, 90, 0.11))
    put(x, spin * np.exp(-t / 0.13) * np.minimum(1, t / 0.004), 0, 0.12, -0.2)
    put(x, strike(rng, 0.12, relay, 0.022), 0, 0.42, -0.1)
    put(x, strike(rng, 0.12, relay, 0.016, scale=1.2), 0.07, 0.24, -0.1)
    # Two plain terminal tones, up a fourth.
    for at, f, dur, g in ((0.2, 784, 0.1, 0.3), (0.34, 1046.5, 0.26, 0.34)):
        m = int(dur * SR)
        u = ax(m)
        tone = sum(a * np.sin(2 * np.pi * f * k * u) for k, a in ((1, 1), (2, 0.18), (3, 0.2), (5, 0.05)))
        put(x, tone * np.minimum(1, u / 0.004) * np.minimum(1, (dur - u) / 0.03), at, g)
    put(x, strike(rng, 0.2, relay, 0.03, scale=0.62), 0.66, 0.34, 0.1)
    x = hall(rng, x, 0.7, 200, 5200, 0.22)
    x *= np.clip((1.5 - t) / 0.4, 0, 1)
    return filt(x, 'highpass', 90)


def write(name, x, lufs, peak):
    """To `lufs` integrated with a limiter at `peak`, then the mp3 settings of the other sfx."""
    raw = (x / np.max(np.abs(x)) * 0.5).T.astype('<f4').tobytes()
    src = ['ffmpeg', '-hide_banner', '-nostats', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-']
    gain = 0.0
    for _ in range(6):
        af = f'volume={gain:.2f}dB,alimiter=limit={peak}:attack=1:release=80:level=disabled:latency=1'
        log = subprocess.run([*src, '-af', af + ',ebur128', '-f', 'null', '-'], input=raw, capture_output=True).stderr.decode()
        gain += lufs - float(re.findall(r'I:\s+(-?[\d.]+) LUFS', log)[-1])
    af = f'volume={gain:.2f}dB,alimiter=limit={peak}:attack=1:release=80:level=disabled:latency=1'
    subprocess.run([*src, '-af', af, '-c:a', 'libmp3lame', '-b:a', '128k', str(OUT / f'{name}.mp3')], input=raw, capture_output=True, check=True)
    print(name, af)


write('sfx-grid-down', grid_down(), -18.5, 0.84)
write('sfx-copy-done', copy_done(), -19.0, 0.8)
