#!/usr/bin/env python3
"""Background music candidates, round 3 (quieter, darker suspense). Standalone files for listening; nothing here touches the game.

  .venv/bin/python -B tools/bgm_synth.py render [S1,S2,S3,S4]   code synthesized exact loops -> qa/bgm/S*.mp3
  .venv/bin/python -B tools/bgm_synth.py real                    excerpts of the suno-v6 tracks (dark_1, dark_2) -> qa/bgm/R1.mp3, R2.mp3
  .venv/bin/python -B tools/bgm_synth.py dialog                  each candidate under o02 + a08, music 18 dB under the voice -> qa/bgm/<code>_dialog.mp3
  .venv/bin/python -B tools/bgm_synth.py judge [--force]         one blind listening pass per candidate -> qa/bgm/<code>.judge.json
  .venv/bin/python -B tools/bgm_synth.py page | verify           qa/bgm_audition.html

Loops: every piece is whole bars. Notes are rendered into a buffer with an extra tail that is folded back onto the start, continuous
layers use frequencies with a whole number of cycles per loop, and the reverb is a circular convolution, so the loop is sample exact.
"""
import base64, html, json, re, subprocess, sys, tempfile
from pathlib import Path
import numpy as np

SR = 44100
GAME = Path(__file__).resolve().parent.parent
OUTD = GAME / "qa/bgm"
SRC_MUSIC = GAME / "assets_src/music"
PAGE = GAME / "qa/bgm_audition.html"
SCR = Path("/private/tmp/claude-501/s/852092048814/scratchpad/bgm")
TAIL = 12.0
rng = np.random.default_rng(20261227)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pan2(x, p):
    a = (p + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1)


def env_ar(n, att, rel_start, rel):
    e = np.ones(n)
    a = max(1, int(att * SR))
    e[:a] = 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    rs = int(rel_start * SR)
    if rs < n:
        r = n - rs
        e[rs:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(r) / r)
    return e


def fft_shape(x, mag):
    """Zero phase magnitude shaping of a (zero padded) segment; x is 1-D."""
    n = len(x)
    N = 1 << (n + 4096 - 1).bit_length()
    X = np.fft.rfft(x, N)
    f = np.fft.rfftfreq(N, 1 / SR)
    return np.fft.irfft(X * mag(f), N)[:n]


def lp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * order))


def hp(fc, order=2):
    return lambda f: 1 / np.sqrt(1 + (fc / np.maximum(f, 1e-3)) ** (2 * order))


def bp(lo, hi, order=2):
    return lambda f: lp(hi, order)(f) * hp(lo, order)(f)


# ---------------------------------------------------------------- instruments (mono or stereo arrays)
def felt_piano(f, vel=1.0, dur=6.0, hold=None, bright=0.35):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for det, p in ((-0.8, -0.25), (0.8, 0.25)):
        f0 = f * 2 ** (det / 1200)
        x = np.zeros(n)
        k = 1
        while True:
            fk = k * f0 * np.sqrt(1 + 0.0003 * k * k)
            if fk > 5000 or k > 18:
                break
            a = (1 / k ** 1.3) * np.exp(-(k - 1) * (1 - bright))
            tau = 3.4 / (1 + 0.6 * (k - 1))
            x += a * np.exp(-t / tau) * np.sin(2 * np.pi * fk * t + rng.uniform(0, 6.283))
            k += 1
        out += pan2(x, p)
    ham = fft_shape(rng.normal(size=n) * np.exp(-t / 0.004), bp(300, 2500)) * 0.15
    out += pan2(ham, 0)
    e = env_ar(n, 0.006, hold if hold else dur - 0.4, 0.35 if hold else 0.4)
    return out * e[:, None] * vel * 0.5


