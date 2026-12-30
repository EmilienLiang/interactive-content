#!/usr/bin/env python3
"""把选中的原始图加工成打包用的成品：背景压成 1080x1920 webp，物件清理透明边、裁切、缩小。
  python tools/art_build.py                    全部重做（需要 numpy、pillow、scipy）
  python tools/art_build.py laptop boss side between reach  只重做后来改过的几张：笔记本近景、正面站着的老板、侧身走路的拆件、转身和半蹲的过渡、蹲着握手的身体和手臂。hand、grip 和 squat 是以前的画法，现在不用了"""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as ndi
R = Path(__file__).resolve().parent.parent
SS, SP, OS, OP = R / "assets_src/scenes", R / "assets_src/props", R / "assets/scenes", R / "assets/props"
BG = {"bg_desk": "desk_b", "bg_photo": "photo_d", "bg_train": "train_a", "bg_office": "office_c", "bg_door": "door_b"}

def webp_under(im, dst, kb, q0=86, **k):
    q = q0
    while True:
        im.save(dst, "WEBP", quality=q, method=6, **k)
        if dst.stat().st_size <= kb * 1024 or q <= 60: break
        q -= 3
    print(f"{dst.relative_to(R)}  {im.size}  q{q}  {dst.stat().st_size/1024:.0f} KB")

LIFT = {"bg_desk": (.88, 1.0), "bg_train": (.80, .985), "bg_laptop": (.84, 1.0), "bg_office": (.80, .985), "bg_door": (.90, 1.0)}
def lift(im, gam, warm):
    """统一提亮一档：中间调抬高、高光压住、红黄略收，让办公室更明亮干净。"""
    a = np.asarray(im).astype(np.float32) / 255; y = a.mean(2, keepdims=True)
    b = a * (np.power(np.maximum(y, 1e-3), gam) / np.maximum(y, 1e-3)); b = b * np.array([warm, 1, 2 - warm], np.float32)
    k = .90; b = np.where(b > k, k + (1 - k) * np.tanh((b - k) / (1 - k)), b)
    return Image.fromarray((np.clip(b, 0, 1) * 255).round().astype(np.uint8))

def bg(src, dst):
    im = Image.open(src).convert("RGB")
    w = round(im.height * 9 / 16)
    if w < im.width: x = (im.width - w) // 2; im = im.crop((x, 0, x + w, im.height))
    im = im.resize((1080, 1920), Image.LANCZOS)
    if dst.stem in LIFT: im = lift(im, *LIFT[dst.stem])
    webp_under(im, dst, 290, 88)

def clean(a):
    """去掉近乎透明的底噪，边缘内收约半个像素，去掉零星噪点。"""
    al = np.clip((a[..., 3].astype(np.float32) - 46) / (236 - 46), 0, 1)
    lab, n = ndi.label(al > .3)
    if n:
        sz = np.bincount(lab.ravel()); keep = np.where(sz >= 12)[0]; keep = keep[keep > 0]
        al *= ndi.binary_dilation(np.isin(lab, keep), iterations=2)
    # 半透明边缘的颜色取自最近的实心像素，避免带出原底色
    solid = al > .97
    if solid.any():
        idx = ndi.distance_transform_edt(~solid, return_distances=False, return_indices=True)
        rgb = a[..., :3][tuple(idx)]
    else: rgb = a[..., :3]
    return np.dstack([rgb, (al * 255).astype(np.uint8)])

def prop(arr, name, w=None, h=None, box=None, pad=4, kb=95, q=88, out_dir=None):
    im = Image.fromarray(arr, "RGBA") if not isinstance(arr, Image.Image) else arr
    if box is None:
        ys, xs = np.where(np.asarray(im)[..., 3] > 12); box = (max(xs.min() - pad, 0), max(ys.min() - pad, 0), min(xs.max() + 1 + pad, im.width), min(ys.max() + 1 + pad, im.height))
    im = im.crop(box); s = (w / im.width) if w else (h / im.height)
    pm = np.asarray(im).astype(np.float32); pm[..., :3] *= pm[..., 3:] / 255          # 预乘后再缩小，避免黑白边
    size = (round(im.width * s), round(im.height * s))
    ch = [np.asarray(Image.fromarray(pm[..., i], "F").resize(size, Image.LANCZOS)) for i in range(4)]
    al = np.clip(ch[3], 0, 255); rgb = np.clip(np.stack(ch[:3], -1) / np.maximum(al, 1)[..., None] * 255, 0, 255)
    out = Image.fromarray(np.dstack([rgb, al]).round().astype(np.uint8), "RGBA")
    webp_under(out, (out_dir or OP) / f"{name}.webp", kb, q, alpha_quality=95)
    return box, size

