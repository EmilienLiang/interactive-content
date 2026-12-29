#!/usr/bin/env python3
"""Narrator (旁白) casting round plus the all-voices listening page. Never prints or stores credentials.

  .venv/bin/python tools/narr_audition.py synth              # 13 candidates + R1/R2 -> qa/voice_samples/narr_*.mp3
  .venv/bin/python tools/narr_audition.py acoustics          # duration, chars/s, median F0 -> qa/voice_samples/narr_acoustics.json
  .venv/bin/python tools/narr_audition.py judge [--passes 2] # blind listening judge -> qa/voice_samples/judge/narr_NN_*_pK.json
  .venv/bin/python tools/narr_audition.py compare [--runs 3] # blind side by side pass, all clips per request, shuffled
  .venv/bin/python tools/narr_audition.py report             # -> script/voice_audition_narr.md + qa/voice_samples/narr_summary.json
  .venv/bin/python tools/narr_audition.py page               # -> qa/voice_audition.html (self contained, base64 audio)
  .venv/bin/python tools/narr_audition.py verify             # checks the page without a browser

Optional: PYTHONPATH with pypinyin (homophone check of transcript diffs) and html5lib (strict HTML parse).
Self contained on purpose: helpers are copied from voice_audition.py (which another process may be running)
rather than imported. Every TTS request and judge request is appended to qa/voice_samples/narr_calls.jsonl.
"""
import base64, difflib, html, json, re, subprocess, sys, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa/voice_samples"
RAW, JDIR = OUT / "raw", OUT / "judge"
CALLS = OUT / "narr_calls.jsonl"
ENV_FILE = str(Path.home() / "Desktop/多模态硬件/云绮传互动短剧/.env")
MODEL = "gem-4-neon"
PAGE = ROOT / "qa/voice_audition.html"
REPORT = ROOT / "script/voice_audition_narr.md"
SCRATCH = Path("/private/tmp/claude-501/s/852092048814/scratchpad/narr")
ACORN = "/opt/homebrew/lib/node_modules/vercel/node_modules/acorn"

TEXT = "贪吃鬼没碰香肠？你觉得不对劲。你递出饼干。它抬起右前爪，乖乖跟你握手。剩下的谜底，得你亲自走进去，叫它一声名字。"
TONE_NEW = ("像坐在对方身边低声说话，把他正在经历的事讲给他听。自然、平实、口语化，带一点悬念和笑意。"
            "不要播音腔，不要说书和讲故事的腔调，不要夸张的抑扬顿挫，句尾不拖长，语速中等。")
TONE_OLD = "悬疑解说，对着屏幕前的人讲他正在经历的事，像桌面推理游戏的主持人，克制、低沉、带一点冷幽默，语速稍慢。"
CUR = "zh_male_xuanyijieshuo_uranus_bigtts"

CANDS = [
    ("01", "深夜播客", "zh_male_shenyeboke_uranus_bigtts"),
    ("02", "云舟", "zh_male_m191_uranus_bigtts"),
    ("03", "儒雅逸辰", "zh_male_ruyayichen_uranus_bigtts"),
    ("04", "磁性解说男声", "zh_male_cixingjieshuonan_uranus_bigtts"),
    ("05", "高冷沉稳", "zh_male_gaolengchenwen_uranus_bigtts"),
    ("06", "温暖阿虎", "zh_male_wennuanahu_uranus_bigtts"),
    ("07", "儒雅青年", "zh_male_ruyaqingnian_uranus_bigtts"),
    ("08", "刘飞", "zh_male_liufei_uranus_bigtts"),
    ("09", "大壹", "zh_male_dayi_uranus_bigtts"),
    ("10", "悠悠君子", "zh_male_youyoujunzi_uranus_bigtts"),
    ("11", "醇厚低音", "ICL_uranus_zh_male_chunhoudiyin_tob"),
    ("12", "知性灿灿", "zh_female_cancan_uranus_bigtts"),
    ("13", "文静毛毛", "zh_female_wenjingmaomao_uranus_bigtts"),
]


def clips():
    for nn, name, vid in CANDS:
        yield {"id": nn, "code": "旁白 " + str(int(nn)), "name": name, "voice": vid, "tone": TONE_NEW,
               "tone_label": "新语气", "stem": f"narr_{nn}_{name}", "ref": False}
    yield {"id": "R1", "code": "旁白 R1", "name": "悬疑解说", "voice": CUR, "tone": TONE_OLD, "tone_label": "旧语气",
           "stem": "narr_R1_悬疑解说_旧语气", "ref": True}
    yield {"id": "R2", "code": "旁白 R2", "name": "悬疑解说", "voice": CUR, "tone": TONE_NEW, "tone_label": "新语气",
           "stem": "narr_R2_悬疑解说_新语气", "ref": True}


# ---------- helpers copied from voice_audition.py ----------
def hanzi(s):
    return re.sub(r"[^\u4e00-\u9fff0-9A-Za-z]", "", s)


def load_env(p):
    env = {}
    for line in Path(p).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


_ENV = None


def env():
    global _ENV
    _ENV = _ENV or load_env(ENV_FILE)
    return _ENV


def scrub(s):
    s = str(s)
    for k, v in env().items():
        if v and len(v) >= 8 and ("KEY" in k or "TOKEN" in k or "SECRET" in k or "APPID" in k):
            s = s.replace(v, "***")
    return s


def log_call(rec):
    rec = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), **rec}
    with open(CALLS, "a", encoding="utf-8") as f:
        f.write(scrub(json.dumps(rec, ensure_ascii=False)) + "\n")


def master(src, dst, target=-19.5):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(src), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
    mean_db = float(re.search(r"mean_volume: (-?[\d.]+) dB", r.stderr).group(1))
    af = ("silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04,areverse,"
          "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,"
          f"highpass=f=70,volume={target - mean_db:.2f}dB,alimiter=limit=0.89:attack=3:release=60")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", af, "-ar", "24000", "-ac", "1",
                    "-c:a", "libmp3lame", "-b:a", "48k", str(dst)], check=True)


def mean_volume(path):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(path), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
    m = re.search(r"mean_volume: (-?[\d.]+) dB", r.stderr)
    return float(m.group(1)) if m else None


def median_f0(path):
    import numpy as np
    sr = 16000
    pcm = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, dtype=np.int16).astype(np.float64) / 32768.0
    dur = len(x) / sr
    win, hop = int(0.04 * sr), int(0.01 * sr)
    lo, hi = int(sr / 400), int(sr / 60)
    rms_all = np.sqrt(np.mean(x ** 2)) + 1e-9
    f0s = []
    for i in range(0, len(x) - win, hop):
        f = x[i:i + win]
        if np.sqrt(np.mean(f ** 2)) < 0.3 * rms_all:
            continue
        f = (f - f.mean()) * np.hanning(win)
        ac = np.correlate(f, f, "full")[win - 1:]
        if ac[0] <= 0:
            continue
        ac = ac / ac[0]
        seg = ac[lo:hi]
        k = int(np.argmax(seg))
        if seg[k] < 0.5:
            continue
        lag = k + lo
        if 0 < lag < len(ac) - 1:
            a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
            d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
            lag = lag + d
        f0s.append(sr / lag)
    f0s = np.array(f0s)
    if len(f0s) == 0:
        return dur, None, None, 0.0
    return dur, float(np.median(f0s)), [float(np.percentile(f0s, 10)), float(np.percentile(f0s, 90))], len(f0s) * hop / sr / dur


# ---------- synthesis (same request shape as tools/volc_tts.py, generic uid) ----------
def tts_request(speaker, text, context, rate=None):
    e = env()
    ap = {"format": "mp3", "sample_rate": 24000, "bit_rate": 128000}
    if rate:
        ap["speech_rate"] = int(rate)  # volc scale: 0 = 1.0x, 100 = 2.0x, -50 = 0.5x
    add = {"context_texts": [context], "disable_default_bit_rate": True}
    req = {"user": {"uid": "audition"}, "req_params": {"text": text, "speaker": speaker, "audio_params": ap,
                                                       "additions": json.dumps(add, ensure_ascii=False)}}
    headers = {"X-Api-App-Id": e["VOLC_TTS_APPID"], "X-Api-Access-Key": e["VOLC_TTS_ACCESS_TOKEN"],
               "X-Api-Resource-Id": "seed-tts-2.0", "X-Api-Request-Id": str(uuid.uuid4()), "Content-Type": "application/json",
               "X-Control-Require-Usage-Tokens-Return": "text_words"}
    r = urllib.request.Request(e["VOLC_TTS_ENDPOINT"], data=json.dumps(req, ensure_ascii=False).encode(), headers=headers, method="POST")
    for attempt in range(1, 9):
        try:
            with urllib.request.urlopen(r, timeout=90) as resp:
                http, logid, raw = resp.status, resp.headers.get("X-Tt-Logid"), resp.read()
            break
        except urllib.error.HTTPError as ex:
            http, logid, raw = ex.code, (ex.headers.get("X-Tt-Logid") if ex.headers else None), ex.read()
            break
        except urllib.error.URLError as ex:
            reason = str(getattr(ex, "reason", ex))
            # connection phase only: nothing was written, so nothing billable happened
            if "SSL" not in reason and "EOF" not in reason and "reset" not in reason.lower() and "refused" not in reason.lower():
                return {"ok": False, "http": None, "code": None, "message": scrub(reason[:200])}, b""
            if attempt == 8:
                return {"ok": False, "http": None, "code": None, "message": "connect failed 8 times"}, b""
            time.sleep(3)
    chunks, last = [], None
    for line in raw.decode("utf-8", "replace").splitlines():
        line = line.strip()
        if line.startswith("data:"):
            line = line[5:].strip()
        if not line:
            continue
        try:
            o = json.loads(line)
        except json.JSONDecodeError:
            continue
        last = o
        if o.get("code") == 0 and o.get("data"):
            chunks.append(base64.b64decode(o["data"]))
    audio = b"".join(chunks)
    code = (last or {}).get("code")
    info = {"ok": code == 20000000 and len(audio) > 1000, "http": http, "logid": logid, "code": code,
            "message": scrub(((last or {}).get("message") or "")[:300]) or (None if last else scrub(raw[:300].decode("utf-8", "replace"))),
            "text_words": (last or {}).get("usage", {}).get("text_words"), "bytes": len(audio)}
    return info, audio


