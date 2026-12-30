#!/usr/bin/env python3
"""Marketplace (lk888) helpers for the sound work: submit, poll, download, listen. Never prints credentials.

Import only. Env file: LK_ENV_FILE (default: the 云绮传 project .env) with LK_API_KEY / LK_API_BASE.
Every request is logged to assets_src/audio/calls.jsonl (no secrets).
"""
import base64, json, os, re, subprocess, tempfile, threading, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets_src/audio"
CALLS = SRC / "calls.jsonl"
ENV_FILE = os.environ.get("LK_ENV_FILE", os.path.expanduser("~/Desktop/多模态硬件/云绮传互动短剧/.env"))
UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
JUDGE_MODEL = "gem-4-neon"
_lock = threading.Lock()
_env = {}


def env():
    if not _env:
        for line in Path(ENV_FILE).read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                _env[k.strip()] = v.strip().strip('"').strip("'")
    return _env


def scrub(s):
    for k, v in env().items():
        if len(v) > 8 and re.search("KEY|TOKEN|SECRET|APPID", k):
            s = s.replace(v, "***")
    return s


def log(o):
    with _lock:
        CALLS.parent.mkdir(parents=True, exist_ok=True)
        with CALLS.open("a", encoding="utf-8") as f:
            f.write(json.dumps({"t": time.strftime("%Y-%m-%d %H:%M:%S"), **o}, ensure_ascii=False) + "\n")


def api(method, path, body=None, timeout=300):
    h = {"Authorization": "Bearer " + env()["LK_API_KEY"], "User-Agent": UA, "Accept": "application/json"}
    data = None
    if body is not None:
        data = json.dumps(body, ensure_ascii=False).encode()
        h["Content-Type"] = "application/json; charset=utf-8"
    req = urllib.request.Request(env()["LK_API_BASE"].rstrip("/") + path, data=data, method=method, headers=h)
    for attempt in range(8):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            try:
                return e.code, json.loads(raw)
            except ValueError:
                return e.code, {"_raw": scrub(raw[:400])}
        except urllib.error.URLError as e:
            # A TLS handshake that dies before the request is written cannot have created a paid task; GETs are always safe.
            why = str(getattr(e, "reason", e))
            if attempt == 7 or (method != "GET" and not re.search("SSL|EOF|refused", why)):
                raise
            time.sleep(2 + attempt)


def download(url, dest):
    site = "{0.scheme}://{0.netloc}/".format(urllib.parse.urlparse(env()["LK_API_BASE"]))
    last = None
    if Path(dest).exists() and Path(dest).stat().st_size > 1000:
        return dest
    for _ in range(12):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": site})  # no key to the CDN
            with urllib.request.urlopen(req, timeout=180) as r:
                Path(dest).write_bytes(r.read())
            return dest
        except Exception as ex:  # download only, never regenerate
            last = ex
            time.sleep(3)
    raise last


