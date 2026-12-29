#!/usr/bin/env python3
"""Cut a seamless loop out of a generated track.

  .venv/bin/python -B assets_src/music/loop_build.py analyse SRC.mp3 MIN_S MAX_S [--head 8] [--tail 12]
  .venv/bin/python -B assets_src/music/loop_build.py build   SRC.mp3 DST.mp3 MIN_S MAX_S [--head 8] [--tail 12] [--pick N] [--kbps 96] [--lufs -23]

Output layout (sample exact, 44.1 kHz stereo), --layout body (default): the file is exactly one loop, L samples, no fade;
for engines that loop the whole decoded buffer and do their own fade in.
--layout roll: [pre roll = last bar of the loop, faded in] [loop, L samples] [post roll = first 0.5 s of the loop]; periodic with
period L, so loopStart = P/44100 and loopEnd = (P+L)/44100 stay seamless even if a decoder keeps the mp3 encoder delay.
Data for the engine goes to DST.loop.json; a seam test clip (8 s before and after the wrap) to DST_seamtest.mp3.
"""
import json, subprocess, sys
from pathlib import Path
import numpy as np

SR = 44100
HOP = 2048
NFFT = 4096


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def stft_mag(m, nfft, hop):
    n = 1 + (len(m) - nfft) // hop
    win = np.hanning(nfft)
    out = np.empty((n, nfft // 2 + 1))
    for a in range(0, n, 256):
        b = min(n, a + 256)
        idx = np.arange(nfft)[None, :] + hop * np.arange(a, b)[:, None]
        out[a:b] = np.abs(np.fft.rfft(m[idx] * win, axis=1))
    return out


def features(m):
    S = stft_mag(m, NFFT, HOP)
    f = np.fft.rfftfreq(NFFT, 1 / SR)
    edges = np.geomspace(50, 12000, 41)
    bands = np.stack([S[:, (f >= edges[i]) & (f < edges[i + 1])].sum(1) for i in range(40)], 1)
    L = np.log(bands + 1e-4)
    # chroma 80 Hz .. 5 kHz
    sel = (f >= 80) & (f <= 5000)
    pc = np.mod(np.round(12 * np.log2(f[sel] / 440.0)), 12).astype(int)
    C = np.zeros((S.shape[0], 12))
    for k in range(12):
        C[:, k] = (S[:, sel][:, pc == k] ** 2).sum(1)
    C = np.sqrt(C)
    C /= C.sum(1, keepdims=True) + 1e-9
    def z(X):
        # standardise each dimension over time first, so similarity reflects the phrase, not the track's overall sound
        X = (X - X.mean(0, keepdims=True)) / (X.std(0, keepdims=True) + 1e-9)
        X = X - X.mean(1, keepdims=True)
        return X / (np.linalg.norm(X, axis=1, keepdims=True) + 1e-9)
    return z(L), z(C)


def onset_env(m, hop=256, nfft=1024, lo_only=False):
    S = stft_mag(m, nfft, hop)
    if lo_only:
        f = np.fft.rfftfreq(nfft, 1 / SR)
        S = S[:, f < 220]
    lg = np.log1p(100 * S)
    d = np.maximum(0, np.diff(lg, axis=0)).sum(1)
    d = np.concatenate([[0], d])
    return d - np.convolve(d, np.ones(64) / 64, "same")  # remove slow trend


def tempo(env, hop=256):
    e = env - env.mean()
    ac = np.correlate(e, e, "full")[len(e) - 1:]
    fps = SR / hop
    lo, hi = int(fps * 60 / 180), int(fps * 60 / 60)
    k = lo + int(np.argmax(ac[lo:hi]))
    # parabolic refine
    a, b, c = ac[k - 1], ac[k], ac[k + 1]
    k2 = k + 0.5 * (a - c) / (a - 2 * b + c)
    beat = k2 / fps
    return 60 / beat, beat


def candidates(x, lmin, lmax, head, tail, win_s=8.0, top=8):
    m = x.mean(1)
    Lf, Cf = features(m)
    n = Lf.shape[0]
    fps = SR / HOP
    w = int(win_s * fps)
    out = []
    end_ok = n - int(tail * fps)
    for lag in range(int(lmin * fps), int(lmax * fps) + 1):
        if lag + int(head * fps) + w // 2 >= end_ok:
            break
        d = 0.5 * (Lf[:n - lag] * Lf[lag:]).sum(1) + 0.5 * (Cf[:n - lag] * Cf[lag:]).sum(1)
        # both sides of the seam must match: min of (w/2 before, w/2 after, +-1 s around)
        cs = np.concatenate([[0], np.cumsum(d)])
        h, q = w // 2, int(1.0 * fps)
        i0, i1 = max(int(head * fps), h), min(end_ok - lag - w, len(d) - w)
        if i1 <= i0:
            continue
        ii = np.arange(i0, i1)
        post = (cs[ii + w] - cs[ii]) / w if False else (cs[np.minimum(ii + w, len(d))] - cs[ii]) / w
        near = (cs[ii + q] - cs[ii - q]) / (2 * q)
        sm = np.minimum(post, near)
        k = int(np.argmax(sm))
        i = int(ii[k])
        out.append((float(sm[k]), lag, i))
    out.sort(reverse=True)
    picked = []
    for sc, lag, i in out:  # distinct lags (at least 2 s apart)
        if all(abs(lag - p[1]) > 2 * fps for p in picked):
            picked.append((sc, lag, i))
        if len(picked) >= top:
            break
    return [{"score": round(sc, 4), "start_s": round(i * HOP / SR, 2), "len_s": round(lag * HOP / SR, 3)} for sc, lag, i in picked]


def refine(x, s, L, head, tail, search=0.25, hop=64):
    """Loop length from the whole track onset autocorrelation near L (generated music sits on a fixed grid, and the
    repeated sections are re-performed, so waveform correlation is too weak to align on). Returns (L, waveform corr at L)."""
    m = x.mean(1)
    e = onset_env(m[int(head * SR):len(m) - int(tail * SR)], hop, nfft=512)
    e = e - e.mean()
    fps = SR / hop
    lags = np.arange(int((L / SR - search) * fps), int((L / SR + search) * fps) + 1)
    v = np.array([np.dot(e[:-l], e[l:]) / (len(e) - l) for l in lags])
    k = int(np.argmax(v[1:-1])) + 1
    y0, y1, y2 = v[k - 1], v[k], v[k + 1]
    lag = (lags[k] + 0.5 * (y0 - y2) / (y0 - 2 * y1 + y2)) / fps
    L2 = int(round(lag * SR))
    others = [(float(v[i] / v[k]), round(float(lags[i] / fps), 4)) for i in np.argsort(v)[::-1] if abs(i - k) > int(0.05 * fps)]
    REF.update(lag_s=round(lag, 5), runner_up=others[0] if others else None)
    h = int(2.0 * SR)
    a, b = m[s - h:s + h], m[s + L2 - h:s + L2 + h]
    return L2, float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))


