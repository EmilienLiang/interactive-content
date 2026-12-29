#!/usr/bin/env python3
"""Story v3 voice set: 22 staff lines from script/final_v3.md plus the distant 「Happy」 call (x01). Never prints credentials.

  .venv/bin/python tools/tts_v3.py backup          # move old assets/vo + assets_src/vo into assets_src/vo_backup_v2/
  .venv/bin/python tools/tts_v3.py lines           # parse final_v3.md -> script/vo_lines_v3.json
  .venv/bin/python tools/tts_v3.py synth [--only a01,a02] [--force]
  .venv/bin/python tools/tts_v3.py judge [--only ...] [--force]   # one blind pass per line
  .venv/bin/python tools/tts_v3.py retake a01,a02  # keep the old raw as <id>.takeN.mp3, re-synth, re-master, re-judge
  .venv/bin/python tools/tts_v3.py x01             # build x01 candidates, judge each twice, pick one
  .venv/bin/python tools/tts_v3.py report          # -> script/vo_v3_report.md

Mastering is copied from tools/tts_batch.py (that file runs on import): trim head and tail silence, 70 Hz high pass,
internal pauses over 0.5 s shortened to 0.5 s, mean volume to -19.5 dB, limiter at 0.89, mp3 24 kHz mono 48 kbps.
TTS and judge requests reuse tools/narr_audition.py (generic uid, keys only read from the .env, never printed).
"""
import array, json, re, shutil, subprocess, sys, tempfile, time, wave
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import narr_audition as na  # noqa: E402

DOC = ROOT / "script/final_v3.md"
LINES = ROOT / "script/vo_lines_v3.json"
RAW, OUT = ROOT / "assets_src/vo", ROOT / "assets/vo"
BACKUP = ROOT / "assets_src/vo_backup_v2"
QA = ROOT / "qa/vo_listen_v3"
XALT = RAW / "x01_alt"
REPORT = ROOT / "script/vo_v3_report.md"
na.CALLS = QA / "calls.jsonl"  # log every TTS / judge request here (no secrets)

ROLES = {
    "spring": {"role": "Spring", "voice": "zh_female_gaolengyujie_uranus_bigtts", "rate": 0,
               "tone": "酒店大堂经理在电话里和客人说话，成熟女声，沉稳、清楚、从容，心里有点着急。不要撒娇，不要上扬的尾音。"},
    "bell": {"role": "礼宾员", "voice": "ICL_uranus_zh_male_youmodaye_tob", "rate": 10,
             "tone": "五十岁上下的酒店老礼宾员，偏老的成熟男声，干练、实在。"},
    "mo": {"role": "调酒师", "voice": "zh_male_fanjuanqingnian_uranus_bigtts", "rate": 0,
           "tone": "二十五岁左右的年轻调酒师，青年男声，松弛、机灵。"},
}
WHO = {**{i: "spring" for i in "o01 o02 o03 p01 p02 a01 a02 a03 a07 a12 f01 f05 f07 f08 f09".split()},
       **{i: "bell" for i in "a08 a11".split()}, **{i: "mo" for i in "a09 b01 b06 b08 b09".split()}}
RATE_OVERRIDE = {"f01": 15}  # last round f01 needed a faster rate to sound urgent
# Added after the blind check: two p01 takes were heard with 您 as 你.
TONE_EXTRA = {"p01": "注意句中两个「您」都要清楚地读成 nín，不要读成「你」。"}
MAX_PAUSE = 0.5
TARGET = -19.5


# ---------- mastering (copied from tools/tts_batch.py) ----------
def spoken_units(s):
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


def master(src, dst, target=TARGET, max_pause=MAX_PAUSE):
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
    return {"dur": round(float(d), 2), "raw_mean": mean, "gain": round(gain, 1), "mean": out_mean, "peak": out_peak, "lufs": lufs(dst)}


# ---------- step 1: backup ----------
def cmd_backup():
    moved = {}
    for src, sub in ((OUT, "assets_vo"), (RAW, "assets_src_vo")):
        dst = BACKUP / sub
        dst.mkdir(parents=True, exist_ok=True)
        n = 0
        for f in sorted(src.iterdir()):
            if (dst / f.name).exists():
                raise SystemExit(f"backup target exists, refusing to overwrite: {dst / f.name}")
            shutil.move(str(f), str(dst / f.name)); n += 1
        moved[sub] = n
    print("moved", moved, "->", BACKUP)


# ---------- step 2: lines ----------
LINE_RE = re.compile(r"`([opabf]\d{2})`\s*(?:（语气：([^）]*)）)?\s*(?:显示\s*)?`([^`]+)`(?:\s*读作\s*`([^`]+)`)?")


