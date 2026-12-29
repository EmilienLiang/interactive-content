#!/usr/bin/env python3
"""Background music for story v3 via the marketplace model suno-v6. Never prints credentials.

  .venv/bin/python assets_src/music/make_music.py gen            # submit the prompts below, poll, download (2 tracks each)
  .venv/bin/python assets_src/music/make_music.py judge          # blind listening check per track
  .venv/bin/python assets_src/music/make_music.py loop <src.mp3> <dst.mp3> <min_s> <max_s> [--skip S]   # seamless loop, -23 LUFS

Marketplace flow (same as the sibling project's lk.py): POST /v1/media/generate {model, prompt, params} -> data.task_id;
GET /v1/skills/task-status?task_id=... until state is success or failed -> result_urls; download without the API key.
"""
import base64, json, re, subprocess, sys, tempfile, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME = HERE.parent.parent
sys.path.insert(0, str(GAME / "tools"))
import narr_audition as na  # noqa: E402  (env loading, scrub, gem_call)

na.CALLS = HERE / "calls.jsonl"
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
TAIL = (" Instrumental only, no vocals, no choir, no humming, no spoken words. Not horror, no jump scares, no big hits, "
        "no risers, no heavy drums. Steady, even dynamics from start to end so it can sit under spoken dialogue; loopable.")
PROMPTS = {
    "case_a": ("Light detective mystery underscore for a cozy puzzle game. Sneaky pizzicato strings and a walking upright bass, "
               "a small recurring four note motif on vibraphone and celesta, soft brushed drums and a quiet clock like tick. "
               "Minor key, moderate tempo around 96 BPM. Curious and suspenseful, someone quietly working a case, "
               "but warm and slightly playful: a small dog has wandered off inside a hotel, not a crime." + TAIL),
    "case_b": ("Playful noir mystery cue for a gentle investigation game. Tiptoeing pizzicato strings, upright bass, "
               "a soft piano and celesta motif that keeps returning, brushed snare and a light woodblock ticking like a clock. "
               "Minor key, around 92 BPM. Curious, sneaky, a little suspenseful, warm and charming rather than dark." + TAIL),
    "end": ("Warm, gentle closing cue from the same light detective mystery soundtrack: the recurring four note motif played slowly "
            "on soft piano and celesta, warm sustained strings, upright bass, only the softest brushes. Starts in a minor key and "
            "settles into a hopeful major key feeling, cozy, like the case will continue tomorrow. Around 84 BPM." + TAIL),
    # second try for the ending, written to loop (the first two were through composed, no repeat to cut a seam in)
    "end_b": ("Warm, gentle closing loop from the same light detective mystery soundtrack. Soft celesta and felt piano play a short "
              "four note motif over one repeating four bar chord progression that moves from minor to its relative major, warm "
              "sustained strings, upright bass, the softest brushes. Cyclical like a music box: the same progression repeats the whole "
              "time, no intro, no big ending, no build, no key change. Hopeful and cozy with a little mystery left, as if the search "
              "will continue tomorrow. Around 84 BPM." + TAIL),
    # round 3: the user found the real track too lively; darker, slower, sparser, sustained tension
    "dark": ("Dark, quiet suspense underscore for a late night mystery investigation in an empty hotel. Very slow, around 60 BPM, "
             "sparse and minimal with long rests. Low sustained cello and double bass drones, a few soft muted piano notes, "
             "a distant low pulse like a slow heartbeat, faint high string harmonics holding the tension, a very soft ticking clock. "
             "Minor key with unresolved dissonance, restrained and patient, like someone quietly studying clues at night. "
             "No melody hooks, no groove, no bounce, no percussion except the soft pulse." + TAIL),
}
PARAMS = {"mv": "v6", "make_instrumental": "instrumental"}