def refine_waveform(x, s, L, search=0.12, win=4.0):
    """(Not used: unreliable on re-performed repeats.) Max normalised waveform correlation."""
    m = x.mean(1)
    h = int(win * SR / 2)
    a = m[s - h:s + h]
    r = int(search * SR)
    b = m[s + L - h - r:s + L + h + r]
    n = len(a) + len(b)
    nf = 1 << (n - 1).bit_length()
    cc = np.fft.irfft(np.fft.rfft(b, nf) * np.conj(np.fft.rfft(a, nf)), nf)[:2 * r + 1]
    # normalise by window energies
    eb = np.concatenate([[0], np.cumsum(b ** 2)])
    eng = np.sqrt((eb[len(a):len(a) + 2 * r + 1] - eb[:2 * r + 1]) * (a ** 2).sum()) + 1e-12
    nc = cc / eng
    k = int(np.argmax(nc))
    return L + (k - r), float(nc[k])


def downbeat_near(x, s, beat, span_beats=4):
    """Strongest low band onset within +-span_beats/2 beats of s (proxy for a bar line), returned in samples."""
    m = x.mean(1)
    hop = 256
    a = max(0, s - int(span_beats * beat * SR / 2) - 4096)
    seg = m[a:s + int(span_beats * beat * SR / 2) + 4096]
    e = 0.6 * onset_env(seg, hop, lo_only=True) / 1.0 + 0.4 * onset_env(seg, hop)
    lo = int((s - a - span_beats * beat * SR / 2) / hop)
    hi = int((s - a + span_beats * beat * SR / 2) / hop)
    lo, hi = max(lo, 2), min(hi, len(e) - 2)
    k = lo + int(np.argmax(e[lo:hi]))
    return a + k * hop - int(0.012 * SR)  # 12 ms before the attack


