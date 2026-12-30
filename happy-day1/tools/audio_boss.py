#!/usr/bin/env python3
"""Boss voice through Volcengine seed-tts-2.0. Never prints credentials; the text sent out must not contain any person's name.

  ../game/.venv/bin/python -B tools/audio_boss.py audition            # every voice x three lines -> assets_src/audio/boss/
  ../game/.venv/bin/python -B tools/audio_boss.py candidates          # the three finalists -> assets_src/audio/candidates/boss_{a,b,c}_l{1,2,3}.mp3
  ../game/.venv/bin/python -B tools/audio_boss.py final                 # chosen voice, FINAL script -> assets/audio/boss_l1..l3.mp3
"""
import base64, json, subprocess, sys, tempfile, time, urllib.error, urllib.request, uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio_api as A  # noqa: E402
from audio_dsp import decode, fade, filt, limit, loud_mean, write_mp3, SR, OUT  # noqa: E402
from audio_look import env_db  # noqa: E402
import numpy as np  # noqa: E402

BANNED = ("谢睿",)
TONE = "五十岁上下的公司老板，不苟言笑，威严，声音低沉，语速偏慢，一字一顿，气场压人，但不吼叫。"
PLAIN = "五十岁上下的公司老板在办公室里正常说话，严厉、冷淡、克制。不要压嗓子，不要气声，不要拖长音，不要表演感，句子说得短而干脆。"
FINAL = {   # final script, word for word
    "l1": ("群里那个放假通知，是谁批的？", "压着火的质问，冷冷的，不吼，尾音往下压。"),
    "l2": ("行，明天就放一天，不调休。", "沉默片刻之后松口。板着脸，非常平静，一本正经，像在宣布一项普通决定。不要笑，不要变温柔，不要叹气。"),
    "l3": ("对了，它试用期免了，你走一下流程。", "转身要走时随口补一句工作安排，公事公办，语气平淡，不拖长。"),
}
LINES = {   # temporary lines of the audition round: key: (text, how to say it)
    "l1": ("这个假，是谁批的？", "冷冷地质问，压着火，尾音不上扬，停顿明显。"),
    "l2": ("行，明天放假。", "沉默之后松口，面无表情，平静干脆，还是很严肃。"),
    "l3": ("这位新员工，留下。", "转身前丢下一句，不容置疑，最后两个字重而短。"),
}
VOICES = {   # key: (speaker id, Chinese name, speech rate)
    "huzi2": ("ICL_uranus_zh_male_huzishushu_tob", "胡子叔叔（收着演）", 15),
    "huzi": ("ICL_uranus_zh_male_huzishushu_tob", "胡子叔叔", 0),
    "baqi": ("zh_male_baqiqingshu_uranus_bigtts", "霸气青叔", -8),
    "yuanbo": ("zh_male_yuanboxiaoshu_uranus_bigtts", "渊博小叔", -5),
    "chunhou": ("ICL_uranus_zh_male_chunhoudiyin_tob", "醇厚低音", -5),
    "gaoleng": ("zh_male_gaolengchenwen_uranus_bigtts", "高冷沉稳", -5),
    "liufei": ("zh_male_liufei_uranus_bigtts", "刘飞", -8),
}
PICK = {"a": "gaoleng", "b": "chunhou", "c": "huzi2"}
CHOSEN = "gaoleng"
PAUSE = {"l3": .5}        # an afterthought on the way out: no long stop after the first words
CAND = A.SRC / "candidates"
LEVEL = -19.0   # average phone loudness while speaking; the most prominent sound in the game


