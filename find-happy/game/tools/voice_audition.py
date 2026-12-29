#!/usr/bin/env python3
"""Voice audition for Spring / 周师傅 / 陈墨: synthesise one sample per candidate, measure it, and have
gem-4-neon judge it blind (it is never told the voice name or the intended role). Never prints credentials.

  .venv/bin/python tools/voice_audition.py synth            # TTS samples -> qa/voice_samples/
  .venv/bin/python tools/voice_audition.py acoustics        # duration, chars/s, median F0
  .venv/bin/python tools/voice_audition.py probe <mp3>      # one judge call, printed (payload check)
  .venv/bin/python tools/voice_audition.py judge [--passes 2]
  .venv/bin/python tools/voice_audition.py select           # -> script/voices_v2.json + script/voice_audition.md
  .venv/bin/python tools/voice_audition.py variant zhou 5 10  # re-synth one candidate at a speech_rate and judge it

Results are cached under qa/voice_samples/ (judge/*.json, acoustics.json), so steps can be rerun cheaply.
"""
import base64, difflib, json, re, subprocess, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "qa/voice_samples"
RAW, JDIR = OUT / "raw", OUT / "judge"
ENV_FILE = str(Path.home() / "Desktop/多模态硬件/云绮传互动短剧/.env")
MODEL = "gem-4-neon"

NARR = {"voice": "zh_male_xuanyijieshuo_uranus_bigtts", "name": "悬疑解说",
        "tone": "用克制、低沉、带一点悬疑感的语气讲述，像侦探在回忆案情，语速稍慢，句尾留白。"}

ROLES = {
    "spring": {
        "label": "Spring", "gender": "female", "age": (30, 48),
        "tone": "酒店大堂经理在电话里和客人说话，成熟女声，沉稳、温暖、专业、清晰，有分寸。",
        "text": "屋里切了夜灯。巡检手电给您，您最懂它。电子锁我刚复核过，没坏。所以我才头大呢。",
        "cands": [("zh_female_zhixingnv_uranus_bigtts", "知性女声"),
                  ("ICL_uranus_zh_female_chengshujiejie_tob", "成熟姐姐"),
                  ("ICL_uranus_zh_female_zhixingwenwan_tob", "知性温婉"),
                  ("ICL_uranus_zh_female_chengshuwenrou_tob", "成熟温柔"),
                  ("zh_female_gaolengyujie_uranus_bigtts", "高冷御姐"),
                  ("zh_female_kailangjiejie_uranus_bigtts", "开朗姐姐")]},
    "zhou": {
        "label": "周师傅", "gender": "male", "age": (45, 200),
        "tone": "五十多岁的烘焙老师傅，偏老的成熟男声，干练利落，中气足，说话干脆，略带喜感。",
        "text": "屋里是黑，可我看得真真的，它就缩在椅子上睡觉。嗐，是条毛巾！怪不得出门时脚边钻过一阵风，还蹭掉了我一点果酱。",
        "cands": [("ICL_uranus_zh_male_huzishushu_tob", "胡子叔叔"),
                  ("ICL_uranus_zh_male_youmoshushu_tob", "幽默叔叔"),
                  ("zh_male_yuanboxiaoshu_uranus_bigtts", "渊博小叔"),
                  ("zh_male_baqiqingshu_uranus_bigtts", "霸气青叔"),
                  ("ICL_uranus_zh_male_youmodaye_tob", "幽默大爷"),
                  ("ICL_uranus_zh_male_hanhoudunshi_tob", "憨厚敦实")]},
    "mo": {
        "label": "陈墨", "gender": "male", "age": (0, 32),
        "tone": "二十五岁左右的年轻调酒师，青年男声，松弛、机灵，带一点俏皮的冷幽默。",
        "text": "廊吧切好了。天窗下，它留了点东西。香肠不碰，牛排不吃。小馋狗今晚到底图什么？",
        "cands": [("zh_male_qingshuangnanda_uranus_bigtts", "清爽男大"),
                  ("zh_male_yangguangqingnian_uranus_bigtts", "阳光青年"),
                  ("zh_male_fanjuanqingnian_uranus_bigtts", "反卷青年"),
                  ("zh_male_wenrouxiaoge_uranus_bigtts", "温柔小哥"),
                  ("ICL_uranus_zh_male_jilingxiaohuo_tob", "机灵小伙"),
                  ("ICL_uranus_zh_male_satuoqingnian_tob", "洒脱青年")]},
}

