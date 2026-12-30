// 第 4 环 考试打分。滑块从 0 分起步，Happy 的委屈程度跟着分数走；60 分以下松手或提交，滑块自己弹到及格线以上，一次比一次高。
// 时长和分数都在 content/S4.json 的 tune 里，每一项的意思写在那里的「_说明」。
(function () {
  'use strict';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  Game.registerScene('S4', {
    preload: ['bg_train', 'paw_red'],
    async run(ctx) {
      const h = ctx.happy, t = ctx.tune, st = ctx.stats, el = ctx.el, auto = ctx.debug.auto, PASS = t.pass;
      ctx.clock('16:50'); ctx.plate('bg_train');
      el('div', 's4-bg', ctx.back).style.backgroundImage = 'url(' + ctx.img('bg_train') + ')';

      // ---------- 考卷 ----------
      const paper = el('div', 's4-paper'); el('h2', '', paper, ctx.text('S4.paper.title'));
      for (const k of ['S4.q1', 'S4.q2', 'S4.q3']) {
        const [q, a, b, c] = ctx.text(k), box = el('div', 's4-q', paper); el('p', 's4-ask', box, q);
        const row = el('div', 's4-ab', box); el('span', '', row, a); el('span', '', row, b);
        const mine = el('p', 's4-c', box); el('span', '', mine, c); ctx.paw(mine, { x: 11, y: 11, size: 21, rot: -16 + Math.random() * 30 });
      }
      // 题目按实际行数撑开，评分区跟在最后一道题后面。拖拽也按实际轨道换算。
      const controls = el('div', 's4-controls', paper), bar = el('div', 's4-bar touch', controls);
      const track = el('div', 's4-track', bar), fill = el('i', '', track), line = el('div', 's4-line', track);
      el('span', '', line, ctx.text('S4.slider')); line.style.left = PASS + '%';
      const thumb = el('div', 's4-thumb', track), num = el('div', 's4-num', controls), btn = el('button', 'btn s4-btn', paper, ctx.text('S4.btn'));
      function rail() {
        const r = track.getBoundingClientRect(), pt = ctx.toStage({ clientX: r.left, clientY: r.top + r.height / 2 });
        return { ...pt, w: r.width / Game.ui.scale };
      }
      // 微信字体放大时优先换行，只在试卷将要挡住 Happy 的脸时收紧间距和字号。
      const fit = () => {
        paper.style.removeProperty('--type');
        paper.classList.remove('compact');
        if (paper.offsetHeight > 528) paper.classList.add('compact');
        for (let i = 97; paper.offsetHeight > 552 && i >= 60; i -= 3) paper.style.setProperty('--type', i / 100);
      };
      fit(); ctx.on(window, 'resize', fit);
      if (window.visualViewport) ctx.on(window.visualViewport, 'resize', fit);
      if (document.fonts) ctx.on(document.fonts, 'loadingdone', fit);

      // ---------- 分数和表情 ----------
      let score = 0, vel = 0, goal = null, held = false, grab = 0, happy = false, sad = 1, tries = 0, sent = false, quiet = 0, ready = false, cries = 0, shown = -1, near = null, onSettle = null;
      const pose = k => ({ x: t.happy[0], y: t.happy[1] + (t.lean[1] - t.happy[1]) * k, size: t.happy[2] + (t.lean[2] - t.happy[2]) * k });       // k 越大凑得越近
      function mood() {
        const up = score >= PASS - .01 || goal != null && happy;             // 弹簧回晃到线下不算掉下来
        if (up !== happy) {
          happy = up; thumb.classList.toggle('ok', up); num.classList.toggle('ok', up); fill.classList.toggle('ok', up);
          h.act(up ? 'joy' : 'idle'); if (up) { num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); }
        }
        sad = up ? 0 : clamp(1 - score / PASS, 0, 1) * .75 + .25; h.set({ sad });
        const k = up ? 0 : 1; if (near !== k) { near = k; h.moveTo(pose(k), k ? 900 : 260, { ease: k ? 'inOut' : 'out' }); }
      }
      function paint() {
        thumb.style.left = clamp(score, 0, 100) + '%'; fill.style.width = clamp(score, 0, 100) + '%';
        const n = Math.round(clamp(score, 0, 100)); if (n !== shown) { if (shown >= 0 && held && n % 4 === 0) ctx.sfx('tick', { volume: .22, rate: .8 + n / 100 }); shown = n; num.textContent = n; }
      }
      ctx.frame(dt => {
        quiet = held || goal != null ? 0 : quiet + dt * 1000;
        if (ready && !sent && quiet > t.hintAgain) { ready = false; hint(); }                  // 一直等玩家，隔一阵重新出提示
        if (goal != null && !held) {                                       // 弹簧：会冲过头再晃回来
          for (let i = 0; i < 4; i++) { const d = Math.min(.05, dt) / 4; vel += ((goal - score) * t.spring[0] - vel * t.spring[1]) * d; score += vel * d; }
          if (score > 104) { score = 104; vel *= -.45; }
          if (Math.abs(goal - score) < .25 && Math.abs(vel) < 4) { score = goal; goal = null; vel = 0; if (onSettle) onSettle(); }
          paint(); mood();
        }
      });
      const hint = () => { const a = rail(); ctx.hint('S4.hint', { y: t.hintY, finger: 'side', at: { x: a.x + a.w * .2, y: a.y } }); }, stir = () => { quiet = 0; ready = true; ctx.hint.hide(); };
      // 打低分不算数：它求情，分数自己弹上去。出声最多 cries 次，之后只是凑近了可怜巴巴地看着
      function refuse() {
        const to = t.bounce[Math.min(tries, t.bounce.length - 1)]; tries++; st.failTries = tries; stir();
        if (cries++ < t.cries) ctx.bark(tries % 2 ? 'awoo' : 'whimper'); btn.disabled = true;
        ctx.wait(t.beg).then(() => { if (held) return; goal = to; vel = 0; ctx.sfx('boing'); bar.classList.remove('boing'); void bar.offsetWidth; bar.classList.add('boing'); }, () => { });
      }
      const settle = () => { btn.disabled = false; st.examScore = Math.round(score); }; onSettle = settle;

      ctx.pointer({
        down(p) { if (sent) return false; const a = rail(), dx = p.x - a.x - score * a.w / 100; held = true; goal = null; vel = 0; stir(); grab = Math.abs(dx) < 34 ? dx : 0; thumb.classList.add('down'); this.move(p); },
        move(p) { if (sent) return; const a = rail(); score = clamp((p.x - a.x - grab) / a.w * 100, 0, 100); h.look(a.x + a.w * score / 100, a.y); paint(); mood(); },
        up() { held = false; thumb.classList.remove('down'); h.look(null); if (sent) return; if (Math.round(score) < PASS) refuse(); else onSettle(); }
      }, bar);

      // ---------- 开场和提交 ----------
      let submit = null, early = false; const clicked = () => new Promise(r => { if (early) { early = false; r(true); } else submit = r; });      // 还没轮到等她时就点了，先记着
      ctx.on(btn, 'click', () => { stir(); ctx.sfx('ui_tap'); if (submit) { submit(true); submit = null; } else early = true; });
      h.set({ sad: 1, crumbs: t.crumbs && st.steals > 0 }); near = 1; h.place(pose(1)); h.show(); paint();
      await ctx.opened; ctx.sfx('paper'); await ctx.wait(350 + t.intro);
      if (!held && !tries && !early) hint();
      for (; ;) {                                                          // 及格以上点了提交才放行，不点就一直等
        await (auto ? ctx.wait(700) : clicked()); if (held || goal != null) continue;
        if (Math.round(score) >= PASS) break;
        const back = new Promise(r => { onSettle = () => { settle(); r(); }; }); refuse(); await Promise.race([back, ctx.wait(6000)]); onSettle = settle;
      }
      sent = true; ctx.hint.hide(); st.examScore = Math.round(score); st.failTries = tries; btn.disabled = true; btn.classList.add('s4-sent'); h.look(null);
      await ctx.wait(220); ctx.stamp(paper, 'S4.stamp', { x: paper.offsetWidth / 2, y: btn.offsetTop + btn.offsetHeight / 2, size: 30, rot: -5 }); paper.classList.add('hit');
      await ctx.wait(260); ctx.bark('double'); await ctx.wait(t.after);
      await ctx.narrate('S4.narr');
    }
  });
})();