def xfade_gains(n, r):
    t = (np.arange(n) + 0.5) / n
    a0, b0 = np.cos(np.pi * t / 2), np.sin(np.pi * t / 2)
    rr = float(np.clip(r, 0, 1))
    g = 1 / np.sqrt(a0 ** 2 + b0 ** 2 + 2 * rr * a0 * b0)
    return a0 * g, b0 * g


def lufs_tp(path):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    import re
    I = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])
    lra = float(re.findall(r"LRA:\s+(-?[\d.]+) LU", out)[-1])
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)[-1])
    return I, lra, tp


def encode(y, dst, kbps):
    p = subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-",
                        "-c:a", "libmp3lame", "-b:a", f"{kbps}k", "-joint_stereo", "1", str(dst)],
                       input=y.astype(np.float32).tobytes(), capture_output=True)
    if p.returncode:
        raise SystemExit(p.stderr.decode()[:400])


def seam_metric(y, P, L):
    """Spectral change at the seam vs the median change at other bar positions inside the loop."""
    m = y.mean(1)
    def spec(a):
        return np.log1p(np.abs(np.fft.rfft(m[a:a + 4096] * np.hanning(4096))))
    def change(pos):
        return float(np.linalg.norm(spec(pos) - spec(pos - 4096)))
    seam = change(P + L)  # what is heard at the wrap: body end followed by the post roll (= loop start)
    others = [change(P + int(k)) for k in np.linspace(SR, L - SR, 60)]
    return round(seam, 3), round(float(np.median(others)), 3), round(float(np.percentile(others, 90)), 3)


REF = {}


def seam_residual_ms(x, s, L, win=8.0, search=0.15, hop=64):
    """Rhythm after the wrap (= x[s:]) against what would naturally follow the loop end (x[s+L:]); 0 ms is ideal."""
    m = x.mean(1)
    w, r = int(win * SR), int(search * SR)
    A = onset_env(m[s:s + w], hop, nfft=512)
    B = onset_env(m[s + L - r:s + L + w + r], hop, nfft=512)
    best = max((float(np.corrcoef(A, B[t:t + len(A)])[0, 1]), t) for t in range(0, len(B) - len(A) + 1))
    return round((best[1] * hop - r) / SR * 1000, 1), round(best[0], 3)


def phase_jump_ms(body, beat, at, win=6.0, hop=64):
    """Beat phase just after `at` minus beat phase just before it, in ms (comb projection of the onset envelope)."""
    z = np.concatenate([body, body]).mean(1)
    w = int(win * SR)
    def ph(a):
        e = onset_env(z[a:a + w], hop, nfft=512)
        t = np.arange(len(e)) * hop / SR + a / SR
        return np.angle(np.sum(e * np.exp(-2j * np.pi * t / beat)))
    d = ph(at) - ph(at - w)
    d = (d + np.pi) % (2 * np.pi) - np.pi
    return round(float(d / (2 * np.pi) * beat * 1000), 1)


