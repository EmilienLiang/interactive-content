#!/usr/bin/env python3
"""把调好色的姿势图拆成可绑定的图层，打成一张图集，并把图层表写进 src/happy/poses/<姿势>.js 的标记之间。

  python tools/pose_layers.py [creep run eat trot back] [--debug 目录]

坐标一律是「工作坐标」：正面坐姿高度 = 720 像素，y 向下，原点在裁切框左上角。
毛边蒙版：多边形 + 沿指定边长出的一根根锥形毛束，所以图层分界看起来是毛，不是刀切的直线。
"""
import json, re, sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(ROOT / "tools")); import pose_grade as pg
G = ROOT / "assets_src/happy/poses/graded"
OUT = ROOT / "assets/happy/poses"
JS = ROOT / "src/happy/poses"
UNIT = 720
SS = 3

SRC = {  # 源图、裁切框、每 1 个坐姿高度对应的源像素
    "creep": ("creep_5a", (64, 312, 2246, 1478), 1400),
    "run": ("run_8b", (201, 209, 2194, 1389), 1200),
    "eat": ("eat_5a", (410, 62, 1602, 1960), 1950),
    "trot": ("trot_5a", (281, 292, 1473, 2139), 1620),
    "back": ("back_1_notail", (40, 140, 740, 1070), 830),       # 左右翻转以后的裁切框，见 load
}
FLIP = {"back_1", "back_1_notail"}


def load(name, src=None):
    src0, box, h = SRC[name]; src = src or src0; s = UNIT / h; im = Image.open(G / f"{src}.png")
    if src in FLIP: im = im.transpose(Image.FLIP_LEFT_RIGHT)            # 正面坐着时尾巴在画面右边，转过去之后应该在左边
    im = im.crop(box).convert("RGBa")
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS).convert("RGBA")
    return np.asarray(im).astype(np.float32)


def fur_mask(shape, poly, fur=(), feather=1.2, seed=7):
    """fur: [(起点序号, 终点序号, 毛长, 方向角度(度, 0=右 90=下), 抖动度数)]"""
    h, w = shape; m = np.zeros((h * SS, w * SS), np.uint8); rng = np.random.default_rng(seed)
    pts = np.array(poly, np.float32) * SS
    cv2.fillPoly(m, [np.round(pts).astype(np.int32)], 255, cv2.LINE_AA)
    n = len(pts)
    for i0, i1, L, ang, jit in fur:
        i = i0
        while i != i1:
            a, b = pts[i % n], pts[(i + 1) % n]; seg = np.linalg.norm(b - a); k = max(1, int(seg / (1.7 * SS)))
            for t in rng.random(k):
                p = a + (b - a) * t; th = np.radians(ang + rng.normal(0, jit)); d = np.array([np.cos(th), np.sin(th)])
                l = L * SS * (0.35 + 0.8 * rng.random() ** 1.5); bend = rng.normal(0, .22); q = p - d * 5 * SS; w0 = SS * (1.6 + 2.2 * rng.random())
                prev = q; steps = 9
                for j in range(1, steps + 1):
                    u = j / steps; th2 = th + bend * u; cur = q + np.array([np.cos(th2), np.sin(th2)]) * (l + 5 * SS) * u
                    cv2.line(m, tuple(np.round(prev * 8).astype(int).tolist()), tuple(np.round(cur * 8).astype(int).tolist()), 255, max(1, int(round(w0 * (1 - u) ** .8 + .6))), cv2.LINE_AA, 3)
                    prev = cur
            i = (i + 1) % n if i1 < n else i + 1
    m = cv2.resize(m, (w, h), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    return cv2.GaussianBlur(m, (0, 0), feather * .5) if feather else m


def ramp(shape, p0, p1):
    """从 p0（0）到 p1（1）的平滑渐变，用来让腿的上端化进身体里。"""
    h, w = shape; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); d = np.array(p1, np.float32) - p0
    t = np.clip(((xx - p0[0]) * d[0] + (yy - p0[1]) * d[1]) / (d @ d), 0, 1)
    return t * t * (3 - 2 * t)


