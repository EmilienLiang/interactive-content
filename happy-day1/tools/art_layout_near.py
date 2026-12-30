#!/usr/bin/env python3
"""第 5 环笔记本近景的构图参考图：屏幕按 16:10 算，比手机画面宽，左右出画；键盘是正常的六排。坐标用设计尺寸，画布 9:16（两侧各多 42.4）。"""
from pathlib import Path
from PIL import Image, ImageDraw
R = Path(__file__).resolve().parent.parent
Z = 2; K = 1920 / 844 * Z; OX = (1080 * Z / K - 390) / 2
im = Image.new("RGB", (1080 * Z, 1920 * Z), (196, 180, 160)); d = ImageDraw.Draw(im)
P = lambda *p: [((x + OX) * K, y * K) for x, y in p]
SH, SW = 310, 496; TOP = 96; BOT = TOP + SH            # 屏幕 496 x 310
d.rounded_rectangle(P((195 - SW / 2 - 10, TOP - 12), (195 + SW / 2 + 10, BOT + 24)), 16 * K, fill=(26, 26, 28))
d.rectangle(P((195 - SW / 2, TOP), (195 + SW / 2, BOT)), fill=(236, 236, 236))
d.rectangle(P((-60, BOT + 14), (450, BOT + 22)), fill=(14, 14, 16))
# 机身平面的透视：v 从键盘后沿 0 到前沿 1，y 和放大倍数同时变
Y0, Y1, S0, S1 = 440, 628, 1.0, 1.2
def at(u, v): w = 1 / (1 / S0 + (1 / S1 - 1 / S0) * v); return 195 + u * w, Y0 + (Y1 - Y0) * v * w / S1
d.polygon(P((-60, BOT + 22), (450, BOT + 22), (450, 900), (-60, 900)), fill=(190, 191, 194))
PIT = 31; N = 14.5; L = -N * PIT / 2
def quad(u0, u1, v0, v1, c): d.polygon(P(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)), fill=c)
quad(L - 6, -L + 6, -.02, 1.02, (120, 121, 124))
rows = [[1.04] * 13 + [.98], [1] * 13 + [1.5], [1.5] + [1] * 13, [1.8] + [1] * 11 + [1.7], [2.3] + [1] * 10 + [2.2], [1, 1, 1, 1.25, 5.2, 1.25, 1, 1, 1, .8]]
hs = [.12, .176, .176, .176, .176, .176]; v = 0
for r, h in zip(rows, hs):
    u = L; k = N / sum(r)
    for w in r: quad(u + 2.2, u + w * k * PIT - 2.2, v + .012, v + h - .012, (44, 44, 48)); u += w * k * PIT
    v += h
quad(-80, 80, 1.09, 1.72, (180, 181, 185))
d.rectangle(P((-60, 818), (450, 826)), fill=(120, 121, 124)); d.rectangle(P((-60, 826), (450, 900)), fill=(172, 132, 90))
im.resize((1080, 1920), Image.LANCZOS).save(R / "assets_src/scenes/layout/laptop_near.png")
