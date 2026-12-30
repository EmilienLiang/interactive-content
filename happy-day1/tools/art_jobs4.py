import json
from pathlib import Path
R = Path(__file__).resolve().parent.parent
jobs = [dict(id="office_open", out="assets_src/scenes/office_open", ar="9:16", size="2K", refs=["assets_src/scenes/office_c.jpg"],
  prompt="Precise retouching of the attached photo. Keep everything pixel-aligned and unchanged: same camera, same desk, same laptop, same shelf, same wall, same floor planks, same light, same door frame position. The only change: the oak office door at the right rear is now wide open, swung away from the camera into the next room, hinged on its left side, so through the door frame we see a softly lit empty greige corridor with the same oak floor. No people, no animals, no text, no logos.")]
(R / "assets_src/scenes/jobs4.json").write_text(json.dumps(jobs, ensure_ascii=False, indent=1), encoding="utf-8")
