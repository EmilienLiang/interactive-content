#!/usr/bin/env python3
"""通过模型广场的 Gemini 原生协议调用 gem-4-neon（流式，High 思考）。不打印密钥。

  python3 tools/gem.py <prompt 文件> <输出.md> [--level high] [--system 文件]
"""
import json, sys, time, urllib.error, urllib.request
from pathlib import Path

ENV_FILE = str(Path.home() / "Desktop/多模态硬件/云绮传互动短剧/.env")
MODEL = "gem-4-neon"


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
    prompt, out = Path(a[0]).read_text(encoding="utf-8"), Path(a[1])
    level = a[a.index("--level") + 1] if "--level" in a else "high"
    system = Path(a[a.index("--system") + 1]).read_text(encoding="utf-8") if "--system" in a else None
    env = load_env(ENV_FILE)
    body = {"contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {"thinkingConfig": {"thinkingLevel": level, "includeThoughts": False}}}
    if system:
        body["systemInstruction"] = {"parts": [{"text": system}]}
    url = env["LK_API_BASE"].rstrip("/") + f"/v1beta/models/{MODEL}:streamGenerateContent?alt=sse"
    req = urllib.request.Request(url, data=json.dumps(body, ensure_ascii=False).encode(), method="POST",
                                 headers={"Authorization": "Bearer " + env["LK_API_KEY"], "Content-Type": "application/json",
                                          "Accept": "text/event-stream", "User-Agent": "Mozilla/5.0"})
    t0, text, usage, finish, task, model_version = time.time(), [], {}, None, None, None
    try:
        with urllib.request.urlopen(req, timeout=900) as r:
            task = r.headers.get("X-Task-Id")
            for raw in r:
                line = raw.decode("utf-8", "replace").strip()
                if not line.startswith("data:"):
                    continue
                payload = line[5:].strip()
                if not payload or payload == "[DONE]":
                    continue
                try:
                    o = json.loads(payload)
                except json.JSONDecodeError:
                    continue
                if o.get("error"):
                    print("ERROR", json.dumps(o["error"], ensure_ascii=False)[:600]); raise SystemExit(1)
                model_version = o.get("modelVersion") or model_version
                usage = o.get("usageMetadata") or usage
                for c in o.get("candidates") or []:
                    finish = c.get("finishReason") or finish
                    for part in (c.get("content") or {}).get("parts") or []:
                        if part.get("text") and not part.get("thought"):
                            text.append(part["text"])
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode("utf-8", "replace")[:800]); raise SystemExit(1)
    s = "".join(text)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(s, encoding="utf-8")
    meta = {"model": MODEL, "modelVersion": model_version, "thinkingLevel": level, "finishReason": finish, "usage": usage,
            "task_id": task, "seconds": round(time.time() - t0, 1), "chars": len(s)}
    out.with_suffix(".meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    print(json.dumps(meta, ensure_ascii=False))


if __name__ == "__main__":
    main()
