"""Renders the film's music beds, ambiences and sound effects to frontend/public/audio/*.ogg (Ogg Opus).

Everything is synthesised here (no samples, no licences to clear) and can be rebuilt at any time:
    python frontend/scripts/build_film_audio.py            # needs numpy, scipy, imageio-ffmpeg

Sound direction: restrained, cinematic, low and warm. No pops, whistles, boings or game blips. The voice is always the
main element: the app plays these 15 dB or more below it and ducks them while it speaks (soundEngine.ts).
Beds are circular (they loop without a seam); one second of wrap is written on both sides and the app loops inside it.
"""
import os
import subprocess
import sys
import wave

import imageio_ffmpeg
import numpy as np
from scipy.signal import butter, sosfiltfilt

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "audio")
rng = np.random.default_rng(7)


# ------------------------------------------------------------------ building blocks

def secs(s):
    return np.arange(int(s * SR)) / SR


def filt(x, lo=None, hi=None, order=2):
    if lo and hi:
        sos = butter(order, [lo, hi], "bandpass", fs=SR, output="sos")
    elif hi:
        sos = butter(order, hi, "lowpass", fs=SR, output="sos")
    else:
        sos = butter(order, lo, "highpass", fs=SR, output="sos")
    return sosfiltfilt(sos, x, axis=0)


def noise(n, lo=None, hi=None, stereo=True):
    """band-limited noise made in the frequency domain, so it is circular (loops cleanly)"""
    ch = []
    f = np.fft.rfftfreq(n, 1 / SR)
    for _ in range(2 if stereo else 1):
        mag = 1 / np.sqrt(np.maximum(f, 20) / 100)  # pink
        if lo:
            mag = mag * 1 / (1 + (lo / np.maximum(f, 1)) ** 4)
        if hi:
            mag = mag * 1 / (1 + (f / hi) ** 4)
        x = np.fft.irfft(mag * np.exp(2j * np.pi * rng.random(len(f))), n)
        ch.append(x / (np.std(x) + 1e-12))
    return np.stack(ch, 1) if stereo else ch[0]


def ir(t60=2.4, bright=3200, pre=0.02):
    """hall: dark exponential decay, lows ring longer than highs"""
    n = int((t60 * 1.15 + pre) * SR)
    t = np.arange(n) / SR
    w = rng.standard_normal((n, 2))
    lowp = filt(w, hi=700) * np.exp(-6.9 * t / t60)[:, None]
    mid = filt(w, 700, bright) * np.exp(-6.9 * t / (t60 * 0.55))[:, None] * 0.7
    x = (lowp + mid) * np.minimum(1, t / 0.012)[:, None]
    p = int(pre * SR)
    x = np.vstack([np.zeros((p, 2)), x])[:n]
    return x / np.sqrt(np.sum(x**2, axis=0, keepdims=True))


HALL = ir(2.8)
ROOM = ir(1.1, 4200, 0.008)


def wet(x, imp=HALL, mix=0.5, tail=True, circular=False):
    if x.ndim == 1:
        x = np.stack([x, x], 1)
    n = len(x)
    L = n if circular else n + len(imp)
    X = np.fft.rfft(x, L, axis=0)
    h = np.zeros((L, 2))
    if circular and len(imp) > L:
        raise ValueError("bed shorter than its reverb")
    h[: len(imp)] = imp
    y = np.fft.irfft(X * np.fft.rfft(h, axis=0), L, axis=0)
    dry = np.zeros((L, 2))
    dry[:n] = x
    out = dry * (1 - mix) + y * mix * 1.4
    return out if tail or circular else out[:n]


def env(n, a, r, curve=2.0):
    """raised attack/release envelope over n samples (seconds a and r)"""
    t = np.arange(n) / SR
    d = n / SR
    up = np.clip(t / max(a, 1e-4), 0, 1)
    dn = np.clip((d - t) / max(r, 1e-4), 0, 1)
    sm = lambda u: u * u * (3 - 2 * u)
    return sm(up) * sm(dn) ** (curve / 2)


