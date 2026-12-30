#!/usr/bin/env python3
"""生成 audition/scenes.html：按 assets/scenes/meta.json 的站位把小狗和物件摆到背景上。单文件，可离线打开。"""
import base64, json
from pathlib import Path
R = Path(__file__).resolve().parent.parent
M = json.loads((R / "assets/scenes/meta.json").read_text(encoding="utf-8"))
S, PR, EX = R / "assets/scenes", R / "assets/props", R / "assets_src/scenes/extra"
used = {}
def src(name, path):
    used.setdefault(name, "data:image/webp;base64," + base64.b64encode(Path(path).read_bytes()).decode()); return name
from PIL import Image
def dim(p): return Image.open(p).size
DOGW, DOGFX = (1934 - 140) / 1848, (858 - 140) / (1934 - 140)
def box(cls, x, y, w, h, extra=""):
    return f'<i class="im {cls}" style="left:{x/3.9:.3f}%;top:{y/8.44:.3f}%;width:{w/3.9:.3f}%;height:{h/8.44:.3f}%;{extra}"></i>'
def dog(p, shadow=True, z=3):
    s = p["size"]; o = ""
    if shadow: o += f'<i class="sh" style="left:{(p["x"]-.5*s)/3.9:.3f}%;top:{(p["y"]-.13*s)/8.44:.3f}%;width:{1.12*s/3.9:.3f}%;height:{.2*s/8.44:.3f}%;z-index:{z}"></i>'
    src("dog", R / "qa/scenes/dog.webp")
    return o + box("dog", p["x"] - DOGFX * DOGW * s, p["y"] - s, DOGW * s, s, f"z-index:{z}")
def prop(key, cx, bottom, w=None, h=None, path=None, z=2, center=False, sh=False, extra=""):
    p = path or PR / f"{key}.webp"; W, H = dim(p); src(key, p)
    if w: h = w * H / W
    else: w = h * W / H
    t = bottom - h / 2 if center else bottom - h
    o = f'<i class="sh" style="left:{(cx-.5*w)/3.9:.3f}%;top:{(bottom-.06*w)/8.44:.3f}%;width:{1.1*w/3.9:.3f}%;height:{.13*w/8.44:.3f}%;z-index:1"></i>' if sh else ""
    return o + box(key, cx - w / 2, t, w, h, f"z-index:{z};{extra}")
def stage(bg, inner, path=None):
    src(bg, path or S / f"{bg}.webp"); return f'<div class="stage {bg}">{inner}</div>'
paper = lambda p: f'<b class="paper" style="left:{p["x"]/3.9:.2f}%;top:{p["y"]/8.44:.2f}%;width:{p["w"]/3.9:.2f}%;height:{p["h"]/8.44:.2f}%"></b>'

