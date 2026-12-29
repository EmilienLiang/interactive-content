#!/usr/bin/env python3
"""配音盲听质检：把成品配音逐条送给听音模型，拿回转写和听感描述，再和定稿对照。
  python3 tools/vo_listen.py run [--only id1,id2] [--force] [--tag x]   # 调模型，结果缓存在 qa/vo_listen/<id>[.tag].json
  python3 tools/vo_listen.py report                                     # 对照表 -> qa/vo_listen/report.json，并打印
  python3 tools/vo_listen.py file <a.mp3> [<b.mp3> ...] --name x [--passes 2]   # 任意文件（比较备选稿），结果 qa/vo_listen/alt/<x>_<文件名>_p<k>.json
  python3 tools/vo_listen.py ask [--only id1,id2] [--passes 2] [--tag x]  # 直接问读音（多音字、时间、日期，转写看不出来的），结果 qa/vo_listen/ask/<id>[.tag]_p<k>.json
调用、密钥读取都沿用 tools/voice_audition.py 的 gem_call（不改那个文件，只换提示词）。
盲听：模型只拿到音频，不知道台词原文、角色和语气要求；对照在本地做。
"""
import difflib, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import voice_audition as va  # noqa: E402

OUT = ROOT / "qa/vo_listen"
PROMPT = """你是一位严格的配音质检员。下面附了一段中文配音，请只凭你实际听到的声音作答，不要猜测台词出处。

请输出严格的 JSON（不要 Markdown，不要多余文字），字段如下：
{
 "transcript": "逐字转写你听到的原话。数字、时间按听到的读法用汉字写（听到「八点四十五」就写「八点四十五」，听到「八零八」就写「八零八」）；英文单词照听到的写英文",
 "english_words": [{"word": "听到的英文单词", "sounded_like": "它实际听起来像什么（用汉字或拼音描述）", "natural": true}],
 "gender": "female 或 male 或 unclear",
 "age_low": 整数, "age_high": 整数,
 "timbre": ["三个中文音色形容词"],
 "pace": "slow 或 medium 或 fast",
 "delivery": "一句话描述语气和情绪",
 "emotion_tags": ["二到四个情绪或语气词"],
 "naturalness": 0到10的数,
 "clarity": 0到10的数,
 "robotic": true 或 false,
 "clipped_start": true 或 false,
 "clipped_end": true 或 false,
 "artefacts": ["电子杂音、断裂、剪辑痕迹、怪异停顿、机械感等；没有就给空数组"],
 "misread": ["听起来读错、吞字、多音字读错、含糊不清的词；没有就给空数组"],
 "long_pauses": ["句中不自然的长停顿出现在哪两个词之间；没有就给空数组"],
 "storyteller": 0到10的数，说书、讲故事、播音腔、舞台腔的程度（0 是像坐在身边的人平常说话，10 是很重的说书或播音腔）
}
"""
# 直接问读音：转写看不出来的多音字、时间和日期的读法。不是盲听（要指出问的是哪个字），所以单独存放，不混进盲听结果
ASK_PROMPT = """你是普通话正音老师。下面附了一段中文配音。请只凭你实际听到的声音回答下面的问题，不要按字典或常识猜。
{questions}
请输出严格的 JSON（不要 Markdown，不要多余文字）：{{"answers": {{{keys}}}, "evidence": "一句话说明你听到的是什么音"}}
"""
ASK = {
    "f11": [("de", "这句里「得你亲自走进去」的「得」，实际读音是哪一个：děi、dé、de、听不清。只能填其中一个。")],
    "p03": [("zhua", "「右前爪」的「爪」，实际读音是哪一个：zhuǎ、zhǎo、听不清。只能填其中一个。")],
    "f03": [("zhua", "「右前爪」的「爪」，实际读音是哪一个：zhuǎ、zhǎo、听不清。只能填其中一个。")],
    "b03": [("zhua", "「右爪印」的「爪」，实际读音是哪一个：zhuǎ、zhǎo、听不清。只能填其中一个。")],
    "a06": [("time", "「门锁小票停在」后面说的时间，按听到的读法逐字用汉字写出来（听到「九点零五」就写「九点零五」）。")],
    "b05": [("time", "「便签」后面说的时间，按听到的读法逐字用汉字写出来（听到「九点零五」就写「九点零五」）。")],
    "f06": [("date", "「台历卡写着」后面说的内容，按听到的读法逐字用汉字写出来。")],
}
ASK_EXPECT = {"f11": {"de": "děi"}, "p03": {"zhua": "zhuǎ"}, "f03": {"zhua": "zhuǎ"}, "b03": {"zhua": "zhuǎ"},
              "a06": {"time": "八点四十五"}, "b05": {"time": "八点五十"}, "f06": {"date": "十二月三十一号"}}