def note(f, d, kind="felt", vel=1.0):
    """a mellow struck note: felt piano ('felt') or soft glass ('glass')"""
    t = secs(d)
    y = np.zeros_like(t)
    parts = [(1, 1.0, 1.0), (2, 0.35, 0.62), (3, 0.12, 0.42), (4, 0.05, 0.3)] if kind == "felt" else [(1, 1.0, 1.0), (2.01, 0.16, 0.5), (3.02, 0.05, 0.3)]
    for k, a, life in parts:
        y += a * np.sin(2 * np.pi * f * k * t + rng.random() * 6.28) * np.exp(-t * 3.2 / (d * life) * (1 if kind == "felt" else 0.8))
    y *= np.minimum(1, t / (0.012 if kind == "felt" else 0.03))
    return y * vel


def put(buf, x, at, pan=0.0, gain=1.0):
    """add mono or stereo x to a circular stereo buffer"""
    n = len(buf)
    if x.ndim == 1:
        l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        x = np.stack([x * l, x * r], 1)
    idx = (int(at * SR) + np.arange(len(x))) % n
    np.add.at(buf, idx, x * gain)


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


# ------------------------------------------------------------------ music beds

def strings(freqs, n, start, dur, bright=1.6, vibrato=0.0015):
    """a warm ensemble chord that fades in and out, placed circularly at `start`"""
    out = np.zeros((n, 2))
    m = int(dur * SR)
    t = np.arange(m) / SR
    e = env(m, dur * 0.42, dur * 0.48)
    for f in freqs:
        for v in range(4):
            det = 1 + (v - 1.5) * 0.0011 + rng.normal(0, 0.0003)
            ph = rng.random() * 6.28
            vib = 1 + vibrato * np.sin(2 * np.pi * (4.1 + v * 0.23) * t + ph)
            phase = 2 * np.pi * np.cumsum(f * det * vib) / SR
            y = np.zeros(m)
            for k in range(1, 9):
                if f * k > 5200:
                    break
                y += np.sin(k * phase + k * ph) / k ** (1.75 + (0.35 if f < 160 else 0)) * np.exp(-((f * k) / 2600) ** 2 * bright * 0.6)
            am = 1 + 0.12 * np.sin(2 * np.pi * (0.13 + 0.05 * v) * t + ph)
            put(out, y * e * am, start, pan=(v - 1.5) * 0.45, gain=0.16)
    return out


def bed(chords, bar, extra=None, sub=True, bright=1.6):
    """chords: list of midi-note lists, each held `bar` seconds (overlapping its neighbours)"""
    L = bar * len(chords)
    n = int(L * SR)
    x = np.zeros((n, 2))
    for i, ch in enumerate(chords):
        x += strings([hz(m) for m in ch], n, i * bar - bar * 0.25, bar * 1.65, bright)
        if sub:
            m = int(bar * 1.4 * SR)
            t = np.arange(m) / SR
            y = np.sin(2 * np.pi * hz(min(ch) - 12) * t) * env(m, bar * 0.5, bar * 0.6)
            put(x, y, i * bar - bar * 0.2, gain=0.22)
    if extra:
        extra(x, bar, chords)
    x += noise(n, 200, 1600) * 0.004  # air
    x = wet(x, HALL, 0.45, circular=True)
    return filt(np.vstack([x] * 3), lo=35)[n: 2 * n]


def piano(pattern, vel=0.22):
    def f(x, bar, chords):
        for i, ch in enumerate(chords):
            for (at, idx, oct_) in pattern:
                put(x, note(hz(ch[idx % len(ch)] + 12 * oct_), 4.5, "felt"), (i + at) * bar, pan=rng.uniform(-0.35, 0.35), gain=vel * rng.uniform(0.75, 1))
    return f


def heart(period, vel=0.12, f=48):
    def g(x, bar, chords):
        L = len(x) / SR
        k = int(round(L / period))
        for i in range(k):
            t = secs(0.5)
            y = np.sin(2 * np.pi * (f + 22 * np.exp(-t * 26)) * t) * np.exp(-t * 9)
            put(x, y, i * L / k, gain=vel)
    return g


def both(*fs):
    def g(*a):
        for f in fs:
            f(*a)
    return g