def load(n): return np.asarray(Image.open(SP / f"{n}.png").convert("RGBA")).copy()

def laptop():
    """第 5 环近景。桥出的图只有 756 宽，放大后补一点锐度。"""
    im = Image.open(SS / "laptop_near_a.jpg").convert("RGB").resize((1080, 1920), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2.2, 70, 2))
    # 给 Happy 前后挪腾地方：屏幕上移 24，转轴和键盘之间的金属条加宽，键盘纵向拉长不到一成，触控板压扁一点。单位是设计像素，左边是原图的高度，右边是新的高度
    src, dst = [24, 396.5, 426.5, 428.5, 435, 437, 633, 637, 820, 844], [0, 372.5, 403.5, 406, 439, 441, 655, 659, 822, 844]; k = 1920 / 844
    y = np.interp((np.arange(1920) + .5) / k, dst, src) * k - .5; i = np.clip(np.floor(y).astype(int), 0, 1918); f = np.clip(y - i, 0, 1)[:, None, None]; a = np.asarray(im).astype(np.float32)
    im = Image.fromarray((a[i] * (1 - f) + a[i + 1] * f).round().astype(np.uint8))
    webp_under(lift(im, *LIFT["bg_laptop"]), OS / "bg_laptop.webp", 290, 88)

def boss():
    """老板：下半截仍用原来的高清图，上半截取自向上补全的绿底图（构图 1080x1920，原图放在 x 228、y 500、宽 623 高 1400）。"""
    k = 1560 / 1400; W, H = round(1080 * k), round(1920 * k)
    o = Image.fromarray(clean(load("boss_legs"))).crop((208, 0, 1344, 2554)).resize((round(623 * k), 1560), Image.LANCZOS)
    low = Image.new("RGBA", (W, H)); low.paste(o, (round(228 * k), round(500 * k))); low = np.asarray(low).astype(np.float32)
    g = np.asarray(Image.open(SP / "boss_ext_a.jpg").convert("RGB").resize((W, H), Image.LANCZOS)).astype(np.float32); key = np.array([2, 200, 70], np.float32)
    a = 1 - np.clip((g[..., 1] - np.maximum(g[..., 0], g[..., 2]) - 6) / 112, 0, 1); a = np.clip((a - .18) / .74, 0, 1)
    rgb = np.clip((g - (1 - a[..., None]) * key) / np.maximum(a, .25)[..., None], 0, 255); rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]) + 2)
    y0, y1 = 512 * k, 580 * k; m = np.clip((np.arange(H) - y0) / (y1 - y0), 0, 1)[:, None, None]; m = m * m * (3 - 2 * m)
    band = slice(round(y0), round(y1)); core = (a[band] > .95) & (low[band][..., 3] > 250)
    d = (low[band][..., :3][core].mean(0) - rgb[band][core].mean(0)); print("接缝处两张图的平均色差", d.round(1)); rgb = np.clip(rgb + d, 0, 255)
    top = np.dstack([rgb, a * 255]); al = top[..., 3:] * (1 - m) + low[..., 3:] * m
    c = (top[..., :3] * top[..., 3:] * (1 - m) + low[..., :3] * low[..., 3:] * m) / np.maximum(al, 1)
    out = np.dstack([c, al]).round().clip(0, 255).astype(np.uint8)
    x = np.where(out[..., 3].max(0) > 12)[0]; box = (x[0] - 2, 0, x[-1] + 3, round(1900 * k)); print("boss 裁切框", box, "原图部分占高", round(1560 / box[3], 4))
    prop(out, "boss_legs", h=box[3], box=box, kb=150)

