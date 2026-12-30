#!/usr/bin/env python3
"""Inspect raw audio: find sound events, measure them, draw a waveform + spectrogram sheet into qa/sound/.

  ../game/.venv/bin/python -B tools/audio_look.py <file> [...] [--gap 0.12] [--thr -38]
"""
import subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SR = 44100


def decode(p, sr=SR):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(p), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).astype(np.float64)


def env_db(x, win=441):
    n = len(x) // win
    e = np.sqrt((x[:n * win].reshape(n, win) ** 2).mean(1) + 1e-12)
    return 20 * np.log10(e)


def events(x, thr=-38, gap=0.12, minlen=0.04):
    """Spans louder than thr dB below the file's loudest 10 ms, merged over gaps."""
    e = env_db(x)
    on = e > e.max() + thr
    spans, s = [], None
    for i, v in enumerate(on):
        if v and s is None:
            s = i
        if not v and s is not None:
            spans.append([s, i]); s = None
    if s is not None:
        spans.append([s, len(on)])
    out = []
    for a, b in spans:
        if out and (a - out[-1][1]) * .01 < gap:
            out[-1][1] = b
        else:
            out.append([a, b])
    return [(a * .01, b * .01) for a, b in out if (b - a) * .01 >= minlen]


def f0(x, lo=150, hi=2500):
    """Median pitch of the loud voiced frames (autocorrelation), Hz."""
    N, H, res = 2048, 512, []
    if len(x) < N:
        return None, 0
    pk = np.abs(x).max()
    for i in range(0, len(x) - N, H):
        w = x[i:i + N] * np.hanning(N)
        if np.abs(w).max() < pk * .2:
            continue
        S = np.abs(np.fft.rfft(w, 2 * N)) ** 2
        ac = np.fft.irfft(S)[:N]
        ac /= ac[0] + 1e-12
        a, b = int(SR / hi), int(SR / lo)
        k = a + int(np.argmax(ac[a:b]))
        # prefer the shortest lag that is nearly as good
        for d in (4, 3, 2):
            q = int(round(k / d))
            if q >= a and ac[max(a, q - 2):q + 3].max() > .85 * ac[k]:
                k = q; break
        if ac[k] > .35:
            res.append(SR / k)
    return (round(float(np.median(res))) if res else None), len(res)


def centroid(x):
    S = np.abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
    f = np.fft.rfftfreq(len(x), 1 / SR)
    return round(float((S * f).sum() / (S.sum() + 1e-12)))


def sheet(x, spans, dst, title=""):
    W = min(1800, max(700, int(len(x) / SR * 90))); HS, HW = 300, 90
    N = 2048
    hop = max(1, (len(x) - N) // W)
    idx = np.arange(N)[None] + hop * np.arange(min(W, (len(x) - N) // hop))[:, None]
    S = 20 * np.log10(np.abs(np.fft.rfft(x[idx] * np.hanning(N), axis=1)) + 1e-6)
    f = np.fft.rfftfreq(N, 1 / SR)
    fr = np.geomspace(100, 16000, HS)[::-1]
    Sg = np.stack([S[:, np.argmin(np.abs(f - q))] for q in fr])
    v = np.clip((Sg - (S.max() - 75)) / 75, 0, 1)
    img = np.stack([v ** .8, v ** 1.6, .25 + .5 * v - .75 * v ** 3 + .0], 2)
    im = Image.new("RGB", (W, HS + HW + 20), "white")
    im.paste(Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8)), (0, 20))
    d = ImageDraw.Draw(im); d.text((4, 4), title, fill="black")
    for i in range(W):
        seg = x[int(i * len(x) / W):int((i + 1) * len(x) / W) + 1]
        d.line((i, 20 + HS + HW / 2 - seg.max() * HW / 2, i, 20 + HS + HW / 2 - seg.min() * HW / 2), fill=(40, 80, 160))
    for n, (a, b) in enumerate(spans):
        xa, xb = a * SR / len(x) * W, b * SR / len(x) * W
        d.rectangle((xa, 20 + HS, xb, 19 + HS + HW), outline=(220, 60, 40)); d.text((xa + 2, 21 + HS), str(n), fill=(200, 0, 0))
    for q in (200, 500, 1000, 2000, 5000):
        y = 20 + int(np.argmin(np.abs(fr - q))); d.line((0, y, 6, y), fill="white"); d.text((8, y - 5), str(q), fill="white")
    im.save(dst)


if __name__ == "__main__":
    a = sys.argv[1:]
    opt = {"--gap": .12, "--thr": -38}
    for k in opt:
        if k in a:
            i = a.index(k); opt[k] = float(a[i + 1]); del a[i:i + 2]
    out = ROOT / "qa/sound"; out.mkdir(parents=True, exist_ok=True)
    for p in map(Path, a):
        x = decode(p); ev = events(x, opt["--thr"], opt["--gap"])
        e = env_db(x)
        print(f"{p.name}: {len(x)/SR:.2f}s peak {20*np.log10(np.abs(x).max()+1e-9):.1f} dB, quietest 10% {np.percentile(e,10):.0f} dB, {len(ev)} events")
        for n, (s, t) in enumerate(ev):
            y = x[int(s * SR):int(t * SR)]
            print(f"   {n:2d} {s:6.2f}-{t:6.2f} ({t-s:.2f}s) peak {20*np.log10(np.abs(y).max()+1e-9):6.1f} f0 {f0(y)} centroid {centroid(y)}")
        sheet(x, ev, out / (p.stem + ".sheet.png"), p.name)
