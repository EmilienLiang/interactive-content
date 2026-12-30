// 声音：叫声、音效、配乐、配音四条总线。素材缺失、还没解锁、静音时都不报错。
// 单个声音的音量可以在 assets/audio/mix.json 里按键名调（1 是原始音量）。
(function () {
  'use strict';
  const Game = window.Game, A = Game.assets, LEVEL = { music: .42, sfx: .8, bark: 1, vo: 1 }, DUCK = .32;
  const BARKS = { bark: ['bark1', 'bark2', 'bark3'], double: ['bark_double'], awoo: ['awoo1', 'awoo2'], whimper: ['whimper1', 'whimper2'] };
  let ac = null, master = null, tap = null, unlocked = false, music = null, wantMusic = null, lastBark = '', ducks = 0;
  const bus = {}, bufs = {}, mix = A.json('mix') || {};

  function init() {
    if (ac) return true;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    try { ac = new AC(); } catch (e) { return false; }
    master = ac.createDynamicsCompressor(); master.threshold.value = -3; master.knee.value = 0; master.ratio.value = 20; master.attack.value = .002; master.release.value = .12;      // 只防爆音，相对响度由 mix.json 配好；mix.json 是按上面 LEVEL 里的数测出来的，改 LEVEL 要重跑 tools/audio_mix.py
    const out = ac.createGain(); out.gain.value = Game.debug.mute ? 0 : 1; master.connect(out); out.connect(ac.destination); tap = ac.createAnalyser(); out.connect(tap);
    for (const k in LEVEL) { bus[k] = ac.createGain(); bus[k].gain.value = LEVEL[k]; bus[k].connect(master); }
    return true;
  }
  // 苹果手机拨到静音档时网页声音默认不响，这里声明成「播放」类型
  function playback() {
    if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch (e) { } return; }
    if (!/iP(hone|ad|od)/.test(navigator.userAgent)) return;
    const n = 800, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true); b.fill(128, 44);
    const a = document.createElement('audio'); a.loop = true; a.setAttribute('playsinline', ''); a.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); a.play().catch(() => { });
  }
  function unlock() {
    if (!init()) return;
    if (ac.state !== 'running') ac.resume().catch(() => { });
    if (unlocked) return;
    unlocked = true; playback();
    for (const k of A.audioKeys()) if (!/^m_/.test(k)) load(k);      // 短声音先全部解码，之后点下去就响
    if (wantMusic) { const k = wantMusic; wantMusic = null; setMusic(k); }
  }
  for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(t, unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (ac && unlocked) (document.hidden ? ac.suspend() : ac.resume()).catch(() => { }); });

  function load(key) {
    if (bufs[key]) return bufs[key];
    if (!A.audio(key) || !init()) return Promise.resolve(null);
    return bufs[key] = new Promise(res => { try { ac.decodeAudioData(A.bytes(A.audio(key)), res, () => { console.warn('声音解码失败：' + key); res(null); }); } catch (e) { res(null); } });
  }
  // 找出首尾编码器补的静音，循环时跳过
  function bounds(buf) {
    if (buf.__b) return buf.__b;
    const d = buf.getChannelData(0), n = d.length, lim = Math.min(n >> 2, Math.round(buf.sampleRate * .08)), th = 2e-4;
    let a = 0, b = n; while (a < lim && Math.abs(d[a]) < th) a++; while (n - b < lim && Math.abs(d[b - 1]) < th) b--;
    return buf.__b = { start: a / buf.sampleRate, end: b / buf.sampleRate };
  }
  const ready = () => ac && unlocked && ac.state === 'running';

  // 放一个声音，返回 {stop(淡出秒数), done, dur()}
  function play(key, o) {
    o = o || {};
    let src = null, stopped = false, finish, dur = 0; const done = new Promise(r => finish = r);
    const h = { done, dur: () => dur, stop(fade) {
      if (stopped) return; stopped = true;
      if (src) { const t = ac.currentTime, f = fade == null ? .08 : fade; src.g.gain.cancelScheduledValues(t); src.g.gain.setTargetAtTime(0, t, f / 3 + .001); try { src.s.stop(t + f + .05); } catch (e) { } }
      finish();
    } };
    if (!A.audio(key) || !ready()) { finish(); return h; }
    load(key).then(buf => {
      if (stopped || !buf) return finish();
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; s.playbackRate.value = o.rate || 1; dur = buf.duration;
      g.gain.value = (o.volume == null ? 1 : o.volume) * (mix[key] == null ? 1 : mix[key]);
      if (o.loop) { const b = bounds(buf); s.loop = true; s.loopStart = b.start; s.loopEnd = b.end; }
      s.connect(g); g.connect(bus[o.bus || 'sfx']); s.onended = finish; s.start(ac.currentTime + (o.delay || 0) / 1000); src = { s, g };
    });
    return h;
  }
  function duck(on) {
    ducks = Math.max(0, ducks + (on ? 1 : -1)); if (!ac) return;
    const g = bus.music.gain, t = ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(LEVEL.music * (ducks ? DUCK : 1), t, on ? .08 : .35);
  }
  function setMusic(key) {
    key = key || null;
    if (!ac || !unlocked) { wantMusic = key; return; }
    if ((music ? music.key : null) === key) return;
    const t = ac.currentTime;
    if (music) { const m = music; m.off = true; m.g.gain.cancelScheduledValues(t); m.g.gain.setTargetAtTime(0, t, .28); setTimeout(() => { try { m.s && m.s.stop(); } catch (e) { } m.g.disconnect(); }, 1400); music = null; }
    if (!key || !A.audio(key)) { if (key) music = { key, g: ac.createGain() }; return; }
    const g = ac.createGain(); g.gain.value = 0; g.connect(bus.music); const me = music = { key, g, s: null, off: false };
    load(key).then(buf => {
      if (me.off || !buf) return;
      const s = me.s = ac.createBufferSource(), b = bounds(buf), t0 = ac.currentTime; s.buffer = buf; s.loop = true; s.loopStart = b.start; s.loopEnd = b.end; s.connect(g);
      g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(mix[key] == null ? 1 : mix[key], t0 + .9); s.start(t0, b.start);
    });
  }
  function barkKey(kind) {
    const list = (BARKS[kind] || [kind]).filter(k => A.audio(k)); if (!list.length) return (BARKS[kind] || [kind])[0];
    const pool = list.length > 1 ? list.filter(k => k !== lastBark) : list; return lastBark = pool[Math.floor(Math.random() * pool.length)];
  }
  Game.audio = { unlock, load, play, duck, music: setMusic, barkKey, info: () => ({ state: ac && ac.state, unlocked, music: music && music.key }),
    level() { if (!tap) return 0; const a = new Float32Array(tap.fftSize); tap.getFloatTimeDomainData(a); return Math.max(...a.map(Math.abs)); } };      // 检查用：此刻真正输出的音量峰值
})();