MOODS = {
    # D minor, broad and low: industry
    "industrial": dict(chords=[[38, 50, 57, 62, 65], [34, 46, 53, 62, 65], [41, 48, 57, 60, 69], [36, 48, 55, 62, 64]], bar=9, extra=both(heart(2.25, 0.1), piano([(0.1, 3, 1)], 0.12)), bright=1.9),
    # C major ninth, open and gentle: care, education
    "calm": dict(chords=[[36, 48, 55, 64, 71], [33, 45, 52, 60, 67], [41, 53, 57, 64, 67], [43, 50, 55, 62, 69]], bar=9, extra=piano([(0.05, 2, 1), (0.42, 3, 1), (0.7, 4, 0)], 0.15)),
    # E minor ninth, clean: technology
    "digital": dict(chords=[[40, 52, 59, 66, 67], [36, 48, 55, 64, 71], [43, 50, 59, 62, 66], [38, 50, 57, 62, 66]], bar=8.5, extra=both(heart(2.125, 0.06, 55), piano([(0.08, 3, 1), (0.58, 4, 1)], 0.1)), bright=1.5),
    # G major, warm: land, textiles
    "organic": dict(chords=[[43, 50, 55, 62, 71], [40, 52, 59, 64, 67], [36, 48, 55, 64, 67], [38, 50, 57, 62, 69]], bar=9, extra=piano([(0.04, 2, 0), (0.34, 3, 1), (0.66, 4, 0)], 0.14)),
    # A minor, forward motion: logistics, services
    "pulse": dict(chords=[[45, 52, 57, 60, 64], [41, 53, 57, 60, 69], [36, 48, 55, 64, 67], [43, 50, 55, 62, 67]], bar=8, extra=both(heart(2.0, 0.09, 52), piano([(0.1, 2, 1), (0.6, 3, 1)], 0.11))),
}


# ------------------------------------------------------------------ ambiences (20 s circular beds, very quiet)

def amb_plant():
    n = 20 * SR
    t = secs(20)
    x = noise(n, 60, 900) * 0.5 + noise(n, 1200, 4200) * 0.05
    hum = sum(a * np.sin(2 * np.pi * f * t + p) for f, a, p in [(50, 0.35, 0), (100, 0.22, 1), (150, 0.08, 2)])
    x += hum[:, None] * (1 + 0.15 * np.sin(2 * np.pi * 0.2 * t))[:, None]
    for i in range(8):  # a slow press cycle, far away
        y = filt(rng.standard_normal(int(0.9 * SR)), 70, 380) * env(int(0.9 * SR), 0.06, 0.75)
        put(x, y, i * 2.5 + 0.3, pan=rng.uniform(-0.6, 0.6), gain=0.5)
    return wet(x, HALL, 0.4, circular=True)


def amb_mill():
    n = 20 * SR
    x = noise(n, 90, 1200) * 0.45
    for i in range(40):  # looms: a soft double beat, blended into the room
        for d, g in ((0, 1), (0.21, 0.6)):
            y = filt(rng.standard_normal(int(0.16 * SR)), 160, 900) * env(int(0.16 * SR), 0.012, 0.14)
            put(x, y, i * 0.5 + d, pan=rng.uniform(-0.7, 0.7), gain=0.35 * g * rng.uniform(0.7, 1))
    return wet(x, HALL, 0.55, circular=True)


def amb_air(lo, hi, top=0.04, slow=0.1):
    n = 20 * SR
    t = secs(20)
    x = noise(n, lo, hi) * 0.5 + noise(n, 1500, 5200) * top
    return x * (1 + 0.25 * np.sin(2 * np.pi * slow * t) + 0.12 * np.sin(2 * np.pi * slow * 3 * t + 1))[:, None]


def amb_water():
    n = 20 * SR
    t = secs(20)
    x = noise(n, 60, 500) * 0.5 + noise(n, 500, 2600) * 0.14 * (1 + 0.3 * np.sin(2 * np.pi * 0.15 * t))[:, None]
    hum = 0.2 * np.sin(2 * np.pi * 50 * t) + 0.12 * np.sin(2 * np.pi * 100 * t + 1)
    return wet(x + hum[:, None], ROOM, 0.3, circular=True)


AMB = {
    "amb_plant": amb_plant,
    "amb_mill": amb_mill,
    "amb_water": amb_water,
    "amb_clinical": lambda: amb_air(90, 600, 0.02, 0.05),
    "amb_office": lambda: amb_air(110, 800, 0.03, 0.05),
    "amb_outdoor": lambda: amb_air(120, 1400, 0.1, 0.1),
    "amb_port": lambda: amb_air(50, 520, 0.05, 0.1),
}


# ------------------------------------------------------------------ one-shots

