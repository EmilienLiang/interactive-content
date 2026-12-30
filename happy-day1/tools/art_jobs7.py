import json
from pathlib import Path
R = Path(__file__).resolve().parent.parent
jobs = [dict(id="laptop_c", out="assets_src/scenes/laptop_c", ar="9:16", size="2K", refs=["assets_src/scenes/laptop_a.jpg"],
  prompt="Precise retouching of the attached photo. Keep everything pixel-aligned and unchanged: same camera, same laptop body, same screen, same blank pale grey display, same trackpad, same background, same light. The only change: the keyboard inside the same dark key area is replaced by a correct normal laptop keyboard with only six rows of larger dark key caps that fill exactly the same area, with exactly one single long space bar in the bottom row. Every key cap is completely blank and smooth, no letters, no numbers, no symbols, no words.")]
(R / "assets_src/scenes/jobs7.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