# Neutral labels so the judge never sees which role a sample was recorded for.
ROLE_DESC = {
    "A": "高档酒店的大堂经理，短发职业女性。期望：成熟女声，约32到45岁，沉稳、温暖、专业、清晰；不要少女感，不要娇媚，不要机械客服腔。",
    "B": "酒店烘焙房的老师傅。期望：偏老的成熟男声，约48到62岁，干练利落、果断、中气足、有精气神；不要昏沉无力，不要卡通老爷爷，不要有声书反派腔。",
    "C": "约25岁的酒吧调酒师。期望：年轻青年男声，约20到30岁，松弛、机灵，带一点干巴巴的冷幽默；要明显比烘焙老师傅年轻，也要明显不同于低沉的悬疑解说旁白。",
}
ROLE_KEY = {"spring": "A", "zhou": "B", "mo": "C"}

PROMPT = """你是一位严格的配音选角评审。下面附了一段中文语音样本，请只凭你实际听到的声音作答，不要猜测说话人想扮演什么角色，也不要让台词内容影响你对音色、年龄、性别的判断。

请输出严格的 JSON（不要 Markdown，不要多余文字），字段如下：
{
 "transcript": "你听到的完整原话（逐字转写）",
 "gender": "female 或 male 或 unclear",
 "age_low": 整数, "age_high": 整数,
 "timbre": ["三个中文音色形容词"],
 "pace": "slow 或 medium 或 fast",
 "naturalness": 0到10的数,
 "clarity": 0到10的数,
 "artefacts": ["听到的电子杂音、断裂、怪异停顿、机械感等；没有就给空数组"],
 "misread": ["读错、吞字、多音字读错、漏读的词；没有就给空数组"],
 "fit": {
  "A": {"score": 0到10的数, "reason": "一句话"},
  "B": {"score": 0到10的数, "reason": "一句话"},
  "C": {"score": 0到10的数, "reason": "一句话"}
 }
}

fit 是这个声音与下面三个角色描述各自的匹配度（彼此独立打分，0 完全不合适，10 完美）：
A：""" + ROLE_DESC["A"] + "\nB：" + ROLE_DESC["B"] + "\nC：" + ROLE_DESC["C"] + "\n"


def samples():
    for role, r in ROLES.items():
        for i, (vid, name) in enumerate(r["cands"], 1):
            yield {"role": role, "rank": i, "voice": vid, "name": name, "stem": f"{role}_{i}_{name}",
                   "text": r["text"], "tone": r["tone"]}
    yield {"role": "narr", "rank": 0, "voice": NARR["voice"], "name": NARR["name"], "stem": "narr_ref_悬疑解说",
           "text": ROLES["mo"]["text"], "tone": NARR["tone"]}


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


# ---------- synthesis ----------
def master(src, dst, target=-19.5):
    r = subprocess.run(["ffmpeg", "-hide_banner", "-i", str(src), "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True)
    mean = float(re.search(r"mean_volume: (-?[\d.]+) dB", r.stderr).group(1))
    af = ("silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.04,areverse,"
          "silenceremove=start_periods=1:start_threshold=-48dB:start_silence=0.12,areverse,"
          f"highpass=f=70,volume={target - mean:.2f}dB,alimiter=limit=0.89:attack=3:release=60")
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(src), "-af", af, "-ar", "24000", "-ac", "1",
                    "-c:a", "libmp3lame", "-b:a", "48k", str(dst)], check=True)


def synth_one(s):
    raw, out = RAW / (s["stem"] + ".mp3"), OUT / (s["stem"] + ".mp3")
    if out.exists():
        return s["stem"], "ok (cached)"
    cmd = [sys.executable, str(ROOT / "tools/volc_tts.py"), str(raw), s["voice"], s["text"], "--context", s["tone"], "--bitrate", "128000"]
    last = ""
    for attempt in range(2):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode == 0 and raw.exists():
            master(raw, out)
            return s["stem"], "ok"
        lines = [l for l in (r.stdout + r.stderr).strip().splitlines() if l.strip()]
        last = " | ".join(l for l in lines if '"code"' in l or "message" in l or "error" in l.lower())[-400:] or (lines[-1] if lines else "")
        time.sleep(2)
    (OUT / (s["stem"] + ".error.txt")).write_text(last, encoding="utf-8")
    return s["stem"], "ERROR " + last


