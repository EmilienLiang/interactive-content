#!/usr/bin/env python3
"""图生视频 → 透明逐帧图集（run_b）。
白狗在绿幕上：绿色超出量和绿色本身的比值直接给出透明度（白毛没有绿色超出量，地上的影子只是变暗的绿，也会被一起去掉），
再反算前景色、压掉绿色溢出，最后在预乘状态下缩小，毛边干净。
  python tools/pose_vid_atlas.py <视频帧目录> [--start 0 --period 24 --unit 460 --cols 5 --q 76]
"""
import argparse, json, re
from pathlib import Path
import cv2, numpy as np, sys
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent; sys.path.insert(0, str(ROOT / "tools")); import pose_grade as pg
ap = argparse.ArgumentParser(); ap.add_argument("dir"); ap.add_argument("--start", type=int, default=0); ap.add_argument("--period", type=int, default=24)
ap.add_argument("--unit", type=int, default=460); ap.add_argument("--cols", type=int, default=5); ap.add_argument("--q", type=int, default=76); ap.add_argument("--debug")
A = ap.parse_args(); fs = sorted(Path(A.dir).glob("*.png")); print(len(fs), "frames")
VH = 1200 * .6 * 1764 / 1920            # 视频里 1 个坐姿高度的像素数（首帧合成时的缩放推出来的）
OX = ((1920 - 1497) // 2 + (201 + 600 / 720 * 1200) * .6) * 1764 / 1920

def key(f):
    c = np.asarray(Image.open(f).convert("RGB")).astype(np.float32); h, w = c.shape[:2]
    b = np.median(np.concatenate([c[:40].reshape(-1, 3), c[-40:].reshape(-1, 3), c[:, :40].reshape(-1, 3)]), 0)
    e = c[..., 1] - np.maximum(c[..., 0], c[..., 2]); r0 = (b[1] - max(b[0], b[2])) / b[1]
    a = 1 - (e / np.maximum(c[..., 1], 1)) / r0; a0 = a; a = np.clip((a - .2) / (.92 - .2), 0, 1)
    solid = cv2.morphologyEx((a > .9).astype(np.uint8), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)); inner = cv2.erode(solid, np.ones((13, 13), np.uint8)); a = np.maximum(a, cv2.GaussianBlur(inner.astype(np.float32), (0, 0), 2) * (inner > 0))
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > .15).astype(np.uint8)); k = 1 + np.argmax(st[1:, 4]); near = cv2.dilate((lab == k).astype(np.uint8), np.ones((25, 25), np.uint8)); a *= near
    F = (c - (1 - a[..., None]) * b) / np.maximum(a[..., None], .08); F = np.clip(F, 0, 255)
    lim = (F[..., 0] + F[..., 2]) / 2 + 3; F[..., 1] = np.minimum(F[..., 1], np.maximum(lim, 0) if True else lim)
    F[..., 0] = np.maximum(F[..., 0], np.maximum(F[..., 1], F[..., 2]))    # 这只狗的毛只会偏暖，红低于绿蓝就是绿幕残留
    F = pg.defringe(np.dstack([F, a * 255]), .95, (5, 14, 40))[..., :3]
    # 毛缝里透出来的暗绿会变成深色小点：带绿的、又比附近毛暗的像素提到附近毛色；眼睛鼻子嘴附近不动
    lum = F.mean(2); face = cv2.dilate(cv2.morphologyEx(((lum < 95) & (a0 > .97)).astype(np.uint8), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)), np.ones((31, 31), np.uint8)) > 0
    ok = ((a > .97) & (lum > 165)).astype(np.float32); d = cv2.GaussianBlur(ok, (0, 0), 9); loc = cv2.GaussianBlur(F * ok[..., None], (0, 0), 9) / np.maximum(d, 1e-4)[..., None]
    k = (np.clip((.985 - a0) / .05, 0, 1) * np.clip(d * 12, 0, 1) * ~face)[..., None]; F = F + np.maximum(loc * .97 - F, 0) * k
    return np.dstack([F * a[..., None], a * 255])

