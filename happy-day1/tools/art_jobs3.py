import json
from pathlib import Path
import art_jobs2 as J
R = J.R
photo = J.photo.replace("At the extreme left and right edges a narrow strip of the greige office wall and the glowing edge of a softbox light on a thin stand can be seen.",
 "Along the left side and the right side, symmetrically, part of a glowing rectangular softbox light on a thin black stand is clearly visible in front of a strip of greige office wall, each taking roughly the outer 17 percent of the picture width, angled toward the centre.")
assert photo != J.photo
jobs = [J.j("photo_c", "photo", photo), J.j("photo_d", "photo", photo + " The paper is a clean neutral soft white, even and smooth without coloured patches."),
 dict(id="desk_b", out="assets_src/scenes/desk_b", ar="9:16", size="2K", refs=["assets_src/scenes/desk_a.jpg"],
  prompt="Precise retouching of the attached photo. Keep everything pixel-aligned and unchanged: same desk, same wood grain, same glass, same pen, same sticky notes, same plant, same light. The only change: every key of the keyboard in the top left corner becomes a completely blank smooth dark key cap, with no letters, no numbers, no symbols and no words printed on it at all."),
 dict(id="paw_red", out="assets_src/props/paw_red", ar="1:1", size="1K", transparent=True,
  prompt="One single small dog paw print stamped in vermilion red ink, seen perfectly flat from directly above, pointing straight up: one larger rounded triangular central pad and four oval toe pads in an arc above it, no claws. Real rubber-stamp ink texture with slightly uneven density, tiny speckled gaps and a slightly darker wet rim, natural small irregularities at the edges. Only the ink marks are visible, everything else is fully transparent, including the gaps between the pads. Centred, filling most of the frame. No paper, no shadow, no text."),
]
if __name__ == "__main__": (R / "assets_src/scenes/jobs3.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