def api(method, path, body=None, timeout=120):
    e = na.env()
    h = {"Authorization": "Bearer " + e["LK_API_KEY"], "User-Agent": UA, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode(); h["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(e["LK_API_BASE"].rstrip("/") + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            status, raw = r.status, r.read()
    except urllib.error.HTTPError as ex:
        status, raw = ex.code, ex.read()
    try:
        return status, json.loads(raw.decode("utf-8"))
    except Exception:
        return status, {"_raw": na.scrub(raw[:400].decode("utf-8", "replace"))}


def download(url, dest):
    site = "{0.scheme}://{0.netloc}/".format(urllib.parse.urlparse(na.env()["LK_API_BASE"]))
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": site})  # no API key to the CDN
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                dest.write_bytes(r.read()); return dest
        except Exception as ex:
            last = ex; time.sleep(3)
    raise last


def gen_one(name):
    meta_p = HERE / f"{name}.meta.json"
    if meta_p.exists() and json.loads(meta_p.read_text(encoding="utf-8")).get("state") == "success":
        return name, "cached"
    t0 = time.time()
    status, o = api("POST", "/v1/media/generate", {"model": "suno-v6", "prompt": PROMPTS[name], "params": PARAMS}, timeout=300)
    tid = (o.get("data") or {}).get("task_id") if isinstance(o, dict) and o.get("code") == 200 else None
    na.log_call({"kind": "music_submit", "name": name, "http": status, "code": o.get("code"), "task_id": tid,
                 "msg": str(o.get("msg") or o.get("_raw") or "")[:200]})
    if not tid:
        return name, f"submit failed http {status} {json.dumps(o, ensure_ascii=False)[:300]}"
    st = {}
    while time.time() - t0 < 600:
        time.sleep(6)
        s2, st = api("GET", "/v1/skills/task-status?task_id=" + urllib.parse.quote(str(tid)))
        st = st.get("data", st) if isinstance(st, dict) and isinstance(st.get("data"), dict) else st
        if st.get("state") in ("success", "failed"):
            break
    urls = st.get("result_urls") or ([st["result_url"]] if st.get("result_url") else [])
    meta = {"name": name, "task_id": tid, "state": st.get("state"), "cost": st.get("cost"), "seconds": round(time.time() - t0, 1),
            "prompt": PROMPTS[name], "params": PARAMS, "files": [], "error": st.get("error") or st.get("fail_reason")}
    na.log_call({"kind": "music_result", "name": name, "task_id": tid, "state": meta["state"], "cost": meta["cost"], "seconds": meta["seconds"]})
    for i, u in enumerate(urls, 1):
        dest = HERE / f"{name}_{i}.mp3"
        download(u, dest)
        meta["files"].append(dest.name)
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    return name, f"{meta['state']} cost {meta['cost']} {meta['seconds']}s files {meta['files']}"


def cmd_gen(names):
    with ThreadPoolExecutor(3) as ex:
        for n, st in ex.map(gen_one, names):
            print(n, st, flush=True)


JUDGE = """你是一位严格的游戏配乐评审。下面附了一段音乐，请只凭你实际听到的作答。

请输出严格的 JSON（不要 Markdown，不要多余文字）：
{
 "instrumental": "yes 或 no，是否纯器乐",
 "vocals": ["听到的任何人声：演唱、哼唱、合唱、念白、人声采样；没有就给空数组，并写明出现的大致时间"],
 "instruments": ["听到的主要乐器"],
 "tempo_bpm": 整数,
 "key_mode": "major 或 minor 或 unclear",
 "mood": ["五个中文情绪词"],
 "genre": "一句话",
 "sudden_loud": ["突然变响、重击、爆发、急停的地方，写时间和描述；没有就给空数组"],
 "dynamics": "steady 或 varies 或 big_build",
 "horror": "yes 或 no，是否有恐怖片感觉",
 "under_dialogue": 0到10的数，放在人声对白底下当背景乐的合适程度,
 "fit": 0到10的数，与这段用途的匹配度：轻松的侦探解谜小游戏的背景音乐，有好奇和悬疑感、像有人在查案，同时温暖、带一点俏皮，不恐怖,
 "fit_reason": "一句话"
}
"""


def cmd_judge():
    files = sorted(p for p in HERE.glob("*_[0-9].mp3"))

    def j(p):
        out = HERE / (p.stem + ".judge.json")
        if out.exists() and "result" in json.loads(out.read_text(encoding="utf-8")):
            return p.name, json.loads(out.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as td:
            small = Path(td) / "s.mp3"  # smaller payload for the judge
            subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(p), "-ac", "1", "-ar", "22050", "-b:a", "48k", str(small)], check=True)
            o = na.gem_call(small, prompt=JUDGE)
        na.log_call({"kind": "judge", "file": p.name, "ok": "result" in o, "error": o.get("error", "")[:200]})
        out.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        return p.name, o
    with ThreadPoolExecutor(6) as ex:
        for n, o in ex.map(j, files):
            r = o.get("result") or {}
            print(n, {k: r.get(k) for k in ("instrumental", "vocals", "tempo_bpm", "key_mode", "mood", "sudden_loud", "dynamics", "horror", "under_dialogue", "fit", "fit_reason", "instruments")}, o.get("error", ""), flush=True)


def small_mp3(src, dst, start=None, dur=None):
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y"]
    if start is not None:
        cmd += ["-ss", str(start), "-t", str(dur)]
    subprocess.run(cmd + ["-i", str(src), "-ac", "1", "-ar", "22050", "-b:a", "48k", str(dst)], check=True)


def gem_multi(parts, level="high"):
    """Several labelled audio parts in one request (same endpoint and parsing as na.gem_call)."""
    e = na.env()
    body = {"contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False},
                                 "responseMimeType": "application/json", "temperature": 1.0}}
    url = e["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{na.MODEL}:streamGenerateContent?alt=sse"
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + e["LK_API_KEY"], "Content-Type": "application/json",
                                          "Accept": "text/event-stream", "User-Agent": "Mozilla/5.0"})
    text = []
    try:
        with urllib.request.urlopen(req, timeout=400) as r:
            for raw in r:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:") or line[5:].strip() in ("", "[DONE]"):
                    continue
                try:
                    o = json.loads(line[5:].strip())
                except json.JSONDecodeError:
                    continue
                if o.get("error"):
                    return {"error": na.scrub(json.dumps(o["error"], ensure_ascii=False)[:600])}
                for c in o.get("candidates") or []:
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            text.append(part["text"])
    except urllib.error.HTTPError as ex:
        return {"error": na.scrub(f"HTTP {ex.code} " + ex.read().decode("utf-8", "replace")[:600])}
    except Exception as ex:
        return {"error": na.scrub(f"{type(ex).__name__}: {str(ex)[:300]}")}
    m = re.search(r"\{.*\}", "".join(text), re.S)
    try:
        return {"result": json.loads(m.group(0))}
    except Exception:
        return {"error": "unparsable: " + "".join(text)[:300]}