def hand(deg=23, up=1400, k=.5):
    """老板的手：原图手臂是竖着的，袖子往上镜像接长一段，再整张逆时针转 deg 度，变成从左上斜着伸下来。
    打印出来的宽高和手心的位置填进 meta.json 的 bossHand（宽高按每个原图像素 0.1837 个设计像素）。"""
    b = clean(load("boss_hand_v2b")); b = np.vstack([b[up - 1::-1], b]); im = Image.fromarray(b); w, h = im.size
    pm = b.astype(np.float32); pm[..., :3] *= pm[..., 3:] / 255          # 预乘后再转，边缘不带黑边
    ch = [Image.fromarray(pm[..., i]).rotate(deg, Image.BICUBIC, expand=True) for i in range(4)]; W, H = ch[0].size
    al = np.clip(np.asarray(ch[3]), 0, 255); rgb = np.clip(np.stack([np.asarray(c) for c in ch[:3]], -1) / np.maximum(al, 1)[..., None] * 255, 0, 255)
    out = np.dstack([rgb, al]).round().astype(np.uint8); ys, xs = np.where(al > 12); box = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    t = np.radians(deg); f = lambda x, y: [round(float(v), 4) for v in ((((x - w / 2) * np.cos(t) + (y + up - h / 2) * np.sin(t)) + W / 2 - box[0]) / (box[2] - box[0]), ((-(x - w / 2) * np.sin(t) + (y + up - h / 2) * np.cos(t)) + H / 2 - box[1]) / (box[3] - box[1]))]
    print("w", round((box[2] - box[0]) * .1837), "h", round((box[3] - box[1]) * .1837), "手心", f(880, 2230))
    prop(out, "boss_hand", w=round((box[2] - box[0]) * k), box=box, kb=110)
    return Image.fromarray(out).crop(box)

def grip(k=.5):
    """握住爪子的那只手：桥照着 boss_grip_layout.png（就是上面那条手臂的下半截）改出来的，手臂位置没变。
    袖子上半截仍用原来的，在袖子中段接过去，所以和摊开的那张叠在一起时手臂完全对得上。打印出来的数填进 meta.json 的 bossHand.grip。"""
    im = hand(k=k); W, H = im.size; s = 1500 / 864; ox, oy = W - 1370, H - 1830; H2 = max(H, oy + 2000); base = np.zeros((H2, W, 4), np.float32); base[:H] = np.asarray(im)
    g = np.asarray(Image.open(SP / "boss_grip_a.jpg").convert("RGB").resize((1500, 2000), Image.LANCZOS)).astype(np.float32)[:, :W - ox]; key = np.median(g[100:500, 1000:], (0, 1))
    al = 1 - np.clip((g[..., 1] - np.maximum(g[..., 0], g[..., 2]) - 4) / 112, 0, 1); al = np.clip((al - .34) / .6, 0, 1)
    rgb = np.clip((g - (1 - al[..., None]) * key) / np.maximum(al, .25)[..., None], 0, 255); rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]) + 1)
    new = np.asarray(clean(np.dstack([rgb, 46 + al * 190]).round().astype(np.uint8))).astype(np.float32)
    yy, xx = np.mgrid[:2000, :W - ox] / s; m = np.clip((xx * .454 + yy * .891 - 500) / 130, 0, 1); m = (m * m * (3 - 2 * m))[..., None]
    old = base[oy:oy + 2000, ox:]; band = (m[..., 0] > .05) & (m[..., 0] < .95) & (old[..., 3] > 250) & (new[..., 3] > 250); d = old[band][:, :3].mean(0) - new[band][:, :3].mean(0); print("袖子接缝处的平均色差", d.round(1))
    new[..., :3] = np.clip(new[..., :3] + d * (1 - np.clip((xx * .454 + yy * .891 - 630) / 160, 0, 1))[..., None], 0, 255)
    A = new[..., 3:] * m + old[..., 3:] * (1 - m); C = (new[..., :3] * new[..., 3:] * m + old[..., :3] * old[..., 3:] * (1 - m)) / np.maximum(A, 1); base[oy:oy + 2000, ox:] = np.dstack([C, A])
    ys = np.where(base[..., 3].max(1) > 12)[0]; h = int(ys.max()) + 3; f = lambda x, y: [round((x * s + ox) / W, 4), round((y * s + oy) / H, 4)]
    print("高度是摊开那张的", round(h / H, 4), "倍；手心里握着爪子的位置", f(565, 945)); prop(base[:h].round().astype(np.uint8), "boss_grip", w=round(W * k), box=(0, 0, W, h), kb=110)

