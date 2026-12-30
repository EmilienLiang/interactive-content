#!/usr/bin/env python3
"""把香蕉 3 生成的对位图切成 Happy 正面模型的分层贴图。
坐标统一用原画 hero.png 的像素（1672 x 941）。需要 numpy、opencv-python-headless、pillow 和命令行 cwebp。

  python3 tools/front_layers.py          输出 assets/happy/front/hf_*.webp 和 hf_rig.json
  python3 tools/front_layers.py armink begink layink legRink liftink     只重出这几层，别的图和 hf_rig.json 都不动
"""
import json, subprocess, sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
GEN = ROOT / 'assets_src/happy/front/gen'
OUT = ROOT / 'assets/happy/front'; OUT.mkdir(parents=True, exist_ok=True)
DEPTH = ROOT.parent / 'HappyLab.Interaction/assets/hero.npy'
TS = 1.5                                   # 每个原画像素对应的贴图像素
SQ = 2048 / 941                            # 方图里每个原画像素对应的像素


def S(a, b, v):
    t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# ---------- 读图、配准、取样（全部用预乘透明的浮点数） ----------
_cache = {}


def load(name):
    if name not in _cache:
        p = next(q for e in ('.png', '.jpg') if (q := GEN / (name + e)).exists())
        a = np.asarray(Image.open(p).convert('RGBA')).astype(np.float32) / 255; a[..., :3] *= a[..., 3:]; _cache[name] = a
    return _cache[name]


def gray(a): return np.clip((a[..., :3] + .78 * (1 - a[..., 3:])).mean(2) * 255, 0, 255).astype(np.uint8)


_sift = cv2.SIFT_create(7000)


def register(a, ref, size=2048):
    """求 a 到 ref 的相似变换（缩放、平移、微小旋转），把 a 变换到 ref 的画幅。"""
    ka, da = _sift.detectAndCompute(gray(a), None); kr, dr = _sift.detectAndCompute(gray(ref), None)
    m = [x for x, y in cv2.BFMatcher().knnMatch(da, dr, k=2) if x.distance < .76 * y.distance]
    p, q = np.float32([ka[x.queryIdx].pt for x in m]), np.float32([kr[x.trainIdx].pt for x in m])
    M, inl = cv2.estimateAffinePartial2D(p, q, ransacReprojThreshold=4)
    s = np.hypot(M[0, 0], M[1, 0]); err = np.abs(p @ M[:, :2].T + M[:, 2] - q)[inl.ravel() == 1].mean()
    print(f'    配准：{inl.sum()} 个点，缩放 {s:.4f}，平移 {M[0,2]:.1f} {M[1,2]:.1f}，误差 {err:.2f} 像素')
    if s < .8: a = cv2.GaussianBlur(a, (0, 0), .45 / s)
    return np.clip(cv2.warpAffine(a, M, (size, size), flags=cv2.INTER_CUBIC), 0, 1), M


def aligned(name, ref='base_2k'): return register(load(name), load(ref))[0]


def sample(a, box, ts=TS, k=SQ, ox=731., oy=0.):
    """从画幅 a 里取原画坐标 box 范围，重采样到每单位 ts 像素。k 是画幅里每单位的像素，ox oy 是画幅左上角的原画坐标。"""
    x0, y0, x1, y1 = box; w, h = round((x1 - x0) * ts), round((y1 - y0) * ts)
    b = ((x0 - ox) * k, (y0 - oy) * k, (x1 - ox) * k, (y1 - oy) * k)
    pad = max(0, int(np.ceil(max(-b[0], -b[1], b[2] - a.shape[1], b[3] - a.shape[0]))))
    if pad: pad += 2; a = np.pad(a, ((pad, pad), (pad, pad), (0, 0))); b = tuple(v + pad for v in b)
    return np.clip(np.dstack([np.asarray(Image.fromarray(np.ascontiguousarray(a[..., c])).resize((w, h), Image.LANCZOS, box=b)) for c in range(4)]), 0, 1)


def grid(box, ts=TS):
    x0, y0, x1, y1 = box; w, h = round((x1 - x0) * ts), round((y1 - y0) * ts)
    return np.meshgrid(x0 + (np.arange(w) + .5) / ts, y0 + (np.arange(h) + .5) / ts)