def clone(img, poly, offset, feather=9):
    """用 offset 处的毛盖住 poly 区域（柔边），用来补被挡住或不好看的部位。"""
    h, w = img.shape[:2]; m = np.zeros((h, w), np.uint8); cv2.fillPoly(m, [np.array(poly, np.int32)], 255)
    m = cv2.GaussianBlur(m.astype(np.float32) / 255, (0, 0), feather)[..., None]
    M = np.float32([[1, 0, -offset[0]], [0, 1, -offset[1]]]); src = cv2.warpAffine(img, M, (w, h), borderMode=cv2.BORDER_REFLECT)
    low_d = cv2.GaussianBlur(img[..., :3], (0, 0), 30); low_s = cv2.GaussianBlur(src[..., :3], (0, 0), 30)
    s = src.copy(); s[..., :3] = np.clip(src[..., :3] - low_s + low_d * .35 + low_s * .65, 0, 255)
    out = img * (1 - m) + s * m; out[..., 3] = np.maximum(img[..., 3], m[..., 0] * 255)
    return out


def bleed(rgba):
    """把颜色往透明处铺开，避免缩放采样时出现黑边。"""
    a = rgba[..., 3:4] / 255; col = rgba[..., :3] * a; acc = col.copy(); wa = a.copy()
    for s in (1.5, 4, 12, 40, 120):
        c = cv2.GaussianBlur(col, (0, 0), s); w = cv2.GaussianBlur(a, (0, 0), s)[..., None]; k = (1 - np.clip(wa, 0, 1)) * np.clip(w * 60, 0, 1)
        acc += c / np.maximum(w, 1e-4) * k; wa = wa + k
    acc += (1 - np.clip(wa, 0, 1)) * 232
    out = rgba.copy(); keep = np.clip(a * 1.6, 0, 1); fill = acc / np.maximum(wa, 1e-3) if False else acc
    out[..., :3] = np.where(a > .55, rgba[..., :3], np.clip(fill, 0, 255) * (1 - keep) + rgba[..., :3] * keep); return out


def tail_layer(h_px, size=None):
    """单独生成的竖起来的尾巴，根部化开。返回 RGBA 浮点图。"""
    im = Image.open(ROOT / "assets_src/happy/poses/cand/tail_a.png").convert("RGBA"); a = np.asarray(im).astype(np.float32)
    a = pg.grade(a).astype(np.float32)
    l = a[..., :3].mean(2, keepdims=True); nl = np.where(l < 236, 236 - (236 - l) * .38, l); a[..., :3] = np.clip(a[..., :3] / np.maximum(l, 1) * nl, 0, 255); a[..., :3] = a[..., :3] * .6 + nl * np.array([1.006, 1, .99]) * .4
    y = np.arange(a.shape[0], dtype=np.float32); f = 1 - np.clip((y - 760) / 130, 0, 1); a[..., 3] *= (f * f * (3 - 2 * f))[:, None]
    a = a[60:900, 170:850]; s = h_px / 780
    b = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).convert("RGBa"); b = b.resize((round(b.width * s), round(b.height * s)), Image.LANCZOS).convert("RGBA")
    return np.asarray(b).astype(np.float32)


def lay(img, mask):
    o = img.copy(); o[..., 3] = o[..., 3] * mask; return o


def far_leg(q, p0, p1, k, dark=(.925, .912, .905)):
    """把近侧的一条腿复制成远侧的：以肩（胯）为基准平移、缩小、压暗。"""
    p = np.dstack([q[..., :3] * q[..., 3:4] / 255, q[..., 3]]); M = np.float32([[k, 0, p1[0] - k * p0[0]], [0, k, p1[1] - k * p0[1]]]); p = cv2.warpAffine(p, M, q.shape[1::-1], flags=cv2.INTER_AREA)
    p[..., :3] = p[..., :3] / np.maximum(p[..., 3:4], 1) * 255 * np.array(dark); return p.astype(np.float32)


