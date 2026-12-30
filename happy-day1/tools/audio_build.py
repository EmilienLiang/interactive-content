#!/usr/bin/env python3
"""Build every short sound (dog voices and effects) from assets_src/audio into assets/audio/<key>.mp3.

  ../game/.venv/bin/python -B tools/audio_build.py [key ...] [--dir OUTDIR]

Each recipe returns samples. The common tail brings all of them to the same loudness as heard on a phone speaker
(loudest 200 ms, target LEVEL dB) with an offset per key, limits peaks and writes mono mp3.
"""
import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audio_dsp import *  # noqa: E402,F401,F403

LEVEL = -17.0
DOG = "cc0/R01_50_Dog_Playing.flac"      # real small dog, the voice of Happy
JASPER = "cc0/TDC_Jasper_Whimper.flac"   # real dog whimpering, pitched up a little
R = {}      # key -> (function, dict(off=dB, kbps, loop))


def key(name, **kw):
    def deco(f):
        R[name] = (f, kw)
        return f
    return deco


def bark(a, b, r):
    return fade(gate(filt(pitch(cut(DOG, a, b), r), 330, None, 3, eq=((3000, 2, 1.5),)), -34), .002, .05)


def clip(src, a, b, r=1.0, hp=250, lp=None, fi=.01, fo=.12, eq=()):
    return fade(filt(pitch(cut(src, a, b), r), hp, lp, 3, eq), fi, fo)


# ---------- dog ----------
key("bark1")(lambda: bark(10.29, 10.72, 1.10))
key("bark2")(lambda: bark(12.90, 13.34, 1.13))
key("bark3")(lambda: bark(17.13, 17.58, 1.08))


@key("bark_double")
def _():
    return bark(12.90, 13.80, 1.12)


@key("yip")
def _():
    return fade(filt(pitch(cut(DOG, 16.05, 16.24), 1.38), 450, None, 3), .002, .06)


@key("awoo1", off=-1)
def _():
    return clip("gen/dog2_awoo.wav", 1.17, 2.75, .94)


@key("awoo2", off=-1)
def _():
    return clip("gen/dog2_awoo_b.wav", 10.82, 12.50, .92)


@key("whimper1", off=-2)
def _():
    return clip(JASPER, 20.10, 21.50, 1.1, 350, 5000, eq=((3500, -6, 1.2),))


@key("whimper2", off=-2)
def _():
    return clip("cc0/TDC_Dog_Whimpering.flac", 12.30, 13.40, 1.25, 300)


@key("growl", off=-4, loop=True)
def _():
    # one low growl and its small after-murmur, then a pause; the loop ends in silence
    return clip("gen/dog3_growl.wav", 1.90, 4.00, 1.42, 200, 5500, .05, .2)


@key("pant", off=-5, loop=True)
def _():
    return make_loop(clip("gen/dog_pant.wav", 5.10, 8.45, 1.15, 340, None, 0, 0), .12)


@key("sniff", off=-4)
def _():
    return clip("gen/dog_sniff.wav", 0.0, 2.0, 1.0, 600, None, .005, .1)


@key("munch", off=-3, loop=True)
def _():
    x = clip("gen/dog2_munch.wav", 2.20, 5.85, 1.1, 250, None, 0, 0)
    return make_loop(limit(norm(x, 1), .4), .06)


@key("yawn", off=-3)
def _():
    return clip("gen/dog3_yawn.wav", 7.85, 9.32, .9, 300, 6500, .04, .14)


@key("snore", off=-5, loop=True)
def _():
    # one slow breath in, two soft snores out; ends in silence so the loop has no seam
    return np.concatenate([clip("gen/dog3_snore.wav", 10.95, 14.90, 1.12, 200, 4800, .1, .3), sil(.25)])


# ---------- effects cut from generated foley ----------
def take(f, a, b, off=0, hp=80, lp=None, fo=.03, eq=(), name=None):
    key(name, off=off)(lambda: fade(filt(cut(f"gen/{f}.wav", a, b), hp, lp, 3, eq), .002, fo))