def pluck(f, vel=1.0, dur=1.0, tau1=0.9, pos=0.22, p=0.0):
    n = int((dur + 0.25) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    k = 1
    while k * f < 3500 and k <= 24:
        a = (1 / k) * (0.25 + abs(np.sin(np.pi * k * pos)))
        tau = tau1 / (1 + 0.45 * (k - 1))
        x += a * np.exp(-t / tau) * np.sin(2 * np.pi * k * f * np.sqrt(1 + 0.00015 * k * k) * t + rng.uniform(0, 6.283))
        k += 1
    thump = fft_shape(rng.normal(size=n) * np.exp(-t / 0.006), bp(60, 900)) * 0.3
    x += thump
    e = env_ar(n, 0.003, dur, 0.18)
    return pan2(x * e * vel * 0.35, p)


def heartbeat(vel=1.0):
    n = int(1.0 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for t0, a in ((0.0, 1.0), (0.26, 0.6)):
        tt = np.clip(t - t0, 0, None)
        m = (t >= t0).astype(float)
        fr = 50 + 28 * np.exp(-tt / 0.035)
        ph = 2 * np.pi * np.cumsum(fr) / SR
        env = (1 - np.exp(-tt / 0.007)) * np.exp(-tt / 0.13) * m
        x += a * env * (np.sin(ph) + 0.45 * np.sin(2 * ph + 0.3) + 0.2 * np.sin(3 * ph + 0.7))  # overtones carry on phones
    return pan2(x * vel * 0.6, 0)


def tick(vel=1.0, tone=1.0, p=0.25):
    n = int(0.14 * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    # woody click: very short, mostly noise, only a faint body resonance (a longer ring reads as a glockenspiel)
    for fr, tau, a in ((1700, 0.0045, 0.5), (3300, 0.0025, 0.25)):
        x += a * np.exp(-t / tau) * np.sin(2 * np.pi * fr * tone * t)
    x += fft_shape(rng.normal(size=n) * np.exp(-t / 0.0022), bp(1000 * tone, 5000)) * 1.1
    x *= 1 - np.exp(-t / 0.0006)
    return pan2(x * vel * 0.25, p)


def brush(vel=1.0, swish=False, p=0.15):
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    att, dec = (0.05, 0.16) if swish else (0.01, 0.09)
    e = (1 - np.exp(-t / att)) * np.exp(-t / dec)
    for ch in range(2):
        out[:, ch] = fft_shape(rng.normal(size=n), bp(1500, 6500)) * e
    out[:, 0] *= np.cos((p + 1) * np.pi / 4) * 1.4
    out[:, 1] *= np.sin((p + 1) * np.pi / 4) * 1.4
    return out * vel * 0.12


def ep(f, vel=1.0, dur=2.0, p=0.0, trem=0.9):
    """Muted electric piano (tine like): soft fundamental, a little 2nd and 3rd, a short bell attack."""
    n = int((dur + 1.2) * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    for r, a, tau in ((1, 1.0, 2.4), (2, 0.22, 1.2), (3, 0.06, 0.7), (4.01, 0.03, 0.4)):
        x += a * np.exp(-t / tau) * np.sin(2 * np.pi * r * f * t + rng.uniform(0, 6.283))
    if 7 * f < 7000:
        x += 0.08 * np.exp(-t / 0.025) * np.sin(2 * np.pi * 7 * f * t)
    e = env_ar(n, 0.004, dur, 1.0)
    x *= e * vel * 0.3
    pan = 0.35 * np.sin(2 * np.pi * trem * t + rng.uniform(0, 6.283))  # slow auto pan
    return np.stack([x * np.cos((p + pan + 1) * np.pi / 4), x * np.sin((p + pan + 1) * np.pi / 4)], 1)


def pad_note(f, dur, att=3.0, rel=4.0, fc0=450.0, fc1=850.0, vel=1.0, voices=((-8, -0.7), (0, 0.0), (7, 0.7))):
    """Dark detuned saw pad, additive (band limited), slowly opening low pass, tiny pitch drift per voice."""
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    fc = fc0 + (fc1 - fc0) * (0.5 - 0.5 * np.cos(np.pi * np.clip(t / (dur + rel), 0, 1)))
    out = np.zeros((n, 2))
    for det, p in voices:
        f0 = f * 2 ** (det / 1200)
        drift = 0.0012 * np.sin(2 * np.pi * rng.uniform(0.07, 0.2) * t + rng.uniform(0, 6.283))
        tw = t + np.cumsum(drift) / SR
        x = np.zeros(n)
        k = 1
        while k * f0 < 6000:
            h = 1 / np.sqrt(1 + (k * f0 / fc) ** 4)
            a = 1.0 / k
            if a * h.max() < 0.002:
                break
            x += a * h * np.sin(2 * np.pi * k * f0 * tw + rng.uniform(0, 6.283))
            k += 1
        out += pan2(x, p)
    e = env_ar(n, att, dur, rel)
    return out * e[:, None] * vel * 0.06


def thin_tone(f, dur, att=4.0, rel=4.0, vel=1.0):
    n = int((dur + rel) * SR)
    t = np.arange(n) / SR
    out = np.zeros((n, 2))
    for det, p in ((-3, -0.6), (3, 0.6)):
        f0 = f * 2 ** (det / 1200)
        vib = 0.0008 * np.sin(2 * np.pi * 0.18 * t + rng.uniform(0, 6.283))
        tw = t + np.cumsum(vib) / SR
        x = np.sin(2 * np.pi * f0 * tw) + 0.12 * np.sin(4 * np.pi * f0 * tw)
        out += pan2(x, p)
    return out * env_ar(n, att, dur, rel)[:, None] * vel * 0.05


# ---------------------------------------------------------------- periodic layers (length exactly one loop)
def snap(fr, T):
    return max(1, round(fr * T)) / T


def drone(f, Ln, harms=(1.0, 0.55, 0.3, 0.18, 0.1, 0.06), dets=((-3, -0.5), (3, 0.5)), lfo=2, depth=0.2, vel=1.0):
    T = Ln / SR
    t = np.arange(Ln) / SR
    out = np.zeros((Ln, 2))
    for det, p in dets:
        x = np.zeros(Ln)
        for k, a in enumerate(harms, 1):
            x += a * np.sin(2 * np.pi * snap(k * f * 2 ** (det / 1200), T) * t + rng.uniform(0, 6.283))
        out += pan2(x, p)
    g = 1 + depth * np.sin(2 * np.pi * snap(lfo / T, T) * t + rng.uniform(0, 6.283))
    return out * g[:, None] * vel * 0.08


def air(Ln, lo=600, hi=3800, lfo=2, depth=0.7, vel=1.0):
    T = Ln / SR
    t = np.arange(Ln) / SR
    out = np.zeros((Ln, 2))
    f = np.fft.rfftfreq(Ln, 1 / SR)
    for ch in range(2):
        X = np.fft.rfft(rng.normal(size=Ln)) * bp(lo, hi)(f)
        out[:, ch] = np.fft.irfft(X, Ln)
    g = 1 + depth * np.sin(2 * np.pi * snap(lfo / T, T) * t + 1.0)
    return out * g[:, None] * vel * 0.02


# ---------------------------------------------------------------- mix, reverb, master
class Mix:
    def __init__(self, seconds):
        self.L = int(round(seconds * SR))
        self.stems = {}

    def add(self, stem, at, sig, send=0.3):
        if stem not in self.stems:
            self.stems[stem] = [np.zeros((self.L + int(TAIL * SR), 2)), send]
        buf = self.stems[stem][0]
        i = int(round(at * SR)) % self.L
        n = min(len(sig), len(buf) - i)
        buf[i:i + n] += sig[:n]

    def folded(self, stem):
        buf = self.stems[stem][0]
        out = buf[:self.L].copy()
        rest = buf[self.L:]
        out[:len(rest)] += rest
        return out


def make_ir(rts=(3.4, 3.0, 2.4, 1.6, 0.9), edges=(250, 900, 2800, 7000), length=5.5, predelay=0.03, seed=5):
    r = np.random.default_rng(seed)
    n = int(length * SR)
    t = np.arange(n) / SR
    f = np.fft.rfftfreq(n, 1 / SR)
    lf = np.log(np.maximum(f, 1))
    le = np.log(np.array(edges))
    ir = np.zeros((n + int(predelay * SR), 2))
    for ch in range(2):
        W = np.fft.rfft(r.normal(size=n))
        y = np.zeros(n)
        prev = np.zeros_like(f)
        for b in range(len(rts)):
            hi = 1 / (1 + np.exp(-(lf - le[b]) * 6)) if b < len(le) else np.ones_like(f)
            w = hi if b == 0 else hi
            band = (1 - w) if b < len(le) else np.ones_like(f)
            band = band - prev
            prev = prev + band
            y += np.fft.irfft(W * band, n) * np.exp(-6.91 * t / rts[b])
        y *= 1 - np.exp(-t / 0.012)
        ir[int(predelay * SR):, ch] = y / np.sqrt(np.sum(y ** 2))
    return ir


def circ_reverb(send, ir):
    L = len(send)
    mono = send.mean(1)
    X = np.fft.rfft(mono, L)
    wet = np.zeros((L, 2))
    for ch in range(2):
        h = np.zeros(L)
        h[:len(ir)] = ir[:, ch]
        wet[:, ch] = np.fft.irfft(X * np.fft.rfft(h, L), L)
    return wet


def circ_filter(x, mag):
    L = len(x)
    f = np.fft.rfftfreq(L, 1 / SR)
    return np.stack([np.fft.irfft(np.fft.rfft(x[:, c], L) * mag(f), L) for c in range(2)], 1)


def lufs_tp(path):
    out = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    I = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", out)[-1])
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", out)[-1])
    lra = float(re.findall(r"LRA:\s+(-?[\d.]+) LU", out)[-1])
    return I, tp, lra


def write_audio(y, path, kbps=None):
    cmd = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]
    cmd += (["-c:a", "libmp3lame", "-b:a", f"{kbps}k"] if kbps else [])
    subprocess.run(cmd + [str(path)], input=np.ascontiguousarray(y, dtype=np.float32).tobytes(), check=True)


def loudness(y):
    SCR.mkdir(parents=True, exist_ok=True)
    tmp = SCR / "meas.wav"
    write_audio(np.concatenate([y, y]), tmp)
    return lufs_tp(tmp)


def master(mx, wet_gain=0.6, ir=None, target=-23.0):
    L = mx.L
    dry = np.zeros((L, 2))
    send = np.zeros((L, 2))
    stems = {}
    for k, (buf, s) in mx.stems.items():
        x = mx.folded(k)
        stems[k] = x
        dry += x
        send += x * s
    wet = circ_reverb(send, ir if ir is not None else make_ir())
    y = dry + wet * wet_gain
    y = circ_filter(y, hp(32, 2))
    I, tp, _ = loudness(y)
    y *= 10 ** ((target - I) / 20)
    info = {k: round(20 * np.log10(np.sqrt(np.mean(v ** 2)) + 1e-12) + (target - I), 1) for k, v in stems.items()}
    return y, info


# ---------------------------------------------------------------- the four pieces
def S1():
    """低音铺底: D minor, 60 bpm, 16 bars (64 s)."""
    bpm, bars = 60, 16
    bar = 4 * 60 / bpm
    mx = Mix(bars * bar)
    mx.add("drone", 0, drone(hz(26), mx.L, vel=1.25) + drone(hz(38), mx.L, harms=(1, 0.3, 0.12), vel=0.55, lfo=3), 0.15)
    chords = [[50, 57, 65], [46, 53, 57, 62], [43, 50, 58, 65], [45, 52, 58, 62]]  # Dm, Bbmaj7, Gm7, Asus4(b9)
    for i, ch in enumerate(chords):
        for m in ch:
            mx.add("pad", i * 4 * bar, pad_note(hz(m), 4 * bar, att=3.5, rel=4.5, fc0=380, fc1=820, vel=0.9), 0.45)
    for b in range(bars):
        mx.add("pulse", b * bar, heartbeat(1.6 if b % 2 == 0 else 1.15), 0.12)
    motif = [(2, 0.0, 69), (2, 1.0, 70), (2, 3.0, 69),          # A Bb A, a sigh
             (10, 0.0, 65), (10, 1.5, 64),                      # F E
             (14, 0.0, 70), (14, 1.5, 69)]                      # Bb A, back to the top
    for b, beat, m in motif:
        mx.add("piano", b * bar + beat * bar / 4, felt_piano(hz(m), vel=0.55, dur=6.0, bright=0.25), 0.55)
    return mx, {"bpm": bpm, "bars": bars, "key": "D 小调"}, dict(wet_gain=0.55)


def S2():
    """滴答: A minor, 66 bpm, 16 bars (58.2 s)."""
    bpm, bars = 66, 16
    beat = 60 / bpm
    bar = 4 * beat
    mx = Mix(bars * bar)
    for i in range(bars * 4):
        mx.add("tick", i * beat, tick(1.13 if i % 2 == 0 else 0.95, 1.0 if i % 2 == 0 else 0.84), 0.2)
    fig = {0: [(0, 33), (2, 40)], 2: [(0, 41), (1.5, 40)], 4: [(0, 33), (2, 36)], 6: [(0, 38), (1.5, 36), (3, 35)],
           8: [(0, 33), (2, 40)], 10: [(0, 41), (1.5, 40)], 12: [(0, 34), (2, 33)], 14: [(0, 40)]}
    for b, notes in fig.items():
        for bt, m in notes:
            mx.add("pluck", b * bar + bt * beat, pluck(hz(m + 12), 0.9, dur=1.2, tau1=0.8, p=-0.1), 0.25)
    mx.add("thin", 1 * bar, thin_tone(hz(81), 6 * bar, att=5, rel=5, vel=0.9), 0.5)   # A5
    mx.add("thin", 9 * bar, thin_tone(hz(82), 5 * bar, att=5, rel=5, vel=0.8), 0.5)   # Bb5 against the A: tension
    mx.add("drone", 0, drone(hz(33), mx.L, harms=(1, 0.5, 0.25, 0.12), vel=0.55, lfo=2), 0.15)
    return mx, {"bpm": bpm, "bars": bars, "key": "A 小调"}, dict(wet_gain=0.5)


def S3():
    """极简: C# minor colour, 60 s, no beat."""
    mx = Mix(60.0)
    mx.add("drone", 0, drone(hz(37), mx.L, vel=0.9, lfo=1, depth=0.25) + drone(hz(44), mx.L, harms=(1, 0.3), vel=0.3, lfo=3), 0.2)
    mx.add("air", 0, air(mx.L, vel=2.0), 0.3)
    for t0 in (2.0, 22.0, 42.0):
        for m in (49, 56, 64):  # C#3 G#3 E4
            mx.add("swell", t0, pad_note(hz(m), 8.0, att=6.0, rel=7.0, fc0=300, fc1=1100, vel=0.75), 0.6)
    for t0 in (12.0, 40.0):  # tritone G4 + C#5, comes and goes
        mx.add("interval", t0, thin_tone(hz(67), 5.0, att=5.0, rel=6.0, vel=1.3)[:, ::-1] * [1.0, 0.6], 0.6)
        mx.add("interval", t0 + 1.5, thin_tone(hz(73), 4.0, att=5.0, rel=6.0, vel=1.1) * [0.6, 1.0], 0.6)
    return mx, {"bpm": None, "bars": None, "key": "升 C 小调色彩"}, dict(wet_gain=0.65, ir=make_ir(rts=(4.5, 4.0, 3.2, 2.2, 1.2), length=7.0))


def S4():
    """黑色侦探: G minor, 80 bpm, 16 bars (48 s), walking bass in quarters (old score: eighths at 0.3 s)."""
    bpm, bars = 80, 16
    beat = 60 / bpm
    bar = 4 * beat
    mx = Mix(bars * bar)
    walk = [[43, 46, 50, 49], [50, 46, 43, 40], [39, 43, 46, 45], [46, 43, 39, 37],
            [36, 39, 43, 42], [43, 39, 36, 37], [38, 42, 45, 44], [45, 42, None, None]]
    for b in range(bars):
        for i, m in enumerate(walk[b % 8]):
            if m is not None:
                mx.add("bass", b * bar + i * beat, pluck(hz(m), 0.85 if i == 0 else 0.7, dur=beat * 0.85, tau1=0.7, pos=0.3), 0.2)
        for bt in (1, 3):
            mx.add("brush", b * bar + bt * beat, brush(1.6, swish=(b % 2 == 1 and bt == 3)), 0.25)
    chords = [(0, 0.0, [55, 58, 62, 66]), (2, 1.5, [55, 58, 62, 69]), (4, 0.0, [51, 55, 58, 62]),
              (6, 1.5, [54, 60, 63, 66]), (8, 0.0, [55, 58, 62, 66]), (10, 2.5, [55, 62, 67, 69]),
              (12, 0.0, [51, 55, 58, 62]), (14, 1.5, [54, 60, 63, 67])]
    for b, bt, notes in chords:
        for j, m in enumerate(notes):
            mx.add("ep", b * bar + bt * beat + j * 0.018, ep(hz(m), 0.55, dur=2.5 * beat, p=-0.2 + 0.13 * j), 0.45)
    for i, ch in enumerate([[43, 50, 58], [39, 46, 55], [36, 43, 51], [38, 45, 54]] * 2):
        for m in ch:
            mx.add("pad", i * 2 * bar, pad_note(hz(m), 2 * bar, att=1.5, rel=2.5, fc0=350, fc1=600, vel=0.35), 0.5)
    return mx, {"bpm": bpm, "bars": bars, "key": "G 小调"}, dict(wet_gain=0.45)


PIECES = {"S1": S1, "S2": S2, "S3": S3, "S4": S4}
INFO = {
    "S1": ("低音铺底", "很低的持续低音垫底，和弦每 16 秒慢慢换一次，每小节一下远处心跳似的闷响，偶尔两三个闷闷的钢琴音。"),
    "S2": ("滴答", "轻轻的钟表滴答声一直走，低音弦隔一阵拨两三下，中间留长空白，高处一条细细的长音吊着紧张感。"),
    "S3": ("极简", "几乎没有旋律：低持续音、若有若无的空气声、慢慢涨落的铺底，一个不解决的音程时隐时现。"),
    "S4": ("黑色侦探", "慢速黑色侦探味：低音一拍一步慢慢走，第二四拍极轻的刷子声，偶尔一下闷闷的电钢琴和弦，小调带一点不协和。"),
    "R1": ("真实乐曲 1", ""),
    "R2": ("真实乐曲 2", ""),
}


def cmd_render(names):
    OUTD.mkdir(parents=True, exist_ok=True)
    meta_p = OUTD / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    for k in names:
        mx, m, opt = PIECES[k]()
        y, stems = master(mx, **opt)
        out = OUTD / f"{k}.mp3"
        write_audio(y, SCR / f"{k}.wav")
        write_audio(y, out, 96)
        I, tp, lra = lufs_tp(out)
        jump = float(np.abs(y[0] - y[-1]).max())
        typ = float(np.percentile(np.abs(np.diff(y, axis=0)).max(1), 99.9))
        meta[k] = {**m, "dur": round(mx.L / SR, 3), "samples": mx.L, "lufs": I, "true_peak": tp, "lra": lra, "bytes": out.stat().st_size,
                   "stem_rms_db": stems, "wrap_step": round(jump, 5), "step_p999": round(typ, 5)}
        print(k, json.dumps(meta[k], ensure_ascii=False), flush=True)
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")


def decode(path, sr=SR):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", "2", "-ar", str(sr), "-f", "f32le", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def cmd_real():
    """45 to 60 s excerpt of each suno track: the steadiest 55 s window after the intro, short fades, -23 LUFS."""
    meta_p = OUTD / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8")) if meta_p.exists() else {}
    for code, src in (("R1", SRC_MUSIC / "dark_1.mp3"), ("R2", SRC_MUSIC / "dark_2.mp3")):
        x = decode(src)
        d = len(x) / SR
        win = min(55.0, d - 14)
        m = x.mean(1)
        lv = np.array([20 * np.log10(np.sqrt(np.mean(m[int(t * SR):int((t + 3) * SR)] ** 2)) + 1e-9) for t in np.arange(0, d - 3, 1.0)])
        best = None
        for s in np.arange(6.0, d - win - 6, 1.0):
            seg = lv[int(s):int(s + win - 3)]
            sc = seg.std() + 0.15 * max(0, seg.max() - np.median(seg) - 6)
            if best is None or sc < best[0]:
                best = (sc, s)
        s = best[1]
        y = x[int(s * SR):int((s + win) * SR)].copy()
        fi, fo = int(1.5 * SR), int(3.0 * SR)
        y[:fi] *= np.linspace(0, 1, fi)[:, None] ** 2
        y[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 2
        I, _, _ = loudness(y)
        y *= 10 ** ((-23 - I) / 20)
        out = OUTD / f"{code}.mp3"
        write_audio(y, out, 96)
        I2, tp, lra = lufs_tp(out)
        meta[code] = {"source": src.name, "source_dur": round(d, 2), "excerpt_start": float(s), "dur": round(win, 2), "lufs": I2,
                      "true_peak": tp, "lra": lra, "bytes": out.stat().st_size, "loop": False}
        print(code, json.dumps(meta[code], ensure_ascii=False))
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")


def cmd_dialog():
    """Music 1 s, o02, 1 s, a08, 1 s; music 18 LU under the voice (constant), 0.3 s fade in, 0.8 s fade out."""
    vo = [decode(GAME / "assets/vo/o02.mp3"), decode(GAME / "assets/vo/a08.mp3")]
    voi = np.concatenate([vo[0], np.zeros((SR, 2)), vo[1]])
    v_lufs, _, _ = loudness(voi)
    gap = np.zeros((SR, 2))
    voice = np.concatenate([gap, vo[0], gap, vo[1], gap])
    n = len(voice)
    meta_p = OUTD / "meta.json"
    meta = json.loads(meta_p.read_text(encoding="utf-8"))
    for code in ("S1", "S2", "S3", "S4", "R1", "R2"):
        src = OUTD / f"{code}.mp3"
        if not src.exists():
            continue
        mus = decode(src)
        if code.startswith("R"):
            mus = mus[int(2 * SR):]  # past the fade in
        mus = np.concatenate([mus] * (n // len(mus) + 2))[:n]
        m_lufs = meta[code]["lufs"]
        g = 10 ** ((v_lufs - 18 - m_lufs) / 20)
        y = voice + mus * g
        fi, fo = int(0.3 * SR), int(0.8 * SR)
        y[:fi] *= np.linspace(0, 1, fi)[:, None]
        y[-fo:] *= np.linspace(1, 0, fo)[:, None]
        pk = np.abs(y).max()
        if pk > 0.89:
            y *= 0.89 / pk
        out = OUTD / f"{code}_dialog.mp3"
        write_audio(y, out, 96)
        meta[code]["dialog"] = {"dur": round(n / SR, 2), "voice_lufs": v_lufs, "music_gain_db": round(20 * np.log10(g), 1), "bytes": out.stat().st_size}
        print(code, meta[code]["dialog"])
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")


JUDGE = """你是一位严格的游戏配乐评审。附件是一段候选背景音乐。它会在一个约 5 分钟的推理小游戏里长时间循环，垫在人物对白下面：
深夜的酒店里，一只小狗走丢了，玩家看监控、找线索。想要的是安静的悬疑感，像有人在查案，不要欢快跳跃，也不要恐怖片。
只凭你实际听到的内容，输出严格 JSON（不要 Markdown，不要多余文字）：
{"instrumental":"yes 或 no","vocals":["听到的人声，写时间；没有给空数组"],"instruments":["听到的乐器或声音"],
 "mood":["五个中文情绪词"],"suspense":0到10的数（悬疑感、紧张感、像在查案的程度）,
 "liveliness":0到10的数（活跃度：节奏跳跃、轻快、热闹的程度；0 很静很慢，10 很欢快）,
 "horror":"yes 或 no，是否像恐怖片","harsh_or_sudden":["刺耳、尖锐、突然变响、重击的地方，写时间和描述；没有给空数组"],
 "real_instruments":0到10的数（听起来像真实乐器的程度；0 像测试音或电子嘀嘀声，10 像真乐器录音）,
 "under_dialogue":0到10的数（垫在对白下面的合适程度）,"one_line":"一句话描述你听到了什么"}
"""


def cmd_judge(force=False):
    sys.path.insert(0, str(GAME / "tools"))
    import narr_audition as na
    na.CALLS = OUTD / "calls.jsonl"
    from concurrent.futures import ThreadPoolExecutor

    def j(code):
        out = OUTD / f"{code}.judge.json"
        if out.exists() and not force and "result" in json.loads(out.read_text(encoding="utf-8")):
            return code, json.loads(out.read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory() as td:
            s = Path(td) / "s.mp3"
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(OUTD / f"{code}.mp3"), "-ac", "1", "-ar", "22050", "-b:a", "48k", str(s)], check=True)
            o = na.gem_call(s, prompt=JUDGE)
        na.log_call({"kind": "judge", "file": f"{code}.mp3", "ok": "result" in o, "error": o.get("error", "")[:200]})
        out.write_text(json.dumps(o, ensure_ascii=False, indent=1), encoding="utf-8")
        return code, o
    codes = [c for c in ("S1", "S2", "S3", "S4", "R1", "R2") if (OUTD / f"{c}.mp3").exists()]
    with ThreadPoolExecutor(6) as ex:
        for code, o in ex.map(j, codes):
            r = o.get("result") or {}
            print(code, {k: r.get(k) for k in ("suspense", "liveliness", "horror", "harsh_or_sudden", "real_instruments", "under_dialogue", "mood", "instruments", "vocals", "one_line")}, o.get("error", ""), flush=True)


# ---------------------------------------------------------------- page
def cmd_page():
    sys.path.insert(0, str(GAME / "tools"))
    import narr_audition as na
    e = html.escape
    meta = json.loads((OUTD / "meta.json").read_text(encoding="utf-8"))
    css = na.CSS + ".pl{margin:12px 0 0;font-size:14px;color:#3b3732;font-weight:600}.pl+audio{margin-top:4px}.score{margin:6px 0 0;font-size:14px;color:#2f6b5b}\n"
    out = ['<!DOCTYPE html>', '<html lang="zh-CN">', '<head>', '<meta charset="utf-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">', '<title>《寻找 Happy》配乐试听</title>',
           '<style>' + css + '</style>', '</head>', '<body>', '<div class="wrap">', '<header>',
           '<h1>《寻找 Happy》配乐试听</h1>', '<p class="lead">听完告诉我编号就行，比如「配乐用 S2」。</p>',
           '<p class="sub">这一轮按「更悬疑、更安静、不跳」来做。每首都有两段：纯音乐，和垫在两句员工台词下面的效果（音乐比人声低 18 分贝）。音量已统一，点开一段，正在播放的另一段会自动停下。</p>',
           '</header>', '<nav aria-label="分组"><a href="#synth">程序合成</a><a href="#real">真实乐曲</a></nav>']

    def row(code, desc, extra_tag=None):
        m = meta[code]
        name = INFO[code][0]
        r = (json.loads((OUTD / f"{code}.judge.json").read_text(encoding="utf-8")).get("result") or {})
        tags = f'<span class="tag t-alt">{e(extra_tag)}</span>' if extra_tag else ""
        loop = f"整首 {m['dur']:.0f} 秒，首尾无缝循环" if not code.startswith("R") else f"节选 {m['dur']:.0f} 秒，还不能循环"
        return "\n".join([
            '<div class="item">', f'<div class="head"><span class="code">{e(code)}</span><span class="name">{e(name)}</span>{tags}</div>',
            f'<p class="note">{e(desc)}</p>',
            f'<p class="score">评审打分：悬疑 {r.get("suspense")}/10，活跃 {r.get("liveliness")}/10；{e(loop)}</p>',
            '<p class="pl">纯音乐</p>', f'<audio controls preload="metadata" aria-label="{e(code)} 纯音乐" src="{na.data_uri(OUTD / (code + ".mp3"))}"></audio>',
            '<p class="pl">配上对白</p>', f'<audio controls preload="metadata" aria-label="{e(code)} 配上对白" src="{na.data_uri(OUTD / (code + "_dialog.mp3"))}"></audio>',
            '</div>'])
    out += ['<section id="synth">', '<h2>程序合成</h2>', '<div class="brief"><p class="text">和游戏里现在的配乐一样是代码现场合成的，做成了首尾无缝的循环，选中就能直接换上。</p></div>']
    for c in ("S1", "S2", "S3", "S4"):
        out.append(row(c, INFO[c][1]))
    out.append('</section>')
    if (OUTD / "R1.mp3").exists():
        out += ['<section id="real">', '<h2>真实乐曲</h2>', '<div class="brief"><p class="text">模型生成的真实乐器录音风格，这里只放了一段节选。选它的话，还要再花一些时间把它剪成无缝循环。</p></div>']
        for c in ("R1", "R2"):
            if (OUTD / f"{c}.mp3").exists():
                out.append(row(c, INFO[c][1] or REAL_DESC.get(c, ""), "真实乐曲"))
        out.append('</section>')
    out += ['<footer>评审打分来自模型盲听，只是参考，以你的耳朵为准。</footer>', '</div>', '<script>' + na.JS + '</script>', '</body>', '</html>', '']
    PAGE.write_text("\n".join(out), encoding="utf-8")
    print("wrote", PAGE, PAGE.stat().st_size, "bytes")


REAL_DESC = {  # written from the blind judge's description of each excerpt
    "R1": "稀疏的钢琴单音，低沉的弦乐长音，底下一层很轻的低音脉冲，安静克制。",
    "R2": "以低沉弦乐和氛围铺底为主，偶尔几个带混响的钢琴音，底下一条克制的低音脉冲。",
}


def cmd_verify():
    sys.path.insert(0, str(GAME / "tools"))
    import narr_audition as na
    na.PAGE = PAGE
    na.SCRATCH = SCR
    na.cmd_verify()


if __name__ == "__main__":
    a = sys.argv[1:]
    if not a:
        raise SystemExit(__doc__)
    if a[0] == "render":
        cmd_render(a[1].split(",") if len(a) > 1 else list(PIECES))
    elif a[0] == "real":
        cmd_real()
    elif a[0] == "dialog":
        cmd_dialog()
    elif a[0] == "judge":
        cmd_judge("--force" in a)
    elif a[0] == "page":
        cmd_page()
    elif a[0] == "verify":
        cmd_verify()
    else:
        raise SystemExit(__doc__)
