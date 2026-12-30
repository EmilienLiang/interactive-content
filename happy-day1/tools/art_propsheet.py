#!/usr/bin/env python3
"""小物件看样：棋盘格 + 深浅两种底。 art_propsheet.py out.jpg a.png b.png ..."""
import sys
from PIL import Image
o, *fs = sys.argv[1:]; C = 420; n = len(fs); cols = 4; rows = -(-n // cols)
s = Image.new("RGB", (cols * C, rows * C))
for i, f in enumerate(fs):
    im = Image.open(f).convert("RGBA"); print(f.split("/")[-1], im.size, "alpha", im.getchannel("A").getextrema(), im.getchannel("A").getbbox())
    im.thumbnail((C - 20, C - 20)); t = Image.new("RGB", (C, C), (150, 110, 80) if i % 2 else (70, 95, 80))
    t.paste(im, ((C - im.width) // 2, (C - im.height) // 2), im); s.paste(t, (i % cols * C, i // cols * C))
s.save(o, quality=88)