def rect(q, color="#f3efe6"): return f'<b class="slide" style="left:{q["x"]/3.9:.2f}%;top:{q["y"]/8.44:.2f}%;width:{q["w"]/3.9:.2f}%;height:{q["h"]/8.44:.2f}%"></b>'
D = M["bg_desk"]; T = M["bg_train"]; O = M["bg_office"]
desk = stage("bg_desk", paper(D["paper"]) + prop("inkpad", D["inkpad"]["x"], D["inkpad"]["y"], w=D["inkpad"]["w"], center=True) + dog(D["happy"], False))
photo = stage("bg_photo", dog(M["bg_photo"]["happy"], True))
trainA = stage("bg_train", rect(T["screen"]) + prop("stool", T["stool"]["x"], T["stool"]["y"], w=T["stool"]["w"], sh=True) + prop("cabinet", T["cabinet"]["x"], T["cabinet"]["y"], w=T["cabinet"]["w"], sh=True) + dog(T["happy"]))
trainB = stage("bg_train_B", rect(T["screen"]) + prop("stool_B", 92, 650, w=142, path=EX / "stool_B.webp", sh=True) + prop("cabinet_B", 300, 650, w=152, path=EX / "cabinet_B.webp", sh=True) + dog({"x": 86, "y": 580, "size": 150}), R / "assets_src/scenes/bg_train_B.webp")
laptop = stage("bg_laptop", "".join(prop("paw_red", x, y, w=30, center=True, extra=f"transform:rotate({r}deg) scaleY(.8)") for x, y, r in ((62, 600, -12), (318, 640, 14), (330, 560, 4))) + dog(M["bg_laptop"]["happy"]))
ms = O["mess"]
messy = "".join(prop("paw_red", x, y, w=(17, 17, 30)[i], center=True, extra="" if i < 2 else "transform:scaleY(.5)") for i, (x, y) in enumerate(ms["paw"])) + "".join(prop(f"paper{i+1}", x, y, w=(84, 96, 112)[i], center=True) for i, (x, y) in enumerate(ms["paper"])) + "".join(prop("crumbs", x, y, w=w, center=True) for (x, y), w in zip(ms["crumbs"], (58, 40, 74)))
mat = prop("mat", O["mat"]["x"], O["mat"]["y"], w=O["mat"]["w"], center=True, z=1)
office1 = stage("bg_office", mat + messy + dog(O["happy"]))
B = O["boss"]; H = O["bossHand"]
office2 = stage("bg_office", mat + prop("boss_legs", B["x"], B["y"], h=B["h"], sh=False, z=3) + dog(O["happyBoss"], z=4) + prop("boss_hand", H["palm"][0] + (.5 - H["palmInImage"][0]) * H["w"], H["palm"][1] + (1 - H["palmInImage"][1]) * H["h"], h=H["h"], z=5))
door = stage("bg_door", dog(M["bg_door"]["happy"]))
NAMES = [("stool", "小木板凳"), ("cabinet", "零食柜"), ("cabinet_front", "零食柜前脸遮挡层"), ("boss_legs", "老板的下半身"), ("boss_hand", "老板的手"), ("inkpad", "印泥盒"), ("jerky", "鸡肉干"), ("paw_red", "红爪印"), ("crumbs", "饼干渣"), ("paper1", "散落文件一"), ("paper2", "散落文件二"), ("paper3", "散落文件三"), ("mat", "小狗垫子")]
props = "".join(f'<figure class="pf"><div><i class="{src(k, PR / (k + ".webp"))}"></i></div><figcaption>{n}</figcaption></figure>' for k, n in NAMES)
fig = lambda st, t, s="": f'<figure class="ph">{st}<figcaption><strong>{t}</strong>{("<span>" + s + "</span>") if s else ""}</figcaption></figure>'
body = f"""
<header><h1>场景试看</h1><p>小狗用的是原画抠图，只用来看大小和光线，正式版会换成会动的模型。</p></header>
<section><h2>先选一个画风</h2><div class="two">{fig(trainA, "方案 A　写实办公室", "真实的办公室照片质感，和小狗原画同一种光。其余五张背景已经按这个做完。")}{fig(trainB, "方案 B　黏土玩具屋", "像把真的小狗放进了一个手工微缩模型，更滑稽。选这个的话，其余五张要按这个画风重做。")}</div></section>
<section><h2>方案 A 的其他场景</h2><div class="grid">{fig(desk, "办手续、签合同", "中间的空白纸由程序画")}{fig(photo, "拍工牌照", "白狗坐在白布前")}{fig(laptop, "全员群事故", "空白屏幕里由程序画聊天窗口")}{fig(office1, "老板来之前", "九处残局的摆法示意")}{fig(office2, "老板来了")}{fig(door, "打卡下班", "正式版这里是小狗跑出去的背影")}</div></section>
<section><h2>小物件</h2><div class="props">{props}</div></section>"""
css = "".join(f".{k}{{background-image:url({v})}}" for k, v in used.items())
html = f"""<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>场景试看</title><style>
*{{box-sizing:border-box;margin:0}}body{{font:16px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;background:#ece7de;color:#2c2722;padding:40px 20px 80px}}
header,section{{max-width:1120px;margin:0 auto 56px}}h1{{font-size:30px}}h2{{font-size:20px;margin-bottom:18px}}header p{{color:#6d645a;margin-top:6px}}
.two{{display:grid;grid-template-columns:repeat(2,minmax(0,390px));gap:32px;justify-content:center}}.grid{{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:32px 28px}}
.stage{{position:relative;width:100%;aspect-ratio:390/844;overflow:hidden;border-radius:26px;background-size:cover;background-position:center;box-shadow:0 10px 30px #4a3a2a38}}
.im{{position:absolute;background-size:100% 100%;background-repeat:no-repeat}}.sh{{position:absolute;background:radial-gradient(closest-side,#2a170a8c,#2a170a40 55%,#2a170a00)}}
.paper{{position:absolute;background:#faf6ec;border-radius:3px;box-shadow:3px 5px 14px #3a220f59}}.slide{{position:absolute;background:#f6f3ec;border-radius:3px;box-shadow:0 0 34px #fff6}}
figcaption{{padding:12px 4px 0}}figcaption strong{{display:block}}figcaption span{{color:#6d645a;font-size:14px}}
.props{{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:20px}}.pf div{{aspect-ratio:1;border-radius:16px;background:linear-gradient(120deg,#b08f6d 50%,#7f8f7d 50%);padding:14px}}.pf i{{display:block;width:100%;height:100%;background-size:contain;background-position:center;background-repeat:no-repeat}}.pf figcaption{{text-align:center;font-size:14px;padding-top:8px}}
@media(max-width:600px){{body{{padding:24px 14px 60px}}.two{{gap:12px}}.grid{{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 12px}}.stage{{border-radius:16px}}}}
{css}</style></head><body>{body}</body></html>"""
(R / "audition").mkdir(exist_ok=True); (R / "audition/scenes.html").write_text(html, encoding="utf-8"); print("scenes.html", round(len(html) / 1e6, 2), "MB")
