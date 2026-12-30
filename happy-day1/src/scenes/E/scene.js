// 结尾：入职首日报告。数据来自 ctx.stats，评语按 pickComment 的规则五选一，阈值在 content/E.json 的 tune 里。
(function () {
  // 四项各有一个门槛，达标的里面取「超出门槛的比例」最大的那条评语，一样大时按下面的先后；都没达标用治愈型。
  function pickComment(s, tune) {
    const t = tune.comment;
    const v = { eat: s.steals, strict: s.stops, soft: s.examScore, lucky: s.leftover };
    let best = 'warm', top = -1;
    for (const k of ['soft', 'lucky', 'eat', 'strict']) if (v[k] >= t[k] && v[k] / t[k] - 1 > top) { best = k; top = v[k] / t[k] - 1; }
    return best;
  }

  Game.registerScene('E', {
    pickComment,
    async run(ctx) {
      ctx.surround('#eee5d2');
      const s = ctx.stats, L = ctx.text('E.labels'), U = ctx.text('E.units'), el = ctx.el;
      const page = el('div', 'e-page'), card = el('div', 'paper e-card', page);
      el('h2', '', card, ctx.text('E.title'));

      const top = el('div', 'e-top', card), photo = el('div', 'e-photo', top), who = el('div', 'e-who', top);
      el('img', '', photo).src = ctx.badge.photo;
      [[L[0], ctx.text('S1.badge.name')], [L[1], ctx.text('S1.badge.job')]].forEach(([k, v]) => { const r = el('div', '', who); el('b', '', r, k); el('span', '', r, v); });

      const grid = el('div', 'e-grid', card);
      [s.steals, s.stops, s.extraPaws + 1, s.examScore, s.recalls, s.leftover].forEach((n, i) => {
        const c = el('div', 'e-cell', grid); el('b', '', c, L[2 + i]);
        const v = el('span', '', c); el('strong', '', v, String(n || 0)); el('small', '', v, U[i]);
        if (i === 3) c.dataset.exam = 1;
      });

      const row = (k, v, cls) => { const r = el('div', 'e-row ' + cls, card); el('b', '', r, k); el('p', '', r, v); };
      row(L[8], ctx.text('E.comment.' + pickComment(s, ctx.tune)), 'e-say');
      row(L[9], ctx.text('E.result'), ''); row(L[10], ctx.text('E.tomorrow'), '');
      const sign = el('div', 'e-sign', card); el('span', '', sign, ctx.text('E.sign'));

      el('p', 'e-share', page, ctx.text('E.share'));
      const again = el('button', 'e-again', page); again.innerHTML = '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4L19.5 9M19.5 4.2V9h-4.8"/></svg>'; el('span', '', again, ctx.text('E.again'));

      ctx.sfx('paper');
      await ctx.wait(950); ctx.stamp(card.querySelector('[data-exam]'), 'E.exam.note', { x: 122, y: 34, size: 14, rot: -11 });
      await ctx.wait(550); ctx.sfx('paw_pat'); ctx.paw(sign, { x: 288, y: 22, size: 50, rot: 12 });
      await new Promise(r => ctx.on(again, 'click', r));          // 自动模式也停在这里，不会重新开始
      ctx.sfx('ui_tap');
    }
  });
})();
