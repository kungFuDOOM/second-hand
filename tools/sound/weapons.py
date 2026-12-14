#!/usr/bin/env python3
"""Offline synthesis of the player gunshots and the headshot confirm (original, seeded).

Writes smg-shot-1..4.mp3, pistol-shot-1..4.mp3 and headshot-1..3.mp3 into
public/assets/audio. Needs numpy, scipy and ffmpeg.

    python3 tools/sound/weapons.py
"""
import pathlib
import subprocess

import numpy as np
from scipy import signal

SR = 44100
OUT = pathlib.Path(__file__).resolve().parents[2] / 'public' / 'assets' / 'audio'


def t_axis(n):
    return np.arange(n) / SR


def decay(n, tau, attack=0.0004):
    t = t_axis(n)
    return np.minimum(1.0, t / attack) * np.exp(-t / tau)


def filt(x, kind, freq, order=2):
    sos = signal.butter(order, freq, kind, fs=SR, output='sos')
    return signal.sosfilt(sos, x)


def peak_eq(x, f0, gain_db, q):
    a = 10 ** (gain_db / 40)
    w = 2 * np.pi * f0 / SR
    alpha = np.sin(w) / (2 * q)
    b = [1 + alpha * a, -2 * np.cos(w), 1 - alpha * a]
    den = [1 + alpha / a, -2 * np.cos(w), 1 - alpha / a]
    return signal.lfilter(b, den, x)


def unit(x):
    return x / (np.max(np.abs(x)) + 1e-9)


def noise(rng, n):
    return rng.uniform(-1.0, 1.0, n)


def sweep(n, f0, f1, tau):
    """Sine whose pitch falls from f0 to f1: the chest punch."""
    f = f1 + (f0 - f1) * np.exp(-t_axis(n) / tau)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def add(buf, x, at, gain):
    i = int(at * SR)
    m = min(len(x), len(buf) - i)
    buf[i:i + m] += gain * x[:m]


def clack(rng, freqs, tau):
    """Short metal part impact: a few damped inharmonic modes plus a tick."""
    n = int(0.05 * SR)
    x = sum(np.sin(2 * np.pi * f * (1 + rng.uniform(-0.02, 0.02)) * t_axis(n)) for f in freqs)
    x = x * decay(n, tau) + filt(noise(rng, n), 'highpass', 2500) * decay(n, 0.002)
    return unit(x)


def reflections(x, rng, taps):
    out = x.copy()
    for at, gain, cutoff in taps:
        add(out, filt(x, 'lowpass', cutoff), at * (1 + rng.uniform(-0.08, 0.08)), gain)
    return out


def smg(seed):
    rng = np.random.default_rng(seed)
    n = int(0.30 * SR)
    g = np.zeros(n)
    # Hard transient.
    add(g, unit(filt(noise(rng, 400), 'highpass', 900) * decay(400, 0.0018, 0.0001)), 0, 0.95)
    # 90-200 Hz punch.
    f = rng.uniform(0.94, 1.06)
    add(g, sweep(n, 205 * f, 88 * f, 0.022) * decay(n, 0.05, 0.001), 0, 0.95)
    # Saturated bark, 0.7-3.5 kHz.
    bark = filt(noise(rng, n), 'bandpass', [750 * f, 3400 * f]) * decay(n, 0.028)
    add(g, np.tanh(4.0 * unit(bark)) * decay(n, 0.045), 0.001, 0.6)
    add(g, unit(filt(noise(rng, n), 'lowpass', 1300) * decay(n, 0.048)), 0.002, 0.55)
    add(g, clack(rng, [1750, 2680], 0.006), rng.uniform(0.034, 0.040), 0.13)
    # Tight tail.
    tail = filt(noise(rng, n), 'bandpass', [220, 2200]) * decay(n, 0.075, 0.012)
    add(g, unit(tail), 0.012, 0.2)
    return reflections(g, rng, [(0.021, 0.22, 3000), (0.047, 0.13, 1800)])


def pistol(seed):
    rng = np.random.default_rng(seed)
    n = int(0.45 * SR)
    g = np.zeros(n)
    f = rng.uniform(0.95, 1.05)
    # Sharper crack.
    add(g, unit(filt(noise(rng, 500), 'highpass', 1800) * decay(500, 0.0026, 0.00008)), 0, 1.0)
    crack = filt(noise(rng, n), 'bandpass', [1500 * f, 5200 * f]) * decay(n, 0.011)
    add(g, np.tanh(3.0 * unit(crack)), 0.0004, 0.45)
    # One deep thump.
    add(g, sweep(n, 165 * f, 56 * f, 0.03) * decay(n, 0.085, 0.0015), 0.001, 1.15)
    mid = filt(noise(rng, n), 'bandpass', [260, 900]) * decay(n, 0.04)
    add(g, np.tanh(2.0 * unit(mid)), 0.002, 0.5)
    # Slide back, slide home.
    add(g, clack(rng, [1320, 2150, 3100], 0.008), 0.058 + rng.uniform(-0.004, 0.004), 0.22)
    add(g, clack(rng, [980, 1700], 0.006), 0.094 + rng.uniform(-0.004, 0.004), 0.14)
    # Longer open tail.
    tail = filt(noise(rng, n), 'bandpass', [150, 1500]) * decay(n, 0.13, 0.02)
    add(g, unit(tail), 0.016, 0.2)
    return reflections(g, rng, [(0.034, 0.24, 2600), (0.085, 0.16, 1500), (0.16, 0.08, 900)])


def headshot(seed):
    rng = np.random.default_rng(seed)
    n = int(0.24 * SR)
    g = np.zeros(n)
    f = rng.uniform(0.975, 1.025)
    # 2 ms click.
    add(g, unit(filt(noise(rng, 90), 'highpass', 3000) * decay(90, 0.0009, 0.00005)), 0, 0.9)
    # Wet crack: granular band noise.
    grain = np.repeat(rng.uniform(0.15, 1.0, n // 90 + 1), 90)[:n]
    wet = filt(noise(rng, n) * grain, 'bandpass', [700, 2800]) * decay(n, 0.017)
    add(g, np.tanh(2.5 * unit(wet)), 0.002, 0.62)
    add(g, sweep(n, 420, 150, 0.012) * decay(n, 0.022), 0.002, 0.45)
    # Inharmonic metal ding.
    for freq, amp, tau in [(1910, 0.55, 0.062), (2870, 0.14, 0.035), (4310, 0.27, 0.045)]:
        add(g, np.sin(2 * np.pi * freq * f * t_axis(n)) * decay(n, tau, 0.0008), 0.004, amp)
    return g


def finish(x, name, drive, peak_db=-1.6):
    x = filt(x, 'highpass', 45)
    x = np.tanh(drive * unit(x))
    if 'headshot' not in name:
        x = peak_eq(x, 3500, -4.0, 1.1)  # keep autofire from getting harsh
        x = filt(x, 'lowpass', 11000)
    fade = int(0.025 * SR)
    x[-fade:] *= np.linspace(1, 0, fade)
    x = unit(x) * 10 ** (peak_db / 20)
    path = OUT / f'{name}.mp3'
    subprocess.run(
        ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
         '-codec:a', 'libmp3lame', '-b:a', '128k', str(path)],
        input=x.astype(np.float32).tobytes(), check=True)


if __name__ == '__main__':
    for i in range(1, 5):
        finish(smg(100 + i), f'smg-shot-{i}', 2.4)
        finish(pistol(200 + i), f'pistol-shot-{i}', 2.1)
    for i in range(1, 4):
        finish(headshot(300 + i), f'headshot-{i}', 1.6)