def poly(box, pts, feather, ts=TS):
    x0, y0, x1, y1 = box; w, h = round((x1 - x0) * ts), round((y1 - y0) * ts); m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [np.int32([[(x - x0) * ts * 16, (y - y0) * ts * 16] for x, y in pts])], 255, cv2.LINE_AA, 4)
    return cv2.GaussianBlur(m, (0, 0), feather * ts).astype(np.float32) / 255


def lerp(a, b, m): return a * (1 - m[..., None]) + b * m[..., None]
def over(top, bot): return top + bot * (1 - top[..., 3:])


META = {'ts': TS, 'layers': {}}; ONLY = set(sys.argv[1:])
# 印泥盒 assets/props/inkpad.webp 里印泥的颜色：从暗部到亮部的一条色带（R 对应的 G、B）
PAD_R, PAD_G, PAD_B = [0, 60, 100, 131, 167, 191, 225, 255], [0, 6, 11, 18, 41, 67, 112, 160], [0, 4, 7, 12, 32, 56, 98, 146]


def inkpad(a, mean=162, spread=.72, lo=.22, hi=.62):
    """把一层红色统一成印泥的暗红。明暗用原来的红通道，压到印泥的范围里再查色带；颜色浅的毛尖按原来的浓淡过渡，不会变成一块平涂。"""
    al = a[..., 3:]; c = np.where(al > 1e-3, a[..., :3] / np.maximum(al, 1e-3), 0) * 255; r = c[..., 0]; sat = (r - c[..., 1:].mean(2)) / np.maximum(r, 1); full = S(lo, hi, sat)
    core = (full > .9) & (a[..., 3] > .5); r2 = np.clip(mean + (r - r[core].mean()) * spread, 0, 255)
    pad = np.dstack([r2, np.interp(r2, PAD_R, PAD_G), np.interp(r2, PAD_R, PAD_B)]); pale = c * (1 - S(.12, .35, sat)[..., None] * np.array([.12, .04, .06], np.float32))
    return np.dstack([np.clip(lerp(pale, pad, full) / 255, 0, 1) * al, al]).astype(np.float32)


def save(name, a, box, q=84, hull=True):
    if ONLY and name not in ONLY: return
    if name.endswith('ink'): a = inkpad(a, *{'armink': (160, 1.15), 'legRink': (147, .6, .10, .46)}.get(name, ()))     # 肉垫原来几乎是平的，明暗拉开一些；坐着那只浅色的毛尖多，染得更透、底色压深一点
    al = a[..., 3]; rgb = np.where(al[..., None] > 1e-3, a[..., :3] / np.maximum(al[..., None], 1e-3), 0)
    # 透明处的颜色向外扩一圈，避免缩小时边缘发黑
    known = (al > .02).astype(np.float32); kb = cv2.GaussianBlur(known, (0, 0), 4)
    blur = cv2.GaussianBlur(rgb * known[..., None], (0, 0), 4) / np.maximum(kb, 1e-3)[..., None]
    rgb = np.where(known[..., None] > 0, rgb, np.clip(blur, 0, 1)); al = np.where(al < .012, 0, al)
    im = Image.fromarray((np.clip(np.dstack([rgb, al]), 0, 1) * 255 + .5).astype(np.uint8), 'RGBA')
    tmp = OUT / f'_{name}.png'; im.save(tmp); dst = OUT / f'hf_{name}.webp'
    subprocess.run(['cwebp', '-quiet', '-q', str(q), '-alpha_q', '88', '-m', '6', '-sharp_yuv', str(tmp), '-o', str(dst)], check=True); tmp.unlink()
    d = {'box': [round(float(v), 2) for v in box]}
    if hull:
        c, _ = cv2.findContours((al > .5).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); c = max(c, key=cv2.contourArea)
        c = cv2.approxPolyDP(cv2.convexHull(c), 7, True)[:, 0]; w = al.shape[1] / (box[2] - box[0])
        d['hull'] = [[round(box[0] + x / w), round(box[1] + y / w)] for x, y in c.tolist()]
    META['layers'][name] = d; print(f'  {dst.name}  {im.size[0]}x{im.size[1]}  {dst.stat().st_size/1024:.0f} KB')


# ---------- 头：一张中性脸，加若干张只替换五官区域的表情 ----------
print('头部')
HEAD = (798, 10, 1478, 520); hc0 = aligned('hc_base_1'); H0 = sample(hc0, HEAD); gx, gy = grid(HEAD)
save('head', H0, HEAD, 86)