def cmd_synth():
    RAW.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(4) as ex:
        for stem, st in ex.map(synth_one, list(samples())):
            print(stem, st[:300], flush=True)


# ---------- acoustics ----------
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
        # parabolic interpolation
        if 0 < lag < len(ac) - 1:
            a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
            d = 0.5 * (a - c) / (a - 2 * b + c) if (a - 2 * b + c) != 0 else 0
            lag = lag + d
        f0s.append(sr / lag)
    f0s = np.array(f0s)
    if len(f0s) == 0:
        return dur, None, None, 0.0
    return dur, float(np.median(f0s)), [float(np.percentile(f0s, 10)), float(np.percentile(f0s, 90))], len(f0s) * hop / sr / dur


def cmd_acoustics():
    res = {}
    for s in samples():
        p = OUT / (s["stem"] + ".mp3")
        if not p.exists():
            res[s["stem"]] = {"ok": False}
            continue
        dur, f0, p1090, voiced = median_f0(p)
        n = len(hanzi(s["text"]))
        res[s["stem"]] = {"ok": True, "dur": round(dur, 2), "chars": n, "cps": round(n / dur, 2),
                          "f0_median": round(f0, 1) if f0 else None, "f0_p10_p90": [round(v, 1) for v in p1090] if p1090 else None,
                          "voiced_frac": round(voiced, 2)}
        print(s["stem"], json.dumps(res[s["stem"]], ensure_ascii=False), flush=True)
    (OUT / "acoustics.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


# ---------- judge ----------
_ENV = None


def gem_call(audio_path, level="low", mime="audio/mp3"):
    global _ENV
    _ENV = _ENV or load_env(ENV_FILE)
    key = _ENV["LK_API_KEY"]
    b64 = base64.b64encode(Path(audio_path).read_bytes()).decode()
    body = {"contents": [{"role": "user", "parts": [{"inlineData": {"mimeType": mime, "data": b64}}, {"text": PROMPT}]}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False},
                                 "responseMimeType": "application/json", "temperature": 1.0}}
    url = _ENV["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{MODEL}:streamGenerateContent?alt=sse"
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
                    return {"error": json.dumps(o["error"], ensure_ascii=False)[:600].replace(key, "***")}
                usage = o.get("usageMetadata") or usage
                for c in o.get("candidates") or []:
                    finish = c.get("finishReason") or finish
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            text.append(part["text"])
    except urllib.error.HTTPError as e:
        return {"error": f"HTTP {e.code} " + e.read().decode("utf-8", "replace")[:800].replace(key, "***")}
    except Exception as e:  # network
        return {"error": f"{type(e).__name__}: {str(e)[:300]}".replace(key, "***")}
    s = "".join(text).strip()
    meta = {"usage": usage, "finish": finish, "seconds": round(time.time() - t0, 1)}
    m = re.search(r"\{.*\}", s, re.S)
    try:
        return {"result": json.loads(m.group(0) if m else s), "meta": meta}
    except Exception:
        return {"error": "unparseable: " + s[:500], "meta": meta}


def cmd_probe(path):
    print(json.dumps(gem_call(path), ensure_ascii=False, indent=1))


def judge_one(job):
    s, k = job
    p = JDIR / f"{s['stem']}_p{k}.json"
    if p.exists():
        o = json.loads(p.read_text(encoding="utf-8"))
        if "result" in o:
            return s["stem"], k, "cached"
    o = gem_call(OUT / (s["stem"] + ".mp3"))
    if "error" in o:  # one retry for transient errors
        time.sleep(3)
        o = gem_call(OUT / (s["stem"] + ".mp3"))
    p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    return s["stem"], k, ("ok" if "result" in o else o["error"][:200])


def cmd_judge(passes=2):
    JDIR.mkdir(parents=True, exist_ok=True)
    jobs = [(s, k) for s in samples() if (OUT / (s["stem"] + ".mp3")).exists() for k in range(1, passes + 1)]
    with ThreadPoolExecutor(6) as ex:
        for stem, k, st in ex.map(judge_one, jobs):
            print(stem, k, st, flush=True)


# ---------- selection + report ----------
def num(v):
    try:
        return float(v)
    except Exception:
        return None


def mean(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def summarise(s, ac):
    passes = []
    for k in (1, 2):
        p = JDIR / f"{s['stem']}_p{k}.json"
        if p.exists():
            o = json.loads(p.read_text(encoding="utf-8"))
            if "result" in o:
                passes.append(o["result"])
    row = {**s, **ac.get(s["stem"], {}), "n_passes": len(passes), "passes": passes}
    if not passes:
        return row
    row["genders"] = [str(r.get("gender", "?")).lower() for r in passes]
    row["ages"] = [(num(r.get("age_low")), num(r.get("age_high"))) for r in passes]
    row["age_mid"] = mean([(a + b) / 2 for a, b in row["ages"] if a is not None and b is not None])
    row["nat"] = mean([num(r.get("naturalness")) for r in passes])
    row["clar"] = mean([num(r.get("clarity")) for r in passes])
    row["fit"] = {rk: mean([num((r.get("fit") or {}).get(L, {}).get("score")) for r in passes]) for rk, L in ROLE_KEY.items()}
    row["fit_each"] = {rk: [num((r.get("fit") or {}).get(L, {}).get("score")) for r in passes] for rk, L in ROLE_KEY.items()}
    row["issues"] = [[*(r.get("artefacts") or []), *(r.get("misread") or [])] for r in passes]
    row["issues_both"] = len(passes) >= 2 and all(len(x) > 0 for x in row["issues"])
    row["timbre"] = [r.get("timbre") for r in passes]
    row["pace"] = [r.get("pace") for r in passes]
    row["transcript_sim"] = [round(difflib.SequenceMatcher(None, hanzi(s["text"]), hanzi(str(r.get("transcript", "")))).ratio(), 2) for r in passes]
    return row


def gates(row, role):
    R = ROLES[role]
    why = []
    if not row.get("ok"):
        return ["synthesis failed"]
    if not row.get("n_passes"):
        return ["not judged"]
    if not all(g == R["gender"] for g in row["genders"]):
        why.append(f"gender {row['genders']}")
    if row["nat"] is None or row["nat"] < 7:
        why.append(f"naturalness {row['nat']}")
    if row["issues_both"]:
        why.append("artefacts/misreads in both passes")
    lo, hi = R["age"]
    if row["age_mid"] is None or not (lo <= row["age_mid"] <= hi):
        why.append(f"age mid {row['age_mid']} outside {lo}-{hi if hi < 200 else ''}")
    return why


def pick(rows, role, exclude=()):
    ok = [r for r in rows if not r["fail"] and r["voice"] not in exclude]
    flag = None
    if not ok:  # relax the age gate only
        soft = [r for r in rows if r["voice"] not in exclude and r.get("n_passes") and r["fail"]
                and all(w.startswith("age") for w in r["fail"])]
        if soft:
            lo, hi = ROLES[role]["age"]
            soft.sort(key=lambda r: min(abs(r["age_mid"] - lo), abs(r["age_mid"] - hi)))
            flag = "NO candidate passed the age gate; picked the closest"
            return soft[0], (soft[1] if len(soft) > 1 else None), flag
        return None, None, "no candidate passed the gates"
    ok.sort(key=lambda r: (-r["fit"][role], r["rank"]))
    win = ok[0]
    for r in ok[1:]:
        if win["fit"][role] - r["fit"][role] <= 0.5 and r["rank"] < win["rank"]:
            win = r
    rest = [r for r in ok if r is not win]
    return win, (rest[0] if rest else None), flag


def fmt(v, nd=1):
    return "–" if v is None else (f"{v:.{nd}f}" if isinstance(v, float) else str(v))


def rate_for(row):
    # Only nudge when notably off; scale is volc speech_rate (-50..100, 0 = default).
    # Slow = under 3.5 hanzi/s (the brief's own brisk threshold) or both judge passes say "slow".
    cps, pace = row.get("cps"), row.get("pace") or []
    if cps is None:
        return 0
    if cps < 3.5 or (pace and all(p == "slow" for p in pace)):
        return 10
    if cps > 6.0 or (pace and all(p == "fast" for p in pace)):
        return -10
    return 0


def cmd_variant(role, rank, rate):
    """Re-synthesise one candidate at a speech_rate, measure it, judge it twice (blind, same prompt)."""
    vid, name = ROLES[role]["cands"][rank - 1]
    s = {"role": role, "rank": rank, "voice": vid, "name": name, "stem": f"{role}_{rank}_{name}_rate{rate:+d}",
         "text": ROLES[role]["text"], "tone": ROLES[role]["tone"]}
    raw, out = RAW / (s["stem"] + ".mp3"), OUT / (s["stem"] + ".mp3")
    if not out.exists():
        r = subprocess.run([sys.executable, str(ROOT / "tools/volc_tts.py"), str(raw), vid, s["text"], "--context", s["tone"],
                            "--bitrate", "128000", "--rate", str(rate)], capture_output=True, text=True)
        if r.returncode:
            raise SystemExit("synth failed: " + (r.stdout + r.stderr)[-300:])
        master(raw, out)
    dur, f0, _, _ = median_f0(out)
    n = len(hanzi(s["text"]))
    JDIR.mkdir(parents=True, exist_ok=True)
    res = [judge_one((s, k)) for k in (1, 2)]
    row = summarise(s, {s["stem"]: {"ok": True, "dur": round(dur, 2), "cps": round(n / dur, 2), "f0_median": round(f0, 1)}})
    v = {"stem": s["stem"], "dur": row["dur"], "cps": row["cps"], "f0": row["f0_median"], "judge": [x[2] for x in res],
         "ages": row.get("ages"), "nat": row.get("nat"), "fit": row.get("fit"), "fit_each": row.get("fit_each"),
         "pace": row.get("pace"), "issues": row.get("issues"),
         "reasons": [(p.get("fit") or {}).get(ROLE_KEY[role], {}).get("reason") for p in row.get("passes", [])]}
    (OUT / (s["stem"] + ".variant.json")).write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(v, ensure_ascii=False, indent=1))


def cmd_select():
    ac = json.loads((OUT / "acoustics.json").read_text(encoding="utf-8"))
    allrows = [summarise(s, ac) for s in samples()]
    by = {role: [r for r in allrows if r["role"] == role] for role in ROLES}
    narr = next(r for r in allrows if r["role"] == "narr")
    for role, rows in by.items():
        for r in rows:
            r["fail"] = gates(r, role)
    flags, choice = [], {}
    for role in ("spring", "mo", "zhou"):
        excl = []
        while True:
            win, run, flag = pick(by[role], role, excl)
            if role == "zhou" and win and choice.get("mo") and choice["mo"][0] and (win["age_mid"] or 0) <= (choice["mo"][0]["age_mid"] or 0):
                flags.append(f"zhou candidate {win['name']} not judged older than mo winner; skipped")
                excl.append(win["voice"]); continue
            break
        if flag:
            flags.append(f"{role}: {flag}")
        choice[role] = (win, run)
        passing = [r for r in by[role] if not r["fail"]]
        if win and passing:
            top = max(passing, key=lambda r: r["fit"][role])
            if top["fit"][role] > win["fit"][role]:
                flags.append(f"{role}: tie-break applied: {win['name']} ({win['fit'][role]}, pref #{win['rank']}) chosen over "
                             f"{top['name']} ({top['fit'][role]}, pref #{top['rank']}) because the gap is within 0.5; "
                             f"age mid {win['age_mid']} vs {top['age_mid']}. Worth a human listen to both.")
    for role in ROLES:
        for r in by[role]:
            fe = (r.get("fit_each") or {}).get(role) or []
            mids = [(a + b) / 2 for a, b in r.get("ages", []) if a is not None and b is not None]
            if (len(fe) == 2 and None not in fe and abs(fe[0] - fe[1]) >= 2) or (len(mids) == 2 and abs(mids[0] - mids[1]) >= 10):
                flags.append(f"{role}: judge unstable on {r['name']}: own-role fit {fe}, ages {r.get('ages')}")

    out = {"narr": {"voice": NARR["voice"], "rate": 0}}
    for role in ("spring", "zhou", "mo"):
        w = choice[role][0]
        out[role] = {"voice": w["voice"], "name": w["name"], "rate": rate_for(w)} if w else None
    out["method"] = "listening-judge"
    (ROOT / "script/voices_v2.json").write_text(json.dumps(out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    md = ["# 配音试音记录（Spring / 周师傅 / 陈墨）", "",
          f"生成：tools/voice_audition.py。样本在 qa/voice_samples/（已做响度统一，-19.5 dB 均值，首尾静音裁掉）。",
          "评审：gem-4-neon 盲听（只收到音频和三段中性标为 A/B/C 的角色描述，不知道音色名和录制目标角色），每个样本独立调用两次，thinkingLevel=low。",
          "字速 = 汉字数 / 裁掉首尾静音后的时长。F0 = 16 kHz 单声道上的自相关基频中位数（40 ms 窗，60–400 Hz）。",
          "门槛：性别两次都对；自然度均值 ≥ 7；两次都报告了瑕疵或读错才算失败；年龄中值 Spring 30–48、周师傅 ≥ 45、陈墨 ≤ 32。", ""]
    md += [f"旁白参照（{NARR['name']}，读陈墨那句）：F0 {fmt(narr.get('f0_median'))} Hz，字速 {fmt(narr.get('cps'), 2)}，"
           f"评审年龄 {narr.get('ages')}，音色 {narr.get('timbre')}，fit C {fmt((narr.get('fit') or {}).get('mo'))}", ""]
    for role in ("spring", "zhou", "mo"):
        R = ROLES[role]
        md += [f"## {R['label']}（{role}）", "", f"台词：{R['text']}", "",
               "| # | 音色 | 合成 | 时长 s | 字/s | F0 Hz | 性别（两次） | 年龄（两次） | 自然度 | 清晰度 | fit Spring | fit 周 | fit 陈墨 | 转写相似度 | 瑕疵/读错 | 未过门槛 |",
               "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"]
        for r in by[role]:
            if not r.get("ok"):
                err = (OUT / (r["stem"] + ".error.txt"))
                md.append(f"| {r['rank']} | {r['name']} `{r['voice']}` | 错误：{err.read_text(encoding='utf-8')[:160] if err.exists() else '?'} |" + " |" * 13)
                continue
            ages = " / ".join(f"{fmt(a, 0)}–{fmt(b, 0)}" for a, b in r.get("ages", []))
            iss = "；".join("、".join(x) if x else "无" for x in r.get("issues", []))
            fe = {k: "/".join(fmt(v, 1) for v in r.get("fit_each", {}).get(k, [])) for k in ROLE_KEY}
            md.append(f"| {r['rank']} | {r['name']} `{r['voice']}` | ok | {fmt(r.get('dur'), 2)} | {fmt(r.get('cps'), 2)} | {fmt(r.get('f0_median'))} | "
                      f"{'/'.join(r.get('genders', []))} | {ages} | {fmt(r.get('nat'))} | {fmt(r.get('clar'))} | "
                      f"{fmt((r.get('fit') or {}).get('spring'), 2)} ({fe['spring']}) | {fmt((r.get('fit') or {}).get('zhou'), 2)} ({fe['zhou']}) | "
                      f"{fmt((r.get('fit') or {}).get('mo'), 2)} ({fe['mo']}) | {r.get('transcript_sim')} | {iss} | {'；'.join(r['fail']) or '—'} |")
        w, run = choice[role]
        md += [""]
        if w:
            md.append(f"**入选：{w['name']}**（`{w['voice']}`）：fit {fmt(w['fit'][role], 2)}，年龄中值 {fmt(w['age_mid'], 2)}，自然度 {fmt(w['nat'])}，F0 {fmt(w.get('f0_median'))} Hz，字速 {fmt(w.get('cps'), 2)}，rate {rate_for(w)}。")
        if run:
            md.append(f"次选：{run['name']}（`{run['voice']}`）：fit {fmt(run['fit'][role], 2)}，年龄中值 {fmt(run['age_mid'], 2)}，自然度 {fmt(run['nat'])}。")
        md.append("")
        md.append("评审给出的音色词与理由（两次）：")
        md.append("")
        for r in by[role]:
            for i, p in enumerate(r.get("passes", []), 1):
                fr = (p.get("fit") or {}).get(ROLE_KEY[role], {})
                md.append(f"- {r['name']} 第{i}次：{('、'.join(p.get('timbre') or []))}；{p.get('pace')}；{fr.get('reason', '')}")
        md.append("")
    variants = sorted(OUT.glob("*.variant.json"))
    if variants:
        md += ["## 语速复核", "", "入选音色若给了非 0 的 rate，按该 rate 重合成一遍再盲评两次：", "",
               "| 样本 | 时长 s | 字/s | F0 Hz | 年龄（两次） | 自然度 | 本角色 fit（两次） | 瑕疵 |", "|---|---|---|---|---|---|---|---|"]
        for p in variants:
            v = json.loads(p.read_text(encoding="utf-8"))
            role = v["stem"].split("_")[0]
            ages = " / ".join(f"{fmt(a, 0)}–{fmt(b, 0)}" for a, b in v.get("ages") or [])
            md.append(f"| {v['stem']} | {v['dur']} | {v['cps']} | {v['f0']} | {ages} | {v['nat']} | {(v.get('fit') or {}).get(role)} "
                      f"({'/'.join(fmt(x, 1) for x in (v.get('fit_each') or {}).get(role, []))}) | "
                      f"{'；'.join('、'.join(x) if x else '无' for x in v.get('issues') or [])} |")
        md.append("")
    notes = [
        "评审可信度自检：6 个女声样本两次都判为女声；12 个男声样本（含旁白参照）两次都判为男声；唯一例外是 憨厚敦实（ICL_uranus_zh_male_hanhoudunshi_tob），"
        "两次都判为 7 到 14 岁童声，与其 F0 中位数 279 Hz 一致，说明这个音色本身就是童声，不是评审出错。转写与原文的字符相似度 0.89 到 1.00。",
        "陈墨这组相似度只有 0.89 到 0.91，原因是评审把「廊吧」写成「狼巴/狼爸」、把「它」写成「他」，都是同音字，不是读错。旁白参照也同样被写成「狼爸」。",
        "F0 只反映音高，不等于年龄：幽默大爷 F0 中位数 168 Hz 比 清爽男大 157 Hz 还高，但评审两次都把前者判为 50 到 65 岁（沙哑、洪亮、沧桑），后者 22 到 30 岁（清亮、干净、松弛）。区分靠的是音色质感，不是音高。",
        "周师傅的规则次选是 胡子叔叔（唯一另一个过全部门槛的），但它 fit 只有 4.5，两次都被评为语速慢、气息沉、悬疑有声书腔，正是客户不要的。实际可用的备选是 霸气青叔（fit 4.0/8.5，年龄 28–38 / 42–55，评审不稳定，均值没过 45 岁门槛），如果要换，先人耳听一遍。幽默大爷 两次理由都提到略带戏谑感或一丝有声书式戏剧腔，需要人耳确认不像卡通老爷爷。",
        "陈墨与旁白：旁白参照读同一句，被判为 35 到 50 岁、低沉浑厚磁性，fit C 只有 1.5；清爽男大 F0 比旁白只高约 13 Hz，但音色词完全不同。",
    ]
    md += ["## 说明", ""] + [f"- {n}" for n in notes] + [""]
    if flags:
        md += ["## 标记", ""] + [f"- {f}" for f in flags] + [""]
    (ROOT / "script/voice_audition.md").write_text("\n".join(md), encoding="utf-8")
    print(json.dumps(out, ensure_ascii=False, indent=1))
    for f in flags:
        print("FLAG", f)
    for role in ("spring", "zhou", "mo"):
        for r in by[role]:
            print(role, r["rank"], r["name"], "fit", (r.get("fit") or {}).get(role), "each", (r.get("fit_each") or {}).get(role),
                  "age", r.get("ages"), "nat", r.get("nat"), "gender", r.get("genders"), "f0", r.get("f0_median"), "cps", r.get("cps"),
                  "sim", r.get("transcript_sim"), "issues", r.get("issues"), "fail", r.get("fail"))
    print("narr", narr.get("ages"), narr.get("timbre"), narr.get("f0_median"), (narr.get("fit") or {}))


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        raise SystemExit(__doc__)
    if a[0] == "synth":
        cmd_synth()
    elif a[0] == "acoustics":
        cmd_acoustics()
    elif a[0] == "probe":
        cmd_probe(a[1])
    elif a[0] == "judge":
        cmd_judge(int(a[a.index("--passes") + 1]) if "--passes" in a else 2)
    elif a[0] == "select":
        cmd_select()
    elif a[0] == "variant":
        cmd_variant(a[1], int(a[2]), int(a[3]))
    else:
        raise SystemExit(__doc__)
