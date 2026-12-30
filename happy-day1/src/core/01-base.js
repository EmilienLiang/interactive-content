// 全局入口、调试参数、主时钟。主时钟由 requestAnimationFrame 推进：切到后台会自动暂停，?fast=1 时整体加速四倍。
(function () {
  'use strict';
  const q = new URLSearchParams(location.search);
  const on = k => q.has(k) && q.get(k) !== '0';
  const Game = window.Game = {
    W: 390, H: 844,
    order: ['T', 'S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'E'],
    scenes: {},
    registerScene(id, def) { Game.scenes[id] = def; },
    debug: {
      fast: on('fast'), auto: on('auto'), mute: on('mute'), scene: (q.get('scene') || '').toUpperCase() || null,
      // 占位键名、替身的动作名这类小字只在带调试参数时出现
      labels: on('fast') || on('auto') || on('debug') || q.has('scene')
    }
  };

  const EASE = Game.EASE = {
    linear: t => t, in: t => t * t * t, out: t => 1 - Math.pow(1 - t, 3),
    inOut: t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
    back: t => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2)
  };

  const abortError = () => new DOMException('环节已结束', 'AbortError');
  Game.isAbort = e => !!e && e.name === 'AbortError';
  // 环节里并行的小循环在环节结束时会被中止，这属于正常情况，不算报错
  window.addEventListener('unhandledrejection', e => { if (Game.isAbort(e.reason)) e.preventDefault(); });

  const timers = new Set(), frames = new Set();
  const clock = Game.time = {
    now: 0, speed: Game.debug.fast ? 4 : 1,
    // 等 ms 毫秒；signal 中止时抛出 AbortError
    wait(ms, signal) {
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject(abortError());
        const t = { at: clock.now + Math.max(0, ms || 0), resolve };
        timers.add(t);
        if (signal) signal.addEventListener('abort', () => { if (timers.delete(t)) reject(abortError()); }, { once: true });
      });
    },
    // 每帧调用 fn(dt 秒, 现在的毫秒数)，返回停止函数；fn 返回 false 时自己停下
    frame(fn, signal) {
      const f = { fn }, stop = () => frames.delete(f);
      if (signal && signal.aborted) return stop;
      frames.add(f);
      if (signal) signal.addEventListener('abort', stop, { once: true });
      return stop;
    },
    // 在 ms 毫秒里把 0 到 1 的进度交给 fn
    tween(ms, fn, ease, signal) {
      const e = typeof ease === 'function' ? ease : EASE[ease || 'out'] || EASE.out, t0 = clock.now;
      return new Promise((resolve, reject) => {
        if (signal && signal.aborted) return reject(abortError());
        const stop = clock.frame(() => {
          const k = ms > 0 ? Math.min(1, (clock.now - t0) / ms) : 1;
          fn(e(k), k);
          if (k >= 1) { resolve(); return false; }
        });
        if (signal) signal.addEventListener('abort', () => { stop(); reject(abortError()); }, { once: true });
      });
    }
  };
  let last = 0;
  (function loop(ts) {
    requestAnimationFrame(loop);
    const dt = Math.min(100, Math.max(0, (ts || 0) - last)) * clock.speed; last = ts || 0;
    clock.now += dt;
    for (const t of [...timers]) if (t.at <= clock.now) { timers.delete(t); t.resolve(); }
    for (const f of [...frames]) {
      if (!frames.has(f)) continue;
      try { if (f.fn(dt / 1000, clock.now) === false) frames.delete(f); } catch (e) { frames.delete(f); if (!Game.isAbort(e)) console.error(e); }
    }
  })(0);

  // 建一个元素：Game.el('div', 'paper', 父元素, '文字')
  Game.el = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
})();