def cmd_lines():
    doc = DOC.read_text(encoding="utf-8")
    found = {}
    for m in LINE_RE.finditer(doc):
        i, tone, text, say = m.group(1), m.group(2), m.group(3), m.group(4)
        if i in found:
            raise SystemExit(f"{i} defined twice in the doc")
        found[i] = (tone, text, say)
    assert set(found) == set(WHO), f"doc ids {sorted(found)} != expected {sorted(WHO)}"
    out = []
    order = [m.group(1) for m in LINE_RE.finditer(doc)]
    for i in order:
        tone, text, say = found[i]
        R = ROLES[WHO[i]]
        rate = RATE_OVERRIDE.get(i, R["rate"])
        ctx = R["tone"] + ("这一句的语气：" + tone + "。" if tone else "") + TONE_EXTRA.get(i, "")
        out.append({"id": i, "role": R["role"], "voice": R["voice"], "rate": rate, "text": text, "say": say or text,
                    "line_tone": tone, "tone": ctx})
    LINES.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for l in out:
        print(l["id"], l["role"], l["rate"], l["say"], "|", l["line_tone"] or "")
    print(len(out), "lines")


def load_lines():
    return json.loads(LINES.read_text(encoding="utf-8"))


# ---------- step 3: synth + master ----------
def synth_one(l, force=False):
    raw, out = RAW / (l["id"] + ".mp3"), OUT / (l["id"] + ".mp3")
    if raw.exists() and out.exists() and not force:
        return l["id"], "cached"
    if force or not raw.exists():
        info = {}
        for attempt in range(3):
            t0 = time.time()
            info, audio = na.tts_request(l["voice"], l["say"], l["tone"], rate=l["rate"])
            na.log_call({"kind": "tts", "id": l["id"], "voice": l["voice"], "rate": l["rate"], "attempt": attempt + 1,
                         "seconds": round(time.time() - t0, 1), **info})
            if info["ok"]:
                raw.write_bytes(audio); break
            time.sleep(3)
        if not info.get("ok"):
            return l["id"], f"FAILED http {info.get('http')} code {info.get('code')} {info.get('message')}"
    m = master(raw, out)
    return l["id"], m


def cmd_synth(only=None, force=False):
    RAW.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True); QA.mkdir(parents=True, exist_ok=True)
    ls = [l for l in load_lines() if not only or l["id"] in only]
    with ThreadPoolExecutor(4) as ex:
        for i, st in ex.map(lambda l: synth_one(l, force), ls):
            print(i, st, flush=True)


# ---------- step 5: blind check ----------
ROOM = {"o02", "a01"}
TIMES = {"a02": "八点四十五", "a07": "八点四十五", "a09": "八点五十五"}


def line_prompt(i):
    extra = ""
    if i in ROOM:
        extra += ',\n "room_reading": "句中房间号的实际念法，照你听到的用汉字逐字写出，例如 八零八 或 八百零八"'
    if i in TIMES:
        extra += ',\n "time_reading": "句中时间的实际念法，照你听到的用汉字逐字写出"'
    return ("你是一位严格的配音质检员。下面附了一段中文语音样本，请只凭你实际听到的声音作答，不要猜测说话人在扮演什么角色。\n\n"
            "请输出严格的 JSON（不要 Markdown，不要多余文字）：\n{\n"
            ' "transcript": "你听到的完整原话，逐字转写，数字按念出来的样子写成汉字",\n'
            ' "gender": "female 或 male 或 unclear",\n "age_low": 整数, "age_high": 整数,\n'
            ' "timbre": ["三个中文音色形容词"],\n "pace": "slow 或 medium 或 fast",\n'
            ' "artefacts": ["电子杂音、断裂、怪异停顿、机械感、吞字、变调等；没有就给空数组"],\n'
            ' "misread": ["读错、多音字读错、漏读、多读的词；没有就给空数组"]' + extra + "\n}\n")


DIG = dict(zip("0123456789", "零一二三四五六七八九"))


def norm(s):
    s = "".join(DIG.get(c, c) for c in str(s))
    return na.hanzi(s).lower()