def tts(speaker, text, context, rate, out):
    assert not any(b in text + context for b in BANNED)
    if out.exists():
        return "cached"
    e = A.env()
    ap = {"format": "mp3", "sample_rate": 24000, "bit_rate": 128000}
    if rate:
        ap["speech_rate"] = rate
    body = {"user": {"uid": "audition"}, "req_params": {"text": text, "speaker": speaker, "audio_params": ap,
            "additions": json.dumps({"context_texts": [context], "disable_default_bit_rate": True}, ensure_ascii=False)}}
    h = {"X-Api-App-Id": e["VOLC_TTS_APPID"], "X-Api-Access-Key": e["VOLC_TTS_ACCESS_TOKEN"], "X-Api-Resource-Id": "seed-tts-2.0",
         "X-Api-Request-Id": str(uuid.uuid4()), "Content-Type": "application/json", "X-Control-Require-Usage-Tokens-Return": "text_words"}
    req = urllib.request.Request(e["VOLC_TTS_ENDPOINT"], data=json.dumps(body, ensure_ascii=False).encode(), headers=h, method="POST")
    raw, http = b"", None
    for k in range(8):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                raw, http = r.read(), r.status
            break
        except urllib.error.HTTPError as ex:
            raw, http = ex.read(), ex.code
            break
        except urllib.error.URLError as ex:   # handshake failures only: nothing was sent, nothing was billed
            if not any(w in str(ex) for w in ("SSL", "EOF", "refused")):
                raise
            time.sleep(2 + k)
    chunks, last = [], {}
    for line in raw.decode("utf-8", "replace").splitlines():
        line = line.strip().removeprefix("data:").strip()
        try:
            last = json.loads(line)
        except ValueError:
            continue
        if last.get("code") == 0 and last.get("data"):
            chunks.append(base64.b64decode(last["data"]))
    au = b"".join(chunks); ok = last.get("code") == 20000000 and len(au) > 1000
    A.log({"kind": "tts", "speaker": speaker, "text": text, "rate": rate, "http": http, "code": last.get("code"), "ok": ok,
           "text_words": (last.get("usage") or {}).get("text_words"), "message": None if ok else A.scrub(str(last.get("message"))[:200])})
    if not ok:
        return "FAILED " + A.scrub(str(last.get("message"))[:160])
    out.write_bytes(au)
    return "ok"


def tighten(x, longest):
    """Shorten pauses inside a line to `longest` seconds."""
    e = env_db(x); quiet = e < e.max() - 34; keep = np.ones(len(x), bool); i = 0
    while i < len(quiet):
        j = i
        while j < len(quiet) and quiet[j]:
            j += 1
        if (j - i) * .01 > longest and i > 0 and j < len(quiet):
            mid, cutlen = (i + j) // 2, (j - i) - int(longest * 100)
            keep[(mid - cutlen // 2) * 441:(mid - cutlen // 2 + cutlen) * 441] = False
        i = max(j, i + 1)
    return x[keep]


def master(src, dst, longest=None):
    x = filt(decode(src), 75, 11000, 3, ((180, -2, 1.2), (1500, 2, 1.6), (3200, 3, 1.4)))   # lift what a phone speaker can play
    e = env_db(x); on = np.where(e > e.max() - 42)[0]
    x = x[max(0, int((on[0] * .01 - .04) * SR)):int((on[-1] * .01 + .14) * SR)]
    x = tighten(x, longest) if longest else x
    e = env_db(x); act = np.repeat(e > e.max() - 25, 441)[:len(x)]
    v = x[:len(act)][act]
    for _ in range(3):   # speech has high peaks: gain, limit, measure again
        x = limit(x * 10 ** ((LEVEL - loud_mean(v)) / 20), .84); v = x[:len(act)][act]
    x = fade(x, .01, .06)
    write_mp3(x, dst, 80)
    return round(len(x) / SR, 2), round(loud_mean(v), 1)


def make(vk, lk, dst, lines=LINES):
    sp, _, rate = VOICES[vk]; text, how = lines[lk]
    raw = A.SRC / "boss" / f"{vk}_{lk}_{abs(hash_text(text + how + str(rate))) % 10 ** 6:06d}.mp3"
    st = tts(sp, text, (PLAIN if vk == "huzi2" else TONE) + how, rate, raw)
    return f"{vk}_{lk}", st, master(raw, dst, PAUSE.get(lk) if lines is FINAL else None) if raw.exists() else None


def hash_text(s):
    import zlib
    return zlib.crc32(s.encode())


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["audition"]:
        d = A.SRC / "boss" / "mastered"; d.mkdir(parents=True, exist_ok=True)
        jobs = [(v, l, d / f"{v}_{l}.mp3") for v in (a[1].split(",") if len(a) > 1 else VOICES) for l in LINES]
    elif a[:1] == ["candidates"]:        # the three voices offered to the author: boss_a, boss_b, boss_c
        jobs = [(v, l, CAND / f"boss_{k}_{l}.mp3") for k, v in PICK.items() for l in LINES]
    elif a[:1] == ["final"]:
        jobs = [(a[1] if len(a) > 1 else CHOSEN, l, OUT / f"boss_{l}.mp3", FINAL) for l in FINAL]
    else:
        raise SystemExit(__doc__)
    with ThreadPoolExecutor(4) as ex:
        for r in ex.map(lambda j: make(*j), jobs):
            print(*r, flush=True)
