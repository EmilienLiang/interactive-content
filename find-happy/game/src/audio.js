// audio.js — 配音播放、配乐循环 + 程序合成的环境声与音效。全部走 WebAudio。
// 配乐有文件（FH_ASSETS.music）时整段循环；没有文件或解码失败时退回程序合成的配乐。
function createAudio(voData, musicData) {
  'use strict';
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx = null, master, bus = {}, verb, unlocked = false, muted = false;
  const AMB_BASE = .16, DUCK = { music: .5, amb: .45 };   // 环境底噪原来 .5（v3e 低 10 dB）；配音时配乐压到 .5（-6 dB）、底噪压到 .45
  const buffers = new Map();
  let amb = null, music = null, voNode = null, noiseBuf = null, tapNode = null, busTap = {};

  function init() {
    if (ctx || !AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : .86;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .25;
    // 输出端再加一级限幅（-2 dBFS），只在峰值越界时起作用，防止配音的峰值在输出端削波
    const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = .002; lim.release.value = .12;
    // 最后一级软削顶：先缩 1/1.5，0.85 以下原样通过，以上平滑压向 0.98，任何样本都不会超出满刻度
    const pre = ctx.createGain(); pre.gain.value = 1 / 1.5; const clip = ctx.createWaveShaper(), n = 2048, cv = new Float32Array(n);
    for (let i = 0; i < n; i++) { const u = (i / (n - 1) * 2 - 1) * 1.5, a = Math.abs(u); cv[i] = a <= .85 ? u : Math.sign(u) * (.85 + .13 * Math.tanh((a - .85) / .13)); }
    clip.curve = cv; clip.oversample = '2x';
    master.connect(comp); comp.connect(lim); lim.connect(pre); pre.connect(clip); clip.connect(ctx.destination);
    tapNode = ctx.createAnalyser(); tapNode.fftSize = 2048; clip.connect(tapNode);   // 只用于自测时量响度
    for (const [k, v] of [['vo', 1], ['sfx', .8], ['amb', AMB_BASE], ['music', .42]]) { const g = ctx.createGain(); g.gain.value = v; bus[k] = g; bus[k].base = v; }
    // v3e（按手机外放调）：环境底噪整体低 10 dB 并压暗（3 kHz 低通），只剩一点房间感，不再是「沙沙」；
    // 配乐总线做轻微的音色修整：200 Hz 以下降 5 dB、900 Hz 附近宽幅抬 6 dB，手机喇叭上更听得见，耳机里不发闷
    const ambLp = ctx.createBiquadFilter(); ambLp.type = 'lowpass'; ambLp.frequency.value = 3000; ambLp.Q.value = -3.01;
    const mLow = ctx.createBiquadFilter(); mLow.type = 'lowshelf'; mLow.frequency.value = 200; mLow.gain.value = -5;
    const mMid = ctx.createBiquadFilter(); mMid.type = 'peaking'; mMid.frequency.value = 900; mMid.Q.value = .6; mMid.gain.value = 6;
    bus.vo.connect(master); bus.sfx.connect(master); bus.amb.connect(ambLp); ambLp.connect(master); bus.music.connect(mLow); mLow.connect(mMid); mMid.connect(master);
    const busOut = { vo: bus.vo, sfx: bus.sfx, amb: ambLp, music: mMid };
    // 只用于自测：分开量各总线的响度，全频带和「手机频带」（250 Hz 四阶高通，手机外放基本放不出更低的声音）各一份；输出端（压缩器之后）也量
    // Web Audio 的高通、低通 Q 按 dB 算，-3.01 dB 才是平直的巴特沃斯
    const hp = () => { const a = ctx.createBiquadFilter(), b = ctx.createBiquadFilter(); a.type = b.type = 'highpass'; a.frequency.value = b.frequency.value = 250; a.Q.value = b.Q.value = -3.01; a.connect(b); return [a, b]; };
    for (const k of ['vo', 'music', 'amb', 'sfx', 'out']) { const src = k === 'out' ? clip : busOut[k], a = ctx.createAnalyser(), ap = ctx.createAnalyser(), f = hp(); a.fftSize = ap.fftSize = 2048; src.connect(a); src.connect(f[0]); f[1].connect(ap); busTap[k] = a; busTap[k + 'P'] = ap; }
    // 一个便宜的混响：几条相互错开的反馈延迟
    verb = ctx.createGain(); verb.gain.value = 1;
    const out = ctx.createGain(); out.gain.value = .5; out.connect(master);
    for (const [t, fb] of [[.031, .58], [.047, .55], [.071, .5], [.113, .46]]) {
      const d = ctx.createDelay(1); d.delayTime.value = t; const g = ctx.createGain(); g.gain.value = fb;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      verb.connect(d); d.connect(lp); lp.connect(g); g.connect(d); lp.connect(out);
    }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0); for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  function unlock() {
    init(); if (!ctx) return Promise.resolve();
    unlocked = true; decodeMusic('m_case');   // 第一次点击后就开始解码配乐，接通电话时已经能放
    return ctx.state === 'suspended' ? ctx.resume() : Promise.resolve();
  }
  const now = () => ctx.currentTime;
  function env(g, t, a, peak, d, sustain = 0) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(Math.max(.0001, sustain || .0001), t + a + d); }
  function osc(type, f, t, dur, peak, dest, o = {}) {
    const s = ctx.createOscillator(), g = ctx.createGain(); s.type = type; s.frequency.setValueAtTime(f, t);
    if (o.to) s.frequency.exponentialRampToValueAtTime(o.to, t + (o.glide || dur));
    env(g, t, o.a || .004, peak, dur); s.connect(g); g.connect(dest || bus.sfx); if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(verb); }
    s.start(t); s.stop(t + dur + .1); return s;
  }
  function noise(t, dur, peak, o = {}) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f || 1200, t); f.Q.value = o.q || .8;
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
    const g = ctx.createGain(); env(g, t, o.a || .005, peak, dur);
    s.connect(f); f.connect(g); g.connect(o.dest || bus.sfx); if (o.wet) { const w = ctx.createGain(); w.gain.value = o.wet; g.connect(w); w.connect(verb); }
    s.start(t, Math.random()); s.stop(t + dur + .1);
  }

  // ---------- 音效 ----------
  const SFX = {
    tap(t) { osc('sine', 880, t, .06, .12); },
    hover(t) { osc('sine', 1320, t, .05, .05); },
    open(t) { noise(t, .18, .12, { f: 900, to: 2400, q: .6 }); osc('sine', 520, t, .16, .08, null, { to: 780 }); },
    close(t) { noise(t, .14, .1, { f: 2000, to: 700, q: .6 }); },
    clue(t) { [0, .09, .2].forEach((d, i) => osc('sine', [784, 1047, 1568][i], t + d, .9, .16, null, { wet: .5 })); osc('triangle', 392, t, .5, .06); },
    right(t) { [523, 659, 784, 1047].forEach((f, i) => osc('sine', f, t + i * .08, .7, .14, null, { wet: .5 })); },
    wrong(t) { osc('triangle', 220, t, .16, .14, null, { to: 180 }); osc('triangle', 208, t + .14, .22, .12, null, { to: 150 }); },
    stamp(t) { noise(t, .09, .5, { type: 'lowpass', f: 380 }); osc('sine', 90, t, .16, .5, null, { to: 48 }); noise(t + .01, .05, .2, { f: 3000 }); },
    paper(t) { noise(t, .22, .16, { f: 3200, to: 5200, q: .5 }); noise(t + .08, .16, .1, { f: 2400, q: .7 }); },
    whoosh(t) { noise(t, .5, .2, { f: 300, to: 2400, q: .9, a: .2 }); },
    thud(t) { osc('sine', 110, t, .3, .6, null, { to: 42 }); noise(t, .08, .25, { type: 'lowpass', f: 300 }); },
    lock(t) { noise(t, .03, .4, { f: 2600, q: 2 }); osc('square', 160, t, .04, .1); noise(t + .09, .05, .5, { f: 1500, q: 1.5 }); osc('sine', 120, t + .09, .1, .25, null, { to: 70 }); },
    beep(t) { osc('sine', 1760, t, .08, .14); },
    beep2(t) { osc('sine', 1760, t, .07, .13); osc('sine', 1760, t + .12, .07, .13); },
    ding(t) { osc('sine', 1318, t, 1.6, .2, null, { wet: .7 }); osc('sine', 2637, t, .7, .05, null, { wet: .6 }); osc('sine', 1046, t + .32, 1.8, .16, null, { wet: .7 }); },
    // 来电振动：原来的低频嗡嗡声整体大约 5 dB，再叠一层 1.1 kHz 附近的方波「桌面共振」，手机喇叭上也能听清
    phone(t) { const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = .9; bp.connect(bus.sfx);
      for (let i = 0; i < 2; i++) { const s = t + i * .42; osc('sawtooth', 152, s, .26, .16); osc('sine', 76, s, .26, .36); osc('square', 152, s, .26, .5, bp); } },
    shutter(t) { noise(t, .025, .45, { f: 4200, q: 1.2 }); noise(t + .07, .04, .4, { f: 2400, q: 1.4 }); },
    glitch(t) { for (let i = 0; i < 6; i++) { const s = t + i * .045 + Math.random() * .02; noise(s, .035, .3, { f: 600 + Math.random() * 5000, q: 3 }); } osc('square', 58, t, .3, .1); },
    static(t) { noise(t, 1.1, .2, { type: 'highpass', f: 1800, a: .02 }); osc('sawtooth', 50, t, 1.1, .05); },
    powerdown(t) { osc('sawtooth', 320, t, .7, .16, null, { to: 30, glide: .7 }); noise(t, .5, .12, { f: 2000, to: 200 }); },
    // 心跳：62 Hz 的闷响手机外放几乎听不到，叠一层很轻的 124 Hz 泛音，让小喇叭也能听出「咚咚」
    heartbeat(t) { for (const d of [0, .26]) { osc('sine', 62, t + d, .2, .55, null, { to: 38 }); osc('sine', 124, t + d, .12, .1, null, { to: 76 }); } },
    squeak(t) { // 发声玩具：两声鼻音很重的「吱——吱」
      for (const [d, f0, f1, len] of [[0, 980, 1480, .13], [.19, 1250, 860, .2]]) {
        const s = osc('square', f0, t + d, len, .09, null, { to: f1, glide: len, wet: .25 }); const s2 = osc('sine', f0 * 2.01, t + d, len, .05, null, { to: f1 * 2.01, glide: len });
        noise(t + d, len * .6, .03, { f: 5200, q: 1 }); void s; void s2;
      }
    },
    squeakFar(t) { const g = ctx.createGain(); g.gain.value = .35; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1500; g.connect(lp); lp.connect(verb); lp.connect(bus.sfx);
      for (const [d, f0, f1, len] of [[0, 980, 1480, .13], [.19, 1250, 860, .2]]) osc('square', f0, t + d, len, .12, g, { to: f1, glide: len }); },
    paws(t) { for (let i = 0; i < 7; i++) { const s = t + i * .11 + (i % 2) * .025; noise(s, .022, .16, { f: 2800 + (i % 3) * 300, q: 2.4, wet: .3 }); osc('sine', 210, s, .03, .05); } },
    pawsFar(t) { for (let i = 0; i < 9; i++) { const s = t + i * .1 + (i % 2) * .02; noise(s, .02, .07 * (1 - i / 12), { f: 1900, q: 2, wet: .8 }); } },
    swish(t) { for (let i = 0; i < 4; i++) noise(t + i * .16, .13, .08, { f: 1700 + (i % 2) * 900, q: .7, a: .04 }); },
    sniff(t) { for (const d of [0, .17, .31]) noise(t + d, .09, .1, { f: 2100, to: 3800, q: 1.1, a: .03 }); },
    bark(t) { // 小型犬的一声「汪」：只作点缀，不承担信息
      for (const d of [0]) { const o1 = osc('sawtooth', 620, t + d, .13, .2, null, { to: 380, glide: .12, wet: .3 }); noise(t + d, .1, .2, { f: 1500, q: 1.6 }); osc('square', 900, t + d, .06, .07, null, { to: 520 }); void o1; }
    },
    curtain(t) { noise(t, .7, .14, { f: 1400, to: 600, q: .5, a: .1 }); for (let i = 0; i < 5; i++) noise(t + i * .12, .03, .1, { f: 3600, q: 3 }); },
    door(t) { osc('sine', 95, t, .25, .45, null, { to: 55 }); noise(t, .06, .3, { type: 'lowpass', f: 500 }); noise(t + .02, .3, .06, { f: 900, q: .5, wet: .6 }); },
    cart(t) { noise(t, 1.7, .09, { type: 'lowpass', f: 240, a: .35 }); for (let i = 0; i < 8; i++) noise(t + .1 + i * .19 + (i % 2) * .03, .02, .05, { f: 1700 + (i % 3) * 260, q: 3, wet: .6 }); },
    bell(t) { osc('sine', 659, t, 1.3, .1, null, { wet: .7 }); osc('sine', 1318, t, .5, .03, null, { wet: .6 }); osc('sine', 523, t + .46, 1.6, .1, null, { wet: .7 }); },
    ice(t) { for (const d of [0, .07, .19]) osc('sine', 3000 + Math.random() * 2200, t + d, .3, .045, null, { wet: .6 }); noise(t, .03, .05, { f: 5200, q: 2 }); },
    voice(t) { osc('sine', 1046, t, .09, .1); osc('sine', 1568, t + .09, .14, .1, null, { wet: .3 }); },
    wipe(t) { noise(t, .32, .12, { f: 2600, to: 1200, q: .9, a: .06 }); osc('sine', 1300, t, .3, .02, null, { to: 900 }); },
    sparkle(t) { for (let i = 0; i < 5; i++) osc('sine', 1800 + Math.random() * 2400, t + i * .05, .4, .05, null, { wet: .7 }); },
    firework(t) { noise(t, .5, .1, { f: 700, to: 2600, q: 2, a: .3 }); osc('sine', 80, t + .55, .5, .4, null, { to: 40 }); noise(t + .55, 1.2, .2, { f: 2600, to: 500, q: .4, wet: .8 }); }
  };
  function sfx(name, delay = 0) { if (!ctx || !unlocked || !SFX[name]) return; try { SFX[name](now() + .01 + delay); } catch (e) { console.warn(e); } }

  // ---------- 环境声 ----------
  function loopNoise(dest, f, q, type, gain, lfoRate, lfoDepth) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain; s.connect(fl); fl.connect(g); g.connect(dest);
    const nodes = [s];
    if (lfoRate) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = lfoRate; lg.gain.value = gain * lfoDepth; l.connect(lg); lg.connect(g.gain); l.start(); nodes.push(l);
      const l2 = ctx.createOscillator(), lg2 = ctx.createGain(); l2.frequency.value = lfoRate * .37; lg2.gain.value = f * .35; l2.connect(lg2); lg2.connect(fl.frequency); l2.start(); nodes.push(l2); }
    s.start(0, Math.random()); return nodes;
  }
  const AMB = {
    room(d) { return [...loopNoise(d, 140, .4, 'lowpass', .5), ...loopNoise(d, 3800, .3, 'highpass', .012), ...hum(d, 50, .018)]; },
    night(d) { return [...loopNoise(d, 420, .5, 'bandpass', .22, .11, .6), ...loopNoise(d, 120, .4, 'lowpass', .4), ...loopNoise(d, 5200, .4, 'highpass', .008)]; },
    hall(d) { return [...loopNoise(d, 260, .5, 'lowpass', .42), ...loopNoise(d, 1900, 1.4, 'bandpass', .02, .07, .5), ...hum(d, 100, .01)]; },
    pool(d) { return [...loopNoise(d, 700, .6, 'bandpass', .12, .23, .7), ...loopNoise(d, 180, .4, 'lowpass', .35), ...loopNoise(d, 2600, 2, 'bandpass', .02, .5, .9)]; },
    feed(d) { return [...loopNoise(d, 2400, .3, 'highpass', .03), ...hum(d, 60, .02), ...loopNoise(d, 160, .4, 'lowpass', .3)]; },
    lobby(d) { return [...loopNoise(d, 300, .5, 'lowpass', .4), ...loopNoise(d, 900, .8, 'bandpass', .04, .13, .5)]; }
  };
  function hum(d, f, gain) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.value = gain; o.connect(g); g.connect(d); o.start(); return [o]; }
  function setAmb(name) {
    if (!ctx) return; if (amb && amb.name === name) return;
    const t = now();
    if (amb) { const old = amb; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + 1.2); setTimeout(() => { old.nodes.forEach(n => { try { n.stop(); } catch (e) { } }); old.g.disconnect(); }, 1500); amb = null; }
    if (!name || !AMB[name]) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(bus.amb); g.gain.linearRampToValueAtTime(1, t + 1.5);
    amb = { name, g, nodes: AMB[name](g) };
  }

  // ---------- 程序合成的配乐：轻悬疑的「破案」味 ----------
  // case：D 小调，拨弦低音走八分音符的固定音型（带半音的鬼祟走向，后半拍略拖一点），每拍一声很轻的钟表嘀嗒，
  // 第二、四小节有一小句钟琴动机（两种轮流），底下每小节换一个很轻的和弦垫（Dm Dm B♭ A）。四小节约 9.6 秒一轮，每四轮有一轮低音走到 G 小调再回来。
  // end（接受邀请之后）：同样的配器换成 D 大调，低音抬高一个八度走分解和弦、不要嘀嗒，和弦垫亮一点，动机两种轮流，更暖。
  // 名字沿用旧的四种：cozy / mystery / tension 都是 case，同一首接着放不重来；reveal 是 end。
  const MOODS = { cozy: 'case', mystery: 'case', tension: 'case', reveal: 'end' };
  const _ = null;
  const SCORES = {
    case: { root: 38, eighth: .3, swing: .035, tick: true,
      bass: [[0, _, 0, 3, _, 7, _, 6], [0, _, 0, 3, _, -2, -1, _], [0, _, 0, 3, _, 7, _, 8], [7, _, 5, _, 3, _, 1, -1]],
      bassB: [[5, _, 5, 8, _, 12, _, 11], [5, _, 5, 8, _, 3, 4, _], [0, _, 0, 3, _, 7, _, 6], [7, _, 5, _, 3, _, 1, -1]],   // 每四轮里第三轮换到下属（G 小调）再回来，免得一直原地打转
      motif: [[[], [[0, 7], [2, 8], [3, 7], [6, 3]], [], [[0, 2], [2, 3], [3, 2], [6, -1]]],
              [[], [[0, 10], [2, 8], [3, 7], [5, 5]], [], [[0, 3], [2, 2], [4, -1], [6, 0]]]],
      pad: [[0, 3, 7], [0, 3, 7], [-4, 0, 3], [-5, -1, 2]], padB: [[5, 8, 12], [5, 8, 12], [-4, 0, 3], [-5, -1, 2]] },
    end: { root: 50, eighth: .3, swing: 0, tick: false, bassVel: .6, padLp: 1300,
      bass: [[0, _, 7, _, 12, _, 7, _], [-3, _, 4, _, 9, _, 4, _], [-7, _, 0, _, 5, _, 0, _], [-5, _, 2, _, 7, _, 4, _]],
      motif: [[[[0, 7], [2, 9], [4, 7], [6, 4]], [], [[0, 5], [2, 4], [4, 2], [6, 0]], [[0, 2], [4, -1]]],
              [[[0, 4], [2, 7], [4, 9], [6, 7]], [], [[0, 5], [2, 7], [4, 4], [6, 2]], [[0, 4], [4, 0]]]],
      pad: [[0, 4, 7], [-3, 0, 4], [-7, -3, 0], [-5, -1, 2]] }
  };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  function pluck(t, m, vel, dest) {   // 拨弦低音（像低音提琴拨弦）：锯齿波过一个很快收拢的低通，泛音在手机喇叭上也听得见；起音带一点指头拨弦的噪声
    const f = hz(m), g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.2;
    lp.frequency.setValueAtTime(2000, t); lp.frequency.exponentialRampToValueAtTime(400, t + .16);
    env(g, t, .006, vel, .3);
    for (const [mult, amp, type] of [[1, .8, 'sawtooth'], [1, .5, 'triangle'], [2, .25, 'sine']]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = type; o.frequency.value = f * mult; og.gain.value = amp; o.connect(og); og.connect(lp); o.start(t); o.stop(t + .4); }
    lp.connect(g); g.connect(dest); const w = ctx.createGain(); w.gain.value = .12; g.connect(w); w.connect(verb);
    const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), ng = ctx.createGain(); n.buffer = noiseBuf; bp.type = 'bandpass'; bp.frequency.value = 1100; bp.Q.value = 1.4;
    env(ng, t, .002, vel * .2, .03); n.connect(bp); bp.connect(ng); ng.connect(dest); n.start(t, Math.random() * 1.5); n.stop(t + .06);
  }
  function bell(t, m, vel, dest) {   // 钟琴：正弦基音加两条不和谐的高泛音，泛音衰减更快
    const f = hz(m), g = ctx.createGain(); env(g, t, .003, vel, 1.5);
    for (const [mult, amp, dec] of [[1, 1, 1.5], [2.76, .2, .5], [5.4, .06, .25]]) { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'sine'; o.frequency.value = f * mult; env(og, t, .002, amp, dec); o.connect(og); og.connect(g); o.start(t); o.stop(t + 1.7); }
    g.connect(dest); const w = ctx.createGain(); w.gain.value = .55; g.connect(w); w.connect(verb);
  }
  function tick(t, hi, vel, dest) {   // 钟表嘀嗒：一小段带通噪声，嘀高嗒低
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = noiseBuf;
    bp.type = 'bandpass'; bp.frequency.value = hi ? 4200 : 3000; bp.Q.value = 2.5; env(g, t, .001, vel, .03);
    s.connect(bp); bp.connect(g); g.connect(dest); const w = ctx.createGain(); w.gain.value = .25; g.connect(w); w.connect(verb); s.start(t, Math.random() * 1.5); s.stop(t + .08);
  }
  function padChord(t, notes, dur, amp, dest, lpf) {   // 很轻的和弦垫：一小节一换，慢起慢收，不是一直响的长音
    const g = ctx.createGain(), lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpf || 820; lp.connect(g); g.connect(dest);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(amp, t + .7); g.gain.setValueAtTime(amp, t + dur - .5); g.gain.linearRampToValueAtTime(.0001, t + dur + .5);
    for (const n of notes) for (const det of [-6, 5]) { const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(50 + n); o.detune.value = det; o.connect(lp); o.start(t); o.stop(t + dur + .6); }
  }
  const SYN_LVL = 2.3;   // 按实测定：不压的时候比配音低约 10 dB，配音时再压 7 dB
  function synth(me, M, t) {
    const g = me.g, S = SCORES[M]; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(SYN_LVL, t + 1.5);
    let step = 0, next = t + .3;
    (function schedule() {
      if (me.stop) return;
      while (next < now() + 1.2) {
        const e = step % 8, bar = Math.floor(step / 8) % 4, cyc = Math.floor(step / 32), tt = next + (e % 2 ? S.swing : 0);
        const bn = (S.bassB && cyc % 4 === 2 ? S.bassB : S.bass)[bar][e]; if (bn !== null) pluck(tt, S.root + bn, (e === 0 ? .3 : .24) * (S.bassVel || 1), g);
        if (S.tick && e % 2 === 0) tick(next, e % 4 === 0, .2, g);
        const mo = S.motif[cyc % S.motif.length][bar]; for (const [ei, n] of mo) if (ei === e) bell(tt, 74 + n - (cyc % 4 === 3 ? 12 : 0), .08, g);
        if (e === 0) padChord(next, (S.padB && cyc % 4 === 2 ? S.padB : S.pad)[bar], S.eighth * 8, .013, g, S.padLp);
        next += S.eighth; step++;
      }
      setTimeout(schedule, 250);
    })();
  }

  // ---------- 配乐文件：全片只用 m_case 一首（S1 低音铺底），接受邀请之后也是同一首、同样的音量 ----------
  const FILE_FOR = { cozy: 'm_case', mystery: 'm_case', tension: 'm_case', reveal: 'm_case' };
  const FILE_LVL = 3.2;   // v3e 按手机频带算：整段平均在没有配音时比配音低约 9.5 dB（全频带低约 7.4 dB），配音时低约 15.4 dB（配合音色修整和 DUCK.music）
  const mbufs = {};
  function decodeMusic(key) {
    if (!ctx || !musicData || !musicData[key]) return Promise.resolve(null);
    if (!mbufs[key]) {
      const bin = atob(musicData[key]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      mbufs[key] = new Promise(res => { try { ctx.decodeAudioData(u.buffer, b => res(b), () => res(null)); } catch (e) { res(null); } });
    }
    return mbufs[key];
  }
  function fileFor(name) {
    let key = FILE_FOR[name], lvl = FILE_LVL;
    if (!key || !musicData) return null;
    return musicData[key] ? { key, lvl } : null;
  }
  // 循环点。m_case 整个文件就是一圈（64.0 秒，2822400 个采样）：解码器去掉了 MP3 编码延迟时整段循环；
  // 保留了编码延迟时（开头多 1105 个采样，结尾还有补齐的采样），跳过开头那 1105 个采样、循环长度仍是 64.0 秒，接缝处就不会有空拍。
  // 不认识的文件：找出首尾编码器补的静音，循环时跳过。
  const LOOPS = { m_case: { len: 64, lead: 1105 / 44100 } };
  function loopBounds(buf, key) {
    const L = LOOPS[key];
    if (L) { if (buf.duration > L.len + .01) return { start: L.lead, end: Math.min(buf.duration, L.lead + L.len) }; return { start: 0, end: buf.duration }; }
    const d = buf.getChannelData(0), n = d.length, lim = Math.min(n >> 2, Math.round(buf.sampleRate * .08)), th = 2e-4;
    let a = 0, b = n; while (a < lim && Math.abs(d[a]) < th) a++; while (n - b < lim && Math.abs(d[b - 1]) < th) b--;
    return { start: a / buf.sampleRate, end: b / buf.sampleRate };
  }
  // 接缝修整：MP3 解码出来的首尾几个采样带编码器的边缘毛刺（ffmpeg 解码也一样），首尾相接时会有一下很轻的咔哒。
  // 只在接缝前后各约 7 毫秒的窗口里做局部平滑（四遍 13 点滑动平均，权重在接缝处最大、到窗口边缘降到 0），低频的音乐本身不受影响。每个缓冲只做一次。
  function smoothSeam(buf, lb) {
    if (buf.__seam) return; buf.__seam = true;
    const sr = buf.sampleRate, a = Math.round(lb.start * sr), b = Math.min(buf.length, Math.round(lb.end * sr)), len = b - a, W = 320, T = 6, E = W + T * 4;
    if (len < 4 * E) return;
    const at = k => a + ((k % len) + len) % len;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c), win = []; for (let k = -E; k < E; k++) win.push(d[at(k)]);
      let cur = win.slice();
      for (let pass = 0; pass < 4; pass++) { const nx = cur.slice(); for (let i = T; i < cur.length - T; i++) { let q = 0; for (let j = -T; j <= T; j++) q += cur[i + j]; nx[i] = q / (2 * T + 1); } cur = nx; }
      for (let k = -W; k < W; k++) { const w = .5 + .5 * Math.cos(Math.PI * Math.abs(k + .5) / W); d[at(k)] = win[k + E] * (1 - w) + cur[k + E] * w; }
    }
  }
  function prepLoop(buf, key) { const lb = loopBounds(buf, key); smoothSeam(buf, lb); return lb; }
  function fadeOutMusic(old, t) {
    old.stop = true; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + 2);
    setTimeout(() => { old.nodes.forEach(n => { try { n.stop(); } catch (e) { } }); old.g.disconnect(); }, 2400);
  }
  function setMusic(name) {
    if (!ctx) return; if (music && music.name === name) return;
    const t = now(), M = MOODS[name], F = M ? fileFor(name) : null;
    // 同一个配乐文件还在循环：不从头放，只调音量
    if (music && !F && M && music.synth && music.score === M) { music.name = name; return; }   // 合成配乐同一首：接着放
    if (music && F && !music.synth && music.key === F.key) {
      music.name = name; music.lvl = F.lvl;
      if (music.src) { const g = music.g.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(F.lvl, t + 2); }
      return;
    }
    if (music) fadeOutMusic(music, t); music = null;
    if (!M) return;
    const g = ctx.createGain(); g.gain.value = 0; g.connect(bus.music);
    const me = music = { name, g, nodes: [], stop: false, key: F ? F.key : null, lvl: F ? F.lvl : 1, synth: !F, src: null, score: M };
    if (!F) return synth(me, M, t);
    decodeMusic(F.key).then(buf => {
      if (me.stop) return;
      if (!buf) { me.synth = true; me.key = null; return synth(me, M, now()); }
      const s = ctx.createBufferSource(), lb = prepLoop(buf, F.key), t0 = now();
      s.buffer = buf; s.loop = true; s.loopStart = lb.start; s.loopEnd = lb.end; s.connect(g);
      g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(me.lvl, t0 + 1.2);
      s.start(t0, lb.start); me.src = s; me.nodes.push(s); me.t0 = t0; me.lb = lb; me.dur = buf.duration;
    });
  }
  // 自测用：当前配乐的状态（是不是文件、循环到第几遍、在循环里的位置）
  function musicInfo() {
    if (!music) return null; const r = { name: music.name, key: music.key, synth: music.synth, playing: !!music.src, gain: +music.g.gain.value.toFixed(4), bus: +bus.music.gain.value.toFixed(4) };
    if (music.src) { const len = music.lb.end - music.lb.start, el = now() - music.t0; r.len = len; r.loops = Math.floor(el / len); r.pos = music.lb.start + el % len; r.lb = music.lb; r.dur = music.dur; }
    return r;
  }
  function meterBus() {   // peak：输出端的样本峰值和样本之间插值的较大者（近似真峰值）
    const out = {}; for (const k in busTap) { const a = new Float32Array(busTap[k].fftSize); busTap[k].getFloatTimeDomainData(a); let q = 0, p = 0;
      for (let i = 0; i < a.length; i++) { q += a[i] * a[i]; if (k === 'out') { const v = Math.abs(a[i]); if (v > p) p = v; if (i > 1 && i < a.length - 1) { const m = Math.abs(-.0625 * a[i - 2] + .5625 * a[i - 1] + .5625 * a[i] - .0625 * a[i + 1]); if (m > p) p = m; } } }
      out[k] = Math.sqrt(q / a.length); if (k === 'out') out.peak = p; }
    out.t = ctx ? ctx.currentTime : 0; return out;
  }

  // ---------- 配音 ----------
  function decode(key) {
    if (!ctx || !voData || !voData[key]) return Promise.resolve(null);
    if (!buffers.has(key)) {
      const bin = atob(voData[key]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      buffers.set(key, new Promise(res => ctx.decodeAudioData(u.buffer, b => res(b), () => res(null))));
    }
    return buffers.get(key);
  }
  function stopVO() { if (voNode) { try { voNode.onended = null; voNode.stop(); } catch (e) { } voNode = null; duck(false); } }
  function duck(on) { if (!ctx) return; const t = now(); for (const k of ['music', 'amb']) { bus[k].gain.cancelScheduledValues(t); bus[k].gain.setTargetAtTime(bus[k].base * (on ? DUCK[k] : 1), t, .25); } }
  // 返回 {dur, done}；没有配音文件时 dur 为 0，由调用方按字数估时
  async function playVO(key, o = {}) {
    stopVO(); if (!ctx || !unlocked) return { dur: 0, done: Promise.resolve() };
    const buf = await decode(key); if (!buf) return { dur: 0, done: Promise.resolve() };
    const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = o.rate || 1;
    const g = ctx.createGain(); g.gain.value = o.gain || 1; let chain = g;
    if (o.fx === 'phone') { // 语音留言 / 对讲：压窄频带，加一点失真感
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 420; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3100; const pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 1700; pk.gain.value = 5;
      g.connect(hp); hp.connect(lp); lp.connect(pk); chain = pk; g.gain.value = (o.gain || 1) * 1.25;
    } else if (o.fx === 'room') { const w = ctx.createGain(); w.gain.value = .22; g.connect(w); w.connect(verb); }
    s.connect(g); chain.connect(bus.vo); duck(true); voNode = s;
    const done = new Promise(res => { s.onended = () => { if (voNode === s) { voNode = null; duck(false); } res(); }; });
    s.start(); return { dur: buf.duration / (o.rate || 1), done };
  }
  // 一段不压配乐、不打断配音的录音（回放里那一声 Happy）。文件还没有时什么也不放
  async function playClip(key, o = {}) {
    if (!ctx || !unlocked) return 0; const buf = await decode(key); if (!buf) return 0;
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = o.gain || 1; s.connect(g); g.connect(bus.vo);
    if (o.fx === 'room') { const w = ctx.createGain(); w.gain.value = .3; g.connect(w); w.connect(verb); }
    const t0 = now() + (o.delay || 0); s.start(t0);
    if (o.dip) { const g = bus.music.gain; g.cancelScheduledValues(t0); g.setTargetAtTime(bus.music.base * o.dip, t0, .06); g.setTargetAtTime(bus.music.base * (voNode ? DUCK.music : 1), t0 + buf.duration + .15, .25); }   // 配乐短暂让一下（回放里那声远处的 Happy）
    return buf.duration;
  }
  // 环境底噪的音量：k = 1 是正常，回放里调大声音时用到
  function ambLevel(k, dur) {
    if (!ctx) return; const b = bus.amb, t = now(); b.base = AMB_BASE * k;
    b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(b.base * (voNode ? DUCK.amb : 1), t, Math.max(.02, (dur || .5) / 3));
  }
  function preload(keys) { return Promise.all(keys.map(decode)); }
  function setMuted(m) { muted = m; if (ctx) master.gain.setTargetAtTime(m ? 0 : .86, now(), .05); }
  function meter() { if (!tapNode) return null; const a = new Float32Array(tapNode.fftSize); tapNode.getFloatTimeDomainData(a); let p = 0, q = 0; for (const v of a) { p = Math.max(p, Math.abs(v)); q += v * v; } return { peak: p, rms: Math.sqrt(q / a.length), state: ctx.state, rate: ctx.sampleRate }; }
  function suspend(on) { if (ctx) { on ? ctx.suspend() : (unlocked && ctx.resume()); } }

  // 对讲里的安静：配乐和环境声压下去，只留一层对讲底噪（带通的嘶声），dur 秒后底噪收掉、配乐慢慢回来
  function hush(dur) {
    if (!ctx || !noiseBuf) return; const t = now();
    for (const k of ['music', 'amb']) { const g = bus[k].gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(bus[k].base * (k === 'music' ? .05 : .3), t + .25); g.setTargetAtTime(bus[k].base, t + dur, .4); }
    const src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(); src.buffer = noiseBuf; src.loop = true;
    bp.type = 'bandpass'; bp.frequency.value = 2300; bp.Q.value = .7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .12); g.gain.setValueAtTime(.07, t + Math.max(.2, dur - .1)); g.gain.linearRampToValueAtTime(0, t + dur + .35);
    src.connect(bp); bp.connect(g); g.connect(bus.sfx); src.start(t, Math.random()); src.stop(t + dur + .5);
  }
  return { unlock, sfx, setAmb, setMusic, playVO, playClip, ambLevel, stopVO, hush, preload, setMuted, suspend, meter, meterBus, musicInfo, prepLoop, get muted() { return muted; }, get ready() { return !!ctx && unlocked; }, has: k => !!(voData && voData[k]) };
}
