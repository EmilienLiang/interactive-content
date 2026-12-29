#!/usr/bin/env python3
"""按剧情数据批量合成配音。原始音频放 assets_src/vo/，统一响度后的成品放 assets/vo/。已有的会跳过。

  python3 tools/tts_batch.py [script/story.json] [--only id1,id2] [--force] [--master-only]

音色：先读 story.json 的 voices（speaker、rate、默认语气），再用 script/voices_v2.json 覆盖音色和语速（那份是试音定稿）。
语气：台词自带 tone 时，送去合成的指令是「角色默认语气 + 这一句的语气」，角色的声音底色不丢。
响度：先切掉首尾静音，再在切好的音频上量平均响度、补到同一目标，最后限幅转 mp3；报告里给出成品的实测值。
角色级 maxPause（写在 story.json 的 voices 里）是这个角色每句的停顿上限，单句的 maxPause 优先。
单句覆盖（只给合成用，打包时会去掉）：ttsRate 覆盖这一句的语速；ttsTone 在语气指令末尾再补一句（定稿没写语气、但合成需要提醒时用）；ttsContext 整条替换这一句的语气指令；maxPause 把句中超过这么多秒的停顿从中间剪短到这个长度（剪口在静音里，带 12 ms 交叉淡化）。
"""
import array, json, re, subprocess, sys, tempfile, time, wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
a = sys.argv[1:]
force = "--force" in a
master_only = "--master-only" in a
only = set(a[a.index("--only") + 1].split(",")) if "--only" in a else None
story_path = next((x for x in a if x.endswith(".json")), "script/story.json")
story = json.loads((ROOT / story_path).read_text(encoding="utf-8"))
voices = {k: dict(v) for k, v in story["voices"].items()}
vfile = ROOT / "script/voices_v2.json"
if vfile.exists():
    for k, v in json.loads(vfile.read_text(encoding="utf-8")).items():
        if k in voices and isinstance(v, dict) and v.get("voice"):
            voices[k]["speaker"] = v["voice"]
            voices[k]["rate"] = v.get("rate", 0)
for k, v in voices.items():
    print("voice", k, v["speaker"], "rate", v.get("rate", 0), flush=True)
RAW, OUT = ROOT / "assets_src/vo", ROOT / "assets/vo"
RAW.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)

lines = []
def walk(o, who=None):
    if isinstance(o, dict):
        if o.get("t") == "witness": who = o.get("who")
        # v3：旁白（kind narr）只显示文字，不配音，这里跳过
        if "id" in o and "text" in o and ("kind" in o or who) and "small" not in o and o.get("kind") != "narr":
            key = who if (who and o.get("kind", "speech") == "speech") else o.get("kind", "narr")
            lines.append({"id": o["id"], "text": o["text"], "say": o.get("say", o["text"]), "voice": key, "tone": o.get("tone"),
                          "rate": o.get("ttsRate"), "maxPause": o.get("maxPause"), "ttsTone": o.get("ttsTone"), "ttsContext": o.get("ttsContext")})
        for k, v in o.items():
            if k != "cards": walk(v, who)
    elif isinstance(o, list):
        for v in o: walk(v, who)
walk(story["flow"])
ids = [l["id"] for l in lines]
assert len(ids) == len(set(ids)), "台词 id 重复: " + str([i for i in ids if ids.count(i) > 1])


def spoken_units(s):
    """念出来的字数：汉字各算 1，每个拉丁单词按 2 算（Happy、Spring 都是两三个音节），标点和空格不算。"""
    return len(re.findall(r"[\u3400-\u9fff]", s)) + 2 * len(re.findall(r"[A-Za-z]+", s)) + len(re.findall(r"\d", s))


def vol(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
    m = re.search(r"mean_volume: (-?[\d.]+) dB", r.stderr); p = re.search(r"max_volume: (-?[\d.]+) dB", r.stderr)
    return float(m.group(1)), float(p.group(1))


def lufs(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "ebur128", "-f", "null", "-"], capture_output=True, text=True)
    m = re.findall(r"I:\s+(-?[\d.]+) LUFS", r.stderr)
    return float(m[-1]) if m else None


def pauses(path, floor=0.15):
    """句中停顿（-40 dB 以下、超过 floor 秒）的长度列表。"""
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", f"silencedetect=n=-40dB:d={floor}", "-f", "null", "-"], capture_output=True, text=True).stderr
    return [float(x) for x in re.findall(r"silence_duration: ([\d.]+)", r)]
