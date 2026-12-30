#!/usr/bin/env python3
"""图生视频（首尾帧同一张图，做循环）。 python3 tools/pose_vid_gen.py <model> <输出不带扩展名> <图片> <params json> <prompt>"""
import json, sys, time, urllib.request
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pose_lk_gen as lk
model, stem, img, params, prompt = sys.argv[1:6]
u = lk.data_uri(img); params = json.loads(params); params["images"] = [u, u] if params.pop("_loop", True) else [u]
t0 = time.time(); st, r = lk.call("POST", "/v1/media/generate", {"model": model, "prompt": prompt, "params": params})
tid = (r.get("data") or {}).get("task_id"); print("submit", st, r.get("code"), r.get("msg"), tid, flush=True)
if not tid: print(json.dumps(r, ensure_ascii=False)[:600]); raise SystemExit(1)
s = {}
while time.time() - t0 < 1500:
    time.sleep(8)
    try: _, s = lk.call("GET", f"/v1/skills/task-status?task_id={tid}", timeout=60)
    except Exception as e: print("poll", str(e)[:80]); continue
    if s.get("is_final"): break
urls = s.get("result_urls") or ([s["result_url"]] if s.get("result_url") else [])
print("final", s.get("state"), "cost", s.get("cost"), s.get("error_code"), str(s.get("error"))[:300], f"{time.time()-t0:.0f}s", flush=True)
Path(stem + ".status.json").write_text(json.dumps({"model": model, "task_id": tid, "cost": s.get("cost"), "state": s.get("state"), "error": s.get("error"), "url": urls, "prompt": prompt, "params": {k: v for k, v in params.items() if k != "images"}}, ensure_ascii=False, indent=1))
if urls:
    for i in range(5):
        try:
            b = urllib.request.urlopen(urllib.request.Request(urls[0], headers={"User-Agent": lk.UA}), timeout=300).read(); Path(stem + ".mp4").write_bytes(b); print("saved", len(b)); break
        except Exception as e: print("dl retry", str(e)[:80]); time.sleep(5)
