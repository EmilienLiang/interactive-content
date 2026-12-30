// 签合同：和 Happy 拔河抢纸，蘸印泥，按爪印，它按上瘾了要玩家来叫停。
Game.registerScene('S2', {
  preload: ['bg_desk', 'inkpad', 'paw_red'],
  async run(ctx) {
    const t = ctx.tune, h = ctx.happy, el = ctx.el, auto = ctx.debug.auto, S = Math.sin;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), rnd = (a, b) => a + Math.random() * (b - a);
    const buzz = ms => { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(ms); };
    ctx.clock('10:40'); ctx.plate('bg_desk');

    // ---------- 合同 ----------
    const DOC = { x: 32, y: 84, w: 326, h: 470 };
    const doc = el('div', 's2-doc', ctx.back), paper = el('div', 'paper', doc);
    el('h2', '', paper, ctx.text('S2.doc.title'));
    const party = el('div', 's2-party', paper); for (const s of ctx.text('S2.doc.parties')) el('span', '', party, s);
    for (const k of ['c1', 'c2', 'c3']) el('p', '', paper, ctx.text('S2.doc.' + k));
    const sign = el('button', 's2-sign', paper, ctx.text('S2.doc.sign')), marks = el('div', '', paper); sign.style.pointerEvents = 'none';            // 还没轮到签字时签字栏不能挡手指，不然按在上面拖不动合同

    // ---------- 纸角：Happy 背对镜头，隔着后脑勺叼住合同左下角。纸整个在它后面，纸角正好被头挡住，不用另外画嘴里的纸 ----------
    const REST = { x: 150, y: 868, size: 300 }, BITE = { x: 26, y: 450 }, MID = { x: DOC.w / 2, y: DOC.h / 2 }, SEAL = { x: 92, y: 322 };      // BITE 是咬住的位置，相对合同左上角
    const K = Math.min(3, window.devicePixelRatio || 1), sheet = (cls, w, h2, parent) => { const c = el('canvas', cls, parent); c.width = w * K; c.height = h2 * K; c.style.width = w + 'px'; c.style.height = h2 + 'px'; return c; };
    // 纸被咬住捏出来的四道折痕，长短和方向都不一样，从后脑勺背后伸出来。每道是一条细折线：暗边、亮边各一条，暗边外侧带一点点阴影。[从离嘴多远开始, 角度, 长度, 半路拐几度]
    const folds = sheet('s2-folds', DOC.w, DOC.h, paper); {
      const g = folds.getContext('2d'), q = Math.PI / 180; g.scale(K, K); g.translate(BITE.x, BITE.y); g.lineCap = g.lineJoin = 'round';
      for (const [from, deg, len, bend] of [[16, -42, 196, 5], [12, -12, 176, -4], [20, -71, 150, 6], [44, 2, 118, 4]]) {
        const x0 = from * Math.cos(deg * q), y0 = from * S(deg * q), x1 = x0 + len * .55 * Math.cos(deg * q), y1 = y0 + len * .55 * S(deg * q), x2 = x1 + len * .45 * Math.cos((deg + bend) * q), y2 = y1 + len * .45 * S((deg + bend) * q), nx = -S(deg * q), ny = Math.cos(deg * q);
        for (const [shift, w, rgb, op] of [[2, 4.5, '120,100,66', .09], [1.1, 2.2, '120,100,66', .13], [-.75, 1.1, '255,255,255', 1], [.1, .75, '104,84,50', .62]]) {
          const c = g.createLinearGradient(x0, y0, x2, y2); [[0, .15], [.4, 1], [.72, .75], [1, 0]].forEach(([k, o]) => c.addColorStop(k, 'rgba(' + rgb + ',' + op * o + ')'));
          g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x0 + nx * shift, y0 + ny * shift); g.lineTo(x1 + nx * shift, y1 + ny * shift); g.lineTo(x2 + nx * shift, y2 + ny * shift); g.stroke();
        }
      }
    }
    const ink = () => .62 + .38 * ten;            // 拉得越紧折痕越深，只变深不变多
    // 会被咬下来的那个小三角，斜边是一排牙咬出来的小弧。合同缺的角和它叼走的那块用同一条边，对得上
    const CUT = [[0, 398]]; for (const [k0, k1, deep] of [[0, .22, 4], [.22, .52, 7], [.52, .72, 4.5], [.72, 1, 6]]) for (let j = 1; j <= 6; j++) { const k = k0 + (k1 - k0) * j / 6, d = deep * S(j / 6 * Math.PI) + (j % 2 ? .7 : -.5); CUT.push([74 * k + d * .7, 398 + 72 * k - d * .7]); }
    const CHIP = [...CUT, [0, 470]], poly = list => 'polygon(' + list.map(([x, y]) => x.toFixed(1) + 'px ' + y.toFixed(1) + 'px').join(',') + ')', clip = (e, list) => { e.style.clipPath = e.style.webkitClipPath = poly(list); };

    // ---------- 纸的物理：平时是回到原位的弹簧，拔河时由两边的力决定 ----------
    const p = { x: 0, y: 0, r: 0, s: 1 }, v = { x: 0, y: 0, r: 0, s: 0 };
    let tug = null;            // 拔河时的状态 {low, hold, gripY, gripX, baseY, yank, t, jerk}
    let ten = 0, pin = MID, chip = null, dim = null;            // pin 是纸转动和缩放的支点：平时是纸的中心，被咬住时是嘴
    const step = dt => {
      if (!tug) { for (const q in p) { v[q] += (((q === 's' ? 1 : 0) - p[q]) * 210 - v[q] * 13) * dt; p[q] += v[q] * dt; } return; }
      const g = tug; g.t += dt; const held = g.hold && g.yank <= 0;
      if (g.yank > 0) { g.yank -= dt; if (g.yank <= 0 && g.hold) { g.baseY = p.y; g.gripY = g.fy; g.gripX = g.fx; } }      // 被它猛拽一下，手滑到新的位置重新抓住
      const want = held ? g.baseY + (g.fy - g.gripY) : 0, wag = S(g.t * 11);
      ten += ((held ? clamp((p.y - want) / t.fullPull, 0, 1) : g.yank > 0 ? .8 : .12) - ten) * Math.min(1, dt * 12);
      if (g.t > g.jerk) { g.jerk = g.t + rnd(.45, .85); v.y += rnd(110, 230) * (.4 + ten); v.r += rnd(-14, 14); }           // 时不时使劲一拽
      const f = (g.low + 7 * wag - p.y) * (g.yank > 0 ? t.yankForce : t.dogForce) + (held ? clamp((want - p.y) * t.handForce, -t.handMax, t.handMax) : 0);
      v.y += (f - v.y * 13) * dt; p.y += v.y * dt;
      const wx = t.pullX + (held ? clamp((g.fx - g.gripX) * .2, -26, 26) : 0), wr = t.lean - t.leanMore * ten + 1.1 * S(g.t * 11 + .6) * (.35 + ten);
      v.x += ((wx - p.x) * 240 - v.x * 15) * dt; p.x += v.x * dt; v.r += ((wr - p.r) * 200 - v.r * 13) * dt; p.r += v.r * dt; v.s += ((1 - p.s) * 260 - v.s * 14) * dt; p.s += v.s * dt;
    };
    // 合同上某一点现在在屏幕的哪里
    const at = q => { const a = p.r * Math.PI / 180, x = q.x - pin.x, y = (q.y - pin.y) * p.s; return { x: DOC.x + pin.x + p.x + x * Math.cos(a) - y * S(a), y: DOC.y + pin.y + p.y + x * S(a) + y * Math.cos(a) }; };
    const repin = o => { const c = at(o); pin = o; p.x = c.x - DOC.x - o.x; p.y = c.y - DOC.y - o.y; };      // 换支点，纸原地不动
    // 真模型能给出嘴和爪子的准确位置，替身没有，就用 tune 里的估计值
    const off = { x: t.mouthX, y: -t.mouthY }, foot = { x: 0, y: 0 }, SIZE = t.tugSize;
    const mouth = () => h.anchor ? h.anchor('bite') : at(BITE);
    let bite = null, look = '';            // bite 是这一帧嘴的准确位置：画面上纸角永远钉在这里，头怎么甩纸就怎么跟
    const paint = () => { const q = bite ? { x: bite.x - DOC.x - pin.x, y: bite.y - DOC.y - pin.y } : p; look = 'translate(' + (q.x + pin.x).toFixed(2) + 'px,' + (q.y + pin.y).toFixed(2) + 'px) rotate(' + p.r.toFixed(3) + 'deg) scaleY(' + p.s.toFixed(4) + ') translate(' + -pin.x + 'px,' + -pin.y + 'px)'; doc.style.transform = look; };
    // 叼着的小角从脸边露出一点，跟着头晃
    const carry = () => { const m = mouth(), w = S(Game.time.now / 95); chip.style.transform = 'translate(' + (m.x + 46 + w * 3).toFixed(1) + 'px,' + (m.y - 34).toFixed(1) + 'px) rotate(' + (-20 + w * 7).toFixed(1) + 'deg)'; };
    // 后脑勺压在纸上的影子：只落在纸面上，头离咬的位置越远越淡，隔开 80 像素就没有了。它出场时才建，离场就拆
    const shade = () => {
      const m = mouth(), c = at(BITE), x = bite ? BITE.x : m.x - DOC.x - p.x, y = bite ? BITE.y : m.y - DOC.y - p.y;
      dim.style.opacity = bite ? 1 : clamp(1.2 - Math.hypot(m.x - c.x, m.y - c.y) / 66, 0, 1).toFixed(3); dim.firstChild.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    };
    ctx.frame(dt => {
      if (tug) {                                                          // Happy 总是比环节早一步画，这里拿到的就是它这一帧嘴的位置
        bite = mouth(); if (foot.x) { const k = 1 - Math.exp(-dt * 3); off.x += ((bite.x - foot.x) / SIZE - off.x) * k; off.y += ((bite.y - foot.y) / SIZE - off.y) * k; }
        folds.style.opacity = ink();
      }
      if (chip) carry(); if (dim) shade();
      paint();
      for (let n = Math.min(80, Math.ceil(dt / .006)), s = dt / n; n > 0; n--) step(s);
      if (!tug) return;
      h.set({ pull: ten }); foot.x = DOC.x + BITE.x + p.x - off.x * SIZE; foot.y = DOC.y + BITE.y + p.y - off.y * SIZE; h.moveTo({ x: foot.x, y: foot.y, size: SIZE }, 1);
    });

    await ctx.opened; await ctx.wait(t.readFirst);

    // ---------- 拔河：玩家没按住合同之前一直僵持，第一次按住才开始计时 ----------
    const b0 = at(BITE), hold = { x: b0.x - t.mouthX * SIZE, y: b0.y + t.mouthY * SIZE };
    h.view('back'); h.set({ shadow: 0 }); h.place({ x: hold.x, y: Game.H + SIZE * 1.08, size: SIZE, flip: true }); h.show(); ctx.sfx('whoosh', { volume: .5 });            // 尾巴朝右，不出画面
    dim = el('i', 's2-dim', paper); el('i', '', dim); dim.style.opacity = 0;
    await h.moveTo({ x: hold.x, y: hold.y }, t.rise, { ease: 'out' });
    const lines = ctx.text('S2.you.tug'); let round = 0, said = 0, wake = null, idle = null, started = null, growl = null;
    const won = new Promise(r => { wake = r; }), touched = new Promise(r => { started = r; }), say = () => { if (said < lines.length) ctx.youSay(lines[said++], { y: 752 }); };
    const yank = () => { tug.yank = t.yankMs / 1000; tug.low = t.low + round * t.lowMore; v.y += 520; v.r -= 24; ctx.sfx('paper'); buzz(25); };
    const hum = on => { if (on && !growl) growl = ctx.bark('growl'); else if (!on && growl) { growl.stop(); growl = null; } };      // 低吼只在较劲的时候有，没人拉就安静下来
    h.act('tug'); hum(true); folds.style.visibility = 'visible'; repin(BITE);
    tug = { low: t.low, hold: false, fx: 0, fy: 0, gripX: 0, gripY: 0, baseY: 0, yank: 0, t: 0, jerk: .8 }; yank();
    const showHint = () => ctx.hint('S2.hint1', { finger: 'up', at: { x: 246, y: 470 }, y: 790 });
    const rest = () => { const my = idle = {}; ctx.wait(t.hintAgain).then(() => { if (idle === my && tug && !tug.hold) { showHint(); hum(false); } }).catch(() => { }); };
    ctx.wait(500).then(() => { if (tug && !tug.hold) showHint(); }).catch(() => { }); rest();
    ctx.pointer({
      down(q) { if (!tug) return false; Object.assign(tug, { hold: true, fx: q.x, fy: q.y, gripX: q.x, gripY: q.y, baseY: p.y }); idle = null; ctx.hint.hide(); hum(true); started(); if (!said) say(); },
      move(q) { if (tug) { tug.fx = q.x; tug.fy = q.y; } },
      up() { if (tug) { tug.hold = false; rest(); } }
    });
    ctx.frame(() => {
      if (!tug) return false;
      if (tug.hold && tug.yank <= 0 && p.y < t.winAt) { round++; if (round >= t.rounds) { wake(true); return false; } yank(); say(); }
    });
    const clean = await Promise.race([won, (auto ? ctx.wait(2600) : touched.then(() => ctx.wait(t.tugLimit))).then(() => false)]);

    // ---------- 松口：赢了纸角弹回去，留下两排浅牙印；拖太久它就咬下一个小角 ----------
    p.x = bite.x - DOC.x - BITE.x; p.y = bite.y - DOC.y - BITE.y; repin(MID); tug = bite = null; hum(false); document.querySelectorAll('.woof').forEach(e => e.remove()); ctx.hint.hide(); h.set({ pull: 0 });
    v.x = 0; v.y = clean ? -760 : -520; v.r += clean ? 90 : 50; v.s = -1.2; buzz(40); folds.classList.add('old'); folds.style.opacity = '';
    if (clean) {
      ctx.sfx('boing'); h.act('idle'); const fall = h.moveTo({ x: foot.x - 14, y: Game.H + SIZE * 1.08 }, 300, { ease: 'in' });            // 用力过猛，往后摔出画面
      // 牙印：紧贴纸角的两排浅凹痕，比纸略深一点，下沿带一丝高光。大小和间距有点不齐，两头的犬齿稍大
      const dent = (x, y, a, w, k) => '<g transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + a.toFixed(0) + ')"><ellipse cy=".7" rx="' + (w + .3).toFixed(2) + '" ry="' + (k + .3).toFixed(2) + '" fill="#fff"/><ellipse rx="' + w.toFixed(2) + '" ry="' + k.toFixed(2) + '" fill="url(#s2dent)"/></g>';
      let g = '<defs><linearGradient id="s2dent" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c2b9a8"/><stop offset="1" stop-color="#ece6d9"/></linearGradient></defs>', n0 = 0;
      for (const [R, n] of [[37, 6], [27, 5]]) for (let i = 0; i < n; i++) { const j = S(++n0 * 12.9), a = -80 + 70 * i / (n - 1) + 2.5 * j, q = a * Math.PI / 180, big = i === 0 || i === n - 1 ? 1.35 : 1; g += dent(2 + (R + j) * Math.cos(q), 78 + (R + j) * S(q), a + 90, 1.9 + .3 * j, 1.05 * big + .15 * j); }
      el('div', 's2-bite', paper).innerHTML = '<svg viewBox="0 0 80 80" width="80" height="80">' + g + '</svg>';
      await fall;
    } else {
      ctx.sfx('tear'); chip = el('div', 's2-chip', ctx.back); clip(el('i', '', chip), CHIP.map(([x, y]) => [x, y - 390])); carry(); doc.classList.add('torn'); clip(paper, [[0, 0], [DOC.w, 0], [DOC.w, DOC.h], ...CUT.slice().reverse()]);
      await ctx.wait(t.showOff); await h.moveTo({ x: foot.x, y: Game.H + SIZE * 1.08 }, 320, { ease: 'in' });            // 叼着那个小角得意地甩两下，再缩下去吃掉
    }
    dim.remove(); dim = null; if (chip) { chip.remove(); chip = null; } h.act('idle'); h.hide(); h.view('front'); h.set({ shadow: 1 }); h.place({ x: REST.x + 60, y: Game.H + REST.size * 1.1, size: REST.size }); h.show();            // 在画面外转成正面
    await ctx.wait(420); if (!clean) { ctx.bark('munch', { loop: false, ms: 800 }); await ctx.wait(500); }
    await h.moveTo({ x: REST.x + 60, y: REST.y, size: REST.size }, 420, { ease: 'back' }); h.act('tilt');
    await ctx.wait(t.afterTug);

    // ---------- 蘸印泥：它的右前爪在画面左边，所以印泥盒也放左边 ----------
    let landed = null; if (h.on) { const un = h.on('stamp', () => { if (landed) landed(); }); ctx.signal.addEventListener('abort', un, { once: true }); }
    const slam = async () => { const hit = h.on ? new Promise(r => { landed = r; }) : null; h.act('stamp'); await (hit ? Promise.race([hit, ctx.wait(t.pawCap)]) : ctx.wait(t.pawDown)); landed = null; };
    const paw = (x, y, size) => ({ x: x - t.pawX * size, y: y - t.pawY * size, size });          // 让右前爪落在 (x, y) 的站位
    const pad = el('button', 's2-pad', ctx.back); el('img', '', pad).src = ctx.img('inkpad'); ctx.sfx('pickup');
    await ctx.wait(420); pad.classList.add('call');
    ctx.hint('S2.hint2', { finger: 'tap', at: { x: 62, y: 640 }, y: 790 });
    await ctx.tap(pad);
    ctx.hint.hide(); pad.classList.remove('call'); ctx.sfx('ui_tap');
    await h.moveTo(paw(56, 640, 230), 300, { hop: true });
    await slam(); pad.classList.add('hit'); ctx.sfx('ink'); h.set({ inkPaw: true }); buzz(20);
    await ctx.wait(260);
    await h.moveTo(REST, 300, { hop: true }); h.act('pawUp'); pad.classList.add('away');

    // ---------- 签字 ----------
    sign.classList.add('call'); sign.style.pointerEvents = '';
    let signed = false;
    ctx.wait(t.hintAgain).then(() => { if (!signed) ctx.hint('S2.hint2', { finger: 'tap', at: { x: 262, y: 490 }, y: 790 }); }).catch(() => { });
    await ctx.tap(sign);
    signed = true; ctx.hint.hide(); sign.classList.remove('call'); ctx.sfx('ui_tap');
    // 在合同的 (x, y) 处按一个爪印：跳过去、拍下、留印、纸跟着一震。o 传 null 时只拍不留印
    const press = async (x, y, size, moveMs, o) => {
      const q = at({ x, y }); await h.moveTo(paw(q.x, q.y, size), moveMs, { hop: moveMs > 200 });
      await slam(); const a = h.anchor && h.anchor('pawR');
      if (a) { x = clamp(a.x - DOC.x - p.x, 26, DOC.w - 26); y = clamp(a.y - DOC.y - p.y, 120, DOC.h - 24); }
      if (o) ctx.paw(marks, Object.assign({ x, y, size: 46, rot: rnd(-28, 28) }, o)); ctx.sfx('paw_pat', { volume: o ? 1 : .45 }); v.s -= .5; v.y += 60; v.r += rnd(-16, 16);
    };
    await press(233, 398, 250, 340, { size: 60, rot: -6 }); buzz(30); await ctx.wait(t.afterSign);

    // ---------- 按上瘾了：自己接着满纸乱按，一直按到玩家按住它的爪子。印子多到 maxExtra 个就不再添新的，只在旧印子上慢慢拍 ----------
    let extra = 0, tired = 0, stop = false, btn = null, limit = null, lastX = 233, lastY = 398; const spots = [];
    new Promise(r => { limit = r; }).then(() => { stop = true; }); if (auto) ctx.wait(2400).then(() => limit(), () => { });
    while (!stop || extra < t.minExtra) {
      const full = extra >= t.maxExtra, s0 = Game.time.now; let x, y, n = 0;
      if (full) [x, y] = spots[tired++ % spots.length]; else do { x = rnd(34, 292); y = rnd(150, 440); } while (++n < 20 && (Math.hypot(x - lastX, y - lastY) < 105 || Math.hypot(x - SEAL.x, y - SEAL.y) < 74));
      lastX = x; lastY = y;
      await press(x, y, 210, full ? 320 : t.pawEvery * .42, full ? null : {}); if (!full) { extra++; spots.push([x, y]); }
      if (extra === 1 && !btn) {
        btn = el('button', 'btn s2-stop', ctx.front, ctx.text('S2.btn.stop')); ctx.on(btn, 'click', () => { ctx.sfx('ui_tap'); ctx.hint.hide(); btn.classList.add('wait'); limit(); });
        ctx.wait(t.stopAgain).then(() => { if (!stop) ctx.hint(null, { finger: 'tap', at: { x: 282, y: 788 } }); }, () => { });
      }
      await ctx.wait(Math.max(0, (full ? t.tiredEvery : t.pawEvery) - (Game.time.now - s0)));
    }
    ctx.hint.hide();
    ctx.stats.extraPaws = extra; btn.disabled = true; btn.classList.add('bye'); ctx.sfx('squeak');
    await h.moveTo({ x: REST.x + 46, y: REST.y - 50, size: REST.size }, 320, { hop: true }); h.act('pawUp'); ctx.bark('whimper');            // 坐高一点，底部的通知出来时不挡着它抬起的红爪
    await ctx.wait(t.beforeStamp);

    // ---------- 生效 ----------
    ctx.stamp(paper, 'S2.stamp', { x: SEAL.x, y: SEAL.y, size: 25, rot: -14, round: true });
    await ctx.wait(170); v.s = -1.4; v.y = 200; v.r = 45; buzz(35);
    await ctx.wait(t.afterStamp);
    ctx.sfx('beep_ok'); const note = ctx.notice(ctx.text('S2.sys', { n: extra + 1 }), { wait: true });            // 点了才往下走
    await note.tapped; await ctx.wait(200);
    h.act('idle');
    await ctx.narrate('S2.narr');
  }
});