def shorten_pauses(src, dst, keep):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(src), "-af", f"silencedetect=n=-40dB:d={keep}", "-f", "null", "-"], capture_output=True, text=True).stderr
    st = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", r)]; en = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", r)]
    with wave.open(str(src)) as w:
        params, sr = w.getparams(), w.getframerate(); data = array.array("h", w.readframes(w.getnframes()))
    xf = int(.012 * sr); out = array.array("h"); pos = 0
    for s0, e0 in zip(st, en):
        if e0 - s0 <= keep: continue
        a, b = int((s0 + keep / 2) * sr), int((e0 - keep / 2) * sr)
        if a - xf < pos or b + xf > len(data): continue
        out.extend(data[pos:a - xf])
        for i in range(xf): out.append(int(data[a - xf + i] * (1 - i / xf) + data[b + i] * (i / xf)))
        pos = b + xf
    out.extend(data[pos:])
    with wave.open(str(dst), "wb") as w:
        w.setparams(params); w.writeframes(out.tobytes())
def master(src, dst, target=-19.5, max_pause=None):
    with tempfile.TemporaryDirectory() as td:
        trimmed = Path(td) / "t.wav"
        af = ("silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04,areverse,"
              "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,highpass=f=70")
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", af, "-ar", "24000", "-ac", "1", str(trimmed)], check=True)
        if max_pause:
            short = Path(td) / "s.wav"; shorten_pauses(trimmed, short, max_pause); trimmed = short
        mean, peak = vol(trimmed)
        gain = target - mean
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(trimmed), "-af", f"volume={gain:.2f}dB,alimiter=limit=0.89:attack=3:release=60",
                        "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", str(dst)], check=True)
    d = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dst)], capture_output=True, text=True).stdout.strip()
    out_mean, out_peak = vol(dst)
    return float(d), mean, gain, out_mean, out_peak, lufs(dst)


def context(l, v):
    if l.get("ttsContext"): return l["ttsContext"]   # 整条指令换掉（角色默认语气压住这一句情绪时用）
    return v["tone"] + ("这一句的语气：" + l["tone"] + "。" if l["tone"] else "") + (l["ttsTone"] if l.get("ttsTone") else "")


report = []
for l in lines:
    if only and l["id"] not in only: continue
    v = voices[l["voice"]]; raw = RAW / (l["id"] + ".mp3"); out = OUT / (l["id"] + ".mp3")
    if not master_only and (force or not raw.exists()):
        cmd = [sys.executable, str(ROOT / "tools/volc_tts.py"), str(raw), v["speaker"], l["say"], "--context", context(l, v), "--bitrate", "128000"]
        rate = l["rate"] if l["rate"] is not None else v.get("rate")
        if rate: cmd += ["--rate", str(rate)]
        ok = False
        for attempt in range(3):
            r = subprocess.run(cmd, capture_output=True, text=True)
            if r.returncode == 0 and raw.exists(): ok = True; break
            print("  retry", l["id"], (r.stdout + r.stderr).strip().splitlines()[-1][:200], flush=True); time.sleep(4)
        if not ok: print("FAILED", l["id"], flush=True); continue
        time.sleep(.4)
    if not raw.exists(): print("NO RAW", l["id"], flush=True); continue
    cap = l["maxPause"] if l["maxPause"] is not None else v.get("maxPause")
    dur, mean, gain, out_mean, out_peak, lu = master(raw, out, max_pause=cap)
    ps = pauses(out)
    n = spoken_units(l["say"])
    report.append({"id": l["id"], "voice": l["voice"], "speaker": v["speaker"], "rate": l["rate"] if l["rate"] is not None else v.get("rate", 0), "units": n, "dur": round(dur, 2), "cps": round(n / dur, 2),
                   "raw_mean": mean, "gain": round(gain, 1), "mean": out_mean, "peak": out_peak, "lufs": lu, "kb": round(out.stat().st_size / 1024), "max_pause": round(max(ps), 2) if ps else 0, "pauses_total": round(sum(ps), 2),
                   "maxPause_setting": cap, "tone": context(l, v)})
    print(json.dumps({k: report[-1][k] for k in ("id", "voice", "rate", "units", "dur", "cps", "max_pause", "mean", "lufs", "kb")}, ensure_ascii=False), flush=True)

rp = ROOT / "assets_src/vo/report.json"
old = {r["id"]: r for r in json.loads(rp.read_text(encoding="utf-8"))} if rp.exists() and only else {}
for r in report: old[r["id"]] = r
merged = [old[i] for i in ids if i in old] if old else report
rp.write_text(json.dumps(merged, ensure_ascii=False, indent=1), encoding="utf-8")
print("lines", len(lines), "done", len(report), "total_s", round(sum(r["dur"] for r in report), 1), "total_kb", sum(r["kb"] for r in report))
