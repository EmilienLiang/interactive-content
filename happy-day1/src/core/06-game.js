// 环节调度：按 T、S0 到 S7、E 的顺序播放，给每个环节发一个 ctx（见 docs/contract.md 第 3 节），环节之间收放幕布。
(function () {
  'use strict';
  const Game = window.Game, UI = Game.ui, T = Game.time, A = Game.assets, Au = Game.audio, D = Game.debug, el = Game.el;
  const sceneBox = document.querySelector('#scene');

  // ---------- 统计数据：每个字段归哪个环节写，以及用 ?scene= 直接跳进来时前面环节的默认值 ----------
  const STATS = {
    S1: { photoType: ['front', null] }, S2: { extraPaws: [5, 0] }, S3: { steals: [1, 0], stops: [4, 0] },
    S4: { examScore: [90, 0], failTries: [2, 0] }, S5: { recalls: [4, 0] }, S6: { cleaned: [6, 0], leftover: [3, 0] }
  };
  const stats = Game.stats = {};
  function resetStats(from) {
    for (const k in stats) delete stats[k];
    for (const id in STATS) for (const k in STATS[id]) stats[k] = STATS[id][k][Game.order.indexOf(id) < Game.order.indexOf(from) ? 0 : 1];
  }

  // ---------- Happy：有真模型用真模型，没有或启动失败就用替身 ----------
  let happy = null, needsTick = true;
  async function makeHappy() {
    const opts = () => ({
      canvas: UI.canvas, THREE: window.YQThree, width: Game.W, height: Game.H, labels: D.labels,
      img: A.img, image: A.image, json: A.json, bin: A.bin, has: A.has,
      setLayer: n => { UI.canvas.dataset.layer = n; }
    });
    if (window.HappyActor) try {
      const H = window.HappyActor; happy = typeof H.create === 'function' ? await H.create(opts()) : new H(opts());
      if (happy.ready && happy.ready.then) await happy.ready;
    } catch (e) {
      console.warn('Happy 模型启动失败，改用替身：', e); happy = null;
      const c = UI.canvas.cloneNode(); UI.canvas.replaceWith(c); UI.canvas = c;
    }
    if (!happy) { happy = new window.HappyStub(opts()); await A.image('happy_stub'); }
    // 没有显卡、靠软件合成的浏览器（比如无头截图环境）有个毛病：不透明的元素盖在画布上时，画布里上下对称的位置会缺一块。
    // 给画布单独开一层就正常。有显卡的手机和电脑没有这个问题，也就不加，省得多一次合成
    try { const g = UI.canvas.getContext('webgl2') || UI.canvas.getContext('webgl'), x = g && g.getExtension('WEBGL_debug_renderer_info'); if (x && /swiftshader|llvmpipe|software/i.test(g.getParameter(x.UNMASKED_RENDERER_WEBGL))) UI.canvas.style.filter = 'opacity(1)'; } catch (e) { }
    Game.happy = happy; needsTick = typeof happy.tick === 'function';
    if (happy.resize) UI.onResize(() => happy.resize({ ...UI.view, pixelRatio: UI.pixelRatio() }));
    if (needsTick) T.frame(dt => { try { happy.tick(dt); } catch (e) { if (!makeHappy.warned) { makeHappy.warned = 1; console.error(e); } } });
  }
  function resetHappy(id) {
    const h = happy; h.hide(); h.view('front'); h.layer('mid'); h.look(null); h.act('idle'); h.place({ x: 195, y: 700, size: 300 });
    // 第 2 环蘸了印泥，之后右前爪一直是红的
    h.set({ sad: 0, inkPaw: Game.order.indexOf(id) > Game.order.indexOf('S2') && id !== 'E', crumbs: false, pull: 0, speed: 1, clip: null, shadow: 1, tint: null, face: null });
  }
  function defaultPhoto() {
    if (UI.badge.photo) return;
    try { happy.view('front'); happy.act('idle'); happy.place({ x: 195, y: 700, size: 420 }); happy.show(); if (needsTick) happy.tick(.016); UI.badge.set(happy.snapshot({ w: 300, h: 400, bg: '#fff' })); } catch (e) { console.warn('默认工牌照没有截成', e); UI.badge.set(A.img('happy_stub')); }
    happy.hide();
  }

  // ---------- 叫声：声音、动作、气泡字 ----------
  const WOOF = { bark: 'G.bark', double: 'G.bark2', yip: 'G.bark', awoo: 'G.whine', whimper: 'G.whine', growl: 'G.growl', snore: 'G.snore', munch: 'G.munch' };
  const LOOP = { growl: 1, munch: 1, snore: 1, pant: 1 }, MOVE = { bark: 1, double: 1, yip: 1, awoo: 1 }, LEN = { bark: 700, double: 950, yip: 650, awoo: 1300, whimper: 1200, yawn: 1500, pant: 1500, sniff: 900 };

  // ---------- 每个环节一个 ctx ----------
  function makeCtx(id, opened) {
    const ac = new AbortController(), signal = ac.signal, live = new Set();
    const alive = () => { if (signal.aborted) throw new DOMException('环节已结束', 'AbortError'); };
    const back = el('div', 'back s-' + id, sceneBox), front = el('div', 'front s-' + id, sceneBox);
    const toText = s => /^(T|G|E|S\d)\.[\w.]+$/.test(s) ? Game.text(s) : s;      // 槽位编号和文字都收
    const sfxOpts = o => Object.assign({}, o);
    let voice = null;

    const ctx = {
      id, signal, back, front, stats, debug: { fast: D.fast, auto: D.auto }, opened,
      tune: Game.tune(id), meta: A.json('meta') || {},
      text: Game.text, img: A.img, toStage: UI.toStage,
      plate(key, o) { alive(); return UI.plate(key, o); },
      wait: ms => T.wait(ms, signal),
      // 舞台以外（屏幕比例不是 390 × 844 时露出的边）的底色，传 null 恢复成背景图的延伸。换环节时自动恢复
      surround(css, ms) { alive(); UI.surround(css, ms); },
      clock(s) { alive(); UI.clock(s); },
      music(key) { alive(); Au.music(key); },
      sfx(key, o) {
        alive(); const h = Au.play(key, sfxOpts(o)); if (o && o.loop) { live.add(h); h.done.then(() => live.delete(h)); } return h;
      },
      // 放配音。没有素材或还没解锁声音时按 opts.ms（默认 2400 毫秒）静默等待
      async vo(key, o) {
        alive(); const buf = Au.info().state === 'running' ? await Au.load(key) : null; alive();
        const ms = buf ? buf.duration * 1000 : (o && o.ms) || 2400, h = Au.play(key, { bus: 'vo' }); live.add(h); Au.duck(true);
        const p = voice = T.wait(ms + 120, signal).finally(() => { Au.duck(false); live.delete(h); if (D.fast || signal.aborted) h.stop(); if (voice === p) voice = null; });
        return p;
      },
      // 叫一声。返回的 Promise 在叫完时 resolve，另带 stop()。opts：{act: false 不做动作, slot 换气泡字（null 不冒字）, volume, loop, ms}
      bark(kind, o) {
        alive(); kind = kind || 'bark'; o = o || {}; const loop = o.loop == null ? !!LOOP[kind] : o.loop, slot = o.slot === undefined ? WOOF[kind] : o.slot, word = slot ? Game.text(slot) : '';
        const h = Au.play(Au.barkKey(kind), { bus: 'bark', loop, volume: o.volume }); if (loop) live.add(h);
        if (o.act !== false && MOVE[kind] && happy.state.view === 'front') happy.act('bark');
        const ms = o.ms || LEN[kind] || 900; let off = false, end;
        if (!loop) UI.woof(word, happy, ms, signal); else (async () => { while (!off) { UI.woof(word, happy, 1100, signal); await T.wait(1500, signal); } })().catch(() => { });
        const p = loop ? new Promise(r => end = r) : T.wait(ms, signal);
        p.stop = () => { off = true; h.stop(.12); live.delete(h); if (end) end(); }; if (loop && o.ms) T.wait(o.ms, signal).then(p.stop, () => { });
        return p;
      },
      narrate: slot => { alive(); UI.hideHint(); return UI.narrate(toText(slot), signal); },
      youSay: (text, o) => { alive(); return UI.youSay(toText(text), o, signal); },
      bossSay: (text, o) => { alive(); return UI.bossSay(toText(text), o, signal, () => voice); },
      badge: UI.badge,

      // ---------- 以下是约定之外的便利工具，可用可不用 ----------
      el: (tag, cls, parent, text) => el(tag, cls, parent === undefined ? front : parent, text),
      // 等玩家点某个元素：点到得到 true。不传 ms 就一直等，流程里等玩家的地方都不要传；自动模式下约 0.9 秒后按没点处理，得到 false
      tap(target, ms) {
        return new Promise((resolve, reject) => {
          const f = () => { target.removeEventListener('click', f); resolve(true); }; target.addEventListener('click', f, { signal });
          const limit = D.auto ? Math.min(ms || 900, 900) : ms; if (limit) T.wait(limit, signal).then(() => { target.removeEventListener('click', f); resolve(false); }, reject);
          else signal.addEventListener('abort', () => reject(new DOMException('环节已结束', 'AbortError')), { once: true });
        });
      },
      on(target, type, fn, o) { target.addEventListener(type, fn, Object.assign({ signal }, o)); },
      frame: fn => T.frame(fn, signal),
      tween: (ms, fn, ease) => T.tween(ms, fn, ease, signal),
      // 单指拖动，回调收到设计坐标。不给 target 时监听整个舞台（自动避开按钮和旁白），down 返回 false 表示这次不跟
      pointer(h, target) {
        const box = target || UI.stage; let pid = null;
        ctx.on(box, 'pointerdown', e => {
          if (pid !== null || (!target && e.target.closest('button,[data-modal],.notice'))) return;
          if (h.down && h.down(UI.toStage(e), e) === false) return;
          pid = e.pointerId; try { box.setPointerCapture(pid); } catch (x) { }
        });
        ctx.on(box, 'pointermove', e => { if (e.pointerId === pid && h.move) h.move(UI.toStage(e), e); });
        for (const t of ['pointerup', 'pointercancel']) ctx.on(box, t, e => { if (e.pointerId === pid) { pid = null; if (h.up) h.up(UI.toStage(e), e); } });
      },
      notice: (body, o) => { alive(); return UI.notice(toText(body), Object.assign({}, o, o && o.from ? { from: toText(o.from) } : null), signal); },
      stamp(parent, text, o) { alive(); const s = UI.stamp(parent, toText(text), o); if (!o || o.sound !== false) Au.play('stamp'); return s; },
      paw(parent, o) { alive(); return UI.paw(parent, o); }
    };
    ctx.hint = (slot, o) => { alive(); UI.hint(toText(slot), o); }; ctx.hint.hide = UI.hideHint;
    // 环节结束后，迟到的代码再动 Happy 会抛出中止，不会影响下一个环节
    ctx.happy = new Proxy(happy, { get(h, k) { const v = h[k]; return typeof v === 'function' ? (...a) => { alive(); return v.apply(h, a); } : v; } });
    ctx.end = () => { ac.abort(); live.forEach(h => h.stop(.15)); back.remove(); front.remove(); };
    return ctx;
  }

  // ---------- 播放 ----------
  const MUSIC = { S0: 'm_main', S1: 'm_main', S2: 'm_main', S3: 'm_main', S4: 'm_main', S5: 'm_rush', S6: 'm_rush', S7: 'm_main', E: 'm_end' };   // 进环节时自动放的配乐，环节里可以再换
  const LIMIT = 240e3;                 // 只在自动模式下有的保险：一个环节超过四分钟还没结束就直接进下一个。正常玩的时候一直等玩家
  const focus = () => { try { const r = happy.rect(); return happy.isVisible !== false && r.w && Game.current !== 'E' ? { x: Math.min(350, Math.max(40, r.x + r.w / 2)), y: Math.min(760, Math.max(80, r.y + r.h * .35)) } : null; } catch (e) { return null; } };
  let current = null;
  async function playScene(id) {
    const def = Game.scenes[id]; if (!def) { console.warn('没有环节：' + id); return; }
    Game.current = id; await A.preload(def.preload).catch(() => { });
    UI.clear(); UI.plate(null); UI.surround(null, 0); resetHappy(id); UI.hudVisible(id !== 'T' && id !== 'E'); if (id === 'T') { UI.clock(null); UI.badge.hide(); }
    const n = Game.order.indexOf(id); if (n > 2 && n < 9) { defaultPhoto(); UI.badge.show(); resetHappy(id); } else if (id === 'E') defaultPhoto(), resetHappy(id);
    if (MUSIC[id]) Au.music(MUSIC[id]);
    let open; const opened = new Promise(r => open = r), ctx = current = makeCtx(id, opened);
    const guard = D.auto && id !== 'T' && id !== 'E' ? T.wait(LIMIT, ctx.signal).then(() => console.warn(id + ' 超时，直接进入下一环节')) : new Promise(() => { });
    const skip = new Promise(r => { ctx.skip = r; });
    const run = (async () => def.run(ctx))().catch(e => { if (!Game.isAbort(e)) console.error(id + ' 出错：', e); });
    T.wait(60).then(() => UI.openVeil(focus())).then(open);
    const result = await Promise.race([run, guard, skip]);
    await opened; await UI.closeVeil(focus()); ctx.end(); current = null; return result;
  }
  Game.skip = () => current && current.skip && current.skip();
  if (D.labels) window.addEventListener('keydown', e => { if (e.key === 'ArrowRight') Game.skip(); });      // 调试时按右方向键跳过当前环节

  Game.start = async () => {
    await makeHappy();
    let i = Math.max(0, Game.order.indexOf(D.scene)); resetStats(Game.order[i]);
    for (; ;) {
      await playScene(Game.order[i]); i++;
      if (i >= Game.order.length) { i = 1; UI.badge.photo = null; UI.badge.hide(); UI.clock(null); resetStats('S0'); }     // 报告页点「重来」，从开场重新来
    }
  };
})();
