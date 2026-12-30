#!/usr/bin/env python3
"""Minimal banana-3 client for the lk888 media API (stdlib only). Never prints the key.

  python3 lk_gen.py <out_stem> <aspectRatio> <imageSize> "<prompt>" [--ref path ...] [--transparent] [--thinking minimal|medium|high]

Env file: LK_ENV_FILE (default: the 云绮传 project .env) with LK_API_KEY / LK_API_BASE.
"""
import base64, json, mimetypes, os, sys, time, urllib.error, urllib.request
from pathlib import Path

ENV_FILE = os.environ.get("LK_ENV_FILE", os.path.expanduser("~/Desktop/多模态硬件/云绮传互动短剧/.env"))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"


def load_env(p):
    env = {}
    for line in Path(p).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


ENV = load_env(ENV_FILE)
BASE = ENV["LK_API_BASE"].rstrip("/")


def call(method, path, body=None, timeout=300):
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    h = {"Authorization": "Bearer " + ENV["LK_API_KEY"], "User-Agent": UA, "Accept": "application/json"}
    if data:
        h["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", "replace")
        try:
            return e.code, json.loads(raw)
        except ValueError:
            return e.code, {"_raw": raw[:500]}


def data_uri(path):
    b = Path(path).read_bytes()
    mime = mimetypes.guess_type(str(path))[0] or "image/png"
    return f"data:{mime};base64," + base64.b64encode(b).decode()


def main():
    a = sys.argv[1:]
    stem, ar, size, prompt = a[0], a[1], a[2], a[3]
    params = {"aspectRatio": ar, "imageSize": size}
    refs = []
    i = 4
    while i < len(a):
        if a[i] == "--ref":
            refs.append(a[i + 1]); i += 2
        elif a[i] == "--transparent":
            params["background"] = "TRANSPARENT"; i += 1
        elif a[i] == "--thinking":
            params["thinkingLevel"] = a[i + 1]; i += 2
        else:
            raise SystemExit("bad arg " + a[i])
    if refs:
        params["images"] = [data_uri(r) for r in refs]
    t0 = time.time()
    st, resp = call("POST", "/v1/media/generate", {"model": "banana-3", "prompt": prompt, "params": params})
    tid = (resp.get("data") or {}).get("task_id") if isinstance(resp, dict) else None
    print("submit http", st, "code", resp.get("code"), "msg", resp.get("msg"), "task_id", tid, "error_code", resp.get("error_code"))
    if not tid:
        print(json.dumps(resp, ensure_ascii=False)[:800]); raise SystemExit(1)
    last = None
    while True:
        st, s = call("GET", f"/v1/skills/task-status?task_id={tid}", timeout=60)
        if s.get("state") != last:
            last = s.get("state"); print(f"  +{time.time()-t0:5.1f}s state={last} progress={s.get('progress')} cost={s.get('cost')}")
        if s.get("is_final"):
            break
        if time.time() - t0 > 600:
            raise SystemExit("timeout")
        time.sleep(5)
    keep = {k: s.get(k) for k in ("task_id", "model", "state", "status", "cost", "channel_group", "result_type", "result_url",
                                    "result_urls", "error", "error_code", "refunded", "duration_seconds", "created_at", "completed_at")}
    Path(stem + ".status.json").write_text(json.dumps(keep, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(keep, ensure_ascii=False, indent=1))
    urls = s.get("result_urls") or ([s["result_url"]] if s.get("result_url") else [])
    for n, u in enumerate(urls):
        ext = os.path.splitext(u.split("?")[0])[1].lower() or ".png"
        dest = f"{stem}{'' if n == 0 else '_' + str(n + 1)}{ext}"
        for attempt in range(5):
            try:
                req = urllib.request.Request(u, headers={"User-Agent": UA, "Accept": "*/*"})
                with urllib.request.urlopen(req, timeout=300) as r:
                    b = r.read()
                Path(dest).write_bytes(b)
                print("saved", dest, len(b), "bytes; total", round(time.time() - t0, 1), "s")
                break
            except Exception as e:  # download-only retry, never regenerate
                print("  download retry", attempt + 1, type(e).__name__, str(e)[:120]); time.sleep(4 * (attempt + 1))


if __name__ == "__main__":
    main()