SQK = .58
# 前臂和手的外轮廓（蹲姿原图的像素），肘部往里多包一段
ARM = [(330.0, 636.7), (374.3, 639.3), (391.7, 658.7), (408.3, 677.0), (426.7, 692.3), (446.7, 712.7), (461.7, 726.0), (483.3, 744.3), (500.0, 758.7), (520.0, 776.0), (545.0, 794.7), (563.3, 809.3), (582.7, 828.7), (603.3, 846.0), (628.3, 861.7), (658.3, 876.0), (680.0, 890.0), (702.7, 911.7), (705.0, 925.0), (700.7, 936.7), (707.3, 965.0), (701.7, 980.0), (683.3, 985.0), (663.3, 989.3), (631.7, 986.7), (604.0, 963.3), (586.7, 938.3), (576.7, 915.0), (563.3, 911.3), (533.3, 901.7), (516.0, 905.3), (493.3, 883.3), (466.7, 856.7), (440.0, 831.3), (420.0, 814.3), (408.3, 798.0), (395.7, 782.3), (384.0, 764.0), (370.7, 747.3), (347.3, 734.0), (330.0, 717.3), (316.7, 700.0)]
ELBOW, AXIS = (352, 690), (.79, .613)
SQ = .6                                                              # 蹲姿原图（864x1152）的一个像素等于几个设计像素
def cut_green(p, up=2):
    """绿底照片抠成透明底，边缘去绿。先放大 up 倍再抠，边缘更细。"""
    im = Image.open(p).convert("RGB"); g = np.asarray(im.resize((im.width * up, im.height * up), Image.LANCZOS)).astype(np.float32); key = np.median(g[20:200, 20:200], (0, 1))
    al = 1 - np.clip((g[..., 1] - np.maximum(g[..., 0], g[..., 2]) - 4) / 112, 0, 1); al = np.clip((al - .34) / .6, 0, 1)
    rgb = np.clip((g - (1 - al[..., None]) * key) / np.maximum(al, .25)[..., None], 0, 255); rgb[..., 1] = np.minimum(rgb[..., 1], np.maximum(rgb[..., 0], rgb[..., 2]) + 1)
    edge = ndi.binary_dilation(al < .98, iterations=4 * up); rgb[..., 1] = np.where(edge, np.minimum(rgb[..., 1], (rgb[..., 0] + rgb[..., 2]) / 2 + 1), rgb[..., 1])      # 轮廓上那圈黄绿的反光也去掉
    return clean(np.dstack([rgb, 46 + al * 190]).round().astype(np.uint8))