def judge_one(l, force=False, tag=""):
    QA.mkdir(parents=True, exist_ok=True)
    p = QA / f"{l['id']}{tag}.json"
    if p.exists() and not force:
        o = json.loads(p.read_text(encoding="utf-8"))
        if "result" in o:
            return l["id"], "cached"
    o = None
    for attempt in range(2):
        o = na.gem_call(OUT / (l["id"] + ".mp3"), prompt=line_prompt(l["id"]))
        na.log_call({"kind": "judge", "id": l["id"], "attempt": attempt + 1, "ok": "result" in o, "error": o.get("error", "")[:200]})
        if "result" in o:
            break
        time.sleep(3)
    p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    return l["id"], "ok" if "result" in o else o["error"][:200]


def cmd_judge(only=None, force=False):
    ls = [l for l in load_lines() if not only or l["id"] in only]
    with ThreadPoolExecutor(6) as ex:
        for i, st in ex.map(lambda l: judge_one(l, force), ls):
            print(i, st, flush=True)


def check(l):
    """Judge output for one line plus automatic flags."""
    p = QA / f"{l['id']}.json"
    o = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
    r = o.get("result") or {}
    import difflib
    a, b = norm(l["say"]), norm(r.get("transcript", ""))
    sim = round(difflib.SequenceMatcher(None, a, b, autojunk=False).ratio(), 2)
    diffs = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        x, y = a[i1:i2], b[j1:j2]
        kind = "missing" if op == "delete" else "extra" if op == "insert" else (
            "homophone" if na.pinyin_of(x) is not None and na.pinyin_of(x) == na.pinyin_of(y) else "not homophone")
        diffs.append({"say": x, "heard": y, "kind": kind})
    flags = []
    if not r:
        flags.append("not judged")
    nh = [d for d in diffs if d["kind"] != "homophone"]
    if nh:
        flags.append("transcript: " + "，".join(f"{d['say'] or '∅'}→{d['heard'] or '∅'}" for d in nh))
    if r.get("artefacts"):
        flags.append("artefacts: " + "、".join(map(str, r["artefacts"])))
    if r.get("misread"):
        flags.append("misread: " + "、".join(map(str, r["misread"])))
    want_g = "female" if WHO[l["id"]] == "spring" else "male"
    if r and str(r.get("gender", "")).lower() != want_g:
        flags.append(f"gender {r.get('gender')}")
    lo, hi = na.num(r.get("age_low")), na.num(r.get("age_high"))
    mid = (lo + hi) / 2 if lo is not None and hi is not None else None
    if WHO[l["id"]] == "spring" and mid is not None and mid < 20:
        flags.append(f"Spring judged {lo:.0f} to {hi:.0f}")
    if l["id"] in ROOM and norm(r.get("room_reading", "")) != "八零八":
        flags.append(f"room read {r.get('room_reading')}")
    if l["id"] in TIMES and norm(r.get("time_reading", "")) != TIMES[l["id"]]:
        flags.append(f"time read {r.get('time_reading')}")
    return {"sim": sim, "diffs": diffs, "flags": flags, "age": (lo, hi), "gender": r.get("gender"), "timbre": r.get("timbre"),
            "pace": r.get("pace"), "room": r.get("room_reading"), "time": r.get("time_reading"), "transcript": r.get("transcript")}


def cmd_retake(ids):
    ls = {l["id"]: l for l in load_lines()}
    for i in ids:
        raw = RAW / (i + ".mp3")
        k = 1
        while (RAW / f"{i}.take{k}.mp3").exists():
            k += 1
        if k > 2:
            print(i, "already retaken twice, skipping"); continue
        shutil.move(str(raw), str(RAW / f"{i}.take{k}.mp3"))
        jp = QA / f"{i}.json"
        if jp.exists():
            shutil.move(str(jp), str(QA / f"{i}.take{k}.json"))
        print(i, synth_one(ls[i], force=True)[1], judge_one(ls[i], force=True)[1], flush=True)


# ---------- step 4: x01 ----------
X_TEXT = "Happy！"
X_TONE = "在隔壁房间里轻轻叫自家小狗的名字，招呼它过来，温柔、友好、亲切，声音不大，不要喊，不要拖长。"
# key: (male voice, female voice or None, male shift semitones, female shift semitones, low pass Hz)
# Round 1 (A to C) kept the voices too far apart: judged female, heard as Hello or 阿姨. Round 2 (D to F) moves both
# calls to about 215 to 225 Hz (sources: 温暖阿虎 185 Hz, 知性灿灿 297 Hz when calling) and opens the low pass a little.
X_PAIRS = {"A": ("zh_male_wennuanahu_uranus_bigtts", "zh_female_cancan_uranus_bigtts", 2.0, -2.0, 1000),
           "B": ("zh_male_m191_uranus_bigtts", "zh_female_wenjingmaomao_uranus_bigtts", 2.5, -2.5, 900),
           "C": ("zh_male_wennuanahu_uranus_bigtts", "zh_female_cancan_uranus_bigtts", 2.0, -2.0, 800),
           "D": ("zh_male_wennuanahu_uranus_bigtts", "zh_female_cancan_uranus_bigtts", 3.4, -4.8, 1200),
           "E": ("zh_male_wennuanahu_uranus_bigtts", "zh_female_cancan_uranus_bigtts", 2.6, -5.6, 1100),
           "F": ("zh_male_wennuanahu_uranus_bigtts", None, 2.6, 0, 1200)}
