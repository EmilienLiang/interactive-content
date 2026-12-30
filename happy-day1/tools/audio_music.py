#!/usr/bin/env python3
"""Cut the music candidates into seamless loops -> assets_src/audio/candidates/, then copy the chosen ones to assets/audio/m_main|m_rush|m_end.mp3 (mono).

  ../game/.venv/bin/python -B tools/audio_music.py [m_main_a ...]

The file is exactly one loop long: the moment before the loop start is cross faded into the end, so end to start is continuous.
Loudness is set as heard on a phone speaker, clearly below the dog (audio_build.LEVEL).
"""
import json, shutil, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audio_dsp import decode, filt, limit, loud, loud_mean, write_mp3, SR, SRC, OUT  # noqa: E402

LEVEL = -29.0
# name: (source, loop start s, loop end s, eq)
# Start and end are phrase starts found by onset search, then chosen by blind listening (two runs, all rated 9 or 10 of 10, no edit heard).
# m_end_a uses the real ending of the song followed by a phrase start. m_main_b and m_end_b join inside a bar on the beat grid.
J = {
    "m_main_a": ("m_main_pizz_1.mp3", 3.737, 62.236, ((3200, -3, 1.6), (1300, 1.5, 1.5))),
    "m_main_b": ("m_main_uke_1.mp3", 7.105, 65.032, ((1600, 1.5, 1.5),)),
    "m_main_c": ("m_main_jazz_1.mp3", 43.437, 91.437, ((1600, 2, 1.5),)),
    "m_rush_a": ("m_rush_a_2.mp3", 15.637, 47.937, ((1600, 2, 1.5),)),
    "m_rush_b": ("m_rush_b_2.mp3", 51.236, 91.737, ((1600, 1, 1.5),)),
    "m_end_a": ("m_end_a_2.mp3", 78.809, 133.450, ((1600, 2, 1.5),)),
    "m_end_b": ("m_end_b_2.mp3", 5.338, 48.492, ((3200, -3, 1.6), (1300, 1.5, 1.5))),
}
XF = {"m_main_b": .517, "m_end_b": .674}          # beat long cross fades for the two beat grid joins, 50 ms for the others
KBPS = 56
CAND = SRC / "candidates"
PICK = {"m_main": "m_main_c", "m_rush": "m_rush_a", "m_end": "m_end_a"}      # final key: chosen candidate


def build(name):
    src, a, b, eq = J[name]
    m = decode(SRC / "music" / src)
    y = filt(m, 90, None, 2, eq + ((260, -2.5, 1.4),))
    s, e = int(a * SR), int(b * SR)
    n, xf = e - s, int(XF.get(name, .05) * SR)
    body = y[s:e].copy()
    if name == "m_end_a":
        k = int(.3 * SR)
        body[-k:] *= np.linspace(1, 0, k)
    else:
        t = np.linspace(0, np.pi / 2, xf)
        body[-xf:] = body[-xf:] * np.cos(t) + y[s - xf:s] * np.sin(t)
    body *= 10 ** ((LEVEL - loud_mean(body)) / 20)
    body = np.roll(limit(np.roll(body, n // 2)), -(n // 2))          # limiter state must also be continuous over the seam
    CAND.mkdir(exist_ok=True)
    write_mp3(body, CAND / f"{name}.mp3", KBPS)
    i = dict(source=src, start_s=a, loop_s=round(n / SR, 4), phone_mean_db=round(loud_mean(body), 1), phone_loudest_200ms_db=round(loud(body), 1),
             peak_db=round(20 * float(np.log10(np.abs(body).max())), 1), kb=round((CAND / f"{name}.mp3").stat().st_size / 1024))
    print(name, json.dumps(i), flush=True)
    return i


if __name__ == "__main__":
    f = SRC / "music" / "loops.json"
    d = json.loads(f.read_text()) if f.exists() else {}
    for k in sys.argv[1:] or J:
        d[k] = build(k)
    for k, c in PICK.items():
        shutil.copyfile(CAND / f"{c}.mp3", OUT / f"{k}.mp3")
    f.write_text(json.dumps(d, ensure_ascii=False, indent=1))
