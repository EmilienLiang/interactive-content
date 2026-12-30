#!/usr/bin/env python3
"""画构图草图（灰阶色块），作为香蕉 3 的构图参考图。坐标用设计尺寸 390x844，画布是 9:16（两侧各多 42.4）。"""
from pathlib import Path
from PIL import Image, ImageDraw
OUT = Path(__file__).resolve().parent.parent / "assets_src/scenes/layout"; OUT.mkdir(parents=True, exist_ok=True)
K = 1920 / 844; OX = (1080 / K - 390) / 2
def P(*pts): return [((x + OX) * K, y * K) for x, y in pts]
def new(bg): im = Image.new("RGB", (1080, 1920), bg); return im, ImageDraw.Draw(im)
WALL, FLOOR, WOOD, DARK, LIGHT = (205, 191, 173), (176, 141, 102), (150, 110, 70), (90, 80, 72), (238, 236, 232)
# 工位全景：地平线 y=330，后墙地线 y=430
im, d = new(WALL)
d.polygon(P((-50, 430), (440, 430), (440, 844), (-50, 844)), fill=FLOOR)
d.rectangle(P((246, 108), (384, 430)), fill=(172, 128, 86)); d.rectangle(P((362, 278), (376, 290)), fill=DARK)
d.polygon(P((-50, 322), (228, 322), (240, 334), (-50, 334)), fill=WOOD); d.rectangle(P((-50, 334), (240, 350)), fill=(128, 92, 58))
d.rectangle(P((214, 350), (230, 640)), fill=(128, 92, 58)); d.rectangle(P((-50, 350), (-6, 640)), fill=(128, 92, 58))
d.rectangle(P((40, 196), (206, 312)), fill=(60, 60, 64)); d.rectangle(P((46, 202), (200, 306)), fill=LIGHT)
d.polygon(P((40, 312), (206, 312), (214, 330), (32, 330)), fill=(170, 170, 174))
im.save(OUT / "office.png")
# 笔记本：屏幕 + 键盘
im, d = new((190, 172, 150))
d.polygon(P((-50, 520), (440, 520), (440, 844), (-50, 844)), fill=FLOOR)
d.rectangle(P((10, 52), (380, 506)), fill=(40, 40, 44)); d.rectangle(P((20, 64), (370, 494)), fill=LIGHT)
d.polygon(P((14, 506), (376, 506), (424, 828), (-34, 828)), fill=(186, 188, 192))
d.polygon(P((34, 530), (356, 530), (384, 716), (6, 716)), fill=(48, 48, 52)); d.polygon(P((130, 736), (260, 736), (270, 812), (120, 812)), fill=(168, 170, 174))
im.save(OUT / "laptop.png")
# 培训室
im, d = new(WALL)
d.polygon(P((-50, 440), (440, 440), (440, 844), (-50, 844)), fill=FLOOR); d.rectangle(P((-50, 428), (440, 440)), fill=(228, 220, 208))
im.save(OUT / "train.png")
# 证件照
im, d = new((240, 239, 237))
d.rectangle(P((-50, 0), (30, 700)), fill=(196, 184, 170)); d.rectangle(P((360, 0), (440, 700)), fill=(196, 184, 170))
d.polygon(P((-50, 60), (42, 90), (42, 300), (-50, 330)), fill=(255, 255, 255)); d.polygon(P((440, 60), (348, 90), (348, 300), (440, 330)), fill=(255, 255, 255))
d.ellipse(P((92, 556), (298, 596)), fill=WOOD); d.polygon(P((112, 588), (128, 590), (118, 690), (102, 690)), fill=WOOD); d.polygon(P((278, 588), (262, 590), (272, 690), (288, 690)), fill=WOOD)
im.save(OUT / "photo.png")
# 大门
im, d = new(WALL)
d.polygon(P((78, 430), (312, 430), (470, 844), (-80, 844)), fill=FLOOR)
d.rectangle(P((78, 120), (312, 430)), fill=(255, 206, 130)); d.rectangle(P((60, 110), (78, 446)), fill=DARK); d.rectangle(P((312, 110), (330, 446)), fill=DARK)
im.save(OUT / "door.png")
