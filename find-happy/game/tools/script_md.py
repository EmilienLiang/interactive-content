#!/usr/bin/env python3
"""把 story.json 导出成一份给人读的定稿剧本。 python3 tools/script_md.py > script/script_final.md"""
import json
from pathlib import Path
s = json.loads((Path(__file__).resolve().parent.parent / "script/story.json").read_text(encoding="utf-8"))
cast = s["cast"]; out = []; total = 0
G = {"tap": "点按", "hold": "长按", "swipe_up": "上滑", "swipe_down": "下滑", "swipe_left": "左滑", "swipe_right": "右滑"}
K = {"narr": "旁白", "thought": "心声"}
def line(l, who=None, pad=""):
    global total
    total += len(l["text"]); tag = f"语音·{cast[who]['name']}" if who else K.get(l.get("kind"), "旁白")
    out.append(f"{pad}- **[{tag}]** {l['text']}")
def steps(flow, pad=""):
    for st in flow:
        t = st["t"]
        if t == "card": out.append(f"\n## {st.get('kick','').replace(' ','')} · {st['title']}\n\n*{st.get('sub','')}*\n")
        elif t == "scene": out.append(f"{pad}- 〔场景〕{st['id']}：{s['scenes'][st['id']].get('chapter','') or '开场'}")
        elif t == "line": line(st, None, pad)
        elif t == "witness":
            for l in st["lines"]: line(l, st["who"], pad)
        elif t == "act": out.append(f"{pad}- 〔玩家·{G.get(st.get('gesture','tap'))}〕{st['label']}")
        elif t == "wipe": out.append(f"{pad}- 〔玩家·擦拭〕{st['label']}")
        elif t == "happy" and st.get("action"): out.append(f"{pad}- 〔Happy〕{st['action']}")
        elif t == "explore":
            out.append(f"{pad}- 〔调查〕{st.get('hint','')}")
            for h in st["hotspots"]:
                out.append(f"{pad}  - **{h['title']}**" + (f" → 线索「{h['clue']['name']}」：{h['clue']['desc']}" if h.get("clue") else ""))
                for l in h.get("lines", []): line(l, None, pad + "    ")
        elif t == "clue": out.append(f"{pad}- 〔线索〕{st['clue']['name']}：{st['clue']['desc']}")
        elif t == "puzzle":
            out.append(f"{pad}- 〔谜题·{st.get('tab','')}〕{st['title']} —— {st['ask']}")
            for c in st["cards"]: out.append(f"{pad}  - {c.get('small','')}：{c['text']}")
            ans = st["answer"]; names = {c["id"]: c.get("small", c["text"]) for c in st["cards"]}
            out.append(f"{pad}  - 答案：" + (" → ".join(names[a] for a in ans) if isinstance(ans, list) else names[ans]) + f"；答对：{st.get('ok','')}")
        elif t == "choice":
            out.append(f"{pad}- 〔选择〕{st.get('ask','')}")
            for o in st["opts"]: out.append(f"{pad}  - 「{o['label']}」"); steps(o.get("steps", []), pad + "    ")
        elif t == "invite":
            out.append(f"\n## 邀请卡\n\n- 抬头：{st['kick'].replace(' ','')}\n- 标题：{st['title']}\n- 日期与地点：{st['date']} · {st['place']}\n- 正文：{st['body']}\n- 按钮：「{st['yes']}」 / 「{st['no']}」\n- 选「{st['no']}」之后：")
            steps(st.get("onNo", []), "  "); out.append("  - 邀请卡再次弹出")
        elif t == "final": out.append(f"\n## 接受之后\n\n- {st['title']}\n- " + st["body"].replace("\n", " ") + f"\n- {st.get('foot','')}")
steps(s["flow"])
m = s["meta"]
print(f"# 《{m['title']}》定稿剧本\n\n> {m['sub']}。原稿由 Gemini 4 Neon（High）撰写（见 script_v1.md），此版为按引擎能力改编后的执行稿，由 script/story.json 自动导出。\n\n## 人物\n")
for c in cast.values(): print(f"- **{c['name']}**：{c['role']}（只闻其声）")
print("- **我**：第一人称，隔着屏幕查案的人。只在两句电话里被称作「金大牙叔叔」\n- **Happy**：白色马尔济斯，贪吃、黏人、会握手\n\n## 序章")
print("\n".join(out)); print(f"\n---\n配音台词合计约 {total} 字（含标点）。")