ROLE_EXPECT = {"spring": ("female", "成熟女性 约32到45岁"), "zhou": ("male", "偏老男性 约48到62岁"),
               "mo": ("male", "青年男性 约20到30岁"), "narr": ("male", "低沉男声旁白")}
CN = dict(zip("0123456789", "零一二三四五六七八九"))


def lines():
    story = json.loads((ROOT / "script/story.json").read_text(encoding="utf-8"))
    out = []

    def walk(o, who=None):
        if isinstance(o, dict):
            if o.get("t") == "witness": who = o.get("who")
            if "id" in o and "text" in o and ("kind" in o or who) and "small" not in o:
                role = who if (who and o.get("kind", "speech") == "speech") else "narr"
                out.append({"id": o["id"], "role": role, "text": o["text"], "say": o.get("say", o["text"]), "tone": o.get("tone")})
            for k, v in o.items():
                if k != "cards": walk(v, who)
        elif isinstance(o, list):
            for v in o: walk(v, who)
    walk(story["flow"])
    return out


def norm(s):
    s = s.lower()
    s = "".join(CN.get(c, c) for c in s)
    return re.sub(r"[\s，。！？、；：,.!?;:“”\"'‘’「」…—\-]", "", s)


def call(job):
    l, tag, force = job
    p = OUT / (l["id"] + (("." + tag) if tag else "") + ".json")
    if p.exists() and not force:
        o = json.loads(p.read_text(encoding="utf-8"))
        if "result" in o: return l["id"], "cached"
    va.PROMPT = PROMPT
    o = va.gem_call(ROOT / "assets/vo" / (l["id"] + ".mp3"))
    if "error" in o:
        o = va.gem_call(ROOT / "assets/vo" / (l["id"] + ".mp3"))
    p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
    return l["id"], ("ok" if "result" in o else o["error"][:160])


def cmd_run(only, force, tag):
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [(l, tag, force) for l in lines() if not only or l["id"] in only]
    with ThreadPoolExecutor(6) as ex:
        for i, st in ex.map(call, jobs):
            print(i, st, flush=True)


def cmd_report():
    rows = []
    for l in lines():
        p = OUT / (l["id"] + ".json")
        if not p.exists(): rows.append({"id": l["id"], "missing": True}); continue
        o = json.loads(p.read_text(encoding="utf-8"))
        r = o.get("result") or {}
        heard = r.get("transcript", "")
        sim = difflib.SequenceMatcher(None, norm(l["say"]), norm(heard)).ratio()
        diff = [(op, norm(l["say"])[a1:a2], norm(heard)[b1:b2]) for op, a1, a2, b1, b2 in
                difflib.SequenceMatcher(None, norm(l["say"]), norm(heard)).get_opcodes() if op != "equal"]
        g, age = ROLE_EXPECT[l["role"]]
        rows.append({"id": l["id"], "role": l["role"], "say": l["say"], "heard": heard, "sim": round(sim, 3), "diff": diff,
                     "gender": r.get("gender"), "gender_ok": r.get("gender") == g, "age": [r.get("age_low"), r.get("age_high")], "age_expect": age,
                     "timbre": r.get("timbre"), "pace": r.get("pace"), "delivery": r.get("delivery"), "emotion": r.get("emotion_tags"),
                     "tone_note": l["tone"], "natural": r.get("naturalness"), "clarity": r.get("clarity"), "robotic": r.get("robotic"),
                     "clipped": [r.get("clipped_start"), r.get("clipped_end")], "artefacts": r.get("artefacts"), "misread": r.get("misread"),
                     "long_pauses": r.get("long_pauses"), "english": r.get("english_words"), "error": o.get("error")})
    (OUT / "report.json").write_text(json.dumps(rows, ensure_ascii=False, indent=1), encoding="utf-8")
    for x in rows:
        if x.get("missing"): print(x["id"], "MISSING"); continue
        print(f"{x['id']} {x['role']:6} sim {x['sim']:.2f} {x['gender']}{'' if x['gender_ok'] else '(!)'} {x['age']} {x['pace']} nat {x['natural']} "
              f"robot {x['robotic']} clip {x['clipped']} art {x['artefacts']} mis {x['misread']} pauses {x['long_pauses']}")
        print("    heard:", x["heard"])
        if x["diff"]: print("    diff:", x["diff"])
        print("    delivery:", x["delivery"], x["emotion"], "| note:", x["tone_note"], "| en:", x["english"])