def synth_one(c):
    raw, out = RAW / (c["stem"] + ".mp3"), OUT / (c["stem"] + ".mp3")
    err = OUT / (c["stem"] + ".error.txt")
    if out.exists():
        return c["stem"], "ok (cached)"
    info = {}
    for attempt in range(2):
        t0 = time.time()
        info, audio = tts_request(c["voice"], TEXT, c["tone"])
        log_call({"kind": "tts", "stem": c["stem"], "voice": c["voice"], "attempt": attempt + 1,
                  "seconds": round(time.time() - t0, 1), **info})
        if info["ok"]:
            raw.write_bytes(audio)
            master(raw, out)
            if err.exists():
                err.unlink()
            return c["stem"], "ok"
        time.sleep(2)
    msg = f"http {info.get('http')} code {info.get('code')} {info.get('message')}"
    err.write_text(msg, encoding="utf-8")
    return c["stem"], "ERROR " + msg


def cmd_synth():
    RAW.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        for stem, st in ex.map(synth_one, list(clips())):
            print(stem, st[:300], flush=True)


# ---------- acoustics ----------
REFS = {"mo_3_反卷青年": "调酒师 反卷青年", "zhou_5_幽默大爷_rate+10": "酒店厨师 幽默大爷 rate+10",
        "spring_5_高冷御姐": "Spring 高冷御姐", "narr_ref_悬疑解说": "旁白旧参照（读调酒师句）"}


def measure(path, text):
    dur, f0, p1090, voiced = median_f0(path)
    n = len(hanzi(text))
    return {"ok": True, "dur": round(dur, 2), "chars": n, "cps": round(n / dur, 2),
            "f0_median": round(f0, 1) if f0 else None, "f0_p10_p90": [round(v, 1) for v in p1090] if p1090 else None,
            "voiced_frac": round(voiced, 2), "mean_db": mean_volume(path)}


def cmd_acoustics():
    res = {}
    for c in clips():
        p = OUT / (c["stem"] + ".mp3")
        res[c["stem"]] = measure(p, TEXT) if p.exists() else {"ok": False}
        print(c["stem"], json.dumps(res[c["stem"]], ensure_ascii=False), flush=True)
    texts = {"mo": "廊吧切好了。天窗下，它留了点东西。香肠不碰，牛排不吃。小馋狗今晚到底图什么？",
             "zhou": "屋里是黑，可我看得真真的，它就缩在椅子上睡觉。嗐，是条毛巾！怪不得出门时脚边钻过一阵风，还蹭掉了我一点果酱。",
             "spring": "屋里切了夜灯。巡检手电给您，您最懂它。电子锁我刚复核过，没坏。所以我才头大呢。"}
    for stem in REFS:
        key = "mo" if stem.startswith(("mo", "narr")) else stem.split("_")[0]
        res["ref:" + stem] = measure(OUT / (stem + ".mp3"), texts[key])
        print("ref", stem, json.dumps(res["ref:" + stem], ensure_ascii=False), flush=True)
    (OUT / "narr_acoustics.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------- judge ----------
BRIEF = "轻松悬疑互动游戏里的第二人称旁白，像坐在玩家身边一样，低声把玩家正在经历的事说给他听；平静、自然，带一点悬念，也带一点温度。"

PROMPT = """你是一位严格的配音选角评审。下面附了一段中文语音样本，请只凭你实际听到的声音作答，不要让台词内容影响你对音色、年龄、性别的判断。

请输出严格的 JSON（不要 Markdown，不要多余文字），字段如下：
{
 "transcript": "你听到的完整原话（逐字转写）",
 "gender": "female 或 male 或 unclear",
 "age_low": 整数, "age_high": 整数,
 "timbre": ["三个中文音色形容词"],
 "pace": "slow 或 medium 或 fast",
 "storyteller": {"score": 0到10的数, "reason": "一句话"},
 "naturalness": {"score": 0到10的数, "reason": "一句话"},
 "fit": {"score": 0到10的数, "reason": "一句话"},
 "clarity": 0到10的数,
 "artefacts": ["听到的电子杂音、断裂、怪异停顿、机械感等；没有就给空数组"],
 "misread": ["读错、吞字、多音字读错、漏读的词；没有就给空数组"]
}

评分口径（每项彼此独立打分）：
storyteller：说书、评书、讲故事、有声书、播音或主持腔的程度。0 = 听起来就像一个人坐在你旁边自然地说话；10 = 舞台上的说书人或播音员。
naturalness：自然度。10 = 与真人随口说话无法区分；0 = 一听就是机器合成。
fit：这个声音和这段演绎与下面这段用途描述的匹配度，0 完全不合适，10 完美：
""" + BRIEF + "\n"


def gem_call(audio_path, level="low", mime="audio/mp3", prompt=None):
    e = env()
    key = e["LK_API_KEY"]
    b64 = base64.b64encode(Path(audio_path).read_bytes()).decode()
    body = {"contents": [{"role": "user", "parts": [{"inlineData": {"mimeType": mime, "data": b64}}, {"text": prompt or PROMPT}]}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False},
                                 "responseMimeType": "application/json", "temperature": 1.0}}
    url = e["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{MODEL}:streamGenerateContent?alt=sse"
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + key, "Content-Type": "application/json",
                                          "Accept": "text/event-stream", "User-Agent": "Mozilla/5.0"})
    text, usage, finish = [], {}, None
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            for raw in r:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    continue
                try:
                    o = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if o.get("error"):
                    return {"error": scrub(json.dumps(o["error"], ensure_ascii=False)[:600])}
                usage = o.get("usageMetadata") or usage
                for c in o.get("candidates") or []:
                    finish = c.get("finishReason") or finish
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            text.append(part["text"])
    except urllib.error.HTTPError as ex:
        return {"error": scrub(f"HTTP {ex.code} " + ex.read().decode("utf-8", "replace")[:800])}
    except Exception as ex:
        return {"error": scrub(f"{type(ex).__name__}: {str(ex)[:300]}")}
    s = "".join(text).strip()
    meta = {"usage": usage, "finish": finish, "seconds": round(time.time() - t0, 1)}
    m = re.search(r"\{.*\}", s, re.S)
    try:
        return {"result": json.loads(m.group(0) if m else s), "meta": meta}
    except Exception:
        return {"error": "unparseable: " + s[:500], "meta": meta}


def judge_one(job):
    c, k = job
    p = JDIR / f"{c['stem']}_p{k}.json"
    if p.exists():
        o = json.loads(p.read_text(encoding="utf-8"))
        if "result" in o:
            return c["stem"], k, "cached"
    o = None
    for attempt in range(2):
        o = gem_call(OUT / (c["stem"] + ".mp3"))
        log_call({"kind": "judge", "stem": c["stem"], "pass": k, "attempt": attempt + 1, "ok": "result" in o,
                  "error": o.get("error", "")[:200], "seconds": (o.get("meta") or {}).get("seconds")})
        if "result" in o:
            break
        time.sleep(3)
    p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    return c["stem"], k, ("ok" if "result" in o else o["error"][:200])


CMP_PROMPT = """你是一位严格的配音选角评审。上面依次附了 {n} 段中文语音样本，每段前面有编号。它们读的是同一段台词，请只比较声音本身和演绎方式，不要让台词内容影响判断。

请输出严格的 JSON（不要 Markdown，不要多余文字）：
{{
 "samples": [{{"label": "样本编号，例如 样本3", "gender": "female 或 male", "timbre": ["两个中文音色词"], "storyteller": 0到10的数, "naturalness": 0到10的数, "fit": 0到10的数, "note": "一句话"}}],
 "least_storyteller_order": ["全部样本编号，按 storyteller 从最低到最高排列"],
 "best_fit_order": ["全部样本编号，按 fit 从最高到最低排列"]
}}
samples 要按编号顺序列出全部 {n} 个样本。请在样本之间拉开差距，充分使用 0 到 10 的范围；确实听不出差别的可以同分。

评分口径（每项彼此独立）：
storyteller：说书、评书、讲故事、有声书、播音或主持腔的程度。0 = 听起来就像一个人坐在你旁边自然地说话；10 = 舞台上的说书人或播音员。
naturalness：自然度。10 = 与真人随口说话无法区分；0 = 一听就是机器合成。
fit：这个声音和这段演绎与下面这段用途描述的匹配度，0 完全不合适，10 完美：
""" + BRIEF + "\n"


def gem_compare(paths, level="high"):
    """One request carrying several labelled clips; returns parsed JSON or an error."""
    e = env()
    key = e["LK_API_KEY"]
    parts = []
    for i, p in enumerate(paths, 1):
        parts.append({"text": f"样本{i}："})
        parts.append({"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(Path(p).read_bytes()).decode()}})
    parts.append({"text": CMP_PROMPT.format(n=len(paths))})
    body = {"contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False},
                                 "responseMimeType": "application/json", "temperature": 1.0}}
    url = e["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{MODEL}:streamGenerateContent?alt=sse"
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + key, "Content-Type": "application/json",
                                          "Accept": "text/event-stream", "User-Agent": "Mozilla/5.0"})
    text, usage, finish, t0 = [], {}, None, time.time()
    try:
        with urllib.request.urlopen(req, timeout=600) as r:
            for raw in r:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    continue
                try:
                    o = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if o.get("error"):
                    return {"error": scrub(json.dumps(o["error"], ensure_ascii=False)[:600])}
                usage = o.get("usageMetadata") or usage
                for c in o.get("candidates") or []:
                    finish = c.get("finishReason") or finish
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            text.append(part["text"])
    except urllib.error.HTTPError as ex:
        return {"error": scrub(f"HTTP {ex.code} " + ex.read().decode("utf-8", "replace")[:800])}
    except Exception as ex:
        return {"error": scrub(f"{type(ex).__name__}: {str(ex)[:300]}")}
    s = "".join(text).strip()
    meta = {"usage": usage, "finish": finish, "seconds": round(time.time() - t0, 1)}
    m = re.search(r"\{.*\}", s, re.S)
    try:
        return {"result": json.loads(m.group(0) if m else s), "meta": meta}
    except Exception:
        return {"error": "unparseable: " + s[:500], "meta": meta}


