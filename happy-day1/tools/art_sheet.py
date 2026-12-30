#!/usr/bin/env python3
"""把几张截图横向拼成一张，方便一次看完。 sheet.py out.jpg a.jpg b.jpg ... [--h 760]"""
import sys
from PIL import Image
a = sys.argv[1:]; h = 760
if '--h' in a: i = a.index('--h'); h = int(a[i + 1]); del a[i:i + 2]
ims = [Image.open(p).convert('RGB') for p in a[1:]]
ims = [im.resize((round(im.width * h / im.height), h), Image.LANCZOS) for im in ims]
sheet = Image.new('RGB', (sum(im.width for im in ims) + 8 * (len(ims) - 1), h), (30, 30, 30))
x = 0
for im in ims: sheet.paste(im, (x, 0)); x += im.width + 8
sheet.save(a[0], quality=88); print(a[0], sheet.size)
