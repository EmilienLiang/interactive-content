#!/usr/bin/env python3
"""One-shot Volcengine TTS (seed-tts-2.0, HTTP unidirectional streaming V3). Never prints credentials.

  python3 volc_tts_one.py <out.mp3> <speaker> "<text>" [--context "语音指令"] [--rate -10] [--bitrate 32000] [--sr 24000] [--subtitle]

Env file: VOLC_ENV_FILE (default: the 云绮传 project .env) with VOLC_TTS_APPID / VOLC_TTS_ACCESS_TOKEN / VOLC_TTS_ENDPOINT.
"""
import base64, json, os, sys, time, urllib.error, urllib.request, uuid
from pathlib import Path

ENV_FILE = os.environ.get("VOLC_ENV_FILE", os.path.expanduser("~/Desktop/多模态硬件/云绮传互动短剧/.env"))


def load_env(p):
    env = {}
    for line in Path(p).read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def main():
    a = sys.argv[1:]
    out, speaker, text = a[0], a[1], a[2]
    ap = {"format": "mp3", "sample_rate": 24000}
    add = {}
    i = 3
    while i < len(a):
        if a[i] == "--context":
            add["context_texts"] = [a[i + 1]]; i += 2
        elif a[i] == "--rate":
            ap["speech_rate"] = int(a[i + 1]); i += 2
        elif a[i] == "--bitrate":
            ap["bit_rate"] = int(a[i + 1]); add["disable_default_bit_rate"] = True; i += 2
        elif a[i] == "--sr":
            ap["sample_rate"] = int(a[i + 1]); i += 2
        elif a[i] == "--subtitle":
            ap["enable_subtitle"] = True; i += 1
        else:
            raise SystemExit("bad arg " + a[i])
    env = load_env(ENV_FILE)
    req = {"user": {"uid": "hp-invite"}, "req_params": {"text": text, "speaker": speaker, "audio_params": ap}}
    if add:
        req["req_params"]["additions"] = json.dumps(add, ensure_ascii=False)
    rid = str(uuid.uuid4())
    headers = {"X-Api-App-Id": env["VOLC_TTS_APPID"], "X-Api-Access-Key": env["VOLC_TTS_ACCESS_TOKEN"],
               "X-Api-Resource-Id": "seed-tts-2.0", "X-Api-Request-Id": rid, "Content-Type": "application/json",
               "X-Control-Require-Usage-Tokens-Return": "text_words"}
    t0 = time.time()
    r = urllib.request.Request(env["VOLC_TTS_ENDPOINT"], data=json.dumps(req, ensure_ascii=False).encode(), headers=headers, method="POST")
    tries = int(os.environ.get("VOLC_CONNECT_TRIES", "8"))
    for attempt in range(1, tries + 1):
        try:
            with urllib.request.urlopen(r, timeout=90) as resp:
                http, logid, raw = resp.status, resp.headers.get("X-Tt-Logid"), resp.read()
            break
        except urllib.error.HTTPError as e:
            http, logid, raw = e.code, (e.headers.get("X-Tt-Logid") if e.headers else None), e.read()
            break
        except urllib.error.URLError as e:
            # Only connection-phase failures are retried: a TLS handshake that dies before the
            # request is written cannot have created a billable synthesis.
            reason = str(getattr(e, "reason", e))
            if "SSL" not in reason and "EOF" not in reason and "reset" not in reason.lower() and "refused" not in reason.lower():
                raise
            print(f"  connect attempt {attempt}/{tries} failed: {reason[:90]}", flush=True)
            if attempt == tries:
                raise SystemExit("TLS handshake to the TTS endpoint failed on every attempt (network route, not credentials)")
            time.sleep(3)
    print(f"  connected on attempt {attempt}")
    chunks, last, subs = [], None, []
    for line in raw.decode("utf-8", "replace").splitlines():
        line = line.strip()
        if line.startswith("data:"):
            line = line[5:].strip()
        if not line:
            continue
        try:
            o = json.loads(line)
        except json.JSONDecodeError:
            continue
        last = o
        if o.get("sentence"):
            subs.append(o["sentence"])
        if o.get("code") == 0 and o.get("data"):
            chunks.append(base64.b64decode(o["data"]))
    audio = b"".join(chunks)
    code = (last or {}).get("code")
    print(json.dumps({"http": http, "logid": logid, "code": code, "message": ((last or {}).get("message") or "")[:200],
                      "text_words": (last or {}).get("usage", {}).get("text_words"), "chunks": len(chunks),
                      "bytes": len(audio), "seconds": round(time.time() - t0, 2), "audio_params": ap,
                      "additions": add}, ensure_ascii=False))
    if code == 20000000 and len(audio) > 1000:
        Path(out).write_bytes(audio)
        if subs:
            Path(out).with_suffix(".sub.json").write_text(json.dumps(subs, ensure_ascii=False, indent=1), encoding="utf-8")
        print("saved", out)
    else:
        print(raw[:400].decode("utf-8", "replace"))
        raise SystemExit(1)


if __name__ == "__main__":
    main()