def ell(cx, cy, rx, ry, soft=.25): return S(1 + soft, 1 - soft, np.hypot((gx - cx) / rx, (gy - cy) / ry))


EYES = np.maximum(ell(1074, 254, 44, 36), ell(1211, 260, 44, 36)); MOUTH = ell(1137, 398, 128, 82, .2) * S(322, 344, gy)
SAD = np.maximum(np.maximum(ell(1074, 246, 62, 54), ell(1211, 252, 62, 54)), MOUTH)
for name, src, mask in [('closed', 'closed_1', EYES), ('sad', 'sad_1', SAD)]:
    v = sample(aligned(src), HEAD); save(name, lerp(H0, v * H0[..., 3:], mask), HEAD, 84, False)
FACE = np.maximum(ell(1140, 300, 142, 200, .12), ell(1137, 430, 150, 90, .12))
for name, src, ref, mask in [('pant', 'hc_pant_1', 'pant_1', MOUTH), ('bark', 'hc_bark_1', 'bark_1', MOUTH), ('bite', 'hc_bite_1', 'bite_1', MOUTH), ('yawn', 'hc_yawn_1', 'yawn_1', FACE)]:
    save(name, lerp(H0, sample(aligned(src, ref), HEAD), mask), HEAD, 84, False)
L0 = sample(aligned('hc_look_1', 'lookl_1'), HEAD); save('look', L0, HEAD, 84)
lc = sample(aligned('lookclosed_1', 'lookl_1'), HEAD) * L0[..., 3:]
save('lookclosed', lerp(L0, lc, np.maximum(ell(1010, 258, 40, 34), ell(1121, 258, 46, 36))), HEAD, 84, False)
save('shake', sample(aligned('hc_shake_1', 'shake_2'), HEAD), HEAD, 84)
# 饼干渣：和中性脸相减，只留棕色的点
C = (980, 300, 1300, 460); a, b = sample(aligned('crumbs_1'), C), sample(load('base_2k'), C)
d = cv2.GaussianBlur(np.maximum(0, (a[..., 0] - a[..., 2]) - (b[..., 0] - b[..., 2])), (0, 0), .7)
m = S(.10, .24, d); m = np.maximum(m, cv2.GaussianBlur(m, (0, 0), 1.2) * .6); save('crumbs', np.dstack([a[..., :3] * m[..., None], m]), C, 84, False)

def stain(name, v, box, ts, cx, cy, rx, ry, y0, y1):
    """把一只爪子的下沿染红，边缘顺着毛丝参差不齐。"""
    x, y = grid(box, ts); lu = v[..., :3].mean(2); d = lu - cv2.GaussianBlur(lu, (0, 0), 5 * ts)
    rng = np.random.default_rng(7); n = rng.random((1, x.shape[1])).astype(np.float32); f = lambda q: (lambda t: (t - t.mean()) / (t.std() + 1e-6))(cv2.GaussianBlur(n, (0, 0), q * ts)); rag = f(1.3) * 2.2 + f(5) * 3.2
    k = S(y0, y1, y + 90 * d + rag) * S(1.12, .92, np.hypot((x - cx) / rx, (y - cy) / ry)) * .96
    c = np.clip(v[..., :3] * np.array([.93, .15, .13], np.float32) + .02 * v[..., 3:], 0, 1); save(name, np.dstack([np.minimum(c, v[..., 3:]), v[..., 3]]) * k[..., None], box, 86, False)


# ---------- 身体 ----------
print('身体')
BODY = (880, 318, 1440, 905); gx, gy = grid(BODY); nt = aligned('notail_1'); B = sample(nt, BODY); md = aligned('mound_1'); mound = sample(md, BODY)
# 头后面的脖子用毛团那张补，压平下巴位置的折痕
def nblur(v, sig): return cv2.GaussianBlur(v, (0, 0), sig) / np.maximum(cv2.GaussianBlur(mound[..., 3], (0, 0), sig), .02)[..., None]