X_LEVEL = TARGET - 8  # about 8 dB under the mastered lines

X_PROMPT = """你是一位严格的声音评审。下面附了一段很短的音频，请只凭你实际听到的作答。

请输出严格的 JSON（不要 Markdown，不要多余文字）：
{
 "what": "一句话描述你听到了什么",
 "is_human_voice": "yes 或 no",
 "transcript": "如果有人声，写出说的内容；听不出就写 听不清",
 "action": "说话人在做什么，例如 叫名字、说话、喊叫、唱歌、其他",
 "gender": "female 或 male 或 unclear",
 "gender_confidence": 0到10的数，0 完全没把握，10 完全确定,
 "distance": "near 或 medium 或 far",
 "muffled": "yes 或 no，是否像隔着墙或从另一个房间传来",
 "mood": "friendly 或 neutral 或 eerie 或 angry 或 other",
 "is_shout": "yes 或 no",
 "artefacts": ["奇怪的电子声、失真等；没有就给空数组"]
}
"""


def pcm(path, sr=24000):
    import numpy as np
    b = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"],
                       capture_output=True, check=True).stdout
    return np.frombuffer(b, dtype=np.float32).astype(np.float64)


def ff_af(x, af, sr=24000):
    """Run a numpy signal through an ffmpeg audio filter chain."""
    import numpy as np
    r = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-f", "f32le", "-ar", str(sr), "-ac", "1", "-i", "-",
                        "-af", af, "-ar", str(sr), "-ac", "1", "-f", "f32le", "-"], input=x.astype(np.float32).tobytes(), capture_output=True, check=True)
    return np.frombuffer(r.stdout, dtype=np.float32).astype(np.float64)


def trim(x, sr=24000, rel_db=-40):
    import numpy as np
    hop = int(0.005 * sr); n = len(x) // hop
    db = 20 * np.log10(np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-12)
    idx = np.where(db > db.max() + rel_db)[0]
    return x[max(0, idx[0] * hop - int(0.01 * sr)): min(len(x), (idx[-1] + 1) * hop + int(0.03 * sr))]


def shift(x, semis, sr=24000):
    f = 2 ** (semis / 12)
    return ff_af(x, f"asetrate={sr * f:.3f},aresample={sr},atempo={1 / f:.5f}")


def stretch_to(x, n, sr=24000):
    ratio = len(x) / n
    return ff_af(x, f"atempo={ratio:.5f}")[:n] if abs(ratio - 1) > 0.01 else x[:n]


def room_ir(sr=24000, rt60=0.7, pre=0.018, seed=7):
    import numpy as np
    rng = np.random.default_rng(seed)
    n = int((rt60 * 1.2) * sr)
    t = np.arange(n) / sr
    ir = rng.standard_normal(n) * np.exp(-6.91 * t / rt60)
    ir = ff_af(ir, "lowpass=f=3000,highpass=f=200")[:n]
    ir = np.concatenate([np.zeros(int(pre * sr)), ir])
    return ir / np.sqrt(np.sum(ir ** 2))


def write_wav(path, x, sr=24000):
    import numpy as np
    y = np.clip(x, -1, 1)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr)
        w.writeframes((y * 32767).astype(np.int16).tobytes())