take("sfx_paper", 3.98, 4.55, -2, 120, name="paper")
take("sfx_slide", 3.73, 4.08, 0, 120, name="shutter")
take("sfx_tear", 2.53, 3.26, -1, name="tear")
take("sfx_ink", 11.21, 11.58, -2, name="ink")


@key("keys", off=-3)
def _():
    # The game plays only the first moment as one key press, or up to a second as a paw mashing the keys.
    # So: one clean press at 0 ms, a gap, then the mashing run.
    c = lambda a, b, fo: fade(filt(cut("gen/sfx_keys.wav", a, b), 120, None, 3, ((3500, 5, 1.5),)), .0008, fo)
    one, run = c(13.609, 13.86, .08), c(12.190, 13.56, .1)
    return limit(norm(mix((0, one * 1.35), (.27, run)), 1), .5)


take("sfx_pickup", 0.05, 0.57, -2, name="pickup")
take("sfx_door", 6.92, 8.42, -1, fo=.08, name="door")
take("sfx_crunch", 4.25, 4.98, 0, 120, name="crunch")
take("sfx_cheer", 10.02, 13.70, 0, fo=1.0, name="cheer")
take("sfx_whoosh", 2.24, 2.93, -3, name="whoosh")
take("sfx_card", 3.47, 3.95, -1, name="card")
key("slide_next", off=-3)(lambda: clip("gen/sfx_shutter.wav", 5.20, 5.58, .7, 200, 4500, .002, .05))
key("boing", off=-1)(lambda: clip("gen/sfx2_boing.wav", 0, 1.2, 1, 100, None, .002, .05))
key("squeak", off=-3)(lambda: clip("cc0/TOONBoing.flac", 2.95, 3.65, 1.35, 400, None, .002, .05))
key("glitch", off=-4)(lambda: clip("cc0/G32_11.flac", 15.20, 15.85, 1.0, 500, 9000, .003, .05))


@key("paw_pat", off=0)
def _():
    x = clip("gen/sfx2_paw_pat.wav", 10.79, 11.15, 1.1, 260, 6000, .002, .05, ((900, 6, 1.5),))
    return np.tanh(norm(x, 5))          # one very sharp peak otherwise keeps the whole pat too quiet


@key("stamp", off=1)
def _():
    hit = fade(filt(pitch(cut("gen/sfx_stamp.wav", 6.28, 6.56), .65), 120, None, 2, eq=((650, 5, 1.6),)), .001, .08)
    t = np.arange(int(.25 * SR)) / SR
    body = np.sin(2 * np.pi * (170 * t - 90 * t ** 2)) * np.exp(-t / .05) + .8 * np.sin(2 * np.pi * 420 * t) * np.exp(-t / .028)
    ink = fade(filt(cut("gen/sfx2_paw_pat.wav", 3.50, 3.74), 300, 5000), .001, .08)
    return mix((0, norm(hit, .8)), (0, fade(norm(body, .5), .001, .04)), (.006, norm(ink, .5)))


@key("steps", off=-1, kbps=48)
def _():
    # a real walk in hard soled shoes that ends by stopping; distance is added: dull, roomy and quiet at first, close at the end
    x = filt(cut("cc0/R10_55.flac", 21.60, 31.90), 90, 9000, 2)
    n = len(x); d = np.linspace(0, 1, n)
    far = reverb(filt(x, 120, 1400, 1), .45, .5, seed=5, lp=2200)[:n]
    return fade((x * d ** 1.2 + far * (1 - d) * 1.3) * .05 * 20 ** (d ** .85), .03, .12)


@key("step1", off=-1)
def _():
    # one step of the same walk, heel first, starts at once; the game triggers it for every step of the boss
    x = fade(filt(cut("cc0/R10_55.flac", 23.7745, 24.100), 90, 9000, 2), .0008, .12)
    return np.tanh(norm(x, 2.6))        # rounds the heel click so that the weight of the step can be heard


