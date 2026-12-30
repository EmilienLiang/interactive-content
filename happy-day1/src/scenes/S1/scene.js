// 拍工牌照：Happy 坐不住，玩家抓时机按快门，只能拍一张。拍到什么样由 h.state 判断。
(function () {
  // 拍到的是哪一种，前面的优先
  function judge(s) {
    return s.facing === 'back' ? 'back' : s.nose ? 'nose' : s.blur ? 'blur' : s.eyesClosed ? 'eyes' : s.tongue ? 'tongue' : s.facing === 'left' || s.facing === 'right' ? 'side' : 'front';
  }
  const rnd = (a, b) => a + Math.random() * (b - a), mix = (a, b, k) => a + (b - a) * k;

  Game.registerScene('S1', {
    judge,
    preload: ['bg_photo', 'jerky'],
    async run(ctx) {
      const t = ctx.tune, h = ctx.happy, el = ctx.el, auto = ctx.debug.auto, seat = (ctx.meta.bg_photo || {}).happy || { x: 190, y: 573, size: 300 };
      const buzz = ms => { if (navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(ms); };
      ctx.clock('9:30'); ctx.plate('bg_photo');

      // ---------- 画面 ----------
      const bait = el('div', 's1-bait'); el('img', '', bait).src = ctx.img('jerky'); bait.hidden = true;
      const cam = el('div', 's1-cam'); for (let i = 0; i < 4; i++) el('i', 's1-corner', cam);
      // 证件照参考框，范围和 h.snapshot 截到的一致；里面是给成年人用的头肩轮廓
      h.place(seat); const F = h.photoFrame ? h.photoFrame(3, 4) : { x: seat.x - seat.size * .3225, y: seat.y - seat.size * 1.07, w: seat.size * .645, h: seat.size * .86 };
      const guide = el('div', '', cam); guide.innerHTML = '<svg class="s1-guide" viewBox="0 0 150 200"><rect width="150" height="200" rx="6"/><path d="M75 22c-25 0-39 19-39 45s16 49 39 49 39-23 39-49-14-45-39-45zM8 200c2-37 20-53 47-59 7 7 33 7 40 0 27 6 45 22 47 59"/></svg>';
      Object.assign(guide.firstChild.style, { left: F.x + 'px', top: F.y + 'px', width: F.w + 'px', height: F.h + 'px' });
      const focus = el('div', 's1-focus', cam);
      el('div', 's1-bar', cam);
      const shot = el('button', 's1-shot', cam), tease = el('button', 's1-tease call', cam); el('img', '', tease).src = ctx.img('jerky');
      const dim = el('div', 's1-dim'), stageTop = el('div', 's1-stage'), flash = el('div', 's1-flash');

      h.show();

      // ---------- Happy 自己换动作：一个动作接一小段正对镜头，再接下一个 ----------
      const ACTS = {
        lookL: { ms: t.look }, lookR: { ms: t.look }, tongue: { ms: t.tongue, on: () => ctx.bark('pant') },
        back: { ms: t.back },
        tilt: { once: 1 }, yawn: { once: 1, on: () => ctx.bark('yawn') }, shakeOff: { once: 1, on: () => ctx.sfx('whoosh', { volume: .7 }) }
      };
      let bag = ['lookR', 'shakeOff', 'back', 'tongue'], last = '', mode = 'front', until = 0, now = Game.time.now, turn = 0, running = true, voice = null;
      const next = () => {
        if (!bag.length) { bag = Object.keys(ACTS).sort(() => Math.random() - .5); if (bag[0] === last) bag.push(bag.shift()); }
        return last = bag.shift();
      };
      const hush = () => { if (voice && voice.stop) voice.stop(); voice = null; }, quiet = () => { turn++; hush(); };
      const after = (ms, fn) => { const my = turn; ctx.wait(ms).then(() => { if (my === turn && running) fn(); }, () => { }); };      // 过一会儿再做，中途换了别的动作就不做了
      // 转过身去：先扭头，再整个转过去，尾巴对着镜头摇。转回来时从另一侧露脸，再正对镜头
      const turnAway = () => { h.act('lookR'); after(t.turnMs, () => { h.view('back'); ctx.sfx('paw_pat', { volume: .45 }); after(240, () => h.act('lookL')); }); };
      const front = ms => {
        quiet(); mode = 'front'; h.look(null); const facing = () => { h.act('idle'); h.look(195, 420); };
        if (h.state.view !== 'back') { until = now + ms; facing(); return; }
        until = now + t.turnMs + ms; h.act('lookL'); h.view('front'); ctx.sfx('paw_pat', { volume: .45 }); after(t.turnMs, facing);
      };
      const busy = () => {
        const name = next(), a = ACTS[name], my = ++turn; mode = 'busy'; h.look(null); voice = a.on ? a.on() : null;
        if (!a.once) { until = now + rnd(a.ms[0], a.ms[1]); if (name === 'back') turnAway(); else h.act(name); return; }
        until = now + t.onceCap; const done = h.act(name);
        Promise.resolve(done).then(() => { if (my === turn && running) until = Math.min(until, now); }, () => { });
      };

      // 逗它：立刻正对镜头，半秒后整张脸扑过来，把鸡肉干叼走
      let teasing = false;
      const doTease = async () => {
        if (teasing || !running) return;
        teasing = true; tease.disabled = true; tease.classList.remove('call'); ctx.hint.hide(); ctx.sfx('squeak');
        front(1e9); mode = 'tease'; bait.hidden = false;
        ctx.tween(t.teaseWait, (k, r) => { bait.style.transform = 'translateY(' + (1 - Math.min(1, r * 3)) * 150 + 'px) rotate(' + 13 * Math.sin(r * 21) + 'deg)'; }, 'linear');
        await ctx.wait(t.teaseWait); if (!running) { bait.hidden = true; return; }
        h.look(null); let nose = null; const un = h.on && h.on('nose', () => nose && nose()), hit = h.on ? new Promise(r => { nose = r; }) : ctx.wait(260);
        const back = Promise.resolve(h.act('lunge')); ctx.sfx('whoosh');
        await Promise.race([hit, ctx.wait(700)]); if (un) un(); bait.hidden = true; if (!running) return; ctx.sfx('boing'); buzz(30);
        await Promise.race([back, ctx.wait(t.lungeCap)]); if (!running) return;
        front(t.afterTease); ctx.bark('munch', { loop: false, ms: 800 });       // 嚼的时候会老实一小会儿，正好拍正脸
        teasing = false; await ctx.wait(t.teaseCool); tease.disabled = false;
      };
      ctx.on(tease, 'click', doTease);

      // 对焦框跟着头走，正对镜头时变绿
      const f = { x: seat.x, y: seat.y - seat.size * .74, s: 130 }; let green = null;
      ctx.frame((dt, ms) => {
        now = ms; if (!running) return;
        if (now >= until) { if (mode === 'front') busy(); else if (mode === 'busy') front(rnd(t.front[0], t.front[1])); }
        const s = h.state, r = h.rect(), k = 1 - Math.exp(-dt * 13), c = h.anchor && !s.nose ? h.anchor('head') : null;
        const tx = s.nose ? 195 : c ? c.x : r.x + r.w * .5, ty = s.nose ? 380 : c ? c.y : r.y + seat.size * .26;
        f.x = mix(f.x, tx, k); f.y = mix(f.y, ty, k); f.s = mix(f.s, s.nose ? 250 : seat.size * .44, k);
        focus.style.transform = 'translate(' + (f.x - f.s / 2).toFixed(1) + 'px,' + (f.y - f.s / 2).toFixed(1) + 'px)'; focus.style.width = focus.style.height = f.s.toFixed(1) + 'px';
        const g = judge(s) === 'front'; if (g !== green) focus.classList.toggle('on', green = g);
      });

      await ctx.opened;
      // 操作提示：先出一次，一直没按就隔一阵再出一次。不会替玩家按快门
      (async () => {
        for (let ms = 400; running; ms = t.hintAgain) {
          await ctx.wait(ms); if (!running) return; if (teasing) continue;
          ctx.hint('S1.hint', { y: 654, finger: 'tap', at: { x: 214, y: 776 } }); await ctx.wait(t.hintMs); if (running) ctx.hint.hide();
        }
      })().catch(() => { });

      // ---------- 按快门 ----------
      await ctx.tap(shot);
      const type = judge(h.state), P = h.photoFrame ? h.photoFrame(3, 4) : F, url = h.snapshot({ w: 480, h: 640, bg: t.photoBg });       // 正转着身时，snapshot 按要转成的那一面拍，不会拍到半截
      running = false; quiet(); ctx.hint.hide(); ctx.stats.photoType = type;
      ctx.sfx('shutter'); buzz(30); flash.style.opacity = 1; bait.hidden = true; focus.hidden = true; cam.classList.add('off');

      const photo = el('div', 's1-photo', stageTop), scan = el('i', 's1-scan', (el('img', '', photo).src = url, photo));
      const box = { x: P.x + P.w / 2, y: P.y + P.h / 2, w: P.w, h: P.h, r: 0 }, setPhoto = b => { photo.style.cssText = 'left:' + (b.x - b.w / 2) + 'px;top:' + (b.y - b.h / 2) + 'px;width:' + b.w + 'px;height:' + b.h + 'px;transform:rotate(' + b.r + 'deg);border-width:' + (b.b == null ? 8 : b.b) + 'px;border-radius:' + (b.rad || 3) + 'px'; };
      const go = (from, to, ms, ease) => ctx.tween(ms, k => { const b = {}; for (const q in to) b[q] = mix(from[q] == null ? (q === 'b' ? 8 : 3) : from[q], to[q], k); setPhoto(b); }, ease);
      setPhoto(box);
      ctx.tween(t.flashMs, k => { flash.style.opacity = 1 - k; }, 'inOut'); ctx.tween(300, k => { dim.style.opacity = k; });
      const big = { x: 195, y: 292, w: 252, h: 332, r: -2.5 };
      await ctx.wait(140); await go(box, big, 420, 'back');
      h.look(null); h.act('idle'); h.view('front');

      // 一句系统的话，玩家点一下才收，右下角的小三角和旁白卡一样
      const card = async (slot, y) => {
        const page = el('div', 's1-read touch', ctx.front), c = el('div', 's1-card', page, ctx.text(slot)); page.dataset.modal = '1'; c.style.top = y + 'px'; el('i', '', c);
        await ctx.wait(350); await ctx.tap(page); page.classList.add('bye'); ctx.wait(240).then(() => page.remove(), () => { });
      };

      // ---------- 审核：扫描线走一遍，给出一句审核语 ----------
      ctx.sfx('tick'); await ctx.tween(t.scanMs, k => { scan.style.top = k * 390 + 'px'; }, 'inOut'); scan.hidden = true;
      ctx.sfx('beep_ok'); await card('S1.verdict.' + type, 506);

      // ---------- 工牌从上面垂下来，照片装进去 ----------
      const badge = el('div', 's1-badge'); el('div', 's1-strap', badge); const plate = el('div', 's1-plate', badge); el('div', 's1-clip', badge);
      const slot = el('img', '', el('div', 's1-slot', plate)); slot.style.visibility = 'hidden'; slot.src = url;
      el('h3', '', plate, ctx.text('S1.badge.name')); const line = el('p', '', plate); el('span', '', line, ctx.text('S1.badge.job')); el('span', '', line, ctx.text('S1.badge.no'));
      const B = { x: 195, y: 372, s: 1, r: 0 }, setBadge = b => { badge.style.transform = 'translate(' + (b.x - 105) + 'px,' + (b.y - 140) + 'px) rotate(' + b.r + 'deg) scale(' + b.s + ')'; };
      setBadge({ x: 195, y: -200, s: 1, r: 6 }); badge.style.visibility = 'visible'; stageTop.appendChild(photo); badge.after(stageTop);      // 照片一直在工牌上面
      go(big, { x: 195, y: 640, w: 170, h: 224, r: 5 }, 420, 'inOut'); ctx.sfx('whoosh', { volume: .5 });
      await ctx.tween(720, (k, r) => { setBadge({ x: 195, y: mix(-200, B.y, k), s: 1, r: 6 * Math.cos(r * 9) * (1 - r) }); }, 'back');
      await go({ x: 195, y: 640, w: 170, h: 224, r: 5 }, { x: 195, y: B.y - 140 + 30 + 79, w: 160, h: 158, r: 0, b: 0, rad: 12 }, 300, 'in');
      photo.remove(); slot.style.visibility = 'visible'; ctx.sfx('card'); buzz(20);
      ctx.tween(520, (k, r) => { setBadge({ x: B.x, y: B.y + 9 * Math.sin(r * 9) * (1 - r), s: 1 + .03 * Math.sin(r * 7) * (1 - r), r: 2.4 * Math.sin(r * 11) * (1 - r) }); }, 'linear');
      await ctx.wait(300); await card('S1.locked', 580);

      // ---------- 工牌缩到右上角 ----------
      const R = ctx.badge.rect; ctx.sfx('whoosh', { volume: .5 }); ctx.tween(420, k => { dim.style.opacity = 1 - k; });
      await ctx.tween(620, (k, r) => { setBadge({ x: mix(B.x, R.x + R.w / 2, k), y: mix(B.y, R.y + R.h / 2, k) + 60 * Math.sin(Math.PI * r) * (1 - k), s: mix(1, R.w / 210, k), r: mix(0, 2, k) - 14 * Math.sin(Math.PI * r) }); }, 'inOut');
      ctx.badge.set(url); ctx.badge.show(); badge.remove(); ctx.sfx('ui_tap');
      await ctx.wait(500);
      await ctx.narrate('S1.narr');
    }
  });
})();
