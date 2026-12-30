// 第 3 环 员工守则培训。玩法：按住按钮讲课才走进度，Happy 讲到哪条犯哪条，要松手去点它。
// 时长、速度、次数都在 content/S3.json 的 tune 里，每一项的意思写在那里的「_说明」。
(function () {
  'use strict';
  const CUT = {};                                                        // Happy 的一段戏被打断时抛出，用来跳出 async 流程
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, pick = (list, i) => list[Math.min(i, list.length - 1)], gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const svg = (box, body) => '<svg viewBox="' + box + '" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">' + body + '</svg>';
  const PAW = '<g fill="currentColor" stroke="none"><path d="M50 49c-11 0-22 12-22 23 0 7 6 11 12 10 4-1 7-2 10-2s6 1 10 2c6 1 12-3 12-10 0-11-11-23-22-23z"/><ellipse cx="24" cy="50" rx="7.5" ry="10" transform="rotate(-24 24 50)"/><ellipse cx="40" cy="33" rx="8" ry="11" transform="rotate(-7 40 33)"/><ellipse cx="60" cy="33" rx="8" ry="11" transform="rotate(7 60 33)"/><ellipse cx="76" cy="50" rx="7.5" ry="10" transform="rotate(24 76 50)"/></g>';
  const ban = body => svg('0 0 100 100', '<g fill="currentColor" stroke="none">' + body + '</g><circle cx="50" cy="50" r="44" stroke-width="6"/><path d="M21 21l58 58" stroke="#fffefa" stroke-width="12"/><path d="M19 19l62 62" stroke-width="6"/>');
  const PICS = [                                                         // 五张禁止牌：跑、饼干、电线插头、睡觉、离开座位
    ban('<g transform="translate(19 9) scale(.8)">' + PAW + '</g><path d="M13 38h14v5H13zM11 51h13v5H11zM16 64h11v5H16z"/>'),
    ban('<path transform="rotate(-45 50 50)" d="M29 44a8.5 8.5 0 1 0-10 6 8.5 8.5 0 1 0 10 6h42a8.5 8.5 0 1 0 10-6 8.5 8.5 0 1 0-10-6z"/>'),
    ban('<g transform="rotate(45 50 50)"><path d="M39 16h6v14h-6zM55 16h6v14h-6zM34 29h32v13a16 16 0 0 1-11 15v6H45v-6a16 16 0 0 1-11-15z"/><path d="M50 60v24" stroke="currentColor" stroke-width="6"/></g>'),
    ban('<path d="M42 22.6A30 30 0 1 0 77.4 58 25 25 0 1 1 42 22.6z"/>'),
    ban('<path d="M21 53h34v7H21zM25 60h6.5l-3.5 20h-6.5zM44.5 60H51l3.5 20H48zM81 41L73 59 61 43.5z"/><path d="M48 34C55 24 68 28 70.5 44" fill="none" stroke="currentColor" stroke-width="6.5"/>')
  ];
  const MIC = svg('0 0 48 48', '<path d="M8 20v9h7l15 9V11L15 20z" stroke-width="3.6"/><path d="M36 18c3 4 3 9 0 13M41 13c6 7 6 16 0 23" stroke-width="3.6"/>');
  const HAND = svg('0 0 48 48', '<path d="M14 27V13a3.2 3.2 0 0 1 6.4 0v-3a3.2 3.2 0 0 1 6.4 0v3a3.2 3.2 0 0 1 6.4 0v4a3.2 3.2 0 0 1 6.4 0v13c0 9-6 14-13 14-8 0-11-4-19-16-2-4 3-7 6-3zM20.4 13v10M26.8 13v10M33.2 17v7" stroke-width="3.2"/>');

  Game.registerScene('S3', {
    preload: ['bg_train', 'stool', 'cabinet', 'jerky', 'paw_red'],
    async run(ctx) {
      const h = ctx.happy, t = ctx.tune, M = ctx.meta.bg_train, st = ctx.stats, el = ctx.el, EASE = Game.EASE, auto = ctx.debug.auto;
      const real = typeof h.anchor === 'function';                         // 真模型自带影子、嘴的位置、拍爪事件；替身没有，用近似的顶上
      const seat = { x: M.happy.x, y: M.happy.y, size: M.happy.size }, lie = { x: t.lieAt[0], y: t.lieAt[1], size: t.lieAt[2] }, floor = (x, y) => ({ x, y, size: M.k * (y - M.horizon) });
      const put = (e, x, y, w, hh) => { const s = e.style; s.left = x + 'px'; s.top = y + 'px'; s.width = w + 'px'; s.height = hh + 'px'; return e; };
      const later = (ms, fn) => { ctx.wait(ms).then(fn, () => { }); }, redo = (e, cls) => { e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); };
      ctx.clock('14:00'); ctx.plate('bg_train');

      // ---------- 布景 ----------
      const prints = el('div', '', ctx.back);
      put(el('i', 's3-shade', ctx.back), M.stool.x - 78, M.stool.y - 13, 172, 24); put(el('i', 's3-shade', ctx.back), M.cabinet.x - 92, M.cabinet.y - 12, 200, 24);
      const shade = el('i', 's3-shade', ctx.back); shade.hidden = real;
      for (const key of ['stool', 'cabinet']) { const o = M[key]; put(el('img', 's3-prop', ctx.back), o.x - o.w / 2, o.y - o.h, o.w, o.h).src = ctx.img(key); }       // Happy 走动和埋头吃都在柜子外面，用不到前脸遮挡层
      el('i', 's3-socket', ctx.back);
      const screen = el('div', 's3-screen', ctx.back), view = el('div', 's3-view', screen), dots = el('div', 's3-dots', screen), dot = [0, 1, 2, 3, 4].map(() => el('b', '', el('i', '', dots)));
      const cable = el('div', 's3-cable'); cable.innerHTML = '<svg viewBox="0 0 390 844"><path/><path/></svg>'; const wires = cable.querySelectorAll('path');
      const ring = el('i', 's3-ring'); ring.hidden = true;

      const chips = el('div', 's3-chips'), chip = icon => { const c = el('div', 's3-chip', chips); if (icon) c.innerHTML = icon; else el('img', '', c).src = ctx.img('jerky'); const n = el('b', '', c, '0'); return { c, set(v) { n.textContent = v; redo(c, 'pop'); } }; };
      const chipSteal = chip(), chipStop = chip(HAND);

      const btn = el('button', 's3-hold'); btn.innerHTML = '<i class="s3-wave"></i><i class="s3-wave two"></i><svg class="s3-prog" viewBox="0 0 128 128"><circle cx="64" cy="64" r="57"/><circle cx="64" cy="64" r="57" pathLength="100"/></svg><i class="s3-face"></i>';
      const face = btn.querySelector('.s3-face'), arc = btn.querySelectorAll('circle')[1]; face.innerHTML = MIC; el('span', '', face, ctx.text('S3.hold'));

      // ---------- 幻灯片 ----------
      let slide = null, chars = [], lit = 0;
      function show(i) {
        const old = slide; if (old) { old.classList.add('out'); later(420, () => old.remove()); ctx.sfx('slide_next'); }
        slide = el('div', 's3-slide' + (i < 0 ? ' cover' : ''), view); chars = []; lit = 0; dots.hidden = i < 0;
        if (i < 0) { el('div', 's3-logo', slide).innerHTML = svg('0 0 100 100', PAW); el('h3', '', slide, ctx.text('S3.cover')); return; }
        const s = ctx.text('S3.rule' + (i + 1)), cut = s.indexOf(' ');
        el('h4', '', slide, s.slice(0, cut));
        for (const part of s.slice(cut + 1).match(/[^，]+，?/g)) {               // 一个分句一行，讲到哪个字哪个字变深
          const p = el('p', '', slide); p.style.fontSize = Math.min(24, 300 / part.length) + 'px';
          for (const c of part) chars.push(el('span', '', p, c));
        }
        el('div', 's3-pic', slide).innerHTML = PICS[i];
      }

      // ---------- Happy 的位置：自己记一份，被打断时能从半路接上 ----------
      let T = 0, at = Object.assign({}, seat), leg = null, job = null, mode = 'sit', ground = false, flipped = false, depth = 'mid'; const layer = n => { depth = n; h.layer(n); };
      const now = () => { if (!leg) return at; const e = EASE[leg.ease](clamp((T - leg.t0) / leg.ms, 0, 1)), a = leg.a, b = leg.b; return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e), size: mix(a.size, b.size, e) }; };
      const place = (p, flip) => { at = { x: p.x, y: p.y, size: p.size }; leg = null; flipped = !!flip; h.place({ x: p.x, y: p.y, size: p.size, flip: flipped }); };
      const turn = (v, flip, step) => { h.view(v === 'run' ? t.runView : v); h.set({ speed: step || 1 }); place(now(), flip); };
      async function move(p, ms, ease) { const me = leg = { a: now(), b: p, t0: T, ms: Math.max(1, ms), ease: ease || 'linear' }; await h.moveTo(p, me.ms, { ease: me.ease }); if (leg === me) { at = p; leg = null; } }
      const land = on => { ground = on; h.set({ shadow: on ? 1 : 0 }); };       // 离地的时候影子收掉
      const onSeat = () => gap(now(), seat) < 9;            // 坐着、趴着都算在凳子上

      // 一段戏。新的一段开始时旧的自动打断，循环声一起停
      function play(fn) {
        cut(); const me = job = { off: false, loops: [] }, ok = v => { if (me.off) throw CUT; return v; };
        fn({ wait: ms => ctx.wait(ms).then(ok), move: (p, ms, e) => move(p, ms, e).then(ok), act: n => h.act(n).then(ok), until: f => new Promise(r => { ctx.frame(() => { if (me.off || f()) { r(); return false; } }); }).then(ok), loop: s => { me.loops.push(s); return s; } }).catch(e => { if (e !== CUT && !Game.isAbort(e)) console.error(e); });
      }
      const hush = () => { if (job) { job.loops.forEach(s => s.stop()); job.loops = []; } };
      function cut() { if (!job) return; hush(); job.off = true; job = null; ring.hidden = true; }

      const sit = () => { h.set({ shadow: 1, speed: 1 }); ground = false; layer('mid'); h.view('front'); h.act('idle'); place(seat); mode = 'sit'; };
      async function hopDown(g, p, v, step) { layer('mid'); turn(v, p.x < seat.x - 4, step); land(false); await g.move({ x: mix(at.x, p.x, .4), y: seat.y - 26, size: seat.size }, 110, 'out'); await g.move(p, 170, 'in'); land(true); ctx.sfx('paw_pat', { volume: .6 }); }
      async function home(g, v, speed, step) {
        if (!onSeat()) {
          const p = now(), behind = depth === 'back', foot = behind ? floor(seat.x + 12, 592) : floor(seat.x + 34, 672);
          turn(v, foot.x < p.x, step); if (behind || p.y > 640) { land(true); layer(depth === 'front' ? 'mid' : depth); await g.move(foot, clamp(gap(p, foot) / speed * 1000, 90, 1600)); }      // 已经跳在半空了就直接落座
          land(false); await g.move({ x: seat.x + 10, y: seat.y - 34, size: seat.size }, 130, 'out'); layer('mid'); await g.move(seat, 110, 'in'); ctx.sfx('paw_pat', { volume: .6 });
        }
        sit();
      }
      // 被喊住的那一下：原地一哆嗦，头上冒三道线
      async function flinch(g) {
        const p = now(), b = el('div', 's3-burst'); b.innerHTML = svg('0 0 60 40', '<path d="M30 26V6M12 32L3 16M48 32l9-16"/>');
        ctx.tween(420, () => { const c = h.rect(), k = real && h.state.view === 'front' ? h.anchor('top') : { x: c.x + c.w / 2 + (h.state.view === 'front' ? 0 : (flipped ? -.3 : .3) * c.w), y: c.y }; b.style.left = clamp(k.x, 30, 360) + 'px'; b.style.top = k.y - 6 + 'px'; }).then(() => b.remove(), () => { });
        await g.move({ x: p.x, y: p.y - 20, size: p.size }, 90, 'out'); await g.move(p, 100, 'in');
      }
      const sulk = () => { h.set({ sad: .85 }); ctx.tween(t.sulk, k => { h.set({ sad: .85 * (1 - k) }); }, 'in').catch(() => { }); };      // 委屈一小会儿再缓过来

      // ---------- 小特效 ----------
      const once = (cls, x, y, ms) => { const e = el('i', cls); e.style.left = x + 'px'; e.style.top = y + 'px'; later(ms, () => e.remove()); return e; };
      function crumbs(x, y, n) { for (let i = 0; i < n; i++) { const e = once('s3-crumb', x + Math.random() * 60 - 30, y, 800), s = e.style; s.setProperty('--dx', (Math.random() * 120 - 60).toFixed(0) + 'px'); s.setProperty('--dy', (-24 - Math.random() * 46).toFixed(0) + 'px'); s.setProperty('--s', (.7 + Math.random() * .9).toFixed(2)); } }
      function flyTo(x, y) { const e = el('img', 's3-fly'), tx = chips.offsetLeft + chipSteal.c.offsetLeft + 20; e.src = ctx.img('jerky'); ctx.tween(520, k => { e.style.transform = 'translate(' + (mix(x, tx, k) - 20) + 'px,' + (mix(y, 30, k) - 20 - Math.sin(k * Math.PI) * 60) + 'px) rotate(' + k * 300 + 'deg) scale(' + (1.15 - .6 * k) + ')'; }, 'inOut').then(() => { e.remove(); chipSteal.set(st.steals); }, () => { }); }
      let walked = 0, last = seat;
      function trail(p) {                                                  // 右前爪还沾着印泥，走到哪印到哪
        walked += ground ? Math.min(60, gap(p, last)) : 0; last = p; if (!ground || walked < t.printGap || p.x < 0 || p.x > 390) return; walked = 0;
        const w = el('div', 's3-print', prints), side = flipped ? -1 : 1; w.style.left = p.x + side * p.size * .28 + 'px'; w.style.top = p.y - 9 + Math.random() * 9 + 'px'; ctx.paw(w, { size: p.size * .13, rot: side * 90 + Math.random() * 24 - 12 });
        if (prints.children.length > t.printMax) prints.firstChild.remove();
      }

      // ---------- 投影仪的线：平时垂着，被咬住就绷直，松口后弹回去晃几下 ----------
      const A = { x: 214, y: 346 }, B = { x: 340, y: 425 }, rest = { x: 268, y: 432 }, tip = { x: rest.x, y: rest.y, vx: 0, vy: 0, bit: false };
      function wire(dt) {
        if (tip.bit) { const p = now(), sway = Math.sin(T / 88) * p.size * .035, m = real ? h.anchor('mouth') : { x: p.x + p.size * .01 + sway, y: p.y - p.size * .6 + Math.abs(sway) * .5 }; tip.x = mix(tip.x, m.x, .6); tip.y = mix(tip.y, m.y, .6); tip.vx = tip.vy = 0; }
        else for (let i = 0; i < 4; i++) { const d = dt / 4; tip.vx += ((rest.x + Math.sin(T / 900) * 2.5 - tip.x) * 190 - tip.vx * 5) * d; tip.vy += ((rest.y - tip.y) * 190 - tip.vy * 5) * d; tip.x += tip.vx * d; tip.y += tip.vy * d; }
        const f = v => v.toFixed(1), x = tip.x, y = tip.y, half = (P, s) => f((P.x + x) / 2 + s) + ' ' + f((P.y + y) / 2 + 6);
        const d = 'M' + A.x + ' ' + A.y + (tip.bit ? 'Q' + half(A, -6) + ' ' + f(x) + ' ' + f(y) + 'Q' + half(B, 6) + ' ' : 'Q' + f(2 * x - (A.x + B.x) / 2) + ' ' + f(2 * y - (A.y + B.y) / 2) + ' ') + B.x + ' ' + B.y;
        wires.forEach(w => w.setAttribute('d', d));
      }

      // ---------- 讲课进度 ----------
      let page = -1, prog = 0, live = false, held = false, blocked = false, quiet = 0, nudged = false, full = null, firstPress = null, wasTalking = null;
      const press = v => { held = v; btn.classList.toggle('down', v); }, busy = () => held || auto, talking = () => live && !blocked && busy(), hist = [];
      function paint() {
        arc.style.strokeDashoffset = 100 - prog * 100; if (dot[page]) dot[page].style.width = prog * 100 + '%';
        const n = Math.round(prog * chars.length); if (n > lit && n % 2 && t.talkVol) ctx.sfx('tick', { volume: t.talkVol, rate: 1.3 + Math.random() * .5 }); while (lit < n) chars[lit++].className = 'on';
      }
      ctx.frame(dt => {
        const ms = dt * 1000; T += ms;
        if (live) {
          quiet = busy() ? 0 : quiet + ms;
          if (quiet > t.hintAgain && !nudged) { nudged = true; const r = h.rect(); ctx.hint('S3.hint', { y: 383, finger: blocked ? 'tap' : 'hold', at: blocked ? { x: r.x + r.w / 2, y: r.y + r.h * .55 } : { x: 226, y: 796 } }); }      // 没人按就停着等，隔一阵提醒一下
          if (talking()) { prog = Math.min(1, prog + ms / t.hold[page]); paint(); }
          if (prog >= 1) { live = false; full(); }
        }
        const on = talking(); if (on !== wasTalking) btn.classList.toggle('talk', wasTalking = on);
        btn.classList.toggle('call', !!firstPress || live && !blocked && quiet > 1600);
        const p = now(), r = h.rect(), cx = r.x + r.w / 2; hist.push({ t: T, r }); while (hist.length > 1 && T - hist[0].t > t.hitLag * (ctx.debug.fast ? 4 : 1)) hist.shift();
        if (!real) { shade.style.opacity = ground ? 1 : 0; if (ground) put(shade, cx - p.size * .475, p.y - p.size * .07, p.size * .95, p.size * .14); }
        if (!ring.hidden) { const w = r.w * 1.16 + 34, q = r.h * 1.16 + 34; put(ring, cx - w / 2, r.y + r.h / 2 - q / 2, w, q); }
        trail(p); wire(Math.min(.05, dt));
      });
      const stir = () => { quiet = 0; if (nudged) { nudged = false; ctx.hint.hide(); } };      // 玩家动手了，收起提醒
      ctx.pointer({
        down() { if (firstPress) firstPress(); stir(); if (blocked) { redo(btn, 'no'); ctx.sfx('beep_no', { volume: .5 }); } else ctx.sfx('ui_tap', { volume: .6 }); press(true); },
        up() { press(false); }
      }, btn);

      // ---------- 点 Happy ----------
      const steal = ctx.text('S3.you.steal'), nap = ctx.text('S3.you.sleep'); let tries = 0, naps = 0, bitten = false, early = false, shy = -9999, plea = 0, whined = false; const whine = () => { if (!whined) { whined = true; ctx.bark('whimper'); } };      // 被训只在第一次出声，之后只缩头
      const onDog = p => h.hit(p.x, p.y) || hist.some(({ r }) => p.x > r.x - t.hitPad && p.x < r.x + r.w + t.hitPad && p.y > r.y - t.hitPad && p.y < r.y + r.h + t.hitPad);
      function scold(text, after) {                                        // 算一次制止。讲课同时中断，要重新按住才接着讲，两根手指也占不到便宜
        press(false); quiet = 0; nudged = false; st.stops++; chipStop.set(st.stops); ctx.hint.hide(); ctx.sfx('boing', { volume: .7 });
        ctx.youSay(text, { ms: Math.max(t.sayMs, 500 + text.length * 100) }); const b = document.querySelector('.say.you'); if (b) b.style.top = 711 - b.offsetHeight + 'px';       // 贴着按钮上沿冒出来
        play(after);
      }
      ctx.pointer({
        down(p) {
          if (p.y > 716) return false; once('s3-tap', p.x, p.y, 420); stir(); if (!onDog(p)) return false;
          if (mode === 'run') scold(ctx.text('S3.you.run'), async g => { mode = 'back'; whine(); await flinch(g); await home(g, 'run', t.homeSpeed, 1.4); sulk(); await g.wait(t.sulk + 300); h.act('lookR'); });      // 坐好没多久就开始惦记柜子
          else if (mode === 'creep' || mode === 'eat' || mode === 'strut') {
            if (!plea && !bitten) plea = 1;                                 // 五句按顺序用，越往后越没脾气。第一句是「嘴里那块吐出来」，它还没吃到嘴时从第二句开始
            scold(pick(steal, plea++), async g => {
              const caught = mode === 'eat'; mode = 'back'; if (caught) { turn('front'); h.act('idle'); h.look(195, 800); h.set({ sad: .5 }); await flinch(g); whine(); await g.wait(t.caught); h.look(null); h.set({ sad: 0 }); } else { whine(); await flinch(g); }      // 正吃着被抓，转过身来愣一下
              await home(g, 'creep', t.slinkSpeed, 2.4); sulk(); await g.wait(pick(t.rest, tries - 1)); await raid(g); });
          }
          else if (mode === 'chew') spit();
          else if (mode === 'toChew') early = true;
          else if (mode === 'sleep') scold(nap[naps++ % nap.length], async g => { mode = 'peek'; h.act(real ? 'peek' : 'idle'); await g.wait(t.peek); await doze(g); });         // 睁一只眼看看你，又睡回去
          else if (mode === 'sit' && T - shy > 1300) { shy = T; h.act('tilt'); }                          // 没犯规时点它，它歪头看你
          return false;
        }
      });

      // ---------- 五条守则，讲到哪条犯哪条 ----------
      async function raid(g) {                                             // 偷吃：看一眼柜子，走走停停溜过去，埋头吃，大摇大摆走回来，歇一会儿再去
        for (; ;) {
          await g.until(busy);                                             // 只在讲课的时候去偷。没人按着讲课它就坐着，次数不会自己往上涨
          const ms = pick(t.creep, tries), a = floor(112, 670), b = floor(238, 674), E = M.happyEat; tries++; bitten = false;
          h.act('lookR'); await g.wait(t.glance); h.act('idle'); mode = 'creep'; await hopDown(g, a, 'creep', 1.1);
          for (let i = 1; i <= 3; i++) { h.set({ speed: clamp(1500 / ms, .8, 1.8) }); await g.move(floor(mix(a.x, b.x, i / 3), mix(a.y, b.y, i / 3)), ms * .27); if (i < 3) await g.wait(ms * .095); }
          mode = 'eat'; turn('eat'); await g.move({ x: E.x, y: E.y, size: E.size }, 130, 'out');
          const m = g.loop(ctx.bark('munch')); await g.wait(t.bite);
          bitten = true; st.steals++; h.set({ crumbs: true }); const r = h.rect(), hx = r.x + r.w / 2, hy = r.y + r.h * .34; ctx.sfx('crunch'); crumbs(hx, hy, 10); flyTo(hx, r.y + 14);
          await g.wait((t.eat - t.bite) / 2); crumbs(hx, hy, 6); await g.wait((t.eat - t.bite) / 2); m.stop();
          mode = 'strut'; turn('creep', true, .9); await g.move(floor(120, 672), t.strut); await home(g, 'creep', 300, 1);
          h.act('tongue'); await g.wait(pick(t.rest, tries - 1)); h.act('idle');
        }
      }
      async function doze(g) { h.act('sleep'); mode = 'sleep'; await g.move(lie, 240, 'inOut'); await g.wait(t.snoreAfter - 240); g.loop(ctx.bark('snore')); await new Promise(() => { }); }            // 趴下时往凳面中间挪一点，肚子和后腿都压在凳面上；眼睛闭严了才打呼
      const glitch = on => { blocked = on; screen.classList.toggle('glitch', on); btn.classList.toggle('stuck', on); }, letGo = () => { glitch(false); tip.bit = false; h.set({ pull: 0 }); h.act('idle'); };
      const spit = () => scold(ctx.text('S3.you.chew'), async g => { mode = 'back'; letGo(); whine(); await flinch(g); await home(g, 'run', t.homeSpeed, 1.4); sulk(); });
      // 拍爪落下的瞬间：真模型会发事件，替身按时间估
      const smack = g => new Promise(r => { if (real && h.on) { const off = h.on('stamp', () => { off(); r(); }); } g.wait(real ? 420 : 170).then(r, () => { }); });

      let gone = null; const left = new Promise(r => { gone = r; });            // 第五条讲完、它离席坐好了
      const RULES = [
        async g => {                                                       // 乱跑：从前面跑出画面，再从凳子和柜子后面绕回来
          await g.wait(t.start[0]); mode = 'run'; await hopDown(g, floor(134, 696), 'run', t.runStep);
          ctx.hint('S3.hint', { y: 383 }); g.wait(1000).then(() => { ring.hidden = false; }, () => { });
          const lap = [[490, 702, 'mid'], [490, 596], [-100, 592, 'back'], [-100, 700]];
          for (let i = 0; ; i = (i + 1) % 4) {
            const [x, y, depthTo] = lap[i], p = now(), q = floor(x, y); if (!depthTo) { await g.move(q, 60); continue; }
            layer(depthTo); turn('run', x < p.x, t.runStep); ctx.sfx('whoosh', { volume: .35 }); await g.move(q, gap(p, q) / t.runSpeed * 1000);
          }
        },
        async g => { await g.wait(t.start[1]); await raid(g); },
        async g => {                                                       // 咬线：幻灯片抽风，进度卡住
          await g.wait(t.start[2]); early = false; h.look(rest.x, rest.y); await g.wait(500); h.look(null); mode = 'toChew';
          await hopDown(g, floor(112, 676), 'run', 1.2); await g.move(floor(111, 684), 170);            // 停在柜子左前方，身子不和柜子叠在一起
         
          turn('front'); h.set({ pull: .75 }); h.act('tug'); tip.bit = true; mode = 'chew'; glitch(true); g.loop(ctx.sfx('glitch', { loop: true, volume: .7 })); g.loop(ctx.bark('growl', { slot: 'G.growl' }));
          if (early) { await g.wait(350); return spit(); }
          await g.wait(1300); ring.hidden = false; await g.wait(t.chewMax - 1300); hush(); if (!auto) await new Promise(() => { });      // 一直咬到玩家来点它，久了只是安静下来
          ring.hidden = true; mode = 'back'; letGo(); await home(g, 'run', t.homeSpeed, 1.2);
        },
        async g => { await g.wait(t.start[3]); mode = 'yawn'; ctx.bark('yawn', { act: false }); h.act('yawn'); await g.wait(t.yawn); await doze(g); },
        async g => {                                                       // 离席：老老实实坐着听完「不得擅自离席」，话音刚落就跳下凳子，跑到前面坐好等夸
          await g.wait(t.start[4]); h.act('tilt'); await g.until(() => prog > .55); h.act('tongue'); await g.until(() => prog >= 1); h.act('idle'); mode = 'leave';
          const to = floor(t.leaveAt[0], t.leaveAt[1]); await hopDown(g, floor(mix(seat.x, to.x, .45), to.y - 30), 'run', 1.3); await g.move(to, 190); ctx.sfx('paw_pat', { volume: .6 });
          turn('front'); h.act('joy'); mode = 'proud'; await g.wait(260); gone(); await new Promise(() => { });
        }
      ];

      // ---------- 正式开始 ----------
      show(-1); sit(); h.show(); wire(0);
      await ctx.opened; h.act('tilt'); await ctx.wait(t.cover);
      ctx.hint('S3.hint', { y: 383, finger: 'hold', at: { x: 226, y: 796 } });
      if (auto) await ctx.wait(500); else await new Promise(r => { firstPress = r; });          // 一直等到玩家按住讲课
      firstPress = null; ctx.hint.hide();

      for (let i = 0; i < 5; i++) {
        page = i; prog = quiet = 0; nudged = false; show(i); paint(); const done = new Promise(r => { full = r; }); live = true;
        play(async g => {                                                  // 上一条的戏先收掉，坐回板凳，再开始这一条的
          if (blocked || tip.bit) letGo(); h.look(null);
          if (onSeat()) { if (gap(now(), seat) > .5) { h.act('idle'); await g.move(seat, 240, 'inOut'); } sit(); } else { mode = 'back'; if (h.state.view === 'eat') turn('creep', true); await home(g, 'run', t.homeSpeed, 1.4); }
          await g.until(busy); await RULES[i](g);                          // 玩家按住讲课以后它才开始捣乱
        });
        await done; if (i === 4) await left; ctx.hint.hide(); redo(btn, 'full'); await ctx.wait(i === 4 ? 900 : t.turn);
      }
      press(false); btn.classList.add('bye'); await ctx.wait(320);            // 按钮先收走，通知就出现在它原来的位置
      ctx.sfx('notify'); await ctx.notice('S3.done', { wait: true }).tapped; await ctx.wait(220);            // 点了才往下走
      await ctx.narrate('S3.narr'); cut();
    }
  });
})();