def media(name, model, prompt, params, outdir, limit=600):
    """Generate once and cache: <outdir>/<name>.meta.json plus the audio files."""
    outdir = Path(outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    mp = outdir / f"{name}.meta.json"
    if mp.exists():
        m = json.loads(mp.read_text(encoding="utf-8"))
        if m.get("state") == "success":
            return {**m, "cached": True}
    t0 = time.time()
    pend = outdir / f"{name}.task"  # paid task id, kept so a dropped connection never pays twice
    tid = pend.read_text().strip() if pend.exists() else None
    st, o = (0, {}) if tid else api("POST", "/v1/media/generate", {"model": model, "prompt": prompt, "params": params})
    tid = tid or ((o.get("data") or {}).get("task_id") if isinstance(o, dict) else None)
    if tid:
        pend.write_text(str(tid))
    if not tid:
        msg = scrub(json.dumps(o, ensure_ascii=False)[:400])
        log({"kind": "media", "model": model, "name": name, "http": st, "error": msg})
        return {"name": name, "state": "submit_failed", "error": msg}
    s = {}
    while time.time() - t0 < limit:
        time.sleep(4)
        _, s = api("GET", "/v1/skills/task-status?task_id=" + urllib.parse.quote(str(tid)), timeout=60)
        if isinstance(s.get("data"), dict):
            s = s["data"]
        if s.get("is_final") or s.get("state") in ("success", "failed"):
            break
    urls = s.get("result_urls") or ([s["result_url"]] if s.get("result_url") else [])
    meta = {"name": name, "model": model, "task_id": tid, "state": s.get("state"), "cost": s.get("cost"),
            "seconds": round(time.time() - t0, 1), "prompt": prompt, "params": params, "files": [], "error": s.get("error")}
    for i, u in enumerate(urls, 1):
        ext = os.path.splitext(u.split("?")[0])[1].lower() or ".mp3"
        dest = outdir / (f"{name}{ext}" if len(urls) == 1 else f"{name}_{i}{ext}")
        download(u, dest)
        meta["files"].append(dest.name)
    log({"kind": "media", "model": model, "name": name, "task_id": tid, "state": meta["state"], "cost": meta["cost"],
         "seconds": meta["seconds"], "error": meta["error"]})
    mp.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    pend.unlink(missing_ok=True)
    return meta


def listen(parts, level="high", tag="", temperature=0.6):
    """Ask the listening model about labelled audio. parts: list of str (text) or Path (audio). Returns parsed JSON or {'error'}."""
    ps = []
    for p in parts:
        if isinstance(p, Path):
            with tempfile.TemporaryDirectory() as td:
                small = Path(td) / "s.mp3"
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(p), "-ac", "1", "-ar", "32000", "-b:a", "96k", str(small)], check=True)
                ps.append({"inlineData": {"mimeType": "audio/mp3", "data": base64.b64encode(small.read_bytes()).decode()}})
        else:
            ps.append({"text": p})
    body = {"contents": [{"role": "user", "parts": ps}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False},
                                 "responseMimeType": "application/json", "temperature": temperature}}
    url = env()["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{JUDGE_MODEL}:streamGenerateContent?alt=sse"
    text, usage, err = [], None, None
    for attempt in range(3):
        text, usage, err = [], None, None
        try:
            req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                                         headers={"Authorization": "Bearer " + env()["LK_API_KEY"], "Content-Type": "application/json",
                                                  "Accept": "text/event-stream", "User-Agent": UA})
            with urllib.request.urlopen(req, timeout=400) as r:
                for raw in r:
                    line = raw.decode("utf-8", "replace").strip()
                    if not line.startswith("data:") or line[5:].strip() in ("", "[DONE]"):
                        continue
                    try:
                        o = json.loads(line[5:].strip())
                    except json.JSONDecodeError:
                        continue
                    if o.get("error"):
                        err = scrub(json.dumps(o["error"], ensure_ascii=False)[:300])
                    usage = o.get("usageMetadata") or usage
                    for c in o.get("candidates") or []:
                        for part in (c.get("content") or {}).get("parts") or []:
                            if part.get("text") and not part.get("thought"):
                                text.append(part["text"])
        except urllib.error.HTTPError as ex:
            err = scrub(f"HTTP {ex.code} " + ex.read().decode("utf-8", "replace")[:300])
        except Exception as ex:
            err = scrub(f"{type(ex).__name__}: {str(ex)[:200]}")
        if text:
            break
        time.sleep(3)
    log({"kind": "listen", "model": JUDGE_MODEL, "tag": tag, "ok": bool(text), "usage": {k: (usage or {}).get(k) for k in ("promptTokenCount", "candidatesTokenCount", "thoughtsTokenCount")}, "error": err})
    t = "".join(text)
    m = re.search(r"[\[{].*[\]}]", t, re.S)
    try:
        return json.loads(m.group(0))
    except Exception:
        return {"error": err or "unparsable: " + t[:300]}