lo, hi = nblur(mound[..., :3], 7 * TS), nblur(mound[..., :3], 60 * TS)
flat = mound.copy(); flat[..., :3] = np.minimum(np.clip(mound[..., :3] * np.clip(hi * 1.01 / np.maximum(lo, .05), .8, 1.35), 0, 1), flat[..., 3:])
chin = 446 - .0011 * (gx - 1136) ** 2                                     # 头的下沿
SIDE = np.maximum(S(996, 962, gx), S(1268, 1296, gx)) * S(452, 436, gy); TOP = S(322, 366, gy)[..., None]
neck = lerp(lerp(B, flat, S(chin + 12, chin - 14, gy)), flat, SIDE) * TOP
# 作揖的身体。右边的轮廓用去掉尾巴的那张
g = lerp(sample(aligned('begg_1'), BODY), B, S(1284, 1312, gx))
m = S(740, 800, gy) * S(1000, 1040, gx) * S(1262, 1222, gx) * .75; g[..., :3] = lerp(g[..., :3], g[..., :3].mean(2, keepdims=True) * np.array([1.02, 1., .975], np.float32), m)     # 肚皮底下的阴影去掉粉紫色
save('beg', lerp(lerp(g, flat, S(chin - 2, chin - 26, gy)), flat, SIDE) * TOP, BODY, 84)
lk = (1060, 430, 1150, 520); stain('begink', sample(aligned('begg_1'), lk), lk, TS, 1108, 478, 38, 32, 462, 486)
# 前腿抬起后露出来的地方（后腿、肚皮的毛）用作揖那张的下半身
save('body', lerp(neck, g, S(664, 722, gy + 6 * np.sin(gx * .13) + 4 * np.sin(gx * .31)) * S(916, 944, gx)), BODY, 84)