COMPARE = """你是一位严格的游戏配乐总监。上面依次给了 %d 段候选背景音乐的节选（每段前有标签）。
用途：一个轻松的侦探解谜小游戏的主背景音乐。故事是一只小白狗在酒店里走丢了，玩家看监控、找线索。
要求：有好奇和悬疑感，像有人在查案；同时温暖、带一点俏皮；不恐怖、不压抑；能长时间垫在人物对白下面不抢戏；有一个让人记得住的小动机。
只凭你实际听到的内容，输出严格 JSON（不要 Markdown）：
{"clips":[{"label":"标签","detective":0到10,"warm_playful":0到10,"under_dialogue":0到10,"motif":0到10,"busy_or_distracting":"一句话","notes":"一句话"}],
 "ranking":["从最合适到最不合适的标签"],"best_reason":"一句话"}
"""


def cmd_compare(runs=2):
    import random
    names = ["case_a_1", "case_a_2", "case_b_1", "case_b_2"]
    with tempfile.TemporaryDirectory() as td:
        ex = {}
        for n in names:
            ex[n] = Path(td) / f"{n}.mp3"
            small_mp3(HERE / f"{n}.mp3", ex[n], 20, 45)
        for k in range(1, runs + 1):
            out = HERE / f"compare_r{k}.json"
            if out.exists() and "result" in json.loads(out.read_text(encoding="utf-8")):
                print("run", k, "cached"); continue
            order = names[:]
            random.Random(2000 + k).shuffle(order)
            labels = "ABCD"
            parts = []
            for lab, n in zip(labels, order):
                parts += [{"text": f"候选 {lab}："}, {"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(ex[n].read_bytes()).decode()}}]
            parts.append({"text": COMPARE % len(order)})
            o = gem_multi(parts)
            o["order"] = dict(zip(labels, order))
            na.log_call({"kind": "judge_compare", "run": k, "ok": "result" in o, "error": o.get("error", "")[:200]})
            out.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
            r = o.get("result") or {}
            print("run", k, "ranking", [o["order"].get(x, x) for x in r.get("ranking", [])], r.get("best_reason"), o.get("error", ""))
            for c in r.get("clips", []):
                print("  ", o["order"].get(c.get("label"), c.get("label")), {k2: c.get(k2) for k2 in ("detective", "warm_playful", "under_dialogue", "motif", "busy_or_distracting", "notes")})


END_Q = """你是一位严格的游戏配乐评审。附件是一段候选的结尾音乐。
用途：侦探解谜小游戏的结尾页。小狗这次还是没找到，玩家收到邀请，12 月 31 日去酒店继续找它；页面上小狗偶尔一闪而过。
希望：温暖、有期待感、留一点悬念，不要太悲伤，不恐怖，能循环播放。
只凭实际听到的内容，输出严格 JSON（不要 Markdown）：
{"instrumental":"yes 或 no","vocals":["有就写时间，没有给空数组"],"key_mode":"major 或 minor 或 mixed","mood":["五个中文情绪词"],
 "sad":0到10,"hopeful":0到10,"warm":0到10,"suspense":0到10,"sudden_loud":["没有给空数组"],"fit_end":0到10,"fit_reason":"一句话"}
"""


def cmd_judge_end():
    for n in (sys.argv[2].split(",") if len(sys.argv) > 2 else ["end_1", "end_2"]):
        out = HERE / f"{n}.endjudge.json"
        if not (out.exists() and "result" in json.loads(out.read_text(encoding="utf-8"))):
            with tempfile.TemporaryDirectory() as td:
                s = Path(td) / "s.mp3"; small_mp3(HERE / f"{n}.mp3", s)
                o = na.gem_call(s, prompt=END_Q)
            na.log_call({"kind": "judge_end", "file": n, "ok": "result" in o, "error": o.get("error", "")[:200]})
            out.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        o = json.loads(out.read_text(encoding="utf-8"))
        print(n, o.get("result"), o.get("error", ""))


SEAM_Q = """下面有两段各约 16 秒的音乐（片段 1 和片段 2），来自同一首曲子。其中可能有一段在中间被剪辑拼接过，也可能都没有。
请仔细听每一段里有没有：节奏绊一下、抢拍或拖拍、突然换段、音色或音量跳变、咔哒声、断开感。
只凭实际听到的内容，输出严格 JSON（不要 Markdown）：
{"clips":[{"label":"片段 1 或 片段 2","edit_heard":"yes 或 no","when_s":秒数或null,"what":"一句话","confidence":0到10}],
 "more_likely_edited":"片段 1 或 片段 2 或 都听不出"}
"""


def cmd_seamjudge(loop_json, runs=2):
    """Blind: the loop's seam test clip against an unedited 16 s excerpt of the source around the loop end."""
    info = json.loads(Path(loop_json).read_text(encoding="utf-8"))
    src = HERE / info["source"]
    seam = Path(loop_json).with_name(Path(info["file"]).stem + "_seamtest.mp3")
    with tempfile.TemporaryDirectory() as td:
        nat = Path(td) / "nat.mp3"
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(info["src_loop_end_s"] - 8), "-t", "16", "-i", str(src),
                        "-af", f"volume={info['gain_db']}dB", "-b:a", "128k", str(nat)], check=True)
        clips = {"seam": seam, "natural": nat}
        res = []
        for k in range(runs):
            order = ["seam", "natural"] if k % 2 == 0 else ["natural", "seam"]
            parts = []
            for i, n in enumerate(order, 1):
                parts += [{"text": f"片段 {i}："}, {"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(clips[n].read_bytes()).decode()}}]
            parts.append({"text": SEAM_Q})
            o = gem_multi(parts)
            na.log_call({"kind": "judge_seam", "file": info["file"], "run": k + 1, "ok": "result" in o, "error": o.get("error", "")[:200]})
            o["order"] = {f"片段 {i}": n for i, n in enumerate(order, 1)}
            res.append(o)
            r = o.get("result") or {}
            print(info["file"], "run", k + 1, "order", order, "more_likely_edited:", o["order"].get(r.get("more_likely_edited"), r.get("more_likely_edited")), o.get("error", ""))
            for c in r.get("clips", []):
                print("   ", o["order"].get(c.get("label"), c.get("label")), c)
    Path(loop_json).with_name(Path(info["file"]).stem + ".seamjudge.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        raise SystemExit(__doc__)
    if a[0] == "gen":
        cmd_gen(a[1].split(",") if len(a) > 1 else list(PROMPTS))
    elif a[0] == "judge":
        cmd_judge()
    elif a[0] == "compare":
        cmd_compare()
    elif a[0] == "judge_end":
        cmd_judge_end()
    elif a[0] == "seamjudge":
        cmd_seamjudge(a[1])
    else:
        raise SystemExit(__doc__)
