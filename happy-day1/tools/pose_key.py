#!/usr/bin/env python3
"""把画在纯蓝底上的 Happy 抠出来（按「蓝比红多多少」解透明度，毛尖的半透明也能留住），再调成和原画同一种白。
  python tools/pose_key.py            处理 back_1（带尾巴）和 back_1_notail（同一张图去掉尾巴），输出到 cut/ 和 graded/
原图由 Gemini 桥里的生图工具生成，提示词在 assets_src/happy/poses/jobs_back.txt。
"""
import sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parent)); import pose_grade as pg
P = Path(__file__).resolve().parent.parent / "assets_src/happy/poses"


def fill(img, w, scales=(4, 12, 40, 120)):
    """只看 w 为 1 的像素，把颜色平滑地铺满整张图。"""
    out = np.zeros_like(img); left = np.ones(w.shape, np.float32)
    for s in scales:
        b = cv2.GaussianBlur(w, (0, 0), s); c = cv2.GaussianBlur(img * w[..., None], (0, 0), s) / np.maximum(b, 1e-5)[..., None]; k = left * np.clip(b * 20, 0, 1); out += c * k[..., None]; left -= k
    return out + (img * w[..., None]).sum((0, 1)) / w.sum() * left[..., None]


def key(im):
    c = np.asarray(im.convert("RGB")).astype(np.float32); d = c[..., 2] - c[..., 0]; ratio = d / np.maximum(c[..., 2], 1)
    bg = cv2.erode((ratio > .57).astype(np.float32), np.ones((3, 3), np.uint8)); B = fill(c, bg); fg = cv2.erode((ratio < .05).astype(np.float32), np.ones((3, 3), np.uint8)); F = fill(c, fg)
    bd = B[..., 2] - B[..., 0]; fd = np.minimum(F[..., 2] - F[..., 0], 8); a = np.clip((bd - d) / np.maximum(bd - fd, 1), 0, 1); a = np.clip((a - .045) / .93, 0, 1)
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > .12).astype(np.uint8)); a *= lab == 1 + np.argmax(st[1:, 4]) if n > 1 else 1            # 只留狗，去掉零星噪点
    col = np.clip((c - (1 - a[..., None]) * B) / np.maximum(a, .06)[..., None], 0, 255); t = np.clip((a - .15) / .5, 0, 1)[..., None]; col = col * t + F * (1 - t)
    over = np.clip(col[..., 2:3] - col[..., 0:1] - 2, 0, None); col[..., 2:3] -= over; col[..., 1:2] -= np.clip(col[..., 1:2] - col[..., 0:1] - 2, 0, None) * .7      # 去掉毛里反射的蓝
    return np.dstack([col, a * 255]).astype(np.uint8)


if __name__ == "__main__":
    for n in ("back_1", "back_1_notail"):
        o = key(Image.open(P / f"cand/{n}.jpg")); Image.fromarray(o).save(P / f"cut/{n}.png"); g = pg.grade(o); Image.fromarray(g).save(P / f"graded/{n}.png"); a = o[..., 3]; ys, xs = np.where(a > 60); print(n, o.shape[1::-1], "范围", xs.min(), ys.min(), xs.max(), ys.max())
