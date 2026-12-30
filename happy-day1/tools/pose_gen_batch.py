#!/usr/bin/env python3
"""按任务清单批量生图（banana-3）。已存在的输出会跳过，可反复运行。

  python3 tools/gen_batch.py <jobs.json> [--only id1,id2] [--workers 3]

任务：{"id","out"(不带扩展名),"ar","size","prompt","refs":[路径],"transparent":bool}
"""
import json, os, sys, time, threading, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pose_lk_gen as lk

ROOT = Path(__file__).resolve().parent.parent
lock = threading.Lock()


def log(*a):
    with lock:
        print(time.strftime("%H:%M:%S"), *a, flush=True)


def run(job):
    stem = ROOT / job["out"]
    if any(stem.with_suffix(e).exists() for e in (".jpg", ".jpeg", ".png", ".webp")):
        log("skip", job["id"]); return
    stem.parent.mkdir(parents=True, exist_ok=True)
    params = {"aspectRatio": job.get("ar", "9:16"), "imageSize": job.get("size", "2K")}
    if job.get("thinking"): params["thinkingLevel"] = job["thinking"]
    if job.get("transparent"): params["background"] = "TRANSPARENT"
    if job.get("refs"): params["images"] = [lk.data_uri(ROOT / r) for r in job["refs"]]
    for attempt in range(3):
        t0 = time.time()
        st, resp = lk.call("POST", "/v1/media/generate", {"model": "banana-3", "prompt": job["prompt"], "params": params})
        tid = (resp.get("data") or {}).get("task_id") if isinstance(resp, dict) else None
        if not tid:
            log("submit failed", job["id"], st, json.dumps(resp, ensure_ascii=False)[:300]); time.sleep(8); continue
        s = {}
        while time.time() - t0 < 600:
            time.sleep(5)
            try:
                _, s = lk.call("GET", f"/v1/skills/task-status?task_id={tid}", timeout=60)
            except Exception as e:
                log("poll error", job["id"], str(e)[:80]); continue
            if s.get("is_final"): break
        urls = s.get("result_urls") or ([s["result_url"]] if s.get("result_url") else [])
        if s.get("state") != "success" or not urls:
            log("task failed", job["id"], s.get("state"), s.get("error_code"), str(s.get("error"))[:200])
            if s.get("error_code") in ("content_policy_violation",): return
            continue
        ext = os.path.splitext(urls[0].split("?")[0])[1].lower() or ".png"
        for d in range(6):
            try:
                req = urllib.request.Request(urls[0], headers={"User-Agent": lk.UA, "Accept": "*/*"})
                with urllib.request.urlopen(req, timeout=300) as r: b = r.read()
                stem.with_suffix(ext).write_bytes(b)
                stem.with_suffix(".status.json").write_text(json.dumps({"task_id": tid, "cost": s.get("cost"), "channel": s.get("channel_group"), "url": urls[0]}, ensure_ascii=False))
                log("saved", job["id"], ext, len(b), "bytes cost", s.get("cost"), f"{time.time()-t0:.0f}s"); return
            except Exception as e:
                log("download retry", job["id"], d + 1, str(e)[:100]); time.sleep(5 * (d + 1))
        return
    log("GAVE UP", job["id"])


def main():
    a = sys.argv[1:]
    jobs = json.loads(Path(a[0]).read_text(encoding="utf-8"))
    if "--only" in a:
        only = set(a[a.index("--only") + 1].split(",")); jobs = [j for j in jobs if j["id"] in only]
    workers = int(a[a.index("--workers") + 1]) if "--workers" in a else 3
    with ThreadPoolExecutor(workers) as ex: list(ex.map(run, jobs))
    log("batch done")


if __name__ == "__main__":
    main()