def sweep(d, pts, width=0.8, amp=None):
    """air moving: noise whose band glides through pts [(u, centre Hz)]"""
    n = int(d * SR)
    hop, win = 512, 2048
    out = np.zeros((n + win, 2))
    w = np.hanning(win)
    f = np.fft.rfftfreq(win, 1 / SR)
    us, cs = zip(*pts)
    for k in range(0, n, hop):
        c = np.exp(np.interp(k / n, us, np.log(cs)))
        g = np.exp(-(np.log(np.maximum(f, 1) / c) ** 2) / (2 * width**2)) / np.sqrt(c / 400)
        for ch in range(2):
            out[k: k + win, ch] += np.fft.irfft(np.fft.rfft(rng.standard_normal(win) * w) * g) * w
    out = out[:n]
    a = amp(np.arange(n) / n) if amp is not None else env(n, d * 0.45, d * 0.5)
    pan = np.linspace(-0.45, 0.45, n)
    return out * a[:, None] * np.stack([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)], 1)


def thump(f0=64, f1=36, d=1.3, air=0.25):
    t = secs(d)
    ph = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * 7)) / SR
    y = np.sin(ph) * np.exp(-t * 3.4) * np.minimum(1, t / 0.012)
    b = filt(rng.standard_normal(len(t)), 60, 420) * np.exp(-t * 11) * np.minimum(1, t / 0.006)
    return y + air * b / (np.std(b[: int(0.1 * SR)]) + 1e-9) * 0.25


def chord_swell(ms, d, a=0.45, glass=True):
    n = int(d * SR)
    t = np.arange(n) / SR
    y = np.zeros((n, 2))
    for i, m in enumerate(ms):
        f = hz(m)
        for k, g in ((1, 1), (2, 0.25), (3, 0.07)):
            for side in (0, 1):
                y[:, side] += g * np.sin(2 * np.pi * f * k * (1 + (side - 0.5) * 0.0016) * t + i + side) / len(ms)
    e = env(n, d * a, d * (1 - a) * 0.95)
    return y * e[:, None]


def fx_whoosh():
    return wet(sweep(1.25, [(0, 160), (0.5, 720), (1, 200)], 0.75), HALL, 0.35)


def fx_riser():
    n = int(2.2 * SR)
    up = lambda u: np.clip(u, 0, 1) ** 2.2 * (1 - np.clip((u - 0.93) / 0.07, 0, 1))
    air = sweep(2.2, [(0, 140), (1, 900)], 0.7, up) * 0.8
    low = chord_swell([38, 45, 50], 2.2, 0.85) * 0.5
    return wet(air + low[:n], HALL, 0.4)


def fx_impact():
    y = thump(62, 34, 1.6, 0.22)
    x = np.stack([y, y], 1)
    x[: int(1.6 * SR)] += chord_swell([38, 50, 57], 1.6, 0.06)[: len(x)] * 0.16
    return wet(x, HALL, 0.42)


def fx_soft():
    y = thump(58, 38, 0.9, 0.12)
    return wet(np.stack([y, y], 1) * 0.8, HALL, 0.45)


def fx_swell():
    return wet(chord_swell([50, 57, 62, 69], 2.8, 0.5) + sweep(2.8, [(0, 300), (0.6, 1100), (1, 500)], 0.8) * 0.12, HALL, 0.5)


def fx_reveal():
    a = sweep(1.1, [(0, 250), (1, 1300)], 0.7, lambda u: u**2 * (1 - np.clip((u - 0.9) / 0.1, 0, 1))) * 0.45
    b = chord_swell([57, 64, 69, 76], 2.6, 0.12) * 0.7
    x = np.zeros((int(3.6 * SR), 2))
    x[: len(a)] += a
    o = int(0.95 * SR)
    x[o: o + len(b)] += b
    return wet(x, HALL, 0.5)


def fx_identify():
    x = np.zeros((int(2.4 * SR), 2))
    put(x, note(hz(57), 2.2), 0.0, -0.15, 0.8)
    put(x, note(hz(64), 2.0), 0.22, 0.15, 0.7)
    return wet(x, HALL, 0.5)


def fx_confirm():
    x = np.zeros((int(2.6 * SR), 2))
    for i, m in enumerate((50, 57, 62, 66)):
        put(x, note(hz(m), 2.4), 0.02 * i, (i - 1.5) * 0.15, 0.55)
    put(x, thump(60, 40, 0.8, 0.1), 0, 0, 0.35)
    return wet(x, HALL, 0.48)