def build_x(key, male_raw, female_raw, sm, sf, lp, dst, level_lufs=None):
    import numpy as np
    sr = 24000
    m = shift(trim(pcm(male_raw)), sm)
    f = shift(trim(pcm(female_raw)), sf) if female_raw else m.copy()
    n = max(len(m), len(f))
    m = stretch_to(m, n) if len(m) != n else m
    f = stretch_to(f, n) if len(f) != n else f
    n = min(len(m), len(f))
    m, f = m[:n] / (np.sqrt(np.mean(m[:n] ** 2)) + 1e-9), f[:n] / (np.sqrt(np.mean(f[:n] ** 2)) + 1e-9)
    dry = 0.5 * m + 0.5 * f
    dry = ff_af(dry, f"highpass=f=180,lowpass=f={lp},lowpass=f={lp}")
    ir = room_ir()
    wet = np.fft.irfft(np.fft.rfft(dry, len(dry) + len(ir)) * np.fft.rfft(ir, len(dry) + len(ir)))
    dry_p = np.concatenate([dry, np.zeros(len(wet) - len(dry))])
    mix = 0.55 * dry_p / (np.sqrt(np.mean(dry ** 2)) + 1e-9) + 0.85 * wet / (np.sqrt(np.mean(wet[:len(dry)] ** 2)) + 1e-9)
    end = min(len(mix), len(dry) + int(0.55 * sr))  # keep about half a second of tail
    mix = mix[:end]
    fade = int(0.25 * sr)
    mix[-fade:] *= np.linspace(1, 0, fade) ** 2
    mix[:int(0.005 * sr)] *= np.linspace(0, 1, int(0.005 * sr))
    mix = mix / (np.max(np.abs(mix)) + 1e-9) * 0.5
    with tempfile.TemporaryDirectory() as td:
        w = Path(td) / "x.wav"; write_wav(w, mix)
        mean, _ = vol(w)
        gain = (level_lufs - lufs(w)) if level_lufs is not None else (X_LEVEL - mean)
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(w), "-af",
                        f"volume={gain:.2f}dB,alimiter=limit=0.89:attack=3:release=60",
                        "-ar", "24000", "-ac", "1", "-c:a", "libmp3lame", "-b:a", "48k", str(dst)], check=True)
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(dst)],
                             capture_output=True, text=True).stdout.strip())
    mean, peak = vol(dst)
    return {"dur": round(d, 2), "mean": mean, "peak": peak, "lufs": lufs(dst), "shift_male": sm, "shift_female": sf if female_raw else None, "lowpass": lp}


