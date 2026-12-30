#!/usr/bin/env python3
"""Measure the finished files and write per key volume factors -> assets/audio/mix.json

  ../game/.venv/bin/python -B tools/audio_mix.py

Loudness is the loudest 200 ms as heard from a phone speaker. Every key gets a target by how prominent it should be; factors close to 1 are left out.
"""
import json, re, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audio_dsp import decode, loud, loud_mean, OUT, ROOT, SR  # noqa: E402

G = [  # target dB, keys
    (-17.5, "bark1 bark2 bark3 bark_double yip"),                                         # Happy's calls are the front line
    (-18.5, "awoo1 awoo2 stamp cheer step1 steps door crunch"),                           # soft calls and heavy events
    (-19.5, "whimper1 whimper2 growl munch yawn boing shutter tear paw_pat"),
    (-20.0, "pant sniff snore notify paper squeak ink slide_next recall wipe pickup beep_ok beep_no whoosh card"),
    (-21.5, "ui_tap msg_send msg_in keys tick glitch"),                                   # small or often repeated sounds
]
SHELL = (ROOT / "src/core/03-audio.js").read_text()
BUS = {k: float(v) for k, v in re.findall(r"(\w+): ([\d.]+)", re.search(r"LEVEL = \{([^}]*)\}", SHELL)[1])}      # bus levels of the game
MUSIC_BELOW_BARK = 12.0  # dB between a bark and the average of the music, the balance that was checked in the audition mixes
BARK = -17.5

mix = {}
for target, keys in G:
    for k in keys.split():
        x = decode(OUT / f"{k}.mp3")
        if k == "keys":
            x = x[:int(.22 * SR)]                                                         # the game mostly plays only this part
        now = float(loud(x)); f = 10 ** ((target - now) / 20); pk = float(np.abs(x).max())
        f = round(min(f, 1 / BUS["sfx"] / pk) / .05) * .05                                # stays below full scale after the effects bus
        note = ""
        if abs(f - 1) > .07:
            mix[k] = round(f, 2); note = f"x{f:.2f} -> {now + 20 * np.log10(f):.1f}"
        print(f"{k:12s} {now:6.1f}  target {target:6.1f}  {note}")
for k in ("m_main", "m_rush", "m_end"):
    now = float(loud_mean(decode(OUT / f"{k}.mp3"))); f = 10 ** ((BARK - MUSIC_BELOW_BARK - now) / 20) / BUS["music"]
    mix[k] = round(f, 1); print(f"{k:12s} mean {now:6.1f}  x{mix[k]}")
(OUT / "mix.json").write_text(json.dumps(mix, indent=1))
print(json.dumps(mix))