def build(src, dst, lmin, lmax, head, tail, pick=0, kbps=96, target=-23.0, preroll_bars=1, post_s=0.5, fade_in_s=1.2,
          start=None, lag=None, xf_s=None, span_beats=4, layout="body"):
    x = decode(src)
    m = x.mean(1)
    bpm, beat = tempo(onset_env(m[int(head * SR):len(m) - int(tail * SR)]))
    cands = [] if (start is not None and lag is not None) else candidates(x, lmin, lmax, head, tail)
    c = {"start_s": start, "len_s": lag, "manual": True} if (start is not None and lag is not None) else cands[pick]
    s0 = int(c["start_s"] * SR)
    L0 = int(round(c["len_s"] * SR))
    s = downbeat_near(x, s0, beat, span_beats)
    L, corr = refine(x, s, L0, head, tail)
    # crossfade ends 12 ms before the downbeat attack (s is placed there), so the transient masks the join
    xf = int(round((xf_s if xf_s else beat) * SR))
    a, b = xfade_gains(xf, corr)
    body = x[s:s + L].copy()
    body[L - xf:] = body[L - xf:] * a[:, None] + x[s - xf:s] * b[:, None]
    if layout == "roll":
        P = int(round(preroll_bars * 4 * beat * SR))
        post = int(post_s * SR)
        y = np.concatenate([body[L - P:], body, body[:post]])
        fi = int(fade_in_s * SR)
        y[:fi] *= (np.sin(np.linspace(0, np.pi / 2, fi)) ** 2)[:, None]
        fo = int(0.02 * SR)
        y[-fo:] *= np.linspace(1, 0, fo)[:, None]
    else:  # "body": the file is exactly one loop, for engines that loop the whole buffer (fade in done by the engine)
        P, post, fade_in_s, post_s = 0, 0, 0.0, 0.0
        y = body.copy()
    # loudness: measure the loop region only, then set gain
    tmp = Path(dst).with_suffix(".tmp.wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", str(tmp)],
                   input=np.tile(body, (2, 1)).astype(np.float32).tobytes(), check=True)
    I0, _, _ = lufs_tp(tmp)
    tmp.unlink()
    gain = 10 ** ((target - I0) / 20)
    y *= gain
    pk = float(np.abs(y).max())
    encode(y, dst, kbps)
    I, lra, tp = lufs_tp(dst)
    seam, med, p90 = seam_metric(y if layout == "roll" else np.concatenate([y, y[:SR]]), P, L)
    resid, rcorr = seam_residual_ms(x, s, L)
    info = {"file": Path(dst).name, "source": Path(src).name, "sample_rate": SR, "channels": 2, "kbps": kbps,
            "bpm_est": round(bpm, 2), "beat_s": round(beat, 4), "loop_len_s": round(L / SR, 6), "loop_len_samples": L,
            "loop_beats": round(L / SR / beat, 2), "loop_bars_4_4": round(L / SR / beat / 4, 2),
            "src_loop_start_s": round(s / SR, 4), "src_loop_end_s": round((s + L) / SR, 4),
            "loopStart": round(P / SR, 6), "loopEnd": round((P + L) / SR, 6), "preroll_s": round(P / SR, 4),
            "layout": layout, "postroll_s": post_s, "fade_in_s": fade_in_s, "crossfade_s": round(xf / SR, 4), "seam_corr": round(corr, 3),
            "file_dur_s": round(len(y) / SR, 4), "lufs": I, "lra": lra, "true_peak_dbfs": tp, "sample_peak_dbfs": round(20 * np.log10(pk), 2),
            "gain_db": round(20 * np.log10(gain), 2), "bytes": Path(dst).stat().st_size,
            "seam_spec_change": seam, "inloop_spec_change_median": med, "inloop_spec_change_p90": p90,
            "ac_peak_lag_s": REF["lag_s"], "ac_runner_up": REF["runner_up"], "seam_rhythm_residual_ms": resid, "seam_rhythm_corr": rcorr,
            "candidate": c, "all_candidates": cands}
    Path(dst).with_suffix(".loop.json").write_text(json.dumps(info, ensure_ascii=False, indent=1), encoding="utf-8")
    # seam test: 8 s before the wrap and 8 s after it, rendered as continuous audio (body tail + body head)
    st = np.concatenate([body[L - 8 * SR:], body[:8 * SR]]) * gain
    encode(st, Path(dst).with_name(Path(dst).stem + "_seamtest.mp3"), 128)
    return info


if __name__ == "__main__":
    a = sys.argv[1:]
    opts = {"--head": 8.0, "--tail": 12.0, "--pick": 0, "--kbps": 96, "--lufs": -23.0, "--start": -1.0, "--lag": -1.0, "--xf": 0.0, "--span": 4.0, "--layout": "body"}
    pos = []
    i = 0
    while i < len(a):
        if a[i] in opts:
            opts[a[i]] = type(opts[a[i]])(a[i + 1]); i += 2
        else:
            pos.append(a[i]); i += 1
    if pos and pos[0] == "analyse":
        x = decode(pos[1])
        m = x.mean(1)
        bpm, beat = tempo(onset_env(m[int(opts["--head"] * SR):len(m) - int(opts["--tail"] * SR)]))
        print(json.dumps({"bpm": round(bpm, 2), "beat": round(beat, 4), "dur": round(len(m) / SR, 2),
                          "cands": candidates(x, float(pos[2]), float(pos[3]), opts["--head"], opts["--tail"])}, ensure_ascii=False))
    elif pos and pos[0] == "build":
        info = build(pos[1], pos[2], float(pos[3]), float(pos[4]), opts["--head"], opts["--tail"], opts["--pick"], opts["--kbps"], opts["--lufs"],
                     start=opts["--start"] if opts["--start"] >= 0 else None, lag=opts["--lag"] if opts["--lag"] > 0 else None,
                     xf_s=opts["--xf"] or None, span_beats=opts["--span"], layout=opts["--layout"])
        print(json.dumps({k: v for k, v in info.items() if k != "all_candidates"}, ensure_ascii=False))
    else:
        raise SystemExit(__doc__)