# ---------- 两条支撑的前腿，抬起的右前爪 ----------
RL = (922, 470, 1146, 906); x, y = grid(RL)
m = poly(RL, [(930, 520), (985, 505), (1050, 520), (1092, 600), (1112, 680), (1127, 760), (1127, 912), (956, 912), (956, 850), (962, 800), (948, 700), (925, 640), (915, 560)], 6) * S(500, 600, y)
save('legR', sample(nt, RL) * m[..., None], RL, 85)
LL = (1112, 470, 1322, 906); x, y = grid(LL)
m = poly(LL, [(1200, 520), (1260, 505), (1330, 530), (1330, 600), (1296, 700), (1296, 800), (1287, 850), (1285, 912), (1131, 912), (1131, 760), (1146, 680), (1170, 600)], 6) * S(500, 600, y)
save('legL', sample(nt, LL) * m[..., None], LL, 85)
P = (950, 760, 1146, 906); x, y = grid(P); a = sample(aligned('ink_1'), P); red = S(.10, .30, a[..., 0] - a[..., 1]); red = np.clip(np.maximum(red, cv2.GaussianBlur(red, (0, 0), 1.5)), 0, 1)
save('legRink', a * (red * S(1130, 1122, x))[..., None], P, 85, False)
ARM = (846, 440, 1086, 736); x, y = grid(ARM)
m = poly(ARM, [(840, 480), (900, 470), (1000, 478), (1034, 505), (1048, 560), (1056, 620), (1058, 660), (1040, 700), (1000, 712), (900, 720), (840, 700)], 7) * S(716, 690, y)
a = sample(aligned('pawupf_1'), ARM); save('arm', a * m[..., None], ARM, 85)
# 沾红的肉垫：把深色的肉垫换成红色并保留高光，周围的毛染一圈淡红
lu = cv2.GaussianBlur(a[..., :3].mean(2), (0, 0), .8); zone = S(1.12, .96, np.hypot((x - 950) / 50, (y - 541) / 46)) * a[..., 3]
core = cv2.morphologyEx((S(.50, .34, lu) * zone).astype(np.float32), cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
pad = np.clip(cv2.GaussianBlur(cv2.dilate(core, np.ones((3, 3), np.uint8)), (0, 0), .9), 0, 1); near = cv2.GaussianBlur(pad, (0, 0), 3.2 * TS) * (1 - pad); b = a.copy()
b[..., :3] = lerp(b[..., :3], b[..., :3] * np.array([1.0, .50, .47], np.float32), np.clip(near * 1.5, 0, .85))
soft = cv2.GaussianBlur(a[..., :3].mean(2), (0, 0), 2.2); gl = S(.16, .34, soft) * S(.6, 1, cv2.erode(core, np.ones((7, 7), np.uint8)))
b[..., :3] = lerp(b[..., :3], np.stack([.66 + soft * .55 + gl * .12, .05 + gl * .30, .07 + gl * .28], 2).clip(0, 1).astype(np.float32), pad)
b[..., :3] = np.minimum(b[..., :3], b[..., 3:]); save('armink', b * m[..., None], ARM, 88, False)

# ---------- 尾巴、趴下、被举起、竖起的尾巴尖、大鼻子 ----------
TAIL = (1240, 420, 1640, 850); x, y = grid(TAIL); cut = 1300 + .27 * (y - 471) + np.maximum(0, y - 690) * .2
wide = np.maximum(S(cut - 6, cut + 12, x), S(cut - 74, cut - 30, x) * S(596, 640, y))      # 尾根往身体后面多留一截，摆动时不露缝
near = lambda a, r: cv2.GaussianBlur(cv2.dilate(a, np.ones((r, r), np.uint8)), (0, 0), r / 3)
save('tail', sample(load('base_2k'), TAIL) * (wide * S(806, 770, y + .12 * (x - 1400)) * (1 - np.clip(near(sample(hc0, TAIL)[..., 3], 13), 0, 1)) * (1 - S(1424, 1396, x) * S(470, 452, y)))[..., None], TAIL, 84)
LAY = (850, 330, 1662, 690); x, y = grid(LAY); src = aligned('lay_3'); hm = near(sample(hc0, LAY)[..., 3], 15); inner = S(985, 1010, x) * S(1290, 1262, x) * S(352, 392, y)
cl = lambda dx: sample(src, (LAY[0] + dx, LAY[1], LAY[2] + dx, LAY[3])) * (S(1400 - dx, 1416 - dx, x) * S(470, 440, y))[..., None]          # 耳朵挡住的那段后背，用右边的毛接过去
a = sample(src, LAY) * (1 - np.clip(hm, 0, 1) * S(500, 470, y))[..., None] * np.maximum(S(424, 446, y), S(985, 1010, x))[..., None]
save('lay', over(over(over(a, cl(66)), cl(126)), sample(md, LAY) * (inner * S(470, 440, y))[..., None]), LAY, 84)
lk = (850, 570, 1030, 672); stain('layink', sample(src, lk), lk, TS, 932, 640, 84, 46, 614, 640)
# 举起图的画幅是 base_tall：原画缩到 1100/941 后贴在 1536 宽的画布上。先按这个取一块方图，再用头部配准出精确的缩放和偏移
lift = load('liftg_1'); k = lift.shape[1] / 1536 * 1100 / 941; ox, oy = 731 - (768 - round(407 / 941 * 1100)) * 941 / 1100, -90 * 941 / 1100
_, M = register(sample(lift, (731, 0, 1672, 941), SQ, k, ox, oy), load('base_2k')); sc = float(np.hypot(M[0, 0], M[1, 0]))
kk, ox, oy = k / sc, 731 + M[0, 2] / SQ + (ox - 731) * sc, M[1, 2] / SQ + oy * sc
LIFT, LT = (600, 330, 1690, 1672), 1.12; v = sample(lift, LIFT, LT, kk, ox, oy); x, y = grid(LIFT, LT); hm = sample(hc0, LIFT, LT)[..., 3]
al = np.maximum(1 - np.clip(hm * 1.4, 0, 1), S(985, 1015, x) * S(1290, 1258, x) * S(372, 412, y)) * S(336, 380, y); save('lift', v * al[..., None], LIFT, 84)
lk = (730, 610, 930, 790); stain('liftink', sample(lift, lk, TS, kk, ox, oy), lk, TS, 812, 712, 80, 66, 690, 728)
n = load('snout_2'); N = (0., 0., 100., round(100. * n.shape[0] / n.shape[1], 2)); v = sample(n, N, 8.6, n.shape[1] / 100, 0, 0); x, y = grid(N, 8.6)
save('nose', v * S(0, 9, np.minimum(np.minimum(x, 100 - x), np.minimum(y, N[3] - y)))[..., None], N, 84, False)

# ---------- 头部深度，给转头时的视差用 ----------
d = cv2.GaussianBlur(np.load(DEPTH).astype(np.float32), (0, 0), 7); nx, ny = 34, 26
META['depth'] = {'nx': nx, 'ny': ny, 'v': [int(round(float(d[min(940, int(b)), min(1671, int(a))]) * 255)) for b in np.linspace(HEAD[1], HEAD[3], ny + 1) for a in np.linspace(HEAD[0], HEAD[2], nx + 1)]}
if not ONLY: (OUT / 'hf_rig.json').write_text(json.dumps(META, separators=(',', ':')))
print(f"合计 {sum(f.stat().st_size for f in OUT.glob('hf_*'))/1024:.0f} KB")