def cmd_compare(runs=3):
    """Blind side by side pass: all clips in one request, order shuffled per run (fixed seeds)."""
    import random
    cs = [c for c in clips() if (OUT / (c["stem"] + ".mp3")).exists()]
    for k in range(1, runs + 1):
        p = JDIR / f"narr_compare_r{k}.json"
        if p.exists() and "result" in json.loads(p.read_text(encoding="utf-8")):
            print("run", k, "cached"); continue
        order = cs[:]
        random.Random(1000 + k).shuffle(order)
        o = None
        for attempt in range(2):
            o = gem_compare([OUT / (c["stem"] + ".mp3") for c in order])
            log_call({"kind": "judge_compare", "run": k, "attempt": attempt + 1, "ok": "result" in o,
                      "error": o.get("error", "")[:200], "seconds": (o.get("meta") or {}).get("seconds")})
            if "result" in o:
                break
            time.sleep(3)
        o["order"] = [c["stem"] for c in order]
        p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        print("run", k, "ok" if "result" in o else o["error"][:200], flush=True)


def load_compare():
    """Per stem: list of (storyteller, naturalness, fit, gender, timbre, rank_storyteller, rank_fit) over runs."""
    res = {}
    for p in sorted(JDIR.glob("narr_compare_r*.json")):
        o = json.loads(p.read_text(encoding="utf-8"))
        if "result" not in o:
            continue
        order, r = o["order"], o["result"]
        lab = {f"样本{i}": stem for i, stem in enumerate(order, 1)}
        norm = lambda s: "样本" + re.sub(r"\D", "", str(s))
        ls = [norm(x) for x in r.get("least_storyteller_order") or []]
        bf = [norm(x) for x in r.get("best_fit_order") or []]
        for s in r.get("samples") or []:
            L = norm(s.get("label"))
            if L not in lab:
                continue
            res.setdefault(lab[L], []).append({
                "run": p.stem[-2:], "storyteller": num(s.get("storyteller")), "naturalness": num(s.get("naturalness")),
                "fit": num(s.get("fit")), "gender": s.get("gender"), "timbre": s.get("timbre"), "note": s.get("note"),
                "rank_story": (ls.index(L) + 1) if L in ls else None, "rank_fit": (bf.index(L) + 1) if L in bf else None,
                "position": int(L[2:])})
    return res


def cmd_judge(passes=2):
    JDIR.mkdir(parents=True, exist_ok=True)
    jobs = [(c, k) for c in clips() if (OUT / (c["stem"] + ".mp3")).exists() for k in range(1, passes + 1)]
    with ThreadPoolExecutor(4) as ex:
        for stem, k, st in ex.map(judge_one, jobs):
            print(stem, k, st, flush=True)


# ---------- summary ----------
def num(v):
    if isinstance(v, dict):
        v = v.get("score")
    try:
        return float(v)
    except Exception:
        return None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def pinyin_of(s):
    try:
        from pypinyin import lazy_pinyin
    except ImportError:
        return None
    return lazy_pinyin(s)


def transcript_diffs(ref, hyp):
    """Non equal spans between the script and a transcript, each tagged homophone / not / omission / insertion."""
    a, b = hanzi(ref), hanzi(hyp)
    out = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        if op == "equal":
            continue
        x, y = a[i1:i2], b[j1:j2]
        if op == "replace":
            px, py = pinyin_of(x), pinyin_of(y)
            kind = "unknown" if px is None else ("homophone" if px == py else "not homophone")
        else:
            kind = "missing" if op == "delete" else "extra"
        out.append({"script": x, "heard": y, "kind": kind})
    return out


def load_passes(stem):
    passes = []
    for k in (1, 2, 3):
        p = JDIR / f"{stem}_p{k}.json"
        if p.exists():
            o = json.loads(p.read_text(encoding="utf-8"))
            if "result" in o:
                passes.append(o["result"])
    return passes


def summarise(c, ac):
    row = {**c, **ac.get(c["stem"], {"ok": False})}
    err = OUT / (c["stem"] + ".error.txt")
    if err.exists() and not (OUT / (c["stem"] + ".mp3")).exists():
        row["error"] = err.read_text(encoding="utf-8")
    passes = load_passes(c["stem"])
    row["passes"] = passes
    row["n_passes"] = len(passes)
    if not passes:
        return row
    row["genders"] = [str(r.get("gender", "?")).lower() for r in passes]
    row["ages"] = [(num(r.get("age_low")), num(r.get("age_high"))) for r in passes]
    row["timbre"] = [list(r.get("timbre") or []) for r in passes]
    row["pace"] = [r.get("pace") for r in passes]
    for key in ("storyteller", "naturalness", "fit"):
        row[key + "_each"] = [num(r.get(key)) for r in passes]
        row[key] = mean(row[key + "_each"])
        row[key + "_why"] = [(r.get(key) or {}).get("reason", "") if isinstance(r.get(key), dict) else "" for r in passes]
    row["clarity"] = mean([num(r.get("clarity")) for r in passes])
    row["artefacts"] = [list(r.get("artefacts") or []) for r in passes]
    row["misread"] = [list(r.get("misread") or []) for r in passes]
    row["sim"] = [round(difflib.SequenceMatcher(None, hanzi(TEXT), hanzi(str(r.get("transcript", ""))), autojunk=False).ratio(), 2)
                  for r in passes]
    row["diffs"] = [transcript_diffs(TEXT, str(r.get("transcript", ""))) for r in passes]
    nh = [[d for d in ds if d["kind"] != "homophone"] for ds in row["diffs"]]
    row["non_homophone"] = nh
    return row


def old_note(stem):
    """Listening note for a sample from the previous round, from its judge files (age range and timbre only)."""
    passes = load_passes(stem)
    if not passes:
        return ""
    lo = min(num(p.get("age_low")) for p in passes)
    hi = max(num(p.get("age_high")) for p in passes)
    words = []
    for p in passes:
        for w in p.get("timbre") or []:
            if w not in words:
                words.append(w)
    note = f"听感 {int(lo)} 到 {int(hi)} 岁，" + "、".join(words[:4])
    mids = [(num(p.get("age_low")) + num(p.get("age_high"))) / 2 for p in passes]
    if max(mids) - min(mids) >= 10:
        note += "；评审两次年龄判断差别大"
    return note


def age_span(row):
    ages = [a for a in row.get("ages", []) if a[0] is not None and a[1] is not None]
    if not ages:
        return None
    return int(min(a for a, _ in ages)), int(max(b for _, b in ages))


def uniq_words(row, cap=4):
    words = []
    for ws in row.get("timbre", []):
        for w in ws:
            if w not in words:
                words.append(w)
    return words[:cap]


def load_summary():
    ac = json.loads((OUT / "narr_acoustics.json").read_text(encoding="utf-8"))
    rows = [summarise(c, ac) for c in clips()]
    return rows, ac


def rank_key(r):
    return (r["storyteller"] if r.get("storyteller") is not None else 99,
            -(r.get("naturalness") or 0), -(r.get("fit") or 0))


# ---------- R2 speed takes (user picked R2, wants to hear it faster) ----------
# Page rows. 加速 0.1 is the median of three +5 takes (R2_rate5_c from the sweep), because +10 measured about 1.17x, not 1.1x.
SPEED = [("orig", "narr_R2_悬疑解说_新语气", 0, "旁白 R2 原速", "原速"),
         ("r05", "narr_R2_悬疑解说_新语气_rate+5", 5, "旁白 R2 加速 0.1", "约 1.1 倍"),
         ("r20", "narr_R2_悬疑解说_新语气_rate+20", 20, "旁白 R2 加速 0.2", "约 1.2 倍")]
SPEED_OFF = [("r10", "narr_R2_悬疑解说_新语气_rate+10", 10, "旁白 R2 rate +10（已移出页面）", "")]

SPEED_PROMPT = """你是一位严格的配音质检员。下面附了一段中文语音样本，请只凭你实际听到的声音作答。

请输出严格的 JSON（不要 Markdown，不要多余文字）：
{
 "transcript": "你听到的完整原话（逐字转写）",
 "pace": "slow 或 medium 或 fast",
 "rushed": "是否快到吞字、含糊或喘不过气：yes 或 no",
 "artefacts": ["电子杂音、断裂、怪异停顿、机械感、变调等；没有就给空数组"],
 "misread": ["读错、吞字、多音字读错、漏读的词；没有就给空数组"],
 "de_reading": "「得你亲自走进去」这一句里「得」的实际读音，只能填 děi、dé、de、听不清 之一",
 "de_evidence": "一句话说明你听到的是什么音",
 "zhua_reading": "「右前爪」里「爪」的实际读音，只能填 zhuǎ、zhǎo、听不清 之一"
}
"""


def speech_stats(path, rel_db=-35.0, min_pause=0.15):
    """Speech span (first to last frame within rel_db of the loudest 10 ms frame) and internal pauses >= min_pause."""
    import numpy as np
    sr = 16000
    pcm = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(path), "-ac", "1", "-ar", str(sr), "-f", "s16le", "-"],
                         capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, dtype=np.int16).astype(np.float64) / 32768.0
    hop = int(0.01 * sr)
    n = len(x) // hop
    db = 20 * np.log10(np.sqrt(np.mean(x[:n * hop].reshape(n, hop) ** 2, axis=1)) + 1e-12)
    on = db > db.max() + rel_db
    idx = np.where(on)[0]
    first, last = int(idx[0]), int(idx[-1])
    span = (last - first + 1) * hop / sr
    pauses, run = 0.0, 0
    for v in on[first:last + 1]:
        if not v:
            run += 1
        else:
            if run * hop / sr >= min_pause:
                pauses += run * hop / sr
            run = 0
    return {"file_dur": round(len(x) / sr, 2), "speech": round(span, 2), "pauses": round(pauses, 2), "artic": round(span - pauses, 2)}