# 背影的颜色对齐正面模型。数值是两边用同一个取景截图后，按部位量的毛色亮度分位（2 10 25 50 75 90 98）：左边是背影原来的，右边是要对到的。
# 头对正面的头；身体对正面的高光和中间调，正面腿缝里那些深阴影不算
TONE = {"head": ([165, 189, 205, 218, 227, 241, 252], [158, 197, 214, 226, 236.5, 247.5, 254]), "body": ([164, 194, 208, 218, 230, 241, 250], [160, 195, 211, 223, 235, 246, 253]), "tail": ([193, 203, 210, 221, 229, 234, 239], [193, 202, 212, 225, 235, 241, 246])}
# 正面的毛越暗越暖，亮处接近纯白：各亮度上的 红减绿、蓝减绿
WARM = np.array([[90, 14, -8], [152, 15, -8.5], [172, 14, -8.5], [187, 12, -7], [200, 10, -5.5], [210, 8, -4.5], [220, 6.5, -3.2], [230, 5, -2.6], [240, 4, -2], [249, 1.8, -1.8], [255, 0, 0]], np.float32)


def tone(l, part):
    a, b = TONE[part]; return np.interp(l, [0, 100, *a, 255], [0, 98, *b, 255])


def like_front(q, lift, curve):
    """亮度走 curve；颜色按亮度取正面那条冷暖关系，原图里局部的冷暖变化留一半。"""
    g = q[..., :3].mean(2); l = curve(np.where(g < 236, 236 - (236 - g) * lift, g)); d = q[..., [0, 2]] - q[..., 1:2]; ok = q[..., 3] > 250; c = np.zeros_like(d); xs = np.arange(130, 256, 12)
    for k in (0, 1):
        own = [np.mean(d[..., k][ok & (np.abs(g - x) < 9)]) if (ok & (np.abs(g - x) < 9)).sum() > 80 else np.nan for x in xs]; own = np.array(own); good = ~np.isnan(own); c[..., k] = np.interp(l, WARM[:, 0], WARM[:, k + 1]) + .5 * np.clip(d[..., k] - np.interp(g, xs[good], own[good]), -14, 14)
    o = q.copy(); G_ = l - (c[..., 0] + c[..., 1]) / 3; o[..., 0] = G_ + c[..., 0]; o[..., 1] = G_; o[..., 2] = G_ + c[..., 1]; o[..., :3] = np.clip(o[..., :3], 0, 255); return o.astype(np.float32)