# ---------- synthesized: interface sounds share one soft mallet voice, plus three simple sources ----------
def mallet(f, dur=.35, dec=.09, bright=.35):
    t = np.arange(int(dur * SR)) / SR
    y = np.sin(2 * np.pi * f * t) * np.exp(-t / dec) + bright * np.sin(2 * np.pi * f * 3.93 * t) * np.exp(-t / (dec * .28)) + .18 * np.sin(4 * np.pi * f * t) * np.exp(-t / (dec * .6))
    return fade(y, .0015, .03)


def chirp(f0, f1, dur, dec, curve=1.0):
    t = np.arange(int(dur * SR)) / SR
    f = f0 * (f1 / f0) ** ((t / dur) ** curve)
    return fade(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / dec), .002, .02)


def noise(dur, seed=0):
    return np.random.default_rng(seed).standard_normal(int(dur * SR))


key("ui_tap", off=-6)(lambda: mix((0, mallet(987.8, .12, .022, .5)), (0, fade(filt(noise(.012, 2), 1500), .0005, .008), .12)))
key("notify", off=-3)(lambda: mix((0, mallet(1318.5, .5, .14)), (.13, mallet(1975.5, .75, .2), .9)))
key("msg_in", off=-7)(lambda: mix((0, chirp(560, 1180, .085, .06, .7)), (.012, mallet(1174.7, .14, .03, .15), .35)))
key("msg_send", off=-5)(lambda: mix((0, chirp(480, 1500, .13, .09, 1.3)), (0, fade(filt(noise(.16, 4), 1800, 7000), .05, .08), .10), (.1, mallet(1568, .22, .05, .2), .5)))
key("recall", off=-4)(lambda: mix((0, chirp(1400, 420, .2, .14, .8)), (.02, fade(filt(noise(.2, 5), 1500, 6000), .08, .1), .09), (.19, mallet(440, .16, .04, .5), .6)))
key("beep_ok", off=-3)(lambda: mix((0, beep(1568, .085)), (.115, beep(2093, .17))))
key("beep_no", off=-3)(lambda: mix((0, beep(622.3, .12)), (.17, beep(523.3, .2))))


def beep(f, d):
    t = np.arange(int(d * SR)) / SR
    y = sum(np.sin(2 * np.pi * f * k * t) / k ** 1.6 for k in (1, 2, 3, 4))
    return fade(y, .004, .02)


@key("tick", off=-5)
def _():
    y = fade(filt(noise(.03, 7), 1500, 5000), .0005, .02) * np.exp(-np.arange(int(.03 * SR)) / SR / .006)
    return mix((0, y, .5), (0, mallet(2300, .06, .010, .3), .8), (0, mallet(1150, .06, .012, .2), .5))


@key("wipe", off=-3)
def _():
    lo, d = 1200, .19
    x = noise(3 * d + .12, 7); t = np.arange(len(x)) / SR; out = np.zeros(len(x))
    for i in range(3):                                   # three quick strokes, alternating direction
        k = 1.25 if i % 2 == 0 else 1
        out += filt(x, lo * k, lo * k * 2.2, 1) * np.sin(np.pi * np.clip((t - i * (d + .02)) / d, 0, 1)) ** 1.2
    return fade(out, .01, .05)


def build(name, outdir):
    f, kw = R[name]
    x = f()
    x = x - x.mean() if not kw.get("loop") else x
    x = x * 10 ** ((LEVEL + kw.get("off", 0) - loud(x)) / 20)
    pre = 20 * np.log10(np.abs(x).max() + 1e-9)
    x = limit(x)
    write_mp3(x, outdir / f"{name}.mp3", kw.get("kbps", 80 if not kw.get("loop") else 64))
    return len(x) / SR, pre, loud(x)


if __name__ == "__main__":
    a = sys.argv[1:]; out = OUT
    if "--dir" in a:
        i = a.index("--dir"); out = Path(a[i + 1]); del a[i:i + 2]
    out.mkdir(parents=True, exist_ok=True)
    for n in a or R:
        d, p, l = build(n, out)
        print(f"{n:12s} {d:5.2f}s  peak before limiter {p:6.1f}  phone loudness {l:6.1f}  {(out / (n + '.mp3')).stat().st_size / 1024:5.1f} KB")
