// 开场：点通知，登记表落到桌上，盖章，Happy 从下边蹦出来把表顶歪。
Game.registerScene('S0', {
  preload: ['bg_desk'],
  async run(ctx) {
    const t = ctx.tune, h = ctx.happy, el = ctx.el;
    const buzz = ms => { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(ms); };
    ctx.clock('9:00'); ctx.plate('bg_desk');

    // ---------- 登记表 ----------
    const L = ctx.text('S0.form.labels'), form = el('div', 'paper s0-form', ctx.back);
    el('h2', '', form, ctx.text('S0.form.title'));
    const sheet = el('div', 'sheet', form);
    const rows = [['name', 's0-top'], ['breed', 's0-top'], ['job', 's0-top'], ['exp', 's0-tall'], ['skill', 's0-tall'], ['pay', '']].map(([k, cls], i) => {
      const r = el('div', 'row ' + cls, sheet); el('b', '', r, L[i]); el('span', '', r, ctx.text('S0.form.' + k)); return r;
    });
    const photo = el('div', 's0-photo', sheet); el('b', '', photo, L[6]); el('span', '', photo, ctx.text('S0.form.photo'));

    // 纸的位置是一个带阻尼的弹簧：落下、被章砸一下、被顶歪都只是换目标或给一个速度
    const p = { x: 0, y: -780, r: 16, z: 1.18 }, v = { x: 0, y: 0, r: 0, z: 0 }, to = { x: 0, y: 0, r: -1.2, z: 1 };
    const spring = { k: 190, c: 17 };
    ctx.frame(dt => {
      for (let n = Math.min(60, Math.ceil(dt / .008)), s = dt / n; n > 0; n--) for (const q in p) { v[q] += ((to[q] - p[q]) * spring.k - v[q] * spring.c) * s; p[q] += v[q] * s; }
      form.style.transform = 'translate(' + p.x.toFixed(2) + 'px,' + p.y.toFixed(2) + 'px) rotate(' + p.r.toFixed(3) + 'deg) scale(' + p.z.toFixed(4) + ')';
    });
    to.y = p.y; to.r = p.r; to.z = p.z;                 // 先停在画面外

    // ---------- 通知 ----------
    await ctx.opened; await ctx.wait(t.beforeNotice);
    ctx.sfx('notify'); buzz(20);
    const note = ctx.notice('S0.notice.body', { from: 'S0.notice.from', center: true, wait: true, nudge: t.nudgeEvery });      // 一直等她点
    if (await note.tapped) ctx.sfx('ui_tap');

    // ---------- 表格落下，内容一栏一栏填上 ----------
    await ctx.wait(160);
    form.style.visibility = 'visible'; ctx.sfx('whoosh', { volume: .5 }); Object.assign(to, { y: 0, r: -1.2, z: 1 });
    await ctx.wait(240); ctx.sfx('paper');
    await ctx.wait(260);
    for (const r of rows) { r.classList.add('on'); await ctx.wait(t.rowEvery); }
    await ctx.wait(t.beforeButton);
    const btn = el('button', 'btn s0-btn', ctx.front, ctx.text('S0.btn'));
    await ctx.tap(btn);
    btn.disabled = true; btn.classList.add('bye'); ctx.sfx('ui_tap');

    // ---------- 盖章：章落到纸上的那一刻纸往下一沉 ----------
    await ctx.wait(120);
    ctx.stamp(form, 'S0.stamp', { x: 204, y: 464, size: 37, rot: -11 });
    await ctx.wait(170); v.z = -1.5; v.r = 40; v.y = 190; buzz(35);
    await ctx.wait(t.stampHold);

    // ---------- Happy 从下边蹦出来 ----------
    h.place({ x: 178, y: t.happyY, size: t.happySize }); h.show();
    let bump = null; if (h.on) { const un = h.on('bump', () => bump && bump()); ctx.signal.addEventListener('abort', un, { once: true }); }
    const top = h.on ? new Promise(r => { bump = r; }) : null, pop = h.act('popUp'); ctx.sfx('boing');
    await (top ? Promise.race([top, ctx.wait(t.knockCap)]) : ctx.wait(t.knockAt));                          // 头顶撞到纸的下沿
    Object.assign(to, { x: 5, y: -78, r: -8 }); v.y = -900; v.r = -190; v.x = 60; spring.k = 120; spring.c = 11;
    ctx.sfx('paper'); buzz(25);
    await Promise.race([pop, ctx.wait(1500)]);
    await ctx.bark('bark');
    await ctx.wait(t.afterBark);
    h.act('tilt');
    await ctx.narrate('S0.narr');
  }
});
