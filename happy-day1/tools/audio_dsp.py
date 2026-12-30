"""Small numpy toolkit for the sound build: slicing, pitch by resampling, zero phase filters, fades, phone weighted loudness, mp3 output."""
import subprocess, sys
from functools import lru_cache
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audio_look import decode, SR  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / "assets_src/audio", ROOT / "assets/audio"


@lru_cache(None)
def _load(p):
    return decode(p)


def cut(rel, a, b):
    x = _load(str(SRC / rel))
    return x[int(a * SR):int(b * SR)].copy()


def pitch(x, r):
    """Resample: r > 1 is higher and shorter, which also shrinks the apparent body size of the animal."""
    X = np.fft.rfft(np.concatenate([x, np.zeros(2048)]))
    f = np.fft.rfftfreq(len(x) + 2048, 1 / SR)
    if r > 1:
        X[f > SR / 2 / r] = 0
    y = np.fft.irfft(X, len(x) + 2048)
    t = np.arange(int(len(x) / r)) * r
    i = t.astype(int); fr = t - i
    g = lambda k: y[np.clip(i + k, 0, len(y) - 1)]
    # 4 point cubic
    a, b, c, d = g(-1), g(0), g(1), g(2)
    return b + .5 * fr * (c - a + fr * (2 * a - 5 * b + 4 * c - d + fr * (3 * (b - c) + d - a)))


def tempo(x, r):
    """Change speed by r without changing pitch (ffmpeg atempo)."""
    p = subprocess.run(["ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", f"atempo={r}", "-f", "f32le", "-"],
                       input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(p.stdout, np.float32).astype(np.float64)


def filt(x, hp=None, lp=None, order=4, eq=()):
    """Zero phase magnitude filter. eq: (freq, gain dB, width in octaves) bells."""
    n = len(x) + 4096
    X = np.fft.rfft(x, n)
    f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    H = np.ones_like(f)
    if hp:
        H /= np.sqrt(1 + (hp / f) ** (2 * order))
    if lp:
        H /= np.sqrt(1 + (f / lp) ** (2 * order))
    for c, g, w in eq:
        H *= 10 ** (g / 20 * np.exp(-.5 * (np.log2(f / c) / (w / 2)) ** 2))
    return np.fft.irfft(X * H, n)[:len(x)]


def fade(x, fi=.003, fo=.02):
    x = x.copy()
    a, b = min(int(fi * SR), len(x)), min(int(fo * SR), len(x))
    if a:
        x[:a] *= np.sin(np.linspace(0, np.pi / 2, a)) ** 2
    if b:
        x[-b:] *= np.cos(np.linspace(0, np.pi / 2, b)) ** 2
    return x


def sil(s):
    return np.zeros(int(s * SR))


def mix(*items):
    """items: (time in s, samples[, gain])"""
    n = max(int(t[0] * SR) + len(t[1]) for t in items)
    y = np.zeros(n)
    for t in items:
        a = int(t[0] * SR)
        y[a:a + len(t[1])] += t[1] * (t[2] if len(t) > 2 else 1)
    return y


def norm(x, pk=1.0):
    return x * pk / (np.abs(x).max() + 1e-12)


def gate(x, floor_db=-40, rel=.05):
    """Gentle downward gate so tape hiss does not hang after the sound. floor relative to the peak."""
    w = int(.01 * SR)
    e = np.sqrt(np.convolve(x ** 2, np.ones(w) / w, "same"))
    t = e.max() * 10 ** (floor_db / 20)
    g = np.clip((e / t) ** 1.5, 0, 1)
    k = np.ones(int(rel * SR)) / int(rel * SR)
    return x * np.convolve(g, k, "same")


def reverb(x, sec=.25, wet=.12, seed=1, lp=5000):
    r = np.random.default_rng(seed)
    n = int(sec * SR)
    ir = r.standard_normal(n) * np.exp(-6.9 * np.arange(n) / n)
    ir = filt(ir, 250, lp, 2); ir /= np.sqrt((ir ** 2).sum())
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(x, m) * np.fft.rfft(ir, m), m)
    return np.concatenate([x, np.zeros(n)]) + wet * y


def make_loop(x, xf=.08):
    """Seamless loop: the material that follows the end is cross faded into the beginning."""
    n = int(xf * SR)
    y = x[:-n].copy()
    t = np.linspace(0, np.pi / 2, n)
    y[:n] = x[:n] * np.sin(t) + x[-n:] * np.cos(t)
    return y


def phone(x):
    """What a small phone speaker roughly radiates, with K weighting's treble lift."""
    n = len(x) + SR // 2
    X = np.fft.rfft(x, n)
    f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    H = 1 / np.sqrt(1 + (420 / f) ** 6) / np.sqrt(1 + (f / 13000) ** 6)
    H *= 10 ** (4 / 20 / (1 + (1500 / f) ** 2))
    return np.fft.irfft(X * H, n)


def loud(x, win=.2):
    """Loudest 200 ms on a phone, dB. Short sounds are judged by their loudest moment, not their average."""
    y = phone(x) ** 2
    w = int(win * SR)
    c = np.concatenate([[0], np.cumsum(np.concatenate([np.zeros(w), y, np.zeros(w)]))])
    return 10 * np.log10((c[w:] - c[:-w]).max() / w + 1e-12)


def loud_mean(x):
    """Average phone loudness (for music and long beds)."""
    y = phone(x)[:len(x)] ** 2
    return 10 * np.log10(y.mean() + 1e-12)


def limit(x, ceil=.84):
    """Look ahead peak limiter: 3 ms attack, 60 ms release."""
    a = np.abs(x)
    if a.max() <= ceil:
        return x
    w = int(.003 * SR)
    pad = np.concatenate([a, np.zeros(w)])
    mx = np.lib.stride_tricks.sliding_window_view(pad, w + 1).max(1)[:len(x)]
    need = np.minimum(1, ceil / (mx + 1e-12))
    g = np.empty_like(need); k = np.exp(-1 / (.06 * SR)); c = 1.0
    for i, v in enumerate(need):
        c = v if v < c else 1 - (1 - c) * k if 1 - (1 - c) * k < v else v
        g[i] = c
    return x * g


def write_mp3(x, dst, kbps=64, sr=44100):
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-ar", str(sr), "-ac", "1",
                        "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", f"{kbps}k", str(dst)], input=x.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode:
        raise SystemExit(p.stderr.decode()[:300])
