#!/usr/bin/env python3
"""底图 → 深度图（Depth Anything V2 Small，ONNX，本地 CPU 推理）。

  .venv/bin/python tools/depth.py <输入图> <输出.png> [--width 256] [--blur 1.6]

输出 8 位灰度 PNG：越亮越近。引擎只用它做视差位移，所以分辨率很低就够，并且会做轻微模糊，
减少深度断层处的拉扯。
"""
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

HERE = Path(__file__).resolve().parent
MODEL_DIR = HERE / "models" / "depth-anything-v2-small"
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
_session = None


def session():
    global _session
    if _session is None:
        for name in ("model.onnx", "model_fp16.onnx", "model_quantized.onnx"):
            if (MODEL_DIR / name).exists():
                _session = ort.InferenceSession(str(MODEL_DIR / name), providers=["CPUExecutionProvider"])
                print("model:", name)
                break
        else:
            raise SystemExit("没有找到深度模型文件：" + str(MODEL_DIR))
    return _session


def estimate(path, width=256, blur=1.6):
    im = Image.open(path).convert("RGB")
    W, H = im.size
    scale = 518 / min(W, H)
    w, h = max(14, round(W * scale / 14) * 14), max(14, round(H * scale / 14) * 14)
    x = np.asarray(im.resize((w, h), Image.BICUBIC), dtype=np.float32) / 255.0
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    s = session()
    d = s.run(None, {s.get_inputs()[0].name: x})[0].squeeze().astype(np.float32)
    lo, hi = np.percentile(d, 1), np.percentile(d, 99)   # 去掉极端值，把动态范围用满
    d = np.clip((d - lo) / max(1e-6, hi - lo), 0, 1)
    out = Image.fromarray((d * 255).astype(np.uint8), "L").resize((width, round(width * H / W)), Image.BICUBIC)
    if blur:
        out = out.filter(ImageFilter.GaussianBlur(blur))
    return out


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        raise SystemExit(__doc__)
    width, blur = 256, 1.6
    for i, v in enumerate(a):
        if v == "--width":
            width = int(a[i + 1])
        if v == "--blur":
            blur = float(a[i + 1])
    out = estimate(a[0], width, blur)
    out.save(a[1], optimize=True)
    print("saved", a[1], out.size)


if __name__ == "__main__":
    main()