def squat():
    """蹲着的老板。boss_squat 是身体（握手那只前臂抹掉了，露出来的裤腿补齐了），boss_squat_arm 是前臂和手，绕肘部轻轻转就是上下晃；
    boss_squat_palm 是松手后摊开手掌看的那张，整个人一张图。三张用同一个取景框，位置完全对得上。"""
    u = 2; a = cut_green(SP / "boss_squat_b.jpg", u); H, W = a.shape[:2]; P = lambda pts: [(x * u, y * u) for x, y in pts]
    c = cut_green(SP / "boss_squat_d.jpg", u); both = np.maximum(a[..., 3], c[..., 3]); ys, xs = np.where(both > 12); box = (int(xs.min()) - 4, int(ys.min()) - 4, int(xs.max()) + 5, int(ys.max()) + 5)
    m = Image.new("L", (W, H)); ImageDraw.Draw(m).polygon(P(ARM), fill=255); m = np.asarray(m.filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255
    yy, xx = np.mgrid[:H, :W] / u; d = (xx - ELBOW[0]) * AXIS[0] + (yy - ELBOW[1]) * AXIS[1]; soft = np.clip(d / 46, 0, 1); soft = soft * soft * (3 - 2 * soft)      # 肘部渐隐，转起来袖子不断开
    arm = a.copy(); arm[..., 3] = (a[..., 3] * m * soft).round(); k = SQ / u * 2.6
    hole = ndi.binary_dilation(m > .02, iterations=3 * u) & (d > 20); idx = ndi.distance_transform_edt(hole, return_distances=False, return_indices=True); body = a.copy(); body[hole] = a[tuple(idx)][hole]
    legs = np.clip((yy - 716) / 10, 0, 1)[..., None] * hole[..., None]; q = c.astype(np.float32); b0 = body.astype(np.float32); al = q[..., 3:] * legs + b0[..., 3:] * (1 - legs)      # 摊手那张里腿没被手臂挡住，抹掉前臂的地方用它的腿补，收手时露出来的是真的裤腿
    body = np.dstack([(q[..., :3] * q[..., 3:] * legs + b0[..., :3] * b0[..., 3:] * (1 - legs)) / np.maximum(al, 1), al]).round().clip(0, 255).astype(np.uint8)
    w = round((box[2] - box[0]) * k); prop(body, "boss_squat", w=w, box=box, kb=120); prop(arm, "boss_squat_arm", w=w, box=box, kb=60); prop(c, "boss_squat_palm", w=w, box=box, kb=120)
    f = lambda x, y: [round((x * u - box[0]) / (box[2] - box[0]), 4), round((y * u - box[1]) / (box[3] - box[1]), 4)]
    print("w", round((box[2] - box[0]) * SQ / u), "h", round((box[3] - box[1]) * SQ / u), "鞋底", f(0, 1045), "握住的爪子", f(652, 930), "肘", f(*ELBOW), "头顶", f(440, 131), "掌心", f(606, 637))

# 蹲着握手的手臂：上臂和前臂各一层，长度固定，只会转。坐标是蹲姿原图（864x1152）的像素
SHOULDER, ELB, CUFF_LEN = (250, 440), (338, 668), 228
UPPER = [(196, 398), (226, 372), (262, 372), (292, 392), (304, 440), (302, 498), (312, 528), (324, 560), (336, 590), (352, 612), (374, 634), (396, 664), (390, 706), (352, 730), (318, 720), (296, 702), (276, 672), (258, 640), (238, 600), (222, 568), (204, 536), (188, 500), (180, 468), (184, 430)]
UPPER_D = [(196, 398), (226, 372), (262, 372), (292, 392), (304, 440), (303, 500), (318, 540), (322, 580), (332, 604), (346, 612), (340, 706), (300, 704), (272, 684), (254, 650), (238, 612), (222, 570), (204, 536), (188, 500), (180, 468), (184, 430)]
FORE_B = [(336, 636), (374, 639), (392, 659), (408, 677), (427, 692), (447, 713), (462, 726), (483, 744), (500, 759), (520, 776), (545, 795), (563, 809), (583, 829), (603, 846), (628, 862), (658, 876), (680, 890), (703, 912), (706, 925), (702, 937), (708, 965), (703, 981), (683, 987), (663, 990), (632, 988), (604, 964), (587, 939), (577, 916), (563, 912), (533, 903), (516, 906), (493, 883), (467, 857), (440, 831), (420, 814), (408, 800), (394, 786), (380, 770), (362, 754), (340, 738), (322, 720)]
FORE_D = [(282, 604), (346, 606), (396, 614), (458, 611), (497, 608), (522, 606), (545, 601), (578, 601), (610, 608), (627, 611), (650, 588), (671, 574), (698, 577), (710, 597), (701, 628), (666, 680), (629, 694), (622, 701), (603, 706), (568, 698), (532, 676), (501, 684), (501, 711), (440, 707), (330, 706), (290, 700), (268, 684), (262, 650)]
AX_B, CUF_B = (.737, .676), (561, 875)                                 # 握着那张：前臂的方向、袖口中心
AX_D, CUF_D = (.9995, -.02), (510, 648)                               # 摊手那张
def reach():
    """两张蹲姿身体完全重合，互相补上被手臂挡住的地方，得到没有右臂的身体；上臂和握着的前臂取自 b，摊开手掌的前臂取自 d。
    b 里的前臂比人的正常比例长，肘往袖口方向挪 73 个像素，两只前臂从肘到袖口一样长。成品左右翻转：老板朝左蹲。"""
    import json, math
    u = 2; b, d = cut_green(SP / "boss_squat_b.jpg", u).astype(np.float32), cut_green(SP / "boss_squat_d.jpg", u).astype(np.float32); H, W = b.shape[:2]; yy, xx = np.mgrid[:H, :W] / u
    def poly(pts, blur=1.4, grow=0):
        m = Image.new("L", (W, H)); ImageDraw.Draw(m).polygon([(x * u, y * u) for x, y in pts], fill=255); m = np.asarray(m)
        if grow: m = (ndi.binary_dilation(m > 0, iterations=round(grow * u)) * 255).astype(np.uint8)
        return np.asarray(Image.fromarray(m).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)[..., None] / 255
    mix = lambda p, q, m: np.dstack([(p[..., :3] * p[..., 3:] * (1 - m) + q[..., :3] * q[..., 3:] * m) / np.maximum(p[..., 3:] * (1 - m) + q[..., 3:] * m, 1), p[..., 3:] * (1 - m) + q[..., 3:] * m])
    keep = np.clip((yy - 446) / 26, 0, 1)[..., None]      # 肩头留在身体上，上臂从肩往下才揭开
    mb = np.maximum(poly(UPPER, 2, 8), poly(FORE_B, 2, 8)) * keep; md = np.maximum(poly(UPPER_D, 2, 8), poly(FORE_D, 2, 8)); body = mix(b, d, mb * (md < .5))
    hole = ((mb > .02) & (md >= .02))[..., 0]; good = ((body[..., 3] > 250) & (body[..., :3].max(-1) < 78) & ~ndi.binary_dilation(hole, iterations=3)).astype(np.float32); sg = 22 * u      # 两张都看不见的地方，用旁边西装的颜色平滑过去
    z = np.maximum(ndi.gaussian_filter(good, sg), 1e-4); fill = np.dstack([ndi.gaussian_filter(body[..., c] * good, sg) / z for c in range(3)] + [np.full((H, W), 255, np.float32)]); body[hole] = fill[hole]
    grain = np.random.default_rng(1).normal(0, 2.2, (H, W, 1)); body[..., :3] = np.where(hole[..., None], body[..., :3] + grain, body[..., :3])
    cap = lambda c, r: np.clip((r - np.hypot(xx - c[0], yy - c[1])) * u, 0, 1)[..., None]
    al = ((xx - SHOULDER[0]) * (ELB[0] - SHOULDER[0]) + (yy - SHOULDER[1]) * (ELB[1] - SHOULDER[1]))[..., None] / math.dist(ELB, SHOULDER); up = b.copy(); up[..., 3:] *= poly(UPPER) * np.maximum(al < math.dist(ELB, SHOULDER), cap(ELB, 47)) * np.clip((al + 22) / 44, 0, 1)
    pb = (CUF_B[0] - AX_B[0] * CUFF_LEN, CUF_B[1] - AX_B[1] * CUFF_LEN); pd = (CUF_D[0] - AX_D[0] * CUFF_LEN, CUF_D[1] - AX_D[1] * CUFF_LEN)
    along = lambda p, ax: ((xx - p[0]) * ax[0] + (yy - p[1]) * ax[1])[..., None]
    fb = b.copy(); fb[..., 3:] *= np.maximum(poly(FORE_B) * (along(pb, AX_B) > 0), poly(FORE_B) * cap(pb, 44)); fd = d.copy(); fd[..., 3:] *= np.maximum(poly(FORE_D) * (along(pd, AX_D) > 0), poly(FORE_D) * cap(pd, 46))
    ok = lambda im: im.round().clip(0, 255).astype(np.uint8); out = {}
    def save(im, name, box=None, kb=60):
        im = ok(im); ys, xs = np.where(im[..., 3] > 10); box = box or (int(xs.min()) - 3, int(ys.min()) - 3, int(xs.max()) + 4, int(ys.max()) + 4); im = im[:, ::-1]; bx = (W - box[2], box[1], W - box[0], box[3])
        prop(im, name, w=round((box[2] - box[0]) / u * SQK * 2.6), box=bx, kb=kb); out[name[5:]] = box
    save(body, "boss_crouch", kb=100); save(up, "boss_upper", kb=30); save(fb, "boss_fist", kb=30); save(fd, "boss_palm", kb=30)
    B = out["crouch"]; X = lambda x: round((B[2] / u - x) * SQK, 1); Y = lambda y: round((y - B[1] / u) * SQK, 1)      # 以下都是设计像素，原点在身体图的左上角，已经翻成朝左
    R = lambda v: [X(v[2] / u), Y(v[1] / u), round((v[2] - v[0]) / u * SQK, 1), round((v[3] - v[1]) / u * SQK, 1)]
    rel = lambda n, p: [round((out[n][2] / u - p[0]) * SQK, 1), round((p[1] - out[n][1] / u) * SQK, 1)] + R(out[n])[2:]      # 转轴在自己那张图里的位置，再加宽高
    grip = (622 + pb[0] - ELB[0], 901 + pb[1] - ELB[1])
    print(json.dumps({"w": R(B)[2], "h": R(B)[3], "shoulder": [X(SHOULDER[0]), Y(SHOULDER[1])], "elbow": [X(ELB[0]), Y(ELB[1])], "upper": rel("upper", SHOULDER), "fist": rel("fist", pb), "palm": rel("palm", pd),
        "fistAxis": round(math.degrees(math.atan2(AX_B[1], -AX_B[0])), 2), "palmAxis": round(math.degrees(math.atan2(AX_D[1], -AX_D[0])), 2), "grip": [round(-(grip[0] - pb[0]) * SQK, 1), round((grip[1] - pb[1]) * SQK, 1)], "print": [round(-(606 - pd[0]) * SQK, 1), round((637 - pd[1]) * SQK, 1)],
        "sole": Y(1045), "face": [X(440), Y(260)], "feet": [[X(202), Y(1040)], [X(438), Y(1000)]]}, ensure_ascii=False))

def between():
    """站和侧身、站和蹲之间各一张过渡：boss_turn 是转身到一半，boss_half 是蹲到一半。origin 是图里哪一点落在站位上：两脚中间、鞋底"""
    out = {}
    for n, f, k, o in (("boss_turn", "boss_turn_a.jpg", SIDE_K, (355, 1307)), ("boss_half", "boss_half_a.jpg", .86, (379, 1307))):
        im = cut_green(SP / f, 2); im[: 2 * (262 if n == "boss_turn" else 0)] = 0; ys, xs = np.where(im[..., 3] > 10); b = (int(xs.min()) - 3, int(ys.min()) - 3, int(xs.max()) + 4, int(ys.max()) + 4)
        prop(im, n, w=round((b[2] - b[0]) / 2 * k * 2.2), box=b, kb=110); out[n[5:]] = [round((b[0] / 2 - o[0]) * k, 1), round((b[1] / 2 - o[1]) * k, 1), round((b[2] - b[0]) / 2 * k, 1), round((b[3] - b[1]) / 2 * k, 1)]
    print(out)

# 侧身走路的老板：一张纯侧面照拆成躯干、大腿、小腿、鞋四件，两条腿共用。坐标是侧面原图（756x1344）的像素
SIDE_K = 1077 / 1232                                                  # 一个像素等于几个设计像素：头顶到鞋底 1232，和正面站姿的肩高对齐
HIP, KNEE, ANKLE, SOLE = (408, 655), (416, 957), (427, 1232), 1307
LEG_FRONT = [(334, 600), (337, 738), (342, 800), (350, 860), (358, 905), (366, 950), (374, 1000), (383, 1040), (391, 1080), (393, 1100), (391, 1140), (390, 1170), (387, 1192), (375, 1223)]
CUFF = [(375, 1223), (386, 1230), (402, 1235), (420, 1238), (445, 1238), (472, 1234)]
HEM = [(276, 722), (296, 722), (304, 731), (316, 738), (340, 739), (390, 739), (430, 734), (460, 729), (482, 723), (486, 720), (492, 728), (498, 722)]
def side():
    u = 2; a = cut_green(SP / "boss_side_a.jpg", u); H, W = a.shape[:2]; yy, xx = np.mgrid[:H, :W] / u; info = {}
    def poly(pts, blur=1.5):
        m = Image.new("L", (W, H)); ImageDraw.Draw(m).polygon([(x * u, y * u) for x, y in pts], fill=255); return np.asarray(m.filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255
    def save(im, m, name, kb):
        o = im.copy(); o[..., 3] = (o[..., 3] * m).round(); ys, xs = np.where(o[..., 3] > 10); box = (int(xs.min()) - 3, int(ys.min()) - 3, int(xs.max()) + 4, int(ys.max()) + 4)
        prop(o, name, w=round((box[2] - box[0]) / u * SIDE_K * 2.2), box=box, kb=kb)
        info[name[10:]] = [round((box[0] / u - ANKLE[0]) * SIDE_K, 1), round((box[1] / u - SOLE) * SIDE_K, 1), round((box[2] - box[0]) / u * SIDE_K, 1), round((box[3] - box[1]) / u * SIDE_K, 1)]
    save(a, poly([(0, 0), (W / u, 0), (W / u, 700)] + HEM[::-1] + [(0, 722)]) * (yy > 262), "boss_side_torso", 90)      # 头在画面外，不打包
    leg = a.copy(); top = round(750 * u); n = round(150 * u); leg[top - n:top] = a[top:top + n][::-1]                         # 大腿往上补一截，藏在衣摆里，抬腿时不露空
    lm = poly(LEG_FRONT + CUFF[1:] + [(520, 1200), (520, 860), (461, 832), (464, 790), (467, 750), (470, 600)]); cap = np.clip(53 - np.hypot(xx - KNEE[0], yy - KNEE[1]), 0, 1)
    save(leg, lm * np.maximum((yy < KNEE[1]) & (yy > 604), cap), "boss_side_thigh", 60); save(leg, lm * np.maximum(yy >= KNEE[1], cap), "boss_side_shin", 60)
    shoe = a.copy(); sock = (poly([(392, 1196), (464, 1196), (467, 1240), (392, 1240)], 2.0) > .5) & (poly(CUFF + [(520, 1236), (520, 1330), (250, 1330)]) < .5); shoe[sock] = (17, 17, 21, 255)
    save(shoe, np.maximum(poly(CUFF + [(520, 1236), (520, 1330), (250, 1330), (250, 1268), (340, 1248), (357, 1240)]), sock), "boss_side_shoe", 40)
    P = lambda p: [round((p[0] - ANKLE[0]) * SIDE_K, 1), round((p[1] - SOLE) * SIDE_K, 1)]
    print({"parts": info, "hip": P(HIP), "knee": P(KNEE), "ankle": P(ANKLE), "ball": P((322, SOLE)), "heel": P((468, SOLE))})

if __name__ == "__main__" and sys.argv[1:]:
    for n in sys.argv[1:]: globals()[n]()
elif __name__ == "__main__":
    for k, s in BG.items(): bg(SS / f"{s}.jpg", OS / f"{k}.webp")
    bg(SS / "trainB_b.jpg", SS / "bg_train_B.webp")
    prop(clean(load("stool")), "stool", w=520)
    c = clean(load("cabinet")); ys, xs = np.where(c[..., 3] > 12); box = (xs.min() - 4, ys.min() - 4, xs.max() + 5, ys.max() + 5)
    print("cabinet box", box); prop(c, "cabinet", w=560, box=box)
    m = Image.new("L", (1024, 1024), 255); d = ImageDraw.Draw(m)
    d.rectangle((191, 441, 833, 1024), fill=0); d.rectangle((0, 853, 1024, 1024), fill=0)
    f = c.copy(); f[..., 3] = (f[..., 3].astype(np.float32) * np.asarray(m) / 255).astype(np.uint8)
    prop(f, "cabinet_front", w=560, box=box)
    laptop(); boss(); reach(); between(); side()
    prop(clean(load("inkpad")), "inkpad", w=600)
    prop(clean(load("jerky")), "jerky", w=440)
    prop(clean(load("crumbs")), "crumbs", w=440)
    prop(clean(load("mat")), "mat", w=640)
    p = clean(load("papers")); lab, n = ndi.label(p[..., 3] > 76); sz = np.bincount(lab.ravel()); sz[0] = 0
    ids = sorted(np.argsort(sz)[-3:], key=lambda i: (ndi.center_of_mass(lab == i)[0] > 1200, ndi.center_of_mass(lab == i)[1]))
    for k, i in enumerate(ids, 1):
        q = p.copy(); q[..., 3] = q[..., 3] * ndi.binary_dilation(lab == i, iterations=3); prop(q, f"paper{k}", w=460)
    # 爪印：把「白底上的红墨」反解成墨色加浓度，浅的地方变成半透明，盖在任何底上都像印上去的
    w = load("paw_red").astype(np.float32); a0 = np.clip((w[..., 3] - 40) / 190, 0, 1)
    ink = np.array([190, 22, 26], np.float32); dens = np.clip((255 - w[..., 1]) / (255 - 48), 0, 1) ** .9
    prop(np.dstack([np.broadcast_to(ink, w.shape[:2] + (3,)), a0 * dens * 255]).astype(np.uint8), "paw_red", w=400)
    # 以下不进 assets/：方案 B 的配套小物、合成检查用的小狗（开门贴片 door_open 例外，进 assets/props）
    EX = SS / "extra"; EX.mkdir(exist_ok=True)
    prop(clean(load("stool_B")), "stool_B", w=520, out_dir=EX); prop(clean(load("cabinet_B")), "cabinet_B", w=560, out_dir=EX)
    o = lift(Image.open(SS / "office_open.jpg").convert("RGB"), *LIFT["bg_office"]); K = o.height / 844; ox = (o.width / K - 390) / 2
    d = o.crop([round(v * K) for v in (244 + ox, 104, 390 + ox, 476)]).resize((438, 1116), Image.LANCZOS)
    # 四边羽化：下边在地板上慢慢过渡 38 个设计像素，其余三边 3 个设计像素，叠上去看不出接缝
    yy, xx = np.mgrid[0:1116, 0:438].astype(np.float32)
    al = np.clip(np.minimum.reduce([xx / 9, (437 - xx) / 9, yy / 9, (1115 - yy) / 114]), 0, 1); al = al * al * (3 - 2 * al)
    d.putalpha(Image.fromarray((al * 255).astype(np.uint8))); webp_under(d, OP / "door_open.webp", 95, 86, alpha_quality=95)
    g = np.asarray(Image.open(R / "qa/scenes/dog_src.png").convert("RGBA"))
    print("dog", prop(g, "dog", h=800, box=(140, 104, 1934, 1952), kb=200, out_dir=R / "qa/scenes"))
    t = sum(f.stat().st_size for d in (OS, OP) for f in d.iterdir()); print(f"total {t/1024/1024:.2f} MB")