def cmd_ask(only, passes, tag):
    d = OUT / "ask"; d.mkdir(parents=True, exist_ok=True)
    def one(job):
        i, k = job; p = d / f"{i}{('.' + tag) if tag else ''}_p{k}.json"
        qs = ASK[i]
        prompt = ASK_PROMPT.format(questions="\n".join(f"{n + 1}. {q}" for n, (_, q) in enumerate(qs)),
                                   keys=", ".join(f'"{key}": "答案"' for key, _ in qs))
        va.PROMPT = prompt
        o = va.gem_call(ROOT / "assets/vo" / (i + ".mp3"))
        if "error" in o: o = va.gem_call(ROOT / "assets/vo" / (i + ".mp3"))
        p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        ans = (o.get("result") or {}).get("answers") or {}
        ok = all(norm(str(ans.get(key, ""))) == norm(v) for key, v in ASK_EXPECT[i].items())
        return i, k, ans, ("OK" if ok else "CHECK"), (o.get("result") or {}).get("evidence") or o.get("error", "")[:160]
    jobs = [(i, k) for i in ASK if not only or i in only for k in range(1, passes + 1)]
    with ThreadPoolExecutor(1) as ex:   # 提示词放在模块变量里，一次只跑一个
        for i, k, ans, st, ev in ex.map(one, jobs):
            print(i, "p%d" % k, st, json.dumps(ans, ensure_ascii=False), "|", ev, flush=True)


def cmd_file(paths, name, passes):
    d = OUT / "alt"; d.mkdir(parents=True, exist_ok=True); va.PROMPT = PROMPT
    def one(job):
        path, k = job; p = d / f"{name}_{Path(path).stem}_p{k}.json"
        if p.exists() and "result" in json.loads(p.read_text(encoding="utf-8")): return p.name, "cached"
        o = va.gem_call(path)
        if "error" in o: o = va.gem_call(path)
        p.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8"); return p.name, ("ok" if "result" in o else o["error"][:160])
    with ThreadPoolExecutor(6) as ex:
        for f, st in ex.map(one, [(x, k) for x in paths for k in range(1, passes + 1)]):
            print(f, st, flush=True)


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a or a[0] not in ("run", "report", "file", "ask"):
        print(__doc__); sys.exit(1)
    if a[0] == "run":
        cmd_run(set(a[a.index("--only") + 1].split(",")) if "--only" in a else None, "--force" in a,
                a[a.index("--tag") + 1] if "--tag" in a else "")
    elif a[0] == "ask":
        cmd_ask(set(a[a.index("--only") + 1].split(",")) if "--only" in a else None,
                int(a[a.index("--passes") + 1]) if "--passes" in a else 2, a[a.index("--tag") + 1] if "--tag" in a else "")
    elif a[0] == "file":
        paths = [x for x in a[1:] if x.endswith(".mp3")]
        cmd_file(paths, a[a.index("--name") + 1] if "--name" in a else "alt", int(a[a.index("--passes") + 1]) if "--passes" in a else 2)
    else:
        cmd_report()
