// 标题页。点「开始」的那一下同时解锁声音（外壳在全局监听里做，这里不用管）。
Game.registerScene('T', {
  async run(ctx) {
    ctx.surround('linear-gradient(#f6f1e6,#efe5d1 58%,#f4eddf)');
    const h = ctx.happy, title = ctx.el('h1', 't-title');
    for (const part of ctx.text('T.title').split(' ')) ctx.el('span', '', title, part);
    ctx.el('div', 't-floor', ctx.back);
    const btn = ctx.el('button', 'btn t-start', ctx.front, ctx.text('T.start'));
    ctx.el('p', 't-sound', ctx.front, ctx.text('T.sound'));
    h.place({ x: 184, y: 654, size: 348 }); h.show();

    (async () => { await ctx.wait(1600); for (; ;) { await h.act('tilt'); await ctx.wait(3200); } })();   // 偶尔歪头，环节结束时自动中止
    await ctx.tap(btn);
    btn.disabled = true; ctx.sfx('ui_tap');
    h.act('tilt', { side: 1 }); await ctx.wait(420);
  }
});