def build(name):
    I = bleed(pg.defringe(load(name))); S = I.shape[:2]; L = []          # L: (名字, RGBA, 左上角偏移)
    if name == "creep":
        B = clone(I, [(372, 415), (385, 335), (440, 318), (505, 345), (520, 415), (450, 440)], (150, -92), 12)
        B = clone(B, [(370, 425), (395, 372), (500, 366), (556, 400), (556, 440), (460, 455)], (55, -95), 10)
        B = clone(B, [(672, 415), (672, 375), (722, 375), (722, 415)], (60, -45), 9)
        # 四条腿都用原画里最直、脚掌平放的那两条（近侧前腿和近侧后腿）；远侧两条是它们的复制，略小、略暗。原画的远侧前腿是抬着、手腕往后折的，动起来像折了脚，不用
        nh = lay(I, fur_mask(S, [(188, 462), (208, 395), (236, 300), (372, 300), (372, 420), (352, 446), (320, 480), (318, 580), (150, 580), (176, 500)], [(4, 7, 9, 75, 22), (0, 2, 10, 150, 22), (9, 10, 9, 165, 20)]) * ramp(S, (290, 318), (272, 414)))
        nf = lay(I, fur_mask(S, [(530, 400), (545, 300), (720, 300), (712, 415), (700, 450), (752, 540), (752, 600), (560, 600), (535, 470)], [(3, 4, 9, 70, 22)]) * ramp(S, (630, 312), (636, 408)))
        L.append(("farHind", far_leg(nh, (284, 346), (310, 344), .95), (0, 0))); L.append(("farFront", far_leg(nf, (636, 352), (662, 349), .95), (0, 0)))
        L.append(("tail", lay(I, fur_mask(S, [(0, 250), (150, 262), (215, 298), (285, 312), (285, 376), (234, 398), (194, 422), (162, 456), (140, 520), (0, 520)], [(4, 8, 30, 142, 24)])), (0, 0)))
        body = [(1122, 0), (0, 0), (0, 240), (150, 250), (205, 300), (214, 352), (206, 402), (222, 424), (300, 432), (380, 424), (450, 412), (520, 408), (580, 416), (660, 430), (740, 440), (800, 432), (850, 412), (880, 384), (892, 352), (930, 346), (1122, 380)]
        L.append(("body", lay(B, fur_mask(S, body, [(3, 7, 16, 170, 18), (7, 17, 24, 97, 14), (17, 18, 12, 60, 18)])), (0, 0)))
        L.append(("nearHind", nh, (0, 0))); L.append(("nearFront", nf, (0, 0)))
    if name == "run":
        B = clone(I, [(350, 560), (375, 490), (420, 470), (475, 478), (505, 545), (440, 580)], (125, -50), 11)
        B = clone(B, [(660, 240), (640, 60), (770, 60), (800, 130), (790, 235)], (60, 150), 5)
        nh = lay(I, fur_mask(S, [(40, 540), (120, 455), (195, 425), (330, 400), (400, 455), (372, 500), (342, 552), (290, 570), (225, 584), (176, 620), (160, 675), (40, 675)], [(5, 8, 10, 70, 22)]) * ramp(S, (350, 436), (290, 480)))
        q = np.dstack([nh[..., :3] * nh[..., 3:4] / 255, nh[..., 3]]); M = np.float32([[.93, 0, 440 - .93 * 318], [0, .93, 482 - .93 * 446]]); q = cv2.warpAffine(q, M, (S[1], S[0]), flags=cv2.INTER_AREA)
        q[..., :3] = q[..., :3] / np.maximum(q[..., 3:4], 1) * 255 * np.array((.915, .9, .89)); L.append(("farHind", q, (0, 0)))
        L.append(("farFront", lay(I, fur_mask(S, [(880, 520), (890, 440), (985, 420), (1110, 450), (1196, 540), (1196, 625), (1075, 625), (1045, 600), (1003, 588), (962, 552), (910, 540)], [(8, 10, 6, 110, 20)]) * ramp(S, (890, 436), (952, 480))), (0, 0)))
        L.append(("tail", lay(I, fur_mask(S, [(0, 120), (240, 120), (300, 205), (372, 250), (372, 325), (300, 330), (262, 318), (206, 358), (180, 430), (0, 430)], [(5, 6, 8, 150, 25)])), (0, 0)))
        body = [(1196, 0), (800, 0), (788, 62), (770, 115), (766, 172), (752, 225), (706, 246), (600, 236), (345, 236), (300, 262), (268, 318), (232, 352), (212, 405), (214, 462), (250, 510), (315, 545), (390, 552), (450, 540), (520, 552), (600, 578), (690, 590), (770, 582), (850, 548), (920, 505), (975, 470), (990, 440), (1040, 380), (1196, 380)]
        L.append(("body", lay(B, fur_mask(S, body, [(1, 6, 14, 195, 20), (9, 12, 12, 190, 20), (12, 14, 14, 150, 20), (14, 23, 24, 112, 16), (23, 25, 12, 60, 20)])), (0, 0)))
        L.append(("nearHind", lay(I, fur_mask(S, [(40, 540), (120, 455), (195, 425), (330, 400), (400, 455), (372, 500), (342, 552), (290, 570), (225, 584), (176, 620), (160, 675), (40, 675)], [(5, 8, 10, 70, 22)]) * ramp(S, (350, 436), (246, 505))), (0, 0)))
        L.append(("nearFront", lay(I, fur_mask(S, [(700, 560), (690, 460), (790, 440), (838, 502), (884, 520), (906, 537), (952, 545), (988, 574), (1010, 588), (1034, 596), (1056, 612), (1085, 640), (1085, 700), (860, 700), (730, 630)], [(2, 8, 7, 15, 20), (13, 15, 10, 110, 20)]) * ramp(S, (738, 466), (836, 540))), (0, 0)))
        L.append(("ear", lay(I, fur_mask(S, [(600, 60), (760, 40), (855, 70), (870, 130), (820, 190), (780, 205), (738, 244), (640, 246), (590, 190)], [(4, 6, 8, 160, 20)]) * (1 - ramp(S, (792, 160), (862, 138)))), (0, 0)))
    if name == "eat":
        body = [(0, 200), (60, 185), (110, 160), (165, 146), (225, 142), (285, 150), (335, 175), (390, 220), (440, 300), (440, 701), (0, 701)]
        L.append(("body", lay(I, fur_mask(S, body, [(0, 8, 16, 270, 26)])), (0, 0)))
        t = tail_layer(330); L.append(("tail", t, None))
    if name == "trot":
        L.append(("body", lay(I, fur_mask(S, [(0, 0), (530, 0), (530, 600), (450, 640), (400, 652), (330, 650), (270, 655), (200, 650), (130, 652), (60, 640), (0, 600)], [(2, 9, 26, 92, 14)])), (0, 0)))
        LH = I; RH = I
        leg = lay(I, fur_mask(S, [(278, 540), (470, 540), (470, 700), (430, 821), (258, 821), (264, 770), (284, 735), (276, 640)], [(6, 8, 8, 170, 20)]) * ramp(S, (345, 560), (345, 620)))
        def far(cx, bottom, sc, dark, flip):
            q = leg[540:815, 255:450]; q = q[:, ::-1] if flip else q; q = np.ascontiguousarray(q); z = cv2.resize(np.dstack([q[..., :3] * q[..., 3:4] / 255, q[..., 3]]), None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
            z[..., :3] = z[..., :3] / np.maximum(z[..., 3:4], 1) * 255 * np.array(dark); o = np.zeros_like(I); y0 = bottom - z.shape[0]; x0 = int(cx - z.shape[1] / 2); o[y0:y0 + z.shape[0], x0:x0 + z.shape[1]] = z; return o
        L.insert(0, ("farRight", far(390, 757, .78, (.92, .91, .905), False), (0, 0)))
        L.insert(0, ("farLeft", far(142, 758, .78, (.93, .92, .915), True), (0, 0)))
        L.append(("nearLeft", lay(LH, fur_mask(S, [(62, 540), (262, 540), (274, 640), (262, 720), (258, 780), (240, 812), (110, 812), (128, 730), (90, 660)], [(1, 3, 8, 60, 20), (6, 8, 9, 130, 20)]) * ramp(S, (180, 560), (180, 642))), (0, 0)))
        L.append(("nearRight", lay(RH, fur_mask(S, [(278, 540), (470, 540), (470, 700), (430, 821), (258, 821), (264, 770), (284, 735), (276, 640)], [(6, 8, 8, 170, 20)]) * ramp(S, (345, 560), (345, 642))), (0, 0)))
        t = tail_layer(300); L.append(("tail", t, None))
    if name == "back":
        # 身体用去掉尾巴的那张，尾巴从带尾巴的那张上取，两张图是对齐的
        T = bleed(pg.defringe(load(name, "back_1"))); y = np.arange(S[0], dtype=np.float32)[:, None]; neck = np.clip((y - 300) / 100, 0, 1); neck = neck * neck * (3 - 2 * neck)
        I = like_front(I, .95, lambda l: tone(l, "head") * (1 - neck) + tone(l, "body") * neck); T = like_front(T, .74, lambda l: tone(l, "tail"))
        k = UNIT / SRC[name][2]; w = lambda *p: [((863 - x - 40) * k, (y - 140) * k) for x, y in p]
        L.append(("body", I, (0, 0)))
        L.append(("tail", lay(T, fur_mask(S, w((436, 1000), (428, 940), (452, 902), (500, 912), (556, 908), (588, 872), (616, 806), (634, 742), (700, 660), (820, 660), (820, 1069), (440, 1069)), [(1, 7, 9, 300, 24)], feather=3) * ramp(S, w((436, 950))[0], w((520, 938))[0])), (0, 0)))
    return I, L


def hull(im):
    """本层看得见的轮廓（凸包，最多十来个点），运行时用来算外框，不把透明边角算进去。"""
    ys, xs = np.where(im[..., 3] > 110); pts = np.stack([xs, ys], 1).astype(np.int32); h = cv2.convexHull(pts); e = 2.
    while len(h) > 14: h = cv2.approxPolyDP(h, e, True); e *= 1.4
    return [int(v) for v in h.reshape(-1)]


def pack(name, L, maxw):
    items = []
    for n, im, off in L:
        a = im[..., 3]; ys = np.where((a > 6).sum(1) > 0)[0]; xs = np.where((a > 6).sum(0) > 0)[0]
        x0, x1, y0, y1 = max(0, xs[0] - 4), min(im.shape[1], xs[-1] + 5), max(0, ys[0] - 4), min(im.shape[0], ys[-1] + 5)
        items.append([n, bleed(im)[y0:y1, x0:x1], None if off is None else (int(x0), int(y0))])
    order = sorted(range(len(items)), key=lambda i: -items[i][1].shape[0]); x = y = rowh = 0; W = 0; pos = {}
    for i in order:
        h, w = items[i][1].shape[:2]
        if x + w > maxw: x = 0; y += rowh + 4; rowh = 0
        pos[i] = (x, y); x += w + 4; rowh = max(rowh, h); W = max(W, x)
    H = y + rowh; A = np.zeros((H, W, 4), np.float32); A[..., :3] = 232; table = []
    for i, (n, im, off) in enumerate(items):
        x, y = pos[i]; A[y:y + im.shape[0], x:x + im.shape[1]] = im
        table.append({"n": n, "a": [x, y, im.shape[1], im.shape[0]], "p": list(off) if off else [0, 0], "h": hull(im)})
    return A, table, (W, H)


if __name__ == "__main__":
    args = [a for a in sys.argv[1:]]; dbg = None
    if "--debug" in args: i = args.index("--debug"); dbg = Path(args[i + 1]); del args[i:i + 2]
    OUT.mkdir(parents=True, exist_ok=True)
    for name in args or list(SRC):
        I, L = build(name); A, table, size = pack(name, L, {"creep": 1300, "run": 1300, "eat": 900, "trot": 1000, "back": 1100}[name])
        im = Image.fromarray(np.clip(A, 0, 255).astype(np.uint8)); f = OUT / f"{name}.webp"; im.save(f, quality=84, method=6, exact=True, alpha_quality=90)
        print(name, "work", I.shape[1::-1], "atlas", size, f.stat().st_size // 1024, "KB")
        js = JS / f"{name}.js"; data = json.dumps({"size": list(size), "layers": table}, separators=(",", ":"))
        if js.exists():
            s = js.read_text(encoding="utf-8"); s = re.sub(r"/\*ATLAS\*/.*?/\*END\*/", lambda m: f"/*ATLAS*/{data}/*END*/", s, flags=re.S); js.write_text(s, encoding="utf-8")
        else: print("  table", data)
        if dbg:
            dbg.mkdir(parents=True, exist_ok=True); H, W = I.shape[:2]; comp = np.zeros((H, W, 3), np.float32) + np.array([110, 125, 150]); cells = []
            for n, l, off in L:
                if off is None: continue
                a = l[..., 3:4] / 255; comp = comp * (1 - a) + l[..., :3] * a; c = np.zeros((H, W, 3), np.float32) + np.array([200, 90, 90]); cells.append((n, c * (1 - a) + l[..., :3] * a))
            cells.insert(0, ("comp", comp)); cols = 3; rows = (len(cells) + cols - 1) // cols; sheet = np.zeros((rows * H, cols * W, 3), np.float32)
            for i, (n, c) in enumerate(cells):
                r, q = divmod(i, cols); c = np.clip(c, 0, 255).astype(np.uint8).copy(); cv2.putText(c, n, (10, 40), 0, 1.2, (255, 255, 0), 2); sheet[r * H:r * H + H, q * W:q * W + W] = c
            im = Image.fromarray(np.clip(sheet, 0, 255).astype(np.uint8)); im.thumbnail((2000, 2000)); im.save(dbg / f"layers_{name}.png")
