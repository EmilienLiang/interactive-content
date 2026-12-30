// S7 打卡下班：把 Happy 举进识别框打卡，然后它一路小跑出大门。
Game.registerScene('S7', {
  preload: ['bg_door'],
  async run(ctx) {
    const { el, tune: t } = ctx, h = ctx.happy, S = Math.sin, PI = Math.PI, size = t.size, F = t.face, SVG = 'http://www.w3.org/2000/svg';
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k;
    ctx.surround('radial-gradient(120% 60% at 50% 37%,#1b2627,#10181a 60%,#0b1011)'); ctx.clock(null);                                                      // 打卡机自己有大时钟，左上角的先收起来

    // ---------- 打卡机的屏幕 ----------
    const machine = el('div', 's7-machine', ctx.back), svg = document.createElementNS(SVG, 'svg'), line = document.createElementNS(SVG, 'path');
    svg.setAttribute('viewBox', '0 0 200 220'); line.setAttribute('d', 'M100 34c-32 0-47 23-47 54 0 36 20 66 47 66s47-30 47-66c0-31-15-54-47-54zM22 212c5-32 32-46 60-50M178 212c-5-32-32-46-60-50');      // 一个成年人该站的位置
    for (const [k, v] of [['fill', 'none'], ['stroke', '#a9c8bf'], ['stroke-width', 2.4], ['stroke-dasharray', '6 7'], ['stroke-linecap', 'round']]) line.setAttribute(k, v); svg.appendChild(line); machine.appendChild(svg);
    const ui = el('div', 's7-ui'), clock = (el('div', 's7-title', ui, ctx.text('S7.machine.title')), el('div', 's7-clock', ui)), frame = el('div', 's7-frame', ui);
    for (let i = 0; i < 4; i++) el('i', '', frame); const scan = el('div', 's7-scan', frame), bar = el('div', 's7-bar', ui), fillBar = el('b', '', bar), status = el('div', 's7-status', ui), word = el('span', '', status), flash = el('div', 's7-flash', ui);
    const say = (slot, cls) => { word.textContent = ctx.text(slot); status.className = 's7-status'; void status.offsetWidth; if (cls) status.classList.add(cls); };
    say('S7.machine.prompt');
    // 时钟走到 17:59:59 停住，打上卡的那一下正好跳到六点整
    const two = n => String(n).padStart(2, '0'); let sec = 0, done = false;
    const showClock = () => { const s = 18 * 3600 - (done ? 0 : Math.max(1, Math.ceil(t.clockLead - sec))); const v = t.clockLead ? s : 18 * 3600, str = Math.floor(v / 3600) + ':' + two(Math.floor(v / 60) % 60) + ':' + two(v % 60); if (clock.textContent !== str) clock.textContent = str; }; showClock();

    // ---------- Happy 在屏幕底下蹦 ----------
    const face = () => { const a = h.anchor && h.anchor('nose'); return a && isFinite(a.x) ? { x: a.x, y: a.y - size * .06 } : (r => ({ x: r.x + r.w / 2, y: r.y + r.h - size * t.faceK }))(h.rect()); };
    const headTop = () => { const a = h.anchor && h.anchor('top'); return a && isFinite(a.y) ? a.y : h.rect().y; };
    let base = { x: 195, y: 844 - t.hopPeek + size * (1 + t.hopRise) }, state = 'hop', target = null, hold = 0, auto = false, idle = 0;
    h.place({ x: base.x, y: base.y, size }); h.show(); h.act('hopLoop');
    const hop = async () => {                                             // 松手：掉回屏幕底下接着蹦
      state = 'fall'; ctx.sfx('whoosh', { volume: .5 }); await h.moveTo({ x: base.x, y: base.y, size }, t.fallMs, { ease: 'in' }); if (state !== 'fall') return;
      state = 'hop'; h.act('hopLoop'); ctx.sfx('boing', { volume: .5 }); say('S7.machine.prompt');
    };
    const lift = () => { state = 'held'; h.act('held'); ctx.hint.hide(); say('S7.machine.prompt'); ctx.sfx('pickup'); };
    let started = false; const tip = () => ctx.hint('S7.hint', { y: 604, finger: 'up', at: { x: 214, y: 752 } });
    ctx.pointer({
      down(p) {
        if (!started || done || auto || (state !== 'hop' && state !== 'fall') || (p.y < 560 && !h.hit(p.x, p.y))) return false;
        target = { x: p.x, y: p.y }; lift();
      },
      move(p) { if (state === 'held' && !auto && !done) target = { x: p.x, y: p.y }; },
      up() { if (state === 'held' && !auto && !done) { target = null; hop(); } }
    });

    // 每次蹦到最高点，识别框找不到脸，闪一下。最高点露出多少由 hopPeek 定，按实际高度自动对准
    let top0 = 0, dir = 0, peak = 1e4, since = 0, finish; const passed = new Promise(r => finish = r), miss = () => { if (!started) return; say('S7.machine.none', 'none'); frame.classList.remove('miss'); void frame.offsetWidth; frame.classList.add('miss'); ctx.sfx('beep_no', { volume: .55 }); };
    ctx.frame(dt => {
      if (done) return false; const now = Game.time.now; if (started) { sec += dt; showClock(); if (state !== 'hop') idle = 0; else if (!auto && (idle += dt * 1000) > t.hintAgainMs) { idle = 0; tip(); } }      // 掉下来以后隔一阵没动，再提示一次
      const sweep = (now / 1500) % 2, k = sweep < 1 ? sweep : 2 - sweep; scan.style.transform = 'translateY(' + (k * 172).toFixed(1) + 'px) scaleY(' + (sweep < 1 ? 1 : -1) + ')';
      if (state === 'hop') {
        const y = headTop(); since += dt * 1000; peak = Math.min(peak, y);
        const d = Math.sign(y - top0); if (d > 0 && dir < 0 && since > 420) {
          const off = 844 - t.hopPeek - peak; if (Math.abs(off) > 5 && Math.abs(off) < 400) { base.y += off; h.place({ x: base.x, y: base.y, size }); } since = 0; peak = 1e4; miss();
        }
        if (d) dir = d; top0 = y; if (since > 1600) { since = 0; peak = 1e4; miss(); }
      }
      if (state === 'held' && target) h.moveTo({ x: clamp(target.x, 60, 330) + S(now / 260) * t.wobblePx, y: Math.max(330, target.y + size * t.grabK) + S(now / 340) * t.wobblePx * .6, size }, t.followMs, { ease: 'linear' });      // 有一点重量，举着会晃
      const f = face(), inside = state === 'held' && Math.abs(f.x - F.x) < t.faceReach[0] && Math.abs(f.y - F.y) < t.faceReach[1];
      status.style.opacity = state === 'held' && !inside && Math.abs(f.y - 470) < 90 ? 0 : 1;      // 半路上别让状态文字盖住它的脸
      if (inside && !hold) { ctx.sfx('tick', { volume: .8 }); machine.classList.add('seen'); }
      if (!inside && hold) { machine.classList.remove('seen'); ctx.sfx('beep_no', { volume: .4 }); }
      hold = inside ? hold + dt * 1000 : 0; frame.classList.toggle('hold', inside); bar.classList.toggle('on', inside); fillBar.style.transform = 'scaleX(' + Math.min(1, hold / t.holdMs).toFixed(3) + ')';
      if (hold >= t.holdMs) { done = true; finish(); }
    });

    await ctx.opened; await ctx.wait(1300); started = true; since = 0;
    tip();
    // 只在自动模式下：没人操作，自己把它托进框里。正常玩的时候一直等
    if (ctx.debug.auto) (async () => {
      await ctx.wait(1800); if (done) return;
      auto = true; const p0 = target || { x: 195, y: 800 }, to = { x: F.x, y: F.y + size * (t.faceK - t.grabK) }; if (state !== 'held') lift(); target = p0;
      await ctx.tween(t.autoLiftMs, k => { target = { x: mix(p0.x, to.x, k), y: mix(p0.y, to.y, k) }; }, 'inOut');
      for (let i = 0; i < 40 && !done; i++) { await ctx.wait(100); const f = face(); target = { x: target.x + clamp(F.x - f.x, -12, 12), y: target.y + clamp(F.y - f.y, -12, 12) }; }     // 换了模型脸的高度会变，慢慢凑进框
      if (!done) { done = true; finish(); }
    })();
    await passed;

    // ---------- 打卡成功 ----------
    ctx.hint.hide(); auto = true; showClock(); clock.classList.add('sharp'); frame.className = 's7-frame ok'; bar.className = 's7-bar on full'; fillBar.style.transform = 'none'; ctx.sfx('beep_ok'); status.style.opacity = 1; say('S7.machine.ok', 'ok');
    ctx.tween(320, k => { flash.style.opacity = .7 * (1 - k); });
    const f = face(), cur = { x: clamp(target ? target.x : F.x, 60, 330), y: Math.max(330, (target ? target.y : 420) + size * t.grabK) };
    h.moveTo({ x: cur.x + (F.x - f.x), y: cur.y + (F.y - f.y), size }, 260, { ease: 'out' });
    await ctx.wait(840);

    // 右上角的工牌飞下来做比对，照片越离谱数字越低，但都判定是它
    const panel = el('div', 's7-panel', ui), text = el('p', '', panel), card = el('div', 's7-card', ui), n = t.match[ctx.stats.photoType] == null ? t.match.front : t.match[ctx.stats.photoType];
    el('img', '', card).src = ctx.badge.photo; const [pre, post] = ctx.text('S7.machine.match', { n: '|' }).split('|'); el('span', '', text, pre); const row = el('span', '', text), num = el('b', '', row, n); el('span', '', row, post);
    const R = ctx.badge.rect, from = { x: R.x + R.w / 2 - 83, y: R.y + R.h / 2 - 707, s: R.w / 106 };
    ctx.badge.hide(); card.style.visibility = 'visible'; ctx.sfx('card'); ctx.tween(420, k => { panel.style.transform = 'translateY(' + 250 * (1 - k) + 'px)'; });
    await ctx.tween(560, (e, k) => { card.style.transform = 'translate(' + from.x * (1 - e) + 'px,' + (from.y * (1 - e) - S(PI * k) * 26) + 'px) scale(' + mix(from.s, 1, e) + ') rotate(' + (-4 + 10 * (1 - e)) + 'deg)'; }, 'inOut');
    text.classList.add('on'); let lastN = -1; await ctx.tween(780, (e, k) => { const v = k < 1 ? Math.round(mix(n, (Math.floor(k * 14) * 37 + 61) % 100, 1 - k * k)) : n; if (v !== lastN) { lastN = v; num.textContent = v; } if (Math.floor(k * 9) !== Math.floor((k - .02) * 9)) ctx.sfx('tick', { volume: .25 }); }, 'linear');
    num.classList.add('s7-num'); ctx.sfx('ui_tap'); await ctx.wait(450); el('i', 's7-next', panel); await ctx.tap(el('div', 'touch s7-tap', ctx.front));      // 比对结果等你看完，点一下才出门

    // ---------- 公司门口，傍晚 ----------
    ctx.sfx('whoosh', { volume: .5 }); await h.moveTo({ x: F.x, y: 844 + size * 1.3, size }, 380, { ease: 'in' }); h.hide(); h.act('idle');
    ctx.music('m_end'); await ctx.plate('bg_door'); ctx.surround(null, 620); const sun = el('div', 's7-sun');
    await ctx.tween(620, k => { machine.style.opacity = ui.style.opacity = 1 - k; }, 'linear'); machine.remove(); ui.remove(); ctx.clock('18:00'); ctx.badge.show();
    // 沿着地面的透视往门口跑：离得越远，屏幕上移动得越慢、越小
    const D = ctx.meta.bg_door, H = D.horizon, K = D.happy.size / (D.happy.y - H), y0 = 930, y1 = D.happyEnd.y, N = 14, at = k => { const y = H + 1 / mix(1 / (y0 - H), 1 / (y1 - H), Math.pow(k, t.runCurve)); return { x: mix(D.happy.x, D.happyEnd.x, k) + S(k * PI * 3) * 13 * (1 - k), y, size: K * (y - H) }; };
    h.view('trot'); h.place(at(0)); h.show();
    ctx.wait(t.runMs - t.glowMs * .8).then(() => ctx.tween(t.glowMs, k => { sun.style.opacity = k; sun.style.transform = 'scale(' + (.5 + .5 * k) + ')'; }, 'inOut'));
    for (let i = 1; i <= N; i++) await h.moveTo(at(i / N), t.runMs / N, { ease: 'linear' });
    await ctx.wait(t.glowMs * .2); h.hide(); ctx.tween(1600, k => { sun.style.opacity = 1 - .72 * k; }, 'inOut'); await ctx.wait(t.afterRunMs);
    await ctx.narrate('S7.narr');
  }
});