def probe_dur(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return round(float(r.stdout.strip()), 2)


def cmd_speed():
    RAW.mkdir(parents=True, exist_ok=True)
    for key, stem, rate, code, label in SPEED[1:] + SPEED_OFF:
        raw, out = RAW / (stem + ".mp3"), OUT / (stem + ".mp3")
        if out.exists():
            print(stem, "cached"); continue
        info = {}
        for attempt in range(2):
            t0 = time.time()
            info, audio = tts_request(CUR, TEXT, TONE_NEW, rate=rate)
            log_call({"kind": "tts", "stem": stem, "voice": CUR, "rate": rate, "attempt": attempt + 1,
                      "seconds": round(time.time() - t0, 1), **info})
            if info["ok"]:
                raw.write_bytes(audio)
                master(raw, out)
                break
            time.sleep(2)
        print(stem, "ok" if out.exists() else f"ERROR http {info.get('http')} code {info.get('code')} {info.get('message')}", flush=True)
    n = len(hanzi(TEXT))
    takes = {}
    for key, stem, rate, code, label in SPEED + SPEED_OFF:
        p = OUT / (stem + ".mp3")
        dur, f0, p1090, _ = median_f0(p)
        st = speech_stats(p)
        takes[key] = {"stem": stem, "rate": rate, "code": code, "raw_dur": probe_dur(RAW / (stem + ".mp3")), "mastered_dur": round(dur, 2),
                      **st, "cps": round(n / st["speech"], 2), "cps_artic": round(n / st["artic"], 2),
                      "f0_median": round(f0, 1) if f0 else None, "mean_db": mean_volume(p)}
    b = takes["orig"]
    for t in takes.values():
        t["ratio_speech"] = round(b["speech"] / t["speech"], 4)
        t["ratio_artic"] = round(b["artic"] / t["artic"], 4)
        t["ratio_raw"] = round(b["raw_dur"] / t["raw_dur"], 4)
        t["on_page"] = t["stem"] in [x[1] for x in SPEED]
    for key, stem, rate, code, label in SPEED + SPEED_OFF:
        jp = JDIR / f"{stem}_speed.json"
        o = json.loads(jp.read_text(encoding="utf-8")) if jp.exists() else {}
        if "result" not in o:
            for attempt in range(2):
                o = gem_call(OUT / (stem + ".mp3"), prompt=SPEED_PROMPT)
                log_call({"kind": "judge_speed", "stem": stem, "attempt": attempt + 1, "ok": "result" in o,
                          "error": o.get("error", "")[:200], "seconds": (o.get("meta") or {}).get("seconds")})
                if "result" in o:
                    break
                time.sleep(3)
            jp.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        r = o.get("result") or {}
        takes[key]["judge"] = {k: r.get(k) for k in ("transcript", "pace", "rushed", "artefacts", "misread", "de_reading", "de_evidence", "zhua_reading")}
        takes[key]["judge"]["sim"] = round(difflib.SequenceMatcher(None, hanzi(TEXT), hanzi(str(r.get("transcript", ""))), autojunk=False).ratio(), 2)
        takes[key]["judge"]["diffs"] = transcript_diffs(TEXT, str(r.get("transcript", "")))
        takes[key]["judge"]["error"] = o.get("error")
    sp = OUT / "narr_R2_speed.json"
    old = json.loads(sp.read_text(encoding="utf-8")) if sp.exists() else {}
    sp.write_text(json.dumps({"method": "speech = first to last 10 ms frame within 35 dB of the loudest frame; "
                                        "artic = speech minus internal pauses of 150 ms or more; ratios are original R2 / take",
                              "takes": takes, "sweep": old.get("sweep")}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(takes, ensure_ascii=False, indent=1))


SWEEP_DIR = SCRATCH / "variance"
SWEEP_EXTRA = [("R2_rate0_b", 0), ("R2_rate0_c", 0), ("R2_rate5_a", 5), ("R2_rate5_b", 5),
               ("R2_rate10_b", 10), ("R2_rate10_c", 10), ("R2_rate20_b", 20), ("R2_rate20_c", 20)]
# R2_rate5_c was copied into qa/voice_samples as the page's 加速 0.1 take; the sweep reads that copy.


def cmd_sweep():
    """Measurement only: extra R2 takes per speech_rate (kept in the scratchpad, not judged) to see take to take spread."""
    import statistics as S
    SWEEP_DIR.mkdir(parents=True, exist_ok=True)
    data = {0: [("页面 " + SPEED[0][3], OUT / (SPEED[0][1] + ".mp3"))], 5: [],
            10: [("已移出页面 rate +10", OUT / (SPEED_OFF[0][1] + ".mp3"))], 20: [("页面 " + SPEED[2][3], OUT / (SPEED[2][1] + ".mp3"))]}
    for stem, rate in SWEEP_EXTRA:
        raw, out = SWEEP_DIR / (stem + ".raw.mp3"), SWEEP_DIR / (stem + ".mp3")
        if not out.exists():
            t0 = time.time()
            info, audio = tts_request(CUR, TEXT, TONE_NEW, rate=rate)
            log_call({"kind": "tts", "stem": "scratch:" + stem, "voice": CUR, "rate": rate, "attempt": 1,
                      "seconds": round(time.time() - t0, 1), **info})
            if not info["ok"]:
                print("FAIL", stem); continue
            raw.write_bytes(audio)
            master(raw, out)
        data[rate].append((stem, out))
    data[5].append(("页面 " + SPEED[1][3] + "（R2_rate5_c）", OUT / (SPEED[1][1] + ".mp3")))
    n = len(hanzi(TEXT))
    meas = {r: [(s, speech_stats(p)) for s, p in v] for r, v in data.items()}
    base_sp = S.mean(st["speech"] for _, st in meas[0])
    base_ar = S.mean(st["artic"] for _, st in meas[0])
    page0 = meas[0][0][1]["speech"]
    sweep = {}
    for r, v in meas.items():
        sp = [st["speech"] for _, st in v]
        ar = [st["artic"] for _, st in v]
        sweep[str(r)] = {"takes": [{"take": s, **st, "cps": round(n / st["speech"], 2)} for s, st in v],
                         "speech_mean": round(S.mean(sp), 2), "pauses_mean": round(S.mean(st["pauses"] for _, st in v), 2),
                         "ratio_vs_rate0_mean": round(base_sp / S.mean(sp), 3), "ratio_artic_vs_rate0_mean": round(base_ar / S.mean(ar), 3),
                         "ratio_each_vs_rate0_mean": [round(base_sp / x, 3) for x in sp], "ratio_each_vs_page_R2": [round(page0 / x, 3) for x in sp],
                         "artic_mean": round(S.mean(ar), 2)}
    spf = OUT / "narr_R2_speed.json"
    o = json.loads(spf.read_text(encoding="utf-8"))
    o["sweep"] = sweep
    spf.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    for r, v in sweep.items():
        print(r, {k: x for k, x in v.items() if k != "takes"})


# ---------- ranking ----------
BARTENDER_F0_STEM, CHEF_F0_STEM, SPRING_F0_STEM = "mo_3_反卷青年", "zhou_5_幽默大爷_rate+10", "spring_5_高冷御姐"
# Near synonym groups for "similar timbre words" (bright / light and lively / relaxed).
SIMILAR = [{"清亮", "明亮", "清朗", "清脆", "清爽", "干净", "脆爽", "干爽"},
           {"轻快", "活泼", "明快", "爽利", "干脆", "灵动", "爽朗"},
           {"松弛"}]

# Chosen after reading the data (see report). Keys are clip ids.
RECOMMEND = {
    "01": "三轮并排盲听说书感都最低（3/10）、匹配度都第一；音高约 103 Hz，比调酒师低约 39 Hz，音色词（低沉、轻柔、磁性）与调酒师不重叠。",
    "02": "并排盲听说书感第二低（3.7），匹配度第二，三轮名次稳定在 2 到 3；音色温润柔和，音高约 105 Hz，和调酒师、酒店厨师都拉得开。",
    "06": "并排盲听说书感 3.8、匹配度 6.7，三轮名次稳定在 2 到 4；音色词里的清亮、松弛和调酒师有些重叠，但音高低约 28 Hz，建议和调酒师 3 连着听一下。",
}


def fmtn(v, nd=1):
    if v is None:
        return "无"
    if isinstance(v, float) and abs(v - round(v)) < 1e-9:
        return str(int(round(v)))
    return f"{v:.{nd}f}"


def build_rows():
    rows, ac = load_summary()
    cmp = load_compare()
    bart = ac["ref:" + BARTENDER_F0_STEM]["f0_median"]
    chef = ac["ref:" + CHEF_F0_STEM]["f0_median"]
    spring = ac["ref:" + SPRING_F0_STEM]["f0_median"]
    bart_words = []
    for p in load_passes(BARTENDER_F0_STEM):
        bart_words += [w for w in p.get("timbre") or [] if w not in bart_words]
    for r in rows:
        v = cmp.get(r["stem"], [])
        r["cmp"] = v
        for key in ("storyteller", "naturalness", "fit"):
            r["c_" + key + "_each"] = [x[key] for x in v]
            r["c_" + key] = mean(r["c_" + key + "_each"])
        r["c_rank_story"] = [x["rank_story"] for x in v]
        r["c_rank_fit"] = [x["rank_fit"] for x in v]
        r["c_timbre"] = [x["timbre"] for x in v]
        r["c_gender"] = [x["gender"] for x in v]
        f0 = r.get("f0_median")
        r["d_bart"] = round(f0 - bart, 1) if f0 else None
        r["d_chef"] = round(f0 - chef, 1) if f0 else None
        r["d_spring"] = round(f0 - spring, 1) if f0 else None
        words = set(w for ws in r.get("timbre", []) + r["c_timbre"] for w in (ws or []))
        bart_groups = {i for i, g in enumerate(SIMILAR) for w in bart_words if w in g}
        r["shared_bart_words"] = sorted(w for w in words if w in bart_words or any(w in SIMILAR[i] for i in bart_groups))
        r["flag_bart"] = bool(f0 and abs(f0 - bart) <= 15 and r["shared_bart_words"])
        r["near_bart"] = bool(f0 and abs(f0 - bart) <= 15)
    new = [r for r in rows if not r["ref"]]
    new.sort(key=lambda r: (r["c_storyteller"] if r["c_storyteller"] is not None else 99,
                            -(r["c_naturalness"] or 0), -(r["c_fit"] or 0), r["id"]))
    for i, r in enumerate(new, 1):
        r["rank"] = i
    lit = sorted(new, key=lambda r: (*rank_key(r), r["id"]))
    for i, r in enumerate(lit, 1):
        r["rank_abs"] = i
    refs = [r for r in rows if r["ref"]]
    for r in refs:
        r["rank"] = None
        r["rank_abs"] = None
    return new + refs, {"bart": bart, "chef": chef, "spring": spring, "bart_words": bart_words}


# ---------- report ----------
def cmd_report():
    rows, ref = build_rows()
    calls = [json.loads(l) for l in CALLS.read_text(encoding="utf-8").splitlines() if l.strip()]
    n_tts = sum(1 for c in calls if c["kind"] == "tts")
    n_j = sum(1 for c in calls if c["kind"] == "judge")
    n_c = sum(1 for c in calls if c["kind"] == "judge_compare")
    n_js = sum(1 for c in calls if c["kind"] == "judge_speed")
    n_tts_round = sum(1 for c in calls if c["kind"] == "tts" and "rate" not in c)
    n_tts_speed = sum(1 for c in calls if c["kind"] == "tts" and "rate" in c and not str(c["stem"]).startswith("scratch:"))
    n_tts_sweep = sum(1 for c in calls if c["kind"] == "tts" and str(c["stem"]).startswith("scratch:"))
    fails = [r for r in rows if not r.get("ok")]
    md = ["# 旁白试音记录", "",
          "生成：tools/narr_audition.py。样本：qa/voice_samples/narr_*.mp3。听音页面：qa/voice_audition.html。", "",
          "## 方法", "",
          f"台词（三句游戏里的旁白，合成为一段）：{TEXT}", "",
          f"新语气（13 个候选和 R2）：{TONE_NEW}", "",
          f"旧语气（R1）：{TONE_OLD}", "",
          "合成：火山引擎 seed-tts-2.0，语气通过 additions.context_texts 传入（与 voice_audition.py 相同），24 kHz，128 kbps，语速 0。"
          "母带处理与上一轮相同：裁首尾静音、70 Hz 高通、均值响度统一到 约 -19.5 dB、限幅、24 kHz 单声道 48 kbps。", "",
          "字速 = 汉字数 48 / 裁掉首尾静音后的时长。F0 = 16 kHz 单声道自相关基频中位数（40 ms 窗，60 到 400 Hz），与上一轮同一算法。", "",
          "评审 A（单段，按任务要求）：gem-4-neon 盲听，每段独立调用两次，thinkingLevel low。只收到音频和中性问题，不知道音色名，也不知道哪段是现用音色。"
          "要求输出逐字转写、性别、年龄范围、三个音色词、说书感、自然度、匹配度（各 0 到 10）、瑕疵和读错。", "",
          f"匹配度所用的用途描述：{BRIEF}", "",
          "评审 B（并排，额外加做）：评审 A 的分数挤在一起（说书感 5 到 6.5，自然度几乎全是 7，清晰度全是 7），区分不开。"
          "于是把 15 段放进同一个请求并排比较，只用 样本1 到 样本15 的编号，每轮用不同的固定随机种子打乱顺序，共 3 轮，thinkingLevel high，"
          "要求拉开分差并给出说书感从低到高的完整排序。对齐自检：两个女声候选三轮都被判为女声，其余都判为男声，音色词与评审 A 一致，说明编号没有错位。", "",
          "排序：任务给的规则是说书感从低到高，再看自然度，再看匹配度。正式排序用评审 B 的三轮均值（区分度高且三轮稳定），评审 A 的结果并列给出；"
          "只按评审 A 排出的名次放在第二张表的最后一列。", ""]

    md += ["## 总表（声学与排序）", "",
           "| 排名 | 编号 | 音色 | voice id | 合成 | 时长 s | 字/s | F0 Hz | 相对调酒师 Hz | 相对酒店厨师 Hz | 并排说书感（三轮） | 并排自然度 | 并排匹配度 | 并排说书感名次 | 推荐 |",
           "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        if not r.get("ok"):
            md.append(f"| | {r['code']} | {r['name']} | `{r['voice']}` | 失败：{r.get('error', '?')} |" + " |" * 10)
            continue
        md.append(f"| {r['rank'] or '参照'} | {r['code']} | {r['name']}（{r['tone_label']}） | `{r['voice']}` | ok | {r['dur']} | {r['cps']} | {r['f0_median']} | "
                  f"{r['d_bart']:+.1f} | {r['d_chef']:+.1f} | {' / '.join(fmtn(x) for x in r['c_storyteller_each'])}（{fmtn(r['c_storyteller'])}） | "
                  f"{' / '.join(fmtn(x) for x in r['c_naturalness_each'])}（{fmtn(r['c_naturalness'])}） | "
                  f"{' / '.join(fmtn(x) for x in r['c_fit_each'])}（{fmtn(r['c_fit'])}） | {' / '.join(str(x) for x in r['c_rank_story'])} | "
                  f"{'推荐' if r['id'] in RECOMMEND else ''} |")
    md += ["", f"参照音高：调酒师 反卷青年 {ref['bart']} Hz，酒店厨师 幽默大爷 rate+10 {ref['chef']} Hz，Spring 高冷御姐 {ref['spring']} Hz（同一算法，本轮重测）。"
           "并排名次是 15 段一起排（含 R1、R2），所以最大是 15。", ""]

    md += ["## 评审 A：单段盲听（每段两次）", "",
           "| 编号 | 音色 | 性别 | 年龄（两次） | 音色词（两次） | 语速 | 说书感 | 自然度 | 匹配度 | 清晰度 | 转写相似度 | 转写差异 | 瑕疵 / 读错 | 只按评审 A 的名次 |",
           "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        if not r.get("n_passes"):
            md.append(f"| {r['code']} | {r['name']} | 未评审 |" + " |" * 11)
            continue
        ages = " / ".join(f"{fmtn(a, 0)} 到 {fmtn(b, 0)}" for a, b in r["ages"])
        tim = " / ".join("、".join(t) for t in r["timbre"])
        diffs = []
        for k, ds in enumerate(r["diffs"], 1):
            if ds:
                diffs.append(f"第{k}次：" + "，".join(f"{d['script'] or '∅'}→{d['heard'] or '∅'}（{ {'homophone': '同音', 'not homophone': '非同音', 'missing': '漏', 'extra': '多', 'unknown': '未判'}[d['kind']]}）" for d in ds))
        iss = "；".join("、".join(a + m) if (a + m) else "无" for a, m in zip(r["artefacts"], r["misread"]))
        md.append(f"| {r['code']} | {r['name']}（{r['tone_label']}） | {'/'.join(r['genders'])} | {ages} | {tim} | {'/'.join(r['pace'])} | "
                  f"{' / '.join(fmtn(x) for x in r['storyteller_each'])}（{fmtn(r['storyteller'])}） | "
                  f"{' / '.join(fmtn(x) for x in r['naturalness_each'])}（{fmtn(r['naturalness'])}） | "
                  f"{' / '.join(fmtn(x) for x in r['fit_each'])}（{fmtn(r['fit'])}） | {fmtn(r['clarity'])} | {r['sim']} | "
                  f"{'；'.join(diffs) or '无'} | {iss} | {r['rank_abs'] or '参照'} |")
    md += ["", "评审 A 的理由（逐次）：", ""]
    for r in rows:
        for k in range(r.get("n_passes", 0)):
            md.append(f"- {r['code']} {r['name']} 第{k + 1}次：说书感 {fmtn(r['storyteller_each'][k])}，{r['storyteller_why'][k]} "
                      f"自然度 {fmtn(r['naturalness_each'][k])}，{r['naturalness_why'][k]} 匹配度 {fmtn(r['fit_each'][k])}，{r['fit_why'][k]}")
    md += ["", "## 评审 B：并排盲听（三轮）", "", "| 编号 | 音色 | 位置（三轮） | 性别 | 音色词 | 说书感 | 自然度 | 匹配度 | 说书感名次 | 匹配度名次 | 评语 |",
           "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        v = r["cmp"]
        md.append(f"| {r['code']} | {r['name']}（{r['tone_label']}） | {' / '.join(str(x['position']) for x in v)} | {'/'.join(str(x['gender']) for x in v)} | "
                  f"{' / '.join('、'.join(x['timbre'] or []) for x in v)} | {' / '.join(fmtn(x['storyteller']) for x in v)} | "
                  f"{' / '.join(fmtn(x['naturalness']) for x in v)} | {' / '.join(fmtn(x['fit']) for x in v)} | "
                  f"{' / '.join(str(x['rank_story']) for x in v)} | {' / '.join(str(x['rank_fit']) for x in v)} | {'；'.join(x['note'] or '' for x in v)} |")

    new = [r for r in rows if not r["ref"]]
    md += ["", "## 推荐", ""]
    for r in new:
        if r["id"] in RECOMMEND:
            md.append(f"- {r['code']} {r['name']}（`{r['voice']}`）：{RECOMMEND[r['id']]}")
    md += ["", "## 与其他角色的区分度", "",
           f"调酒师 反卷青年 F0 {ref['bart']} Hz，评审音色词：{'、'.join(ref['bart_words'])}。酒店厨师 幽默大爷 rate+10 F0 {ref['chef']} Hz。"
           "规则：F0 与调酒师相差 15 Hz 以内，并且评审音色词相近的，才标记；不因为音高单独排除。"
           "相近指同一个词或同一组近义词（" + "；".join("、".join(sorted(g)) for g in SIMILAR) + "），下面列出的重叠词按这个口径算。", ""]
    for r in new:
        if r["near_bart"]:
            md.append(f"- {r['code']} {r['name']}：F0 {r['f0_median']} Hz，相对调酒师 {r['d_bart']:+.1f} Hz；与调酒师重叠的音色词："
                      f"{'、'.join(r['shared_bart_words']) or '无'}；{'标记' if r['flag_bart'] else '不标记'}。")
    others = [r for r in new if not r["near_bart"] and r["shared_bart_words"]]
    if others:
        md.append("- 音高差超过 15 Hz、但音色词和调酒师有重叠的（只提示）：" + "；".join(
            f"{r['code']} {r['name']}（{r['d_bart']:+.1f} Hz，{'、'.join(r['shared_bart_words'])}）" for r in others) + "。")
    md.append(f"- 没有候选的 F0 落在酒店厨师 {ref['chef']} Hz 的 15 Hz 以内（男声候选最高 "
              f"{max(r['f0_median'] for r in new if r['genders'][0] == 'male')} Hz）。")
    fem = [r for r in new if r["genders"] and r["genders"][0] == "female"]
    if fem:
        md.append("- 两个女声候选和 Spring（高冷御姐 " + f"{ref['spring']} Hz）在同一音区：" + "；".join(
            f"{r['code']} {r['name']} {r['f0_median']} Hz（{r['d_spring']:+.1f} Hz），评审年龄 {r['ages'][0][0]:.0f} 到 {r['ages'][0][1]:.0f} 岁" for r in fem)
                  + "。Spring 被判为 30 到 42 岁、沉稳干练，女声旁白听感更年轻柔和，但同场时区分度不如男声旁白。")
    r1 = next(r for r in rows if r["id"] == "R1")
    r2 = next(r for r in rows if r["id"] == "R2")
    md += ["", "## R1 和 R2：说书感来自音色还是语气", "",
           f"- R1（现用音色，旧语气）：评审 A 说书感 {fmtn(r1['storyteller'])}，评审 B {fmtn(r1['c_storyteller'])}，并排名次 {' / '.join(map(str, r1['c_rank_story']))}，字速 {r1['cps']}。",
           f"- R2（现用音色，新语气）：评审 A 说书感 {fmtn(r2['storyteller'])}，评审 B {fmtn(r2['c_storyteller'])}，并排名次 {' / '.join(map(str, r2['c_rank_story']))}，字速 {r2['cps']}。",
           "- 换成新语气后，评审 A 只降了 0.5，评审 B 反而高了一点，三轮并排里 R1 和 R2 都排在 15 段的最后三名。"
           "新语气要求语速中等，R2 反而比 R1 更慢。同一新语气下，13 个候选的并排说书感从 3 到 6.8 分布开。结论：说书感主要来自这个音色本身，换语气救不回来。",
           ""] + speed_md() + ["## 失败与限制", ""]
    md.append("- 合成失败：" + ("无，15 段全部一次成功。" if not fails else "；".join(f"{r['code']} {r['name']}：{r.get('error')}" for r in fails)))
    md += ["- 转写：所有差异都是「它」被写成「他」（同音），没有非同音的读错；评审 A 的读错和瑕疵字段 30 次全部为空。",
           "- 多音字没法从转写里查：「得你亲自走进去」的得应读 děi，「右前爪」的爪口语读 zhuǎ。评审没有报告读错，但需要人耳确认，尤其是最后选中的那一个。",
           "- 醇厚低音是 ICL 音色，可能不听语气指令；本轮没有做同音色不同语气的对照，所以没法确认它有没有照新语气读。",
           "- 评审是模型，不是人。评审 A 的分数区分度很低；评审 B 区分度高、三轮稳定，但仍是同一个模型的判断。最终以人耳为准。",
           f"- 调用次数：TTS 共 {n_tts} 次，无重试（选角 {n_tts_round}，R2 加速两条 {n_tts_speed}，语速抽样 {n_tts_sweep}）；"
           f"模型广场共 {n_j + n_c + n_js} 次（评审 A {n_j}，评审 B {n_c}，语速复核 {n_js}）。", ""]
    REPORT.write_text("\n".join(md), encoding="utf-8")
    summ = [{k: r.get(k) for k in ("id", "code", "name", "voice", "tone_label", "stem", "rank", "rank_abs", "dur", "cps", "f0_median",
                                   "d_bart", "d_chef", "d_spring", "genders", "ages", "timbre", "storyteller", "naturalness", "fit",
                                   "c_storyteller", "c_naturalness", "c_fit", "c_rank_story", "c_rank_fit", "flag_bart", "shared_bart_words")}
            for r in rows]
    (OUT / "narr_summary.json").write_text(json.dumps({"rows": summ, "ref": ref, "recommend": RECOMMEND}, ensure_ascii=False, indent=1), encoding="utf-8")
    print("wrote", REPORT)
    for r in rows:
        print(r["rank"], r["code"], r["name"], r["f0_median"], r["d_bart"], "A", r["storyteller"], r["naturalness"], r["fit"],
              "B", r["c_storyteller"], r["c_naturalness"], r["c_fit"], r["c_rank_story"], "absrank", r["rank_abs"], "flag", r["flag_bart"], r["shared_bart_words"])
    print("calls tts", n_tts, "judge", n_j, "compare", n_c)


# ---------- page ----------
GROUPS = {
    "mo": {"title": "调酒师", "text": "廊吧切好了。天窗下，它留了点东西。香肠不碰，牛排不吃。小馋狗今晚到底图什么？",
           "want": "二十五岁左右的年轻男声，松弛、机灵，带一点冷幽默；要和旁白、酒店厨师明显区分开。",
           "items": [("1", "清爽男大", "zh_male_qingshuangnanda_uranus_bigtts"), ("2", "阳光青年", "zh_male_yangguangqingnian_uranus_bigtts"),
                     ("3", "反卷青年", "zh_male_fanjuanqingnian_uranus_bigtts"), ("4", "温柔小哥", "zh_male_wenrouxiaoge_uranus_bigtts"),
                     ("5", "机灵小伙", "ICL_uranus_zh_male_jilingxiaohuo_tob"), ("6", "洒脱青年", "ICL_uranus_zh_male_satuoqingnian_tob")],
           "tags": {"3": ["已改用"], "2": ["之前使用"]}},
    "zhou": {"title": "酒店厨师", "text": "屋里是黑，可我看得真真的，它就缩在椅子上睡觉。嗐，是条毛巾！怪不得出门时脚边钻过一阵风，还蹭掉了我一点果酱。",
             "want": "五十多岁的酒店厨师，偏老的成熟男声，中气足、说话干脆、略带喜感；要明显比调酒师年长。",
             "items": [("1", "胡子叔叔", "ICL_uranus_zh_male_huzishushu_tob"), ("2", "幽默叔叔", "ICL_uranus_zh_male_youmoshushu_tob"),
                       ("3", "渊博小叔", "zh_male_yuanboxiaoshu_uranus_bigtts"), ("4", "霸气青叔", "zh_male_baqiqingshu_uranus_bigtts"),
                       ("5", "幽默大爷", "ICL_uranus_zh_male_youmodaye_tob"), ("6", "憨厚敦实", "ICL_uranus_zh_male_hanhoudunshi_tob")],
             "tags": {"5 快": ["当前使用"]}},
    "spring": {"title": "Spring", "text": "屋里切了夜灯。巡检手电给您，您最懂它。电子锁我刚复核过，没坏。所以我才头大呢。",
               "want": "酒店大堂经理，成熟女声，沉稳、温暖、专业、清晰，有分寸；不要少女感，不要客服腔。",
               "items": [("1", "知性女声", "zh_female_zhixingnv_uranus_bigtts"), ("2", "成熟姐姐", "ICL_uranus_zh_female_chengshujiejie_tob"),
                         ("3", "知性温婉", "ICL_uranus_zh_female_zhixingwenwan_tob"), ("4", "成熟温柔", "ICL_uranus_zh_female_chengshuwenrou_tob"),
                         ("5", "高冷御姐", "zh_female_gaolengyujie_uranus_bigtts"), ("6", "开朗姐姐", "zh_female_kailangjiejie_uranus_bigtts")],
               "tags": {"5": ["当前使用"]}},
}
TAG_CLASS = {"推荐": "t-rec", "当前使用": "t-cur", "已改用": "t-cur", "之前使用": "t-old", "同一音色换新语气": "t-alt", "对照": "t-old",
             "已选定音色": "t-cur", "之前的语气": "t-old"}

CSS = """
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:#f4f2ee;color:#22201c;font:16px/1.65 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC","Source Han Sans SC",sans-serif}
.wrap{max-width:760px;margin:0 auto;padding:28px 16px 72px}
h1{font-size:28px;line-height:1.3;margin:0 0 8px;letter-spacing:.5px}
.lead{margin:0;font-size:18px}
.sub{margin:8px 0 0;color:#6d675e;font-size:15px}
nav{position:-webkit-sticky;position:sticky;top:0;z-index:5;display:flex;gap:8px;overflow-x:auto;padding:12px 0;margin:16px 0 0;background:#f4f2ee;-webkit-overflow-scrolling:touch}
nav a{flex:0 0 auto;display:block;min-height:44px;padding:10px 18px;border:1px solid #dcd7ce;border-radius:22px;background:#fff;color:#22201c;text-decoration:none;font-size:16px;line-height:22px}
nav a:active{background:#ebe7df}
section{margin-top:28px;scroll-margin-top:72px}
.pick{background:#eef5f1;border:1px solid #c9ddd3;border-radius:14px;padding:16px 14px 6px;margin:0 0 20px;scroll-margin-top:72px}
.pick h3{font-size:19px;margin:0 0 4px}
.pick .guide{margin:0;color:#3b5a4f;font-size:15px}
.lead a{color:#2f6b5b}
h2{font-size:22px;margin:0 0 12px}
.brief{background:#fbfaf7;border:1px solid #e3ded5;border-left:4px solid #2f6b5b;border-radius:12px;padding:14px 16px}
.brief .text{font-size:17px;margin:0}
.brief p{margin:8px 0 0;color:#5f594f;font-size:15px}
.item{background:#fff;border:1px solid #e3ded5;border-radius:14px;padding:14px 16px 12px;margin-top:12px;transition:border-color .2s,box-shadow .2s}
.item.on{border-color:#2f6b5b;box-shadow:0 0 0 3px rgba(47,107,91,.14)}
.head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px}
.code{font-weight:700;font-size:19px;white-space:nowrap}
.name{font-size:16px;color:#3b3732}
.tag{display:inline-block;font-size:13px;line-height:20px;padding:2px 10px;border-radius:11px;white-space:nowrap}
.t-rec{background:#2f6b5b;color:#fff}
.t-cur{background:#dce8f3;color:#1f4f78}
.t-old{background:#ece9e3;color:#6d675e}
.t-alt{background:#f6ead2;color:#7a5414}
audio{display:block;width:100%;margin:12px 0 8px}
.note{margin:0;color:#6d675e;font-size:14px}
footer{margin-top:36px;color:#8a8379;font-size:13px}
@media (min-width:600px){.wrap{padding-top:40px}h1{font-size:32px}}
"""

JS = """
(function () {
  var list = document.getElementsByTagName('audio');
  function card(node) {
    while (node && node !== document.body) {
      if (node.className && (' ' + node.className + ' ').indexOf(' item ') > -1) { return node; }
      node = node.parentNode;
    }
    return null;
  }
  function mark(a, on) {
    var c = card(a);
    if (!c) { return; }
    var base = (' ' + c.className + ' ').replace(' on ', ' ').replace(/^\\s+|\\s+$/g, '');
    c.className = on ? base + ' on' : base;
  }
  document.addEventListener('play', function (e) {
    var t = e.target, i;
    if (!t || t.tagName !== 'AUDIO') { return; }
    for (i = 0; i < list.length; i++) {
      if (list[i] !== t) {
        if (!list[i].paused) { list[i].pause(); }
        mark(list[i], false);
      }
    }
    mark(t, true);
  }, true);
  function off(e) {
    if (e.target && e.target.tagName === 'AUDIO') { mark(e.target, false); }
  }
  document.addEventListener('pause', off, true);
  document.addEventListener('ended', off, true);
})();
"""


def data_uri(path):
    return "data:audio/mpeg;base64," + base64.b64encode(Path(path).read_bytes()).decode()


def item_html(code, name, tags, path, note, voice):
    e = html.escape
    t = "".join(f'<span class="tag {TAG_CLASS[x]}">{e(x)}</span>' for x in tags)
    return (f'<div class="item" data-voice="{e(voice)}">\n<div class="head"><span class="code">{e(code)}</span>'
            f'<span class="name">{e(name)}</span>{t}</div>\n'
            f'<audio controls preload="metadata" aria-label="{e(code + " " + name)}" src="{data_uri(path)}"></audio>\n'
            f'<p class="note">{e(note)}</p>\n</div>')


def narr_note(r):
    lo, hi = age_span(r)
    g = "女声，" if r["genders"] and r["genders"][0] == "female" else ""
    s = f"{g}听感 {lo} 到 {hi} 岁，{'、'.join(uniq_words(r))}；说书感 {fmtn(r['c_storyteller'])}/10"
    if r.get("flag_bart"):
        s += "；音高和音色都接近调酒师"
    return s


def speed_block():
    sp = json.loads((OUT / "narr_R2_speed.json").read_text(encoding="utf-8"))
    out = ['<div class="pick" id="speed">', '<h3>已选定：旁白 R2，请选语速</h3>',
           '<p class="guide">三条是同一个音色和语气，只是语速不同，听完告诉我用哪一条。</p>']
    for key, stem, rate, code, label in SPEED:
        m = sp["takes"][key]
        cps = f"每秒 {m['cps']:.1f} 字"
        if key == "orig":
            note, tags = f"原速，{cps}", ["已选定音色"]
        else:
            note, tags = f"实测约为原速的 {m['ratio_speech']:.2f} 倍，{cps}", []
        out.append(item_html(code, "悬疑解说（新语气）", tags, OUT / (stem + ".mp3"), note, CUR))
    out.append('</div>')
    return out


def speed_md():
    f = OUT / "narr_R2_speed.json"
    if not f.exists():
        return []
    sp = json.loads(f.read_text(encoding="utf-8"))
    rows = SPEED + SPEED_OFF
    md = ["## R2 语速（用户已选定 R2，觉得略慢）", "",
          "用 TTS 自带的 speech_rate 重合成（不是对原音频做变速）。同一音色、同一段台词、同一新语气，母带处理同上。"
          "先按 +10 和 +20 各合成一条；+10 实测约 1.17 倍，和 +20 太接近，于是页面上的加速 0.1 换成 +5（三条 +5 里居中的那条，抽样里叫 R2_rate5_c），+10 那条移出页面但文件保留。",
          "语音段 = 从第一个到最后一个比最响的 10 ms 帧低不超过 35 dB 的帧；内部停顿 = 语音段内连续 150 ms 以上的静音；发音时长 = 语音段减内部停顿。倍速 = 页面上的原速 R2 / 该条。", "",
          "| 编号 | speech_rate | 合成原始时长 s | 母带后时长 s | 语音段 s | 内部停顿 s | 发音时长 s | 字/s（语音段） | 实测倍速（语音段） | 实测倍速（只算发音） | F0 Hz | 评审：得 | 评审：爪 | 赶不赶 | 瑕疵 / 读错 | 转写相似度 |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
    for key, stem, rate, code, label in rows:
        t = sp["takes"][key]
        j = t["judge"]
        iss = "、".join((j.get("artefacts") or []) + (j.get("misread") or [])) or "无"
        md.append(f"| {code} | {rate:+d} | {t['raw_dur']} | {t['mastered_dur']} | {t['speech']} | {t['pauses']} | {t['artic']} | {t['cps']} | "
                  f"{t['ratio_speech']:.3f} | {t['ratio_artic']:.3f} | {t['f0_median']} | {j.get('de_reading')} | {j.get('zhua_reading')} | "
                  f"{j.get('rushed')} | {iss} | {j.get('sim')} |")
    md += ["", "评审（每条一次盲听，直接问「得你亲自走进去」的得读什么音）：" + "；".join(
        f"{sp['takes'][k]['code']}：{str(sp['takes'][k]['judge'].get('de_evidence') or '').rstrip('。')}" for k, *_ in rows)
        + "。四条都没有瑕疵和读错，转写差异只有「它」写成「他」（同音）。", ""]
    sw = sp.get("sweep")
    if sw:
        md += ["### 同一设置多合成几次（只测量，没有逐条评审；页面外的几条音频放在临时目录）", "",
               "每次合成都是一次新的演绎，停顿长短会变，所以单独一条的倍速不可靠。每个设置合成 3 条，以 3 条原速的平均为基准：", "",
               "| speech_rate | 三条分别是 | 每条语音段 s | 平均语音段 s | 平均内部停顿 s | 平均发音时长 s | 平均倍速 | 只算发音的平均倍速 | 每条倍速（相对原速平均） | 每条倍速（相对页面上的原速 R2） |",
               "|---|---|---|---|---|---|---|---|---|---|"]
        for r in sorted(sw, key=int):
            v = sw[r]
            md.append(f"| {int(r):+d} | {' / '.join(t['take'] for t in v['takes'])} | {' / '.join(str(t['speech']) for t in v['takes'])} | "
                      f"{v['speech_mean']} | {v['pauses_mean']} | {v.get('artic_mean', '')} | {v['ratio_vs_rate0_mean']} | {v['ratio_artic_vs_rate0_mean']} | "
                      f"{' / '.join(map(str, v['ratio_each_vs_rate0_mean']))} | {' / '.join(map(str, v['ratio_each_vs_page_R2']))} |")
        g = lambda r, k: sw[str(r)][k]
        md += ["", "### 给录游戏台词的人", "",
               f"- speech_rate 和实测整体速度（每档 3 条的平均，相对原速平均）：0 是 1.00 倍，+5 是 {g(5, 'ratio_vs_rate0_mean'):.2f} 倍，"
               f"+10 是 {g(10, 'ratio_vs_rate0_mean'):.2f} 倍，+20 是 {g(20, 'ratio_vs_rate0_mean'):.2f} 倍。",
               f"- 停顿比说话缩得快：只算发音，+5 是 {g(5, 'ratio_artic_vs_rate0_mean'):.2f} 倍，+10 是 {g(10, 'ratio_artic_vs_rate0_mean'):.2f} 倍，"
               f"+20 是 {g(20, 'ratio_artic_vs_rate0_mean'):.2f} 倍；平均内部停顿从原速的 {g(0, 'pauses_mean')} 秒降到 +5 的 {g(5, 'pauses_mean')} 秒、"
               f"+10 的 {g(10, 'pauses_mean')} 秒、+20 的 {g(20, 'pauses_mean')} 秒。所以整体加速比参数名义上的多，+10 最明显。",
               "- 同一设置下每条之间相差约正负 5%（例如 +10 的三条分别是 "
               + "、".join(f"{x:.2f}" for x in g(10, 'ratio_each_vs_rate0_mean')) + " 倍）。录很多条台词时，单条快慢会有起伏，平均值才是上面的数。",
               "- 推荐：要约 1.1 倍用 +5，要约 1.2 倍用 +20。不要把 +10 当 1.1 倍用。",
               f"- 页面上的三条：原速 R2 是三条原速里最慢的一条（语音段 {sp['takes']['orig']['speech']} 秒，平均 {g(0, 'speech_mean')} 秒），"
               f"所以页面上标的倍速（相对它）比相对平均的略大。加速 0.1（+5）这条正好是 +5 的典型值（{sp['takes']['r05']['speech']} 秒，平均 {g(5, 'speech_mean')} 秒）；"
               f"加速 0.2（+20）这条是 +20 三条里最慢的（{sp['takes']['r20']['speech']} 秒，平均 {g(20, 'speech_mean')} 秒），实际按 +20 录出来平均会比它再快一点。", ""]
    return md


def cmd_page():
    rows, ref = build_rows()
    e = html.escape
    out = ['<!DOCTYPE html>', '<html lang="zh-CN">', '<head>', '<meta charset="utf-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">', '<title>《寻找 Happy》试音</title>',
           '<style>' + CSS + '</style>', '</head>', '<body>', '<div class="wrap">', '<header>',
           '<h1>《寻找 Happy》试音</h1>', '<p class="lead">旁白已选定 R2，先听<a href="#speed">旁白最上面三条</a>，告诉我用哪个语速，比如「旁白 R2 加速 0.1」。其他组听完也告诉我编号就行。</p>',
           '<p class="sub">每组读同一段台词，音量已统一。点开一段，正在播放的另一段会自动停下。</p>', '</header>',
           '<nav aria-label="分组"><a href="#narr">旁白</a><a href="#mo">调酒师</a><a href="#zhou">酒店厨师</a><a href="#spring">Spring</a></nav>']
    # narrator
    out += ['<section id="narr">', '<h2>旁白</h2>'] + speed_block() + ['<div class="brief">', f'<p class="text">{e(TEXT)}</p>',
            '<p>想要的感觉：像坐在你身边低声说话，自然平实，带一点悬念和笑意；不要说书腔，不要播音腔。</p>',
            '<p>前 13 个按说书感从低到高排列，编号是原始编号；最后一个是同一音色的旧语气。说书感是模型盲听打的分，0 像坐在身边说话，10 像说书或播音，只作参考。</p>',
            '<p>顺便留意一个多音字：「得你亲自走进去」的得，应该读 děi。</p>', '</div>']
    for r in rows:
        if not r.get("ok"):
            continue
        tags = []
        if r["id"] in RECOMMEND:
            tags.append("推荐")
        if r["id"] == "R2":
            continue  # now lives in the speed block at the top
        if r["id"] == "R1":
            tags.append("之前的语气")
        name = r["name"] + ("（旧语气）" if r["id"] == "R1" else "（新语气）" if r["id"] == "R2" else "")
        out.append(item_html(r["code"], name, tags, OUT / (r["stem"] + ".mp3"), narr_note(r), r["voice"]))
    out.append('</section>')
    for key in ("mo", "zhou", "spring"):
        G = GROUPS[key]
        out += [f'<section id="{key}">', f'<h2>{e(G["title"])}</h2>', '<div class="brief">', f'<p class="text">{e(G["text"])}</p>',
                f'<p>想要的感觉：{e(G["want"])}</p>', '</div>']
        for n, name, vid in G["items"]:
            stem = f"{key}_{n}_{name}"
            note = old_note(stem)
            if stem == "zhou_6_憨厚敦实":
                note += "；评审两次都听成童声"
            out.append(item_html(f"{G['title']} {n}", name, G["tags"].get(n, []), OUT / (stem + ".mp3"), note, vid))
            if key == "zhou" and n == "5":
                st = "zhou_5_幽默大爷_rate+10"
                out.append(item_html("酒店厨师 5 快", "幽默大爷（语速加快）", G["tags"].get("5 快", []), OUT / (st + ".mp3"), old_note(st), vid))
        if key == "mo":
            out.append(item_html("调酒师 对照", "悬疑解说读这句", ["对照"], OUT / "narr_ref_悬疑解说.mp3",
                                 "现在的旁白音色读同一句，用来听调酒师和旁白分不分得开；" + old_note("narr_ref_悬疑解说"), CUR))
        out.append('</section>')
    out += ['<footer>听感、音色词和说书感都来自模型盲听，只是参考，以你的耳朵为准。</footer>', '</div>',
            '<script>' + JS + '</script>', '</body>', '</html>', '']
    PAGE.write_text("\n".join(out), encoding="utf-8")
    print("wrote", PAGE, PAGE.stat().st_size, "bytes")


# ---------- verify ----------
def cmd_verify():
    from html.parser import HTMLParser
    s = PAGE.read_text(encoding="utf-8")
    res = {"bytes": PAGE.stat().st_size}
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"}

    class P(HTMLParser):
        def __init__(self):
            super().__init__(convert_charrefs=True)
            self.stack, self.errors, self.text, self.attrs_text, self.audio, self.srcs, self.ids = [], [], [], [], 0, [], []
            self.skip = 0

        def handle_starttag(self, tag, attrs):
            if tag not in VOID:
                self.stack.append(tag)
            if tag in ("script", "style"):
                self.skip += 1
            d = dict(attrs)
            if tag == "audio":
                self.audio += 1
                self.srcs.append(d.get("src") or "")
            if "id" in d:
                self.ids.append(d["id"])
            for k in ("title", "aria-label", "alt", "placeholder"):
                if d.get(k):
                    self.attrs_text.append(d[k])

        def handle_startendtag(self, tag, attrs):
            if tag not in VOID:
                self.errors.append(f"self closing non void <{tag}/>")

        def handle_endtag(self, tag):
            if tag in VOID:
                self.errors.append(f"end tag for void {tag}")
                return
            if not self.stack or self.stack[-1] != tag:
                self.errors.append(f"mismatched </{tag}>, open {self.stack[-3:]}")
                if tag in self.stack:
                    while self.stack and self.stack[-1] != tag:
                        self.stack.pop()
                    self.stack.pop()
                return
            self.stack.pop()
            if tag in ("script", "style"):
                self.skip -= 1

        def handle_data(self, data):
            if not self.skip:
                self.text.append(data)

    p = P()
    p.feed(s)
    p.close()
    if p.stack:
        p.errors.append(f"unclosed {p.stack}")
    if len(set(p.ids)) != len(p.ids):
        p.errors.append("duplicate ids")
    res["tag_balance_errors"] = p.errors
    try:
        import html5lib
        html5lib.HTMLParser(strict=True).parse(s)
        res["html5lib_strict"] = "ok"
    except ImportError:
        res["html5lib_strict"] = "html5lib not available"
    except Exception as ex:
        res["html5lib_strict"] = f"error: {ex}"
    res["audio_elements"] = p.audio
    tmp = SCRATCH / "verify"
    tmp.mkdir(parents=True, exist_ok=True)
    durs, bad = [], []
    for i, src in enumerate(p.srcs):
        m = re.match(r"data:audio/mpeg;base64,([A-Za-z0-9+/=]+)$", src)
        if not m:
            bad.append((i, "not an mp3 data uri"))
            continue
        f = tmp / f"a{i:02d}.mp3"
        f.write_bytes(base64.b64decode(m.group(1), validate=True))
        r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_name", "-of", "json", str(f)],
                           capture_output=True, text=True)
        try:
            o = json.loads(r.stdout)
            d = float(o["format"]["duration"])
            codec = o["streams"][0]["codec_name"]
        except Exception:
            bad.append((i, "ffprobe failed")); continue
        durs.append(d)
        if d <= 1.0 or codec != "mp3":
            bad.append((i, f"duration {d} codec {codec}"))
    res["data_uri_ok"] = len(durs) - len([b for b in bad if b[1].startswith("duration")])
    res["data_uri_bad"] = bad
    res["duration_min_max"] = [round(min(durs), 2), round(max(durs), 2)] if durs else None
    visible = "".join(p.text) + "".join(p.attrs_text)
    res["banned_names_anywhere"] = [w for w in ("周师傅", "周小麦", "陈墨", "林远") if w in s]
    res["banned_chars_visible"] = {c: visible.count(c) for c in ("·", "-", "—", "–") if c in visible}
    res["http_refs"] = len(re.findall(r"https?://", s))
    res["external_refs"] = re.findall(r"""(?:src|href)\s*=\s*["'](?!data:|#)([^"']{0,60})""", s)
    js = re.search(r"<script>(.*?)</script>", s, re.S).group(1)
    res["js_has_es2015_tokens"] = [t for t in ("?.", "??", "=>", "`", "let ", "const ") if t in js]
    jsf = tmp / "page.js"
    jsf.write_text(js, encoding="utf-8")
    r = subprocess.run(["node", "-e", f"var a=require({json.dumps(ACORN)});a.parse(require('fs').readFileSync({json.dumps(str(jsf))},'utf8'),{{ecmaVersion:5}});console.log('ok')"],
                       capture_output=True, text=True)
    res["acorn_es5"] = (r.stdout.strip() or r.stderr.strip()[:300])
    print(json.dumps(res, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        raise SystemExit(__doc__)
    if a[0] == "synth":
        cmd_synth()
    elif a[0] == "acoustics":
        cmd_acoustics()
    elif a[0] == "judge":
        cmd_judge(int(a[a.index("--passes") + 1]) if "--passes" in a else 2)
    elif a[0] == "compare":
        cmd_compare(int(a[a.index("--runs") + 1]) if "--runs" in a else 3)
    elif a[0] == "report":
        cmd_report()
    elif a[0] == "page":
        cmd_page()
    elif a[0] == "speed":
        cmd_speed()
    elif a[0] == "sweep":
        cmd_sweep()
    elif a[0] == "verify":
        cmd_verify()
    else:
        raise SystemExit(__doc__)