fr = [key(fs[(A.start + i)]) for i in range(A.period)]
al = np.max([f[..., 3] for f in fr], 0); ys = np.where((al > 20).sum(1) > 2)[0]; xs = np.where((al > 20).sum(0) > 2)[0]
x0, x1, y0, y1 = xs[0] - 8, xs[-1] + 9, ys[0] - 8, ys[-1] + 9
low = [np.where((f[..., 3] > 128).sum(1) > 6)[0][-1] for f in fr]; ground = np.percentile(low, 80); print("lowest per frame", low, "ground", ground)
# 视频里狗会慢慢往上飘：着地的帧按脚底高度拉回地面线，腾空的帧在两头之间插值
st = np.array([l > ground - 48 for l in low]); k = np.arange(A.period); want = np.array([ground - l for l in low], float); kk = np.concatenate([k[st] - A.period, k[st], k[st] + A.period]); ww = np.tile(want[st], 3)
drop = np.interp(k, kk, ww); drop = np.convolve(np.concatenate([drop[-2:], drop, drop[:2]]), [.1, .2, .4, .2, .1], "valid") * .85; print("stance", st.astype(int), "drop", drop.round())
s = A.unit / VH; W, H = round((x1 - x0) * s), round((y1 - y0) * s); rows = -(-A.period // A.cols); at = np.zeros((rows * (H + 2), A.cols * (W + 2), 4), np.float32)
box = []   # 每帧看得见的外框 [左, 上, 宽, 高]
for i, f in enumerate(fr):
    q = cv2.resize(f[y0:y1, x0:x1], (W, H), interpolation=cv2.INTER_AREA); r, c = divmod(i, A.cols); at[r * (H + 2):r * (H + 2) + H, c * (W + 2):c * (W + 2) + W] = q; v = np.where((q[..., 3] > 110).sum(0) > 1)[0]; u = np.where((q[..., 3] > 110).sum(1) > 1)[0]; box += [[int(v[0]), int(u[0]), int(v[-1] - v[0] + 1), int(u[-1] - u[0] + 1)]]
a = at[..., 3:4]; rgb = at[..., :3] / np.maximum(a, 1) * 255
g = pg.grade(np.dstack([rgb, a])).astype(np.float32); bg = cv2.GaussianBlur(at, (0, 0), 6); fill = np.where(bg[..., 3:4] > 1, bg[..., :3] / np.maximum(bg[..., 3:4], 1) * 255, 232)
g[..., :3] = np.where(a > 12, g[..., :3], np.clip(fill, 0, 255)); im = Image.fromarray(np.clip(g, 0, 255).astype(np.uint8)); out = ROOT / "assets/happy/poses/run_b.webp"; im.save(out, quality=A.q, method=6, alpha_quality=80, exact=True)
meta = {"size": [im.width, im.height], "cols": A.cols, "n": A.period, "cell": [W, H], "pad": 2, "unit": A.unit, "ox": round(float((OX - x0) * s), 1), "oy": round(float((ground + 2 - y0) * s), 1), "box": box, "dy": [round(float(v * s), 1) for v in drop]}
print(im.size, out.stat().st_size // 1024, "KB", meta)
js = ROOT / "src/happy/poses/run_b.js"
if js.exists(): js.write_text(re.sub(r"/\*ATLAS\*/.*?/\*END\*/", lambda m: "/*ATLAS*/" + json.dumps(meta, separators=(",", ":")) + "/*END*/", js.read_text(encoding="utf-8"), flags=re.S), encoding="utf-8")
if A.debug:
    bgc = Image.new("RGB", im.size, (110, 125, 150)); bgc.paste(im, (0, 0), im); bgc.thumbnail((2000, 2000)); bgc.save(A.debug)