def fx_tick():
    n = int(0.09 * SR)
    t = np.arange(n) / SR
    y = filt(rng.standard_normal(n), 500, 1700) * np.exp(-t * 130) + 0.25 * np.sin(2 * np.pi * 240 * t) * np.exp(-t * 80)
    return wet(y, ROOM, 0.3)


def fx_ping():
    return wet(note(hz(69), 1.6, "glass") * 0.7, HALL, 0.55)


def fx_scan():
    return wet(sweep(1.5, [(0, 500), (0.5, 1500), (1, 700)], 0.5) * 0.6, ROOM, 0.35)


def fx_stamp():
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * (70 + 40 * np.exp(-t * 30)) * t) * np.exp(-t * 14)
    p = filt(rng.standard_normal(n), 300, 1600) * np.exp(-t * 45) * 0.35
    return wet(y + p, ROOM, 0.3)


def fx_mech():
    n = int(1.1 * SR)
    t = np.arange(n) / SR
    f = 84 + 26 * np.clip(t / 0.5, 0, 1) - 20 * np.clip((t - 0.7) / 0.4, 0, 1)
    ph = 2 * np.pi * np.cumsum(f) / SR
    y = sum(np.sin(k * ph) / k**1.4 for k in (1, 2, 3, 4)) * 0.4
    y = filt(y + filt(rng.standard_normal(n), 200, 900) * 0.25, hi=900) * env(n, 0.18, 0.35)
    return wet(y, HALL, 0.4)


def fx_gather():
    x = wet(chord_swell([45, 52, 57], 1.2, 0.1) + sweep(1.2, [(0, 900), (1, 250)], 0.8) * 0.5, HALL, 0.7)[: int(2.0 * SR)]
    return x[::-1] * env(len(x), 0.6, 0.05)[:, None]


def fx_close():
    x = chord_swell([38, 45, 50, 57, 62, 69], 3.4, 0.16)
    y = np.zeros((len(x), 2))
    put(y, note(hz(62), 3.0), 0.15, -0.1, 0.35)
    put(y, note(hz(69), 2.4), 0.6, 0.1, 0.28)
    return wet(x * 0.9 + y, HALL, 0.5)


FX = {k[3:]: v for k, v in list(globals().items()) if k.startswith("fx_")}


# ------------------------------------------------------------------ writing

def write(name, x, rms_db=None, peak_db=None, loop=False, kbps=96):
    x = np.nan_to_num(x)
    if rms_db is not None:
        x = x * 10 ** (rms_db / 20) / (np.sqrt(np.mean(x**2)) + 1e-12)
    if peak_db is not None:
        x = x * 10 ** (peak_db / 20) / (np.max(np.abs(x)) + 1e-12)
    x = np.tanh(x * 1.0) if np.max(np.abs(x)) > 0.98 else x
    if loop:
        x = np.vstack([x[-SR:], x, x[:SR]])
    else:
        # trim the silent end of the reverb and make the last moments reach zero
        q = np.max(np.abs(x), axis=1)
        end = min(len(x), int(np.max(np.nonzero(q > 10 ** (-62 / 20))[0])) + SR // 20)
        x = x[:end]
        k = min(len(x), SR // 4)
        x[-k:] *= np.linspace(1, 0, k)[:, None] ** 2
    tmp = os.path.join(OUT, name + ".wav")
    with wave.open(tmp, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
    dst = os.path.join(OUT, name + ".ogg")
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", tmp, "-c:a", "libopus", "-b:a", f"{kbps}k", dst], check=True)
    os.remove(tmp)
    print(f"{name:16s} {len(x)/SR:6.2f}s  peak {20*np.log10(np.max(np.abs(x))+1e-9):6.1f} dB  rms {20*np.log10(np.sqrt(np.mean(x**2))+1e-9):6.1f} dB  {os.path.getsize(dst)//1024} kB")


def main():
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[1:]
    for name, m in MOODS.items():
        if not only or name in only:
            write("music_" + name, bed(m["chords"], m["bar"], m.get("extra"), bright=m.get("bright", 1.6)), rms_db=-24, loop=True, kbps=112)
    for name, f in AMB.items():
        if not only or name in only:
            write(name, f(), rms_db=-30, loop=True, kbps=64)
    for name, f in FX.items():
        if not only or name in only:
            write("fx_" + name, f(), peak_db=-6, kbps=96)


if __name__ == "__main__":
    main()
