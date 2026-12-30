// 第 5 环 全员群事故。聊天窗口画在笔记本屏幕里（.back，在 Happy 后面），时长都在 content/S5.json 的 tune 里。
(function () {
  const svg = (box, body) => '<svg viewBox="0 0 ' + box + ' ' + box + '" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const PERSON = '<svg viewBox="0 0 32 32"><g fill="#fff" fill-opacity=".9"><circle cx="16" cy="12.6" r="5.2"/><path d="M6.4 26.4a9.6 7.6 0 0 1 19.2 0z"/></g>', TIE = '<path d="M14.6 19.2h2.8l-.7 1.8 1.3 4-2 1.4-2-1.4 1.3-4z" fill="#2b2723"/>';
  const ICON = {
    more: svg(20, '<g fill="currentColor" stroke="none"><circle cx="4" cy="10" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="10" r="1.7"/></g>'),
    face: svg(20, '<circle cx="10" cy="10" r="7.4"/><path d="M6.8 11.8a3.6 3.6 0 0 0 6.4 0"/><path d="M7.6 7.9v.4M12.4 7.9v.4"/>'),
    pic: svg(20, '<rect x="2.8" y="4" width="14.4" height="12" rx="2"/><path d="M3.4 14l4-4 3.2 3 2.4-2 3.8 3.4"/><circle cx="12.9" cy="7.7" r="1"/>'),
    file: svg(20, '<path d="M2.8 6.2V15a1.4 1.4 0 0 0 1.4 1.4h11.6a1.4 1.4 0 0 0 1.4-1.4V7.6a1.4 1.4 0 0 0-1.4-1.4H10L8.2 4H4.2a1.4 1.4 0 0 0-1.4 1.4z"/>'),
    send: svg(20, '<path d="M17 3L3 8.6l5.4 2.6L11 16.8z"/><path d="M17 3l-8.6 8.2"/>')
  };
  // 同事头像的底色，按出场顺序取，同一个职务始终是同一个颜色
  const COLORS = ['#dd9f52', '#74a968', '#a487cf', '#5b8ad6', '#e38a68', '#56aaa8', '#6d7d8d', '#cf86ac', '#93984f'];
  // 它在键盘上走的路线，每一站是 [x, 第几排]：0 是最靠外的空格键那排，1 是中间，2 是最靠里、紧挨着屏幕的那排
  const WALK = {
    first: [[222, .5], [240, 1.4], [206, 2], [158, 2], [130, 1.2], [166, .6]],      // 打第一条，一个字母一站
    side: [[[204, 1.9], [240, 1.2]], [[190, 1.4], [132, .7]], [[170, 1.4], [214, 2]]],      // 发后面几条之前挪过去
    mash: [[150, 0], [206, .3], [246, 1.1]],      // 踩出一串乱码的时候一路走过去
    fatal: [[176, 1.5], [150, 1], [168, .3], [206, .2], [226, .9], [204, 1.6]],
    bang: [[176, 1.6], [150, .8], [188, 0]]      // 三个感叹号，一下一站
  };

  Game.registerScene('S5', {
    preload: ['bg_laptop', 'paw_red'],
    async run(ctx) {
      const h = ctx.happy, T = ctx.tune, el = ctx.el, M = ctx.meta.bg_laptop, home = M.happy, deep = M.happyBack, auto = ctx.debug.auto;
      const extra = ctx.text('S5.msg.extra'), me = ctx.text('S5.me'), mine = [], tint = {};
      let fatal = false, locked = false, quiet = false;
            ctx.stats.recalls = 0;

      // ---------- 聊天窗口 ----------
      Game.ui.stage.classList.add('wide'); Game.ui.scenery(ctx.back, 's5-bg', ctx.img('bg_laptop'));      // 电脑比画面宽，屏幕矮一点的手机两边露得出来，要接着画过去
      const q = M.screen, w = M.window, scr = el('div', 's5-screen', ctx.back), place = (n, x, y, ww, hh) => { n.style.cssText = 'left:' + x + 'px;top:' + y + 'px;width:' + ww + 'px;height:' + hh + 'px'; return n; };
      place(scr, q.tl[0], q.tl[1] - .8, q.tr[0] - q.tl[0], q.bl[1] - q.tl[1] + 1.6);
      place(el('div', 's5-behind', scr), w.x + 210 - q.tl[0], w.y + 20 - q.tl[1], 330, w.h - 44);      // 后面还开着一个窗口，伸到画面外，看得出屏幕比画面宽
      const win = place(el('div', 's5-win', scr), w.x - q.tl[0], w.y - q.tl[1], w.w, w.h);
      const head = el('div', 's5-head', win), lights = el('div', 's5-lights', head), logo = el('div', 's5-logo', head); for (let i = 0; i < 3; i++) el('i', '', lights); for (let i = 0; i < 4; i++) el('i', '', logo).style.background = COLORS[[3, 0, 1, 4][i]];
      el('b', '', head, ctx.text('S5.group')); el('span', 's5-ic', head).innerHTML = ICON.more;
      const list = el('div', 's5-list', win), inner = el('div', 's5-inner', list);
      const box = el('div', 's5-card', el('div', 's5-box', win)), bar = el('div', 's5-bar', box); for (const k of ['face', 'pic', 'file']) el('span', 's5-ic', bar).innerHTML = ICON[k];
      const plane = el('span', 's5-ic s5-plane', bar); plane.innerHTML = ICON.send;
      const line = el('div', 's5-line', box), typed = el('span', 's5-typed', line); el('i', 's5-caret', line);
      const ime = el('div', 's5-ime', box), cands = ctx.text('S5.ime.cands').map(t => el('span', '', ime, t)); ime.hidden = true;

      let y = 0, keep = null;      // 列表自己滚到底；keep 给出某一行时，保证那一行的撤回按钮不会被滚出去
      ctx.frame(dt => { const row = keep && keep(), end = Math.max(0, inner.offsetHeight - list.clientHeight), to = row ? Math.min(end, Math.max(0, row.offsetTop - 5)) : end; y += (to - y) * (1 - Math.exp(-dt * 15)); if (Math.abs(to - y) < .2) y = to; inner.style.transform = 'translateY(' + -y + 'px)'; });

      const avatar = (row, bg, tie) => { const a = el('span', 's5-av', row); a.style.background = bg; a.innerHTML = PERSON + (tie ? TIE : '') + '</svg>'; };
      const sys = text => el('p', 's5-sys', inner, text);
      function message(who, text, o) {
        o = o || {}; const row = el('div', 's5-row' + (o.me ? ' me' : '') + (o.boss ? ' boss' : ''), inner);
        if (!o.me && !o.boss && !tint[who]) tint[who] = COLORS[Object.keys(tint).length % COLORS.length];
        avatar(row, o.me ? '#c39a6b' : o.boss ? '#2b2723' : tint[who], o.boss);
        const col = el('div', 's5-col', row); el('b', '', col, who); const b = el('div', 's5-bub' + (o.img ? ' pic' : ''), col);
        if (o.img) el('img', '', b).src = o.img;
        else if (!o.me && !o.boss && text.startsWith(me + '，')) { el('em', '', b, me); b.append(text.slice(me.length)); }      // 点名的那几个字用蓝色，像真的提到了你
        else b.textContent = text;
        return row;
      }

      for (const s of ctx.text('S5.history')) { const k = s.indexOf('：'); message(s.slice(0, k), s.slice(k + 1)); }      // 出事之前群里的正常消息

      // ---------- 自己发的消息和撤回 ----------
      function send(text, img) {
        const row = message(me, text, { me: true, img }), btn = el('button', 's5-recall', row, ctx.text('S5.recall')), m = { row, btn, gone: false };
        ctx.on(btn, 'pointerdown', () => { if (m.gone || locked) return; fatal ? lock() : recall(m); });      // 按下就算，列表滚动时也不会点空
        mine.push(m); typed.textContent = ''; line.classList.remove('raw'); plane.classList.remove('on'); ctx.sfx('msg_send'); return m;
      }
      function recall(m) {
        m.gone = true; ctx.stats.recalls++; ctx.sfx('recall'); m.btn.remove();
        const row = m.row, from = row.offsetHeight; row.style.height = from + 'px'; row.classList.add('gone'); el('p', 's5-sys', row, ctx.text('S5.recalled'));
        ctx.tween(240, k => { row.style.height = from + (30 - from) * k + 'px'; });
      }
      function lock() {
        if (locked) return; locked = true; for (const m of mine) m.btn.disabled = true;
        ctx.sfx('beep_no'); sys(ctx.text('S5.locked'));
      }

      // 等玩家点撤回，不设时限。next 给出现在该点的那条消息，都点完时给 null。隔 delay 毫秒还没动手，就把提示放到那个按钮上，点了一条再重新算
      async function waitTap(next, delay) {
        if (auto) return ctx.wait(900);
        keep = () => { const m = next(); return m && m.row; }; let idle = 0, m0 = null, shown = false;
        await new Promise(done => ctx.frame(dt => {
          const m = next(); if (m !== m0) { m0 = m; idle = 0; if (shown) { ctx.hint.hide(); shown = false; } }
          if (!m) { done(); return false; } idle += dt * 1000;
          if (!shown && idle >= delay) { const r = m.btn.getBoundingClientRect(); shown = true; ctx.hint('S5.hint', { finger: 'tap', at: ctx.toStage({ clientX: r.left + r.width / 2, clientY: r.top + r.height * .7 }), y: 762 }); }
        })); keep = null;
      }

      // ---------- Happy 踩键盘 ----------
      // 越靠里越小一点点。全程贴着键面走，不蹦，头才不会窜到聊天窗口上去
      const at = ([x, row]) => { const k = row / 2; return { x, y: home.y + (deep.y - home.y) * k, size: home.size + (deep.size - home.size) * k }; };
      const roam = async (way, ms) => { for (const s of way) await h.moveTo(at(s), ms, { ease: 'linear' }); };
      // 沾了红泥的右前爪每次踩实，就在那个键上留一个印；离已有的印太近就不重复留
      const prints = []; const print = () => {
        const a = h.anchor && h.anchor('pawR'); if (!a || !isFinite(a.x) || prints.length >= T.printMax || prints.some(p => Math.hypot(p.x - a.x, p.y - a.y) < T.printGap)) return;
        const y = Math.min(a.y - 6, M.keyboard.bl[1] - 14), n = prints.push({ x: a.x, y: a.y }); ctx.paw(ctx.back, { x: a.x, y, rot: [14, -10, 6, -18, 10, -4][n % 6], size: 30 * h.p.size / home.size });
      };
      if (h.on) for (const [type, ok] of [['step', f => f === 'R'], ['stamp', () => true]]) { const un = h.on(type, f => { if (ok(f)) print(); }); ctx.signal.addEventListener('abort', un, { once: true }); }
      const tapKeys = ms => { const s = ctx.sfx('keys', { volume: T.keyVolume }); ctx.wait(ms).then(() => s.stop(.1), () => { }); };      // 键盘声是一整串，按一下只取开头
      const put = t => { el('span', '', typed, t); plane.classList.add('on'); };
      async function letters(ms) {
        line.classList.add('raw'); for (const c of ctx.text('S5.ime.letters')) { put(c); tapKeys(T.keyTapMs); await ctx.wait(ms); }
        cands.forEach((c, i) => c.classList.toggle('on', !i)); ime.hidden = false;
      }
      const slam = async () => { h.act('stamp'); await ctx.wait(T.stampHitMs); };      // 抬爪拍下去，等到拍实的那一刻
      async function pick() {      // 又踩了一下，第一条候选上屏
        await slam(); tapKeys(T.keyTapMs); cands[0].classList.add('hit'); await ctx.wait(170);
        cands[0].classList.remove('hit'); ime.hidden = true; typed.textContent = ''; line.classList.remove('raw'); put(cands[0].textContent);
      }

      let lastPet = -1e4, now = 0; ctx.frame(dt => { now += dt * 1000; });
      ctx.pointer({ down: p => { if (quiet || now - lastPet < 1100 || !h.hit(p.x, p.y)) return false; lastPet = now; h.act('tilt'); } });      // 点它，它只是歪头看你一眼

      // ---------- 开场：它从右边跳上键盘 ----------
      ctx.clock('17:40'); ctx.plate('bg_laptop');
      h.place({ x: 490, y: home.y + 34, size: home.size }); h.show();
      await ctx.opened;
      const jump = (async () => { await ctx.wait(T.jumpDelayMs); ctx.sfx('boing', { volume: .6 }); await h.moveTo({ x: home.x, y: home.y }, T.jumpMs, { hop: true, ease: 'out' }); ctx.sfx('paw_pat'); tapKeys(420); print(); })();
      await Promise.all([ctx.narrate('S5.narr'), jump]);

      // ---------- 第一条 ----------
      h.set({ speed: 286 / T.letterMs }); h.act('step'); await ctx.wait(T.letterMs);      // 踩键盘的步子放慢到和字母同一个拍子（常速是 286 毫秒一步）
      await Promise.all([letters(T.letterMs), roam(WALK.first, T.letterMs)]); h.act('idle'); h.set({ speed: 1 }); await ctx.wait(T.candReadMs);
      await pick(); await ctx.wait(T.beforeSendMs);
      const first = send(ctx.text('S5.msg.main')); await ctx.wait(T.afterFirstMs);
      await waitTap(() => first.gone ? null : first, 0); await ctx.wait(T.afterRecallMs);

      // ---------- 后面三条：汪、乱码、工牌照 ----------
      for (let i = 0; i < 3; i++) {
        h.act('step'); await roam(WALK.side[i], T.sideMs);
        if (i === 0) { ctx.bark('bark'); put(extra[0]); }
        else if (i === 1) { tapKeys(1000); const go = roam(WALK.mash, T.sideMs); for (const c of extra[1]) { put(c); await ctx.wait(T.mashMs); } await go; }
        else { tapKeys(300); el('img', '', typed).src = ctx.badge.photo; plane.classList.add('on'); }
        await ctx.wait(T.beforeSendMs); send(extra[i], i === 2 ? ctx.badge.photo : null);
        h.act('idle'); await ctx.wait(T.extraGapMs[i]);
      }
      // 都撤完了，它也停下来看着你，像是要消停了
      await waitTap(() => mine.find(m => !m.gone) || null, T.hintAgainMs); h.act('tilt'); await ctx.wait(T.calmMs);

      // ---------- 第四条，撤不回来 ----------
      h.act('step'); await roam([[196, 1.8]], T.sideMs);
      await Promise.all([letters(T.fatalLetterMs), roam(WALK.fatal, T.fatalLetterMs)]); await ctx.wait(T.fatalCandMs); await pick(); await ctx.wait(220);
      const base = ctx.text('S5.msg.main'), bangs = extra[3].slice(base.length);
      for (let i = 0; i < bangs.length; i++) { h.moveTo(at(WALK.bang[i % 3]), T.stampHitMs, { ease: 'out' }); await slam(); put(bangs[i]); tapKeys(T.keyTapMs); await ctx.wait(T.bangMs); }
      await ctx.wait(T.beforeSendMs); fatal = true; const last = send(extra[3]); h.act('joy');

      // ---------- 同事刷屏 ----------
      const replies = ctx.text('S5.replies');
      for (let i = 0; i < replies.length; i++) {
        if (i === T.lockAfter && !locked) { await waitTap(() => locked ? null : last, T.lockHintMs); lock(); }      // 这一下也要你自己点，点了才知道撤不回来
        await ctx.wait(T.replyGapMs[i]); const k = replies[i].indexOf('：');
        message(replies[i].slice(0, k), replies[i].slice(k + 1)); ctx.sfx('msg_in', { rate: 1 + (i % 3 - 1) * .04 });
        if (i === T.stopAfter) { h.act('idle'); h.look(195, 250); }      // 它也抬头看热闹
      }
      await ctx.wait(T.afterFloodMs);

      // ---------- 老板 ----------
      quiet = true; if (T.bossSilence) ctx.music(null);
      const boss = async text => { message(ctx.text('S5.boss.name'), text, { boss: true }); ctx.sfx('notify'); await ctx.tween(380, (e, k) => { win.style.transform = k < 1 ? 'translateX(' + (5 * (1 - k) * Math.sin(k * 30)).toFixed(2) + 'px)' : ''; }, 'linear'); };
      h.act('idle'); h.look(195, 250); h.act('tilt'); await boss(ctx.text('S5.boss.q')); await ctx.wait(T.bossGapMs);
      await boss(ctx.text('S5.boss.msg')); await ctx.wait(T.guiltMs);
      h.look(null); h.set({ sad: .7 }); await ctx.bark('whimper'); await ctx.wait(T.endMs);
    }
  });
})();
