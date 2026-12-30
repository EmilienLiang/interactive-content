#!/usr/bin/env python3
"""Measure every file in assets/audio/ and flag problems -> qa/sound/check.json

  ../game/.venv/bin/python -B tools/audio_check.py
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audio_dsp import decode, loud, loud_mean, OUT, ROOT, SR  # noqa: E402

DOG = "bark1 bark2 bark3 bark_double awoo1 awoo2 whimper1 whimper2 growl pant sniff munch yawn snore yip".split()
SFX = ("ui_tap notify paper stamp shutter squeak tear ink paw_pat slide_next glitch boing keys msg_send msg_in recall steps tick wipe pickup door "
       "crunch cheer beep_ok beep_no whoosh card step1").split()
MUSIC = "m_main m_rush m_end".split()
BOSS = "boss_l1 boss_l2 boss_l3".split()
LOOPS = {"growl", "munch", "snore", "pant", *MUSIC}
RANGE = {**{k: (.1, 4.5) for k in DOG}, **{k: (.04, 4) for k in SFX}, **{k: (25, 90) for k in MUSIC}, **{k: (1, 4) for k in BOSS}, "steps": (8, 12)}


def db(v):
    return round(20 * float(np.log10(max(v, 1e-9))), 1)


rows, bad = {}, []
for k in DOG + SFX + MUSIC + BOSS:
    f = OUT / f"{k}.mp3"
    if not f.exists():
        bad.append(f"{k}: missing"); continue
    p = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", str(f)], capture_output=True, text=True).stdout)["streams"][0]
    x = decode(f); d = len(x) / SR; w = []
    r = dict(kb=round(f.stat().st_size / 1024, 1), seconds=round(d, 3), channels=p["channels"], peak_db=db(np.abs(x).max()), loudest_200ms_db=round(float(loud(x)), 1),
             mean_db=round(float(loud_mean(x)), 1), start_db=db(np.abs(x[:4]).max()), end_db=db(np.abs(x[-4:]).max()))
    if p["channels"] != 1: w.append("not mono")
    if np.abs(x).max() >= .995: w.append("clipping")
    if not RANGE[k][0] <= d <= RANGE[k][1]: w.append("unexpected duration")
    if r["loudest_200ms_db"] < -40: w.append("nearly silent")
    if abs(x.mean()) > .003: w.append("dc offset")
    if k in LOOPS:   # the step over the seam must be no bigger than ordinary steps inside the file
        dx = np.abs(np.diff(x)); r["seam_step_ratio"] = round(float(abs(x[0] - x[-1]) / np.quantile(dx, .999)), 2)
        if r["seam_step_ratio"] > 1.5: w.append("click at the seam")
    elif r["start_db"] > -30 or r["end_db"] > -36: w.append("hard edge")
    r["warnings"] = w; rows[k] = r
    bad += [f"{k}: {i}" for i in w]
    print(f"{k:12s} {d:6.2f}s {r['kb']:6.1f}KB peak {r['peak_db']:6.1f} loudest {r['loudest_200ms_db']:6.1f} mean {r['mean_db']:6.1f}", r.get("seam_step_ratio", ""), *w)
extra = sorted(p.name for p in OUT.iterdir() if p.stem not in rows and not p.name.startswith(".") and p.name != "mix.json")
mix = json.loads((OUT / "mix.json").read_text()); bad += [f"mix.json: unknown key {k}" for k in mix if k not in rows]
sz = lambda ks: round(sum(rows[k]["kb"] for k in ks if k in rows) / 1024, 2)
tot = dict(files=len(rows), all_mb=sz(rows), dog_mb=sz(DOG), sfx_mb=sz(SFX), music_mb=sz(MUSIC), boss_mb=sz(BOSS), extra=extra)
q = ROOT / "qa" / "sound"; q.mkdir(parents=True, exist_ok=True)
(q / "check.json").write_text(json.dumps({"totals": tot, "problems": bad, "files": rows}, ensure_ascii=False, indent=1))
print(json.dumps(tot, ensure_ascii=False)); print("problems:", bad or "none")