def cmd_x01():
    XALT.mkdir(parents=True, exist_ok=True)
    voices = sorted({v for a, b, *_ in X_PAIRS.values() for v in (a, b) if v})

    def get(v):
        p = XALT / f"src_{v}.mp3"
        if not p.exists():
            t0 = time.time()
            info, audio = na.tts_request(v, X_TEXT, X_TONE)
            na.log_call({"kind": "tts", "id": "x01_src", "voice": v, "attempt": 1, "seconds": round(time.time() - t0, 1), **info})
            if not info["ok"]:
                return v, "FAILED " + str(info.get("message"))
            p.write_bytes(audio)
        return v, "ok"
    with ThreadPoolExecutor(4) as ex:
        for v, st in ex.map(get, voices):
            print("src", v, st, flush=True)
    res = {}
    for k, (mv, fv, sm, sf, lp) in X_PAIRS.items():
        dst = XALT / f"x01_{k}.mp3"
        res[k] = {"male": mv, "female": fv, **build_x(k, XALT / f"src_{mv}.mp3", XALT / f"src_{fv}.mp3" if fv else None, sm, sf, lp, dst)}
        print(k, res[k], flush=True)

    def jx(job):
        k, n = job
        p = QA / f"x01_{k}_p{n}.json"
        if p.exists() and "result" in json.loads(p.read_text(encoding="utf-8")):
            return k, n, json.loads(p.read_text(encoding="utf-8"))
        o = na.gem_call(XALT / f"x01_{k}.mp3", prompt=X_PROMPT)
        na.log_call({"kind": "judge", "id": f"x01_{k}", "pass": n, "ok": "result" in o, "error": o.get("error", "")[:200]})
        p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        return k, n, o
    QA.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(6) as ex:
        for k, n, o in ex.map(jx, [(k, n) for k in X_PAIRS for n in (1, 2)]):
            res[k].setdefault("judge", []).append(o.get("result") or {"error": o.get("error")})
    (QA / "x01_candidates.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
    for k, v in res.items():
        print(k, v["dur"], v["mean"], [(j.get("transcript"), j.get("action"), j.get("gender"), j.get("gender_confidence"), j.get("distance"),
                                        j.get("muffled"), j.get("mood"), j.get("is_shout"), j.get("artefacts")) for j in v["judge"]])


def cmd_x01_pick(key):
    """Re-render the chosen candidate 8 LU under the mastered lines (integrated loudness, which ignores the reverb tail),
    write assets/vo/x01.mp3 and judge that final file twice."""
    line_lufs = [lufs(OUT / (l["id"] + ".mp3")) for l in load_lines()]
    target = round(sum(line_lufs) / len(line_lufs) - 8, 1)
    mv, fv, sm, sf, lp = X_PAIRS[key]
    m = build_x(key, XALT / f"src_{mv}.mp3", XALT / f"src_{fv}.mp3" if fv else None, sm, sf, lp, OUT / "x01.mp3", level_lufs=target)
    lines_mean = sum(vol(OUT / (l["id"] + ".mp3"))[0] for l in load_lines()) / len(line_lufs)
    js = []
    for n in (1, 2):
        p = QA / f"x01_final_p{n}.json"
        o = json.loads(p.read_text(encoding="utf-8")) if p.exists() else {}
        if "result" not in o:
            o = na.gem_call(OUT / "x01.mp3", prompt=X_PROMPT)
            na.log_call({"kind": "judge", "id": "x01_final", "pass": n, "ok": "result" in o, "error": o.get("error", "")[:200]})
            p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        js.append(o.get("result") or {"error": o.get("error")})
    c = json.loads((QA / "x01_candidates.json").read_text(encoding="utf-8"))
    c["_final"] = {"picked": key, "target_lufs": target, "lines_lufs_mean": round(sum(line_lufs) / len(line_lufs), 2),
                   "lines_mean_db": round(lines_mean, 2), **m, "judge": js}
    (QA / "x01_candidates.json").write_text(json.dumps(c, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(c["_final"], ensure_ascii=False, indent=1))


# Reviewed by hand after the blind pass: flags that are judge transcription slips, not misreadings.
# v3b: lines whose text changed after the v3 recording; the old takes stay in assets_src/vo/<id>.v3a.mp3 (raw) and
# <id>.v3a.master.mp3 (mastered), the old blind listening in qa/vo_listen_v3/<id>.v3a.json
V3B_OLD = {
    "b01": ("金大牙先生您好，我是二楼廊吧的调酒师，它刚才来过我这儿，我把镜头转过去给您看。", "切给您 改成 发给您：画面是录好发过去的，不是实时"),
    "b06": ("牛排是我特意给它留的，它闻都没闻就往楼梯那边去了，这小家伙今晚不是出来找吃的。", "牛排放在地上，小狗才够得着"),
    "b09": ("我也这么想，它每到一个地方都先竖着耳朵听，像是顺着那个声音在一层一层找人。", "马尔济斯是垂耳，去掉 竖着耳朵"),
    "f01": ("金大牙先生，一楼大堂的摄像头刚刚拍到它了，我马上把画面切给您。", "切给您 改成 发给您"),
}

REVIEWED = {
    "a02": "礼宾员 写成 李冰原：bīn 和 bīng 前后鼻音，词又生僻，判为评审转写误差，没有重录",
    "a03": "黏 写成 粘：粘 是 黏 的异体，同读 nián，不是读错",
    "b08": "这儿 写成 这：儿化音，转写漏写 儿，不是读错",
}


def cmd_report():
    ls = load_lines()
    calls = [json.loads(x) for x in (QA / "calls.jsonl").read_text(encoding="utf-8").splitlines() if x.strip()]
    rows, total = [], 0.0
    for l in ls:
        out = OUT / (l["id"] + ".mp3")
        d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(out)],
                                 capture_output=True, text=True).stdout.strip())
        mean, peak = vol(out)
        ps = pauses(out)
        c = check(l)
        takes = len(list(RAW.glob(f"{l['id']}.take*.mp3"))) + 1
        rows.append({**l, "dur": round(d, 2), "units": spoken_units(l["say"]), "cps": round(spoken_units(l["say"]) / d, 2), "mean": mean,
                     "peak": peak, "lufs": lufs(out), "max_pause": round(max(ps), 2) if ps else 0, "takes": takes, **c})
        total += d
    x = json.loads((QA / "x01_candidates.json").read_text(encoding="utf-8"))
    fin = x.get("_final", {})
    n_tts = sum(1 for c in calls if c["kind"] == "tts")
    n_j = sum(1 for c in calls if c["kind"] == "judge")
    o12 = next(r for r in rows if r["id"] == "o01")["dur"] + next(r for r in rows if r["id"] == "o02")["dur"]
    md = ["# v3 配音记录", "",
          "依据：script/final_v3.md（22 句员工语音，旁白不配音）。台词表：script/vo_lines_v3.json。工具：tools/tts_v3.py。",
          "合成：火山引擎 seed-tts-2.0，读作文字送合成，语气走 context_texts；Spring 高冷御姐 rate 0（f01 用 +15），礼宾员 幽默大爷 rate +10，调酒师 反卷青年 rate 0。",
          "母带：与 tools/tts_batch.py 相同（裁首尾静音、70 Hz 高通、句中超过 0.5 秒的停顿剪到 0.5 秒、均值响度补到 -19.5 dB、限幅 0.89、24 kHz 单声道 48 kbps mp3）。",
          "盲听：gem-4-neon，每句一次，只给音频和中性问题；o02、a01 直接问房间号怎么念，a02、a07、a09 直接问时间怎么念。", "",
          "默认语气：", ""] + [f"- {R['role']}：{R['tone']}" for R in ROLES.values()] + [
          "", "## 逐句", "",
          "| id | 角色 | rate | 时长 s | 字数 | 字/s | 均值 dB | LUFS | 峰值 dB | 最长停顿 s | 转写相似度 | 评审性别 | 评审年龄 | 房号 / 时间 | 第几条 | 标记 |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        rt = "、".join(x for x in (r.get("room"), r.get("time")) if x) or ""
        fl = "；".join(r["flags"])
        if r["id"] in REVIEWED:
            fl += "（复核：" + REVIEWED[r["id"]] + "）"
        if r["id"] == "p01":
            fl = (fl + "；" if fl else "") + "前两条都把 您 听成 你，第三条加了读清 您 的提示后正常"
        md.append(f"| {r['id']} | {r['role']} | {r['rate']:+d} | {r['dur']} | {r['units']} | {r['cps']} | {r['mean']} | {r['lufs']} | {r['peak']} | "
                  f"{r['max_pause']} | {r['sim']} | {r['gender']} | {r['age'][0]:.0f} 到 {r['age'][1]:.0f} | {rt} | {r['takes']} | {fl or '无'} |")
    md += ["", f"合计 {len(rows)} 句，总时长 {total:.1f} 秒。LUFS {min(r['lufs'] for r in rows)} 到 {max(r['lufs'] for r in rows)}，"
           f"均值 {min(r['mean'] for r in rows)} 到 {max(r['mean'] for r in rows)} dB，最长句中停顿 {max(r['max_pause'] for r in rows)} 秒。",
           f"o01 加 o02 共 {o12:.2f} 秒；执行稿要求接听后 13 秒内说完 o02，两句之间和接听后的空白合计要在 {13 - o12:.2f} 秒以内。",
           "转写里 它 写成 他、廊 写成 狼 都是同音，没有标记。", "",
           "## v3b：改词重录", "",
           "四句改了词，按原来的音色、语气、语速和母带重录，各盲听一次，都没有标记（上表已是新录音）。旧录音留在 assets_src/vo/<id>.v3a.mp3（原始）和 <id>.v3a.master.mp3（成品），旧盲听在 qa/vo_listen_v3/<id>.v3a.json。", "",
           "| id | 原来 | 现在 | 为什么改 | 时长 s | 盲听转写 |", "|---|---|---|---|---|---|"]
    for i, (old_t, why) in V3B_OLD.items():
        r = next(r for r in rows if r["id"] == i)
        md.append(f"| {i} | {old_t} | {r['text']} | {why} | {r['dur']} | {r['transcript']}（相似度 {r['sim']}） |")
    md += ["",
           "## x01：远处一声 Happy", "",
           "做法：用不属于任何角色的音色合成「Happy！」（语气：在隔壁房间轻轻叫自家小狗、友好、不喊），升降调、两次低通、高通 180 Hz、合成房间混响（RT60 约 0.7 秒），"
           "末尾留约半秒混响尾巴并淡出。第一轮把一男一女各移 2 到 2.5 个半音再混合（A、B、C），评审都判成女声，还听成 Hello 或 阿姨；"
           "第二轮把两个声音挪到 215 到 225 Hz 附近（D、E）又都判成男声；单用 温暖阿虎 升 2.6 个半音、低通 1200 Hz 的 F 两次判断一男一女，选它。", "",
           "| 候选 | 男声 | 女声 | 男声移调 | 女声移调 | 低通 Hz | 时长 s | 第 1 次 | 第 2 次 |", "|---|---|---|---|---|---|---|---|---|"]
    for k, v in x.items():
        if k.startswith("_"):
            continue
        js = ["，".join(str(j.get(f)) for f in ("transcript", "action", "gender", "gender_confidence", "distance", "muffled", "mood")) for j in v["judge"]]
        md.append(f"| {k} | {v['male']} | {v.get('female') or '无'} | {v.get('shift_male', v.get('semis'))} | {v.get('shift_female', '')} | {v['lowpass']} | {v['dur']} | {js[0]} | {js[1]} |")
    md += ["", f"成品 assets/vo/x01.mp3（候选 {fin.get('picked')} 按响度重做电平）：时长 {fin.get('dur')} 秒，LUFS {fin.get('lufs')}（员工语音平均 {fin.get('lines_lufs_mean')}，"
           f"低约 {fin.get('lines_lufs_mean', 0) - fin.get('lufs', 0):.1f} LU），均值 {fin.get('mean')} dB（员工语音 {fin.get('lines_mean_db')} dB），峰值 {fin.get('peak')} dB。"
           "电平按积分响度定：均值会把混响尾巴算进去，按均值算低 8 dB 实际只低约 5.5 LU。", "",
           "成品两次盲听：" + "；".join(f"{j.get('what')}（转写 {j.get('transcript')}，{j.get('action')}，{j.get('gender')} 把握 {j.get('gender_confidence')}，"
                                     f"{j.get('distance')}，闷 {j.get('muffled')}，{j.get('mood')}，喊叫 {j.get('is_shout')}）" for j in fin.get("judge", [])), "",
           "备选都在 assets_src/vo/x01_alt/（x01_A 到 x01_F，以及四个原始合成 src_*.mp3）。", "",
           "## 文件", "",
           "- 旧文件已移到 assets_src/vo_backup_v2/：assets_vo/（原 assets/vo 的 42 个 mp3）和 assets_src_vo/（原 assets_src/vo 的 85 个文件，含 report.json）。现在 assets/vo 只有 v3 的 22 句加 x01。",
           "- 注意 o03、p02 这类旧编号在 v3 里换了新台词和新角色（以前是旁白），旧的旁白编号（p03 到 p05、a04 到 a06、a10、b02 到 b05、b07、b10、f02 到 f04、f06、f10 到 f12）在 assets/vo 里已不存在。",
           "- assets_src/vo/<id>.mp3 是原始合成，p01.take1.mp3、p01.take2.mp3 是被替换的两条，b01、b06、b09、f01 的 .v3a 是改词前的录音。逐句盲听记录在 qa/vo_listen_v3/。",
           "", "## 没解决或需要人耳确认的", "",
           "- Spring 这轮被判为 20 到 35 岁（中值 24 到 30），比试音时的 30 到 42 岁年轻；没有低于 20 岁的，所以按规则没重录。f09（高兴）和 o01 最年轻（20 到 28、22 到 28）。",
           "- x01 是单个男声升调，不是一男一女混合：混合的五个候选评审都判成同一个性别。成品的语气两次都被评为 neutral，不是 friendly；不阴森、不是喊叫。评审没有听成 Happy（听成 哈利、海弟），游戏里屏幕会同时打出「回放里有人喊了一声：Happy」。",
           "- a02 的 礼宾员 被转写成 李冰原，判为评审误差没重录，最好人耳听一下。",
           f"- o01 加 o02 共 {o12:.2f} 秒，离 13 秒的要求只剩约 1 秒，引擎里接听后的停顿和两句之间的间隔要很短。",
           "- 引擎和 story.json 里如果还引用旧编号的 mp3（见上面的清单），现在会找不到文件。", "",
           "## 调用次数", "",
           f"- TTS {n_tts} 次（22 句一次全部成功，p01 重录 2 次，x01 原始合成 4 次，v3b 改词重录 4 次），无失败无重试。",
           f"- 模型广场评审 {n_j} 次（逐句 22 次，p01 重录后 2 次，x01 候选 6 个各 2 次 12 次，x01 成品 2 次，v3b 改词重录 4 次）。", ""]
    REPORT.write_text("\n".join(md), encoding="utf-8")
    print("wrote", REPORT, "total", round(total, 1), "s", "o01+o02", round(o12, 2), "tts", n_tts, "judge", n_j)
    for r in rows:
        print(r["id"], r["role"], r["rate"], r["dur"], r["cps"], r["lufs"], r["mean"], r["max_pause"], r["sim"], r["gender"], r["age"], r["takes"], r["flags"])


if __name__ == "__main__":
    a = sys.argv[1:]
    only = set(a[a.index("--only") + 1].split(",")) if "--only" in a else None
    force = "--force" in a
    if not a:
        raise SystemExit(__doc__)
    if a[0] == "backup":
        cmd_backup()
    elif a[0] == "lines":
        cmd_lines()
    elif a[0] == "synth":
        cmd_synth(only, force)
    elif a[0] == "judge":
        cmd_judge(only, force)
    elif a[0] == "retake":
        cmd_retake(a[1].split(","))
    elif a[0] == "x01":
        cmd_x01()
    elif a[0] == "x01pick":
        cmd_x01_pick(a[1])
    elif a[0] == "report":
        cmd_report()
    else:
        raise SystemExit(__doc__)
