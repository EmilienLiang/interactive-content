#!/usr/bin/env python3
"""把抠好的姿势图调到和原画同一种白：按亮度分位对齐一条单调曲线，再做很小的色偏校正。
  python tools/pose_grade.py            处理 creep_5a run_8b eat_5a trot_5a → assets_src/happy/poses/graded/
"""
from pathlib import Path
import numpy as np
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets_src/happy/poses/cut"
OUT = ROOT / "assets_src/happy/poses/graded"
PS = [2, 10, 25, 50, 75, 90, 98]
HERO = [155, 186, 203, 217, 229, 241, 253]      # 原画身体区域的亮度分位
HERO_RG, HERO_BG = 7.0, -2.0

def grade(a):
    a = a.astype(float); rgb = a[..., :3]; L = rgb.mean(2)
    px = rgb[a[..., 3] > 250]; l = px.mean(1); k = l > 120
    src = np.percentile(l[k], PS)
    xs = np.r_[0, 90, src, 256]; ys = np.r_[0, 90, HERO, 256]
    xs, idx = np.unique(xs, return_index=True); ys = ys[idx]
    new = np.interp(L, xs, ys)
    out = rgb * (new / np.maximum(L, 1))[..., None]
    w = np.clip((L - 130) / 50, 0, 1)[..., None]
    q = px[k]
    out += w * np.array([HERO_RG - np.median(q[:, 0] - q[:, 1]), 0, HERO_BG - np.median(q[:, 2] - q[:, 1])])
    # 阴影里的粉色收一收
    pink = np.clip(out[..., 0] - out[..., 1] - 13, 0, 40) * w[..., 0]
    out[..., 0] -= pink * .6; out[..., 2] -= np.clip(out[..., 2] - out[..., 1] - 4, 0, 40) * w[..., 0] * .6
    a[..., :3] = np.clip(out, 0, 255)
    return a.astype(np.uint8)

def defringe(rgba, amount=.88, scales=(3, 8, 24)):
    """半透明毛边的颜色换成附近不透明毛的颜色，去掉抠图残留的背景色边。rgba 为非预乘浮点图。"""
    import cv2
    rgba = np.ascontiguousarray(rgba, dtype=np.float32); a = rgba[..., 3] / 255
    w = cv2.erode((a > .97).astype(np.float32), np.ones((3, 3), np.uint8)); acc = np.zeros_like(rgba[..., :3]); wa = np.zeros_like(a)
    for s in scales:
        b = cv2.GaussianBlur(w, (0, 0), s); c = cv2.GaussianBlur(rgba[..., :3] * w[..., None], (0, 0), s) / np.maximum(b, 1e-5)[..., None]; k = (1 - wa) * np.clip(b * 25, 0, 1); acc += c * k[..., None]; wa += k
    t = (np.clip((.985 - a) / .3, 0, 1) * amount * np.clip(wa * 1.2, 0, 1))[..., None]; e = acc / np.maximum(wa, 1e-3)[..., None]
    rgba[..., :3] = rgba[..., :3] * (1 - t) + e * t
    return rgba

if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for n in ("creep_5a", "run_8b", "eat_5a", "trot_5a"):
        im = Image.fromarray(grade(np.asarray(Image.open(SRC / f"{n}.png").convert("RGBA")))); im.save(OUT / f"{n}.png"); print(n, im.size)
