// S6 老板来了：十秒收拾残局，老板走进来，Happy 跑过去握手，放假批了。
// 所有东西都放在「世界坐标」里（就是 meta.json 的设计坐标），由 cam 统一推近和晃动；Happy 的站位也经过同一个换算，所以推近镜头时不会错位。
Game.registerScene('S6', {
  preload: ['bg_office', 'door_open', 'mat', 'paper1', 'paper2', 'paper3', 'crumbs', 'paw_red', 'boss_legs', 'boss_side_torso', 'boss_side_thigh', 'boss_side_shin', 'boss_side_shoe', 'boss_turn', 'boss_half', 'boss_crouch', 'boss_upper', 'boss_fist', 'boss_palm'],
  async run(ctx) {
    const { el, tune: t, stats } = ctx, h = ctx.happy, M = ctx.meta.bg_office, EASE = Game.EASE, S = Math.sin, PI = Math.PI;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), mix = (a, b, k) => a + (b - a) * k, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const box = (n, x, y, w, hh) => { n.style.cssText += ';left:' + x + 'px;top:' + y + 'px;width:' + w + 'px' + (hh ? ';height:' + hh + 'px' : ''); return n; };
    const pic = (key, cls, parent) => { const i = el('img', cls, parent); i.src = ctx.img(key); return i; };
    ctx.clock('17:50'); ctx.plate('bg_office');
    Game.ui.stage.classList.add('wide');      // 老板蹲下时比画面宽，要能画到舞台外面一点

    // ---------- 场景 ----------
    const wb = el('div', 's6-world', ctx.back), wf = el('div', 's6-world', ctx.front);
    Game.ui.scenery(wb, 's6-bg', ctx.img('bg_office'));
    const D = M.doorOpen, door = box(pic('door_open', 's6-door', wb), D.x, D.y, D.w, D.h);
    const Q = M.laptopScreen, desk = box(el('div', 's6-screen', wb), Q.tl[0], Q.tl[1], Q.tr[0] - Q.tl[0], Q.bl[1] - Q.tl[1]); desk.innerHTML = '<div><i></i><i></i><i></i><i></i><i></i></div>';      // 和 S5 是同一台电脑：同样的壁纸，群聊窗口还开着
    const mat = box(pic('mat', 's6-mat', wb), M.mat.x, M.mat.y, M.mat.w, M.mat.h);      // 在办公桌底下

    // ---------- 镜头和 Happy 的站位 ----------
    const cam = { x: 195, y: 422, s: 1 }, W = { x: M.happy.x, y: M.happy.y, size: M.happy.size, flip: false };
    let jolt = 0, moving = 0, last = '';
    const unmap = p => ({ x: cam.x + (p.x - 195) / cam.s, y: cam.y + (p.y - 422) / cam.s });
    const map = p => ({ x: 195 + (p.x - cam.x) * cam.s, y: 422 + (p.y - cam.y) * cam.s, size: p.size * cam.s });
    const sync = () => {
      const bump = jolt * S(jolt * 9), tf = 'translate(' + (195 - cam.x * cam.s).toFixed(2) + 'px,' + (422 - cam.y * cam.s + bump).toFixed(2) + 'px) scale(' + cam.s.toFixed(4) + ')';
      wb.style.transform = wf.style.transform = tf;
      if (moving) return;
      const q = map(W); q.y += bump; q.flip = W.flip; const key = q.x.toFixed(1) + ' ' + q.y.toFixed(1) + ' ' + q.size.toFixed(1) + W.flip;
      if (key !== last) { h[last ? 'moveTo' : 'place'](q, 1, { ease: 'linear' }); last = key; }      // moveTo 1 毫秒等于立刻到位，但模型知道自己被带着动，耳朵和毛会跟着甩
    };
    ctx.frame(dt => { jolt *= Math.exp(-dt * 9); if (jolt < .05) jolt = 0; sync(); });
    const camTo = (c, ms, ease) => { const a = Object.assign({}, cam); return ctx.tween(ms, k => { for (const n of ['x', 'y', 's']) cam[n] = mix(a[n], c[n], k); }, ease || 'inOut'); };
    const HOME = { x: 195, y: 422, s: 1 };
    // 用 moveTo 走，姿势插件才知道自己在跑
    let run = 0; const go = async (p, ms, o) => { const n = moving = ++run, to = Object.assign({}, W, p); await h.moveTo(Object.assign(map(to), { flip: to.flip }), ms, o); if (moving === n) { Object.assign(W, to); moving = 0; } };
    sync(); h.show(); h.act('joy');

    // ---------- 九处残局 ----------
    const items = [];
    const put = (type, x, y, w, o) => {
      const n = el('div', 's6-item', wb), it = Object.assign({ type, el: n, x, y, w, hw: w / 2, hh: w / 3, p: 0, done: false }, o); n.style.left = x + 'px'; n.style.top = y + 'px';
      if (type === 'paw') { if (it.flat) n.classList.add('s6-flat'); ctx.paw(n, { x: 0, y: 0, size: w, rot: it.rot }); it.hh = w / 2; }
      else pic(it.key, '', n).style.width = w + 'px';
      items.push(it); return it;
    };
    const m = M.mess;
    put('paw', m.paw[0][0], m.paw[0][1] + 6, 40, { rot: -14 }); put('paw', m.paw[1][0] + 4, m.paw[1][1] + 6, 40, { rot: 12 }); put('paw', m.paw[2][0], m.paw[2][1], 50, { rot: 18, flat: true });
    put('crumbs', m.crumbs[1][0], m.crumbs[1][1], 60, { key: 'crumbs' }); put('crumbs', m.crumbs[2][0], m.crumbs[2][1], 92, { key: 'crumbs' });
    put('crumbs', 340, 800, 88, { key: 'crumbs' });                 // 场景方建议的第一处不在老板的落脚点上，挪到右边，剩下时正好被皮鞋踩到
    put('paper', m.paper[0][0], m.paper[0][1], 84, { key: 'paper1' }); put('paper', m.paper[1][0], m.paper[1][1], 96, { key: 'paper2' }); put('paper', m.paper[2][0], m.paper[2][1] - 24, 112, { key: 'paper3' });

    const bits = (x, y, n, o) => {          // 飞溅的小颗粒
      for (let i = 0; i < n; i++) {
        const b = el('i', 's6-bit', wf), r = (o.r || 4) * (.6 + Math.random()), a = (o.a || 0) + (Math.random() - .5) * (o.spread || PI * 2), v = o.v * (.45 + Math.random() * .75), c = o.colors[i % o.colors.length];
        b.style.cssText = 'left:' + (x + (Math.random() - .5) * (o.w || 0)) + 'px;top:' + (y + (Math.random() - .5) * (o.w || 0) * .4) + 'px;width:' + r + 'px;height:' + r * .8 + 'px;background:' + c;
        ctx.tween(o.ms || 460, (e, k) => { b.style.transform = 'translate(' + Math.cos(a) * v * e + 'px,' + (S(a) * v * e + (o.g || 0) * k * k) + 'px) rotate(' + k * 400 + 'deg)'; b.style.opacity = 1 - k * k; }).then(() => b.remove());
      }
    };
    const ring = (x, y) => { const r = el('i', 's6-ring', wf); r.style.left = x + 'px'; r.style.top = y + 'px'; ctx.wait(450).then(() => r.remove()); };
    const cookie = ['#c98f4a', '#e3b06a', '#a8712f'];

    // ---------- 收拾 ----------
    let playing = false, started = false, stack = 0, onMat = false;
    const settle = it => { it.done = true; stats.cleaned++; };
    let begin; const begun = new Promise(r => begin = r), start = () => { if (!started) { started = true; ctx.hint.hide(); begin(); } };      // 第一次真的碰到东西才算动手，这时才开始倒计时
    stats.cleaned = 0;

    const pickPaper = async it => {
      settle(it); ctx.sfx('pickup'); wf.appendChild(it.el);
      const to = { x: 216, y: 330 - stack * 5 }, slot = stack++, s1 = 46 / it.w, spin = it.x > to.x ? -26 : 26, ph = it.w * .56 * s1;
      await ctx.tween(430, (e, k) => {
        const lift = S(PI * k) * 74; it.el.style.left = mix(it.x, to.x, e) + 'px'; it.el.style.top = (mix(it.y, to.y, e) - lift) + 'px';
        it.el.style.transform = 'rotate(' + spin * S(PI * k) + 'deg) scale(' + mix(1, s1, e) + ',' + mix(1, k > .6 ? 5 / ph * s1 : s1, k > .6 ? (k - .6) / .4 : e) + ')';
      }, 'inOut');
      it.el.remove(); ctx.sfx('paper', { volume: .7 }); box(el('div', 's6-sheet', wb), to.x - 23 + [0, 2, -1][slot % 3], to.y - 5, 46);
    };
    const sweep = async it => {
      settle(it); ctx.sfx('whoosh', { volume: .8 }); const d = it.x > 195 ? 1 : -1;
      bits(it.x, it.y, 16, { a: d > 0 ? -.35 : PI + .35, spread: 1.1, v: 130, g: 46, r: 7, w: it.w * .7, colors: cookie });
      await ctx.tween(240, k => { it.el.style.transform = 'translateX(' + d * 66 * k + 'px) scale(' + (1 + k * .55) + ',' + (1 - k * .7) + ')'; it.el.style.opacity = 1 - k; }); it.el.remove();
    };
    let lastWipe = -1e4, dirX = 0;
    const rub = (a, b) => {
      const d = dist(a, b); if (!d) return;
      for (const it of items) if (it.type === 'paw' && !it.done && Math.hypot(b.x - it.x, b.y - it.y) < t.rubRadius) {
        start();
        const s = Math.sign(b.x - a.x); if (Game.time.now - lastWipe > (s && s !== dirX ? 90 : 300)) { lastWipe = Game.time.now; ctx.sfx('wipe', { volume: .75, rate: .92 + Math.random() * .2 }); } if (s) dirX = s;
        it.p = Math.min(1, it.p + Math.min(d, 42) / t.rubPx); const p = it.p, inner = it.el.firstChild;
        inner.style.opacity = .88 * (1 - p * .8); inner.style.filter = 'blur(' + (p * 2.6).toFixed(2) + 'px)'; inner.style.marginLeft = (s * p * 5) + 'px'; inner.style.width = it.w * (1 + p * .3) + 'px';
        if (p >= 1) { settle(it); ring(it.x, it.y); it.el.remove(); ctx.sfx('pickup', { volume: .5, rate: 1.25 }); }
      }
    };

    // Happy：按住拖到垫子上。松手时不在垫子上就跑回键盘
    let drag = null, wiping = null, whined = false;
    const deskSize = p => p.y > M.happyMat.y ? M.happyMat.size * (p.y - M.horizon) / (M.happyMat.y - M.horizon) : mix(M.happy.size, M.happyMat.size, clamp((p.y - M.happy.y) / (M.happyMat.y - M.happy.y), 0, 1));      // 桌底下比桌面离得远，要小一点；再往前拖就跟着变大
    const overMat = () => drag && [drag.to, { x: drag.p.x, y: drag.p.y + 40 }].some(p => Math.abs(p.x - M.mat.x) < t.matReach[0] && Math.abs(p.y - M.mat.y) < t.matReach[1]);
    const loose = () => h.set({ speed: 1, shadow: 1 });
    const land = async () => { loose(); onMat = true; mat.classList.remove('on'); h.view('front'); h.act('idle'); await go({ x: M.happyMat.x, y: M.happyMat.y, size: M.happyMat.size, flip: false }, 170, { ease: 'in' }); mat.classList.add('land'); ctx.sfx('paw_pat'); };
    const runBack = async () => {
      loose(); mat.classList.remove('on'); h.view(t.runView); ctx.sfx('whoosh', { volume: .5 }); const mine = { x: M.happy.x, y: M.happy.y, size: M.happy.size, flip: W.x > M.happy.x };
      const far = dist(W, M.happy), n = go(mine, clamp(far * 1.5, 260, t.backMs), { ease: 'inOut', hop: far > 60 }); const token = moving; await n;
      if (drag || moving && moving !== token) return; W.flip = false; h.view('front'); h.act('joy');
    };
    ctx.frame(dt => {
      if (!drag) return; const k = 1 - Math.exp(-dt * 20), to = drag.to; W.x = mix(W.x, to.x, k); W.y = mix(W.y, to.y, k); W.size = deskSize(W);
      mat.classList.toggle('on', !!overMat());
    });
    const inBox = (p, it, pad) => Math.abs(p.x - it.x) < it.hw + pad && Math.abs(p.y - it.y) < it.hh + pad;
    const nearest = (p, r) => items.filter(i => !i.done && dist(p, i) < Math.max(r, i.hw)).sort((a, b) => dist(p, a) - dist(p, b))[0];
    const use = (it, p) => { start(); if (it.type === 'paper') pickPaper(it); else if (it.type === 'crumbs') sweep(it); else wiping = p; };
    ctx.pointer({
      down(p) {
        if (!playing) return false;
        const exact = items.filter(i => !i.done && inBox(p, i, 4)).sort((a, b) => dist(p, a) - dist(p, b))[0]; if (exact) return void use(exact, p);
        if (!onMat && h.hit(p.x, p.y)) { start(); moving = 0; const r = W.size; W.flip = false; drag = { p, off: { x: 0, y: r * .5 } }; const q = h.rect(); W.x = q.x + q.w / 2; W.y = q.y + q.h; drag.to = { x: p.x, y: p.y + r * .5 }; h.view('front'); h.act('step'); h.set({ speed: 2, shadow: 0 }); ctx.sfx('pickup');      // 被拎起来了，爪子还在空中踩。不用 held：那个动作带着两条人的手臂，缩到这么小会变成两根长杆
           if (!whined) { whined = true; ctx.bark('whimper', { act: false }); } return; }
        const it = nearest(p, t.tapRadius); if (it) return void use(it, p);
        wiping = p;
      },
      move(p) { if (!playing) return; if (drag) { drag.p = p; drag.to = { x: clamp(p.x, 40, 350), y: clamp(p.y + W.size * .5, 200, 838) }; } else if (wiping) { rub(wiping, p); wiping = p; } },
      up() { wiping = null; if (!drag) return; const ok = overMat(); drag = null; ok ? land() : runBack(); }
    });

    await ctx.opened;
    let steps = ctx.sfx('steps', { volume: .8 }); await ctx.narrate('S6.narr');

    // ---------- 十秒倒计时 ----------
    const count = el('div', 's6-count', ctx.front), num = el('b', '', count, String(Math.ceil(t.countMs / 1000)));
    ctx.hint('S6.hint', { y: 462, finger: 'rub', at: { x: items[1].x, y: items[1].y } }); playing = true;
    // 还没动手就不计时，一直停在这里，只听见走廊远处走几步停一停；一动手，脚步声正式逼近，数字开始往下掉
    if (ctx.debug.auto) await ctx.wait(400);
    else { (async () => { await steps.done; for (let n = 0; !started; n++) { if (n % 5) ctx.sfx(t.stepSound, { volume: t.farVolume }); await ctx.wait(n % 5 ? 620 : 1500); } })().catch(() => { }); await begun; }
    steps.stop(.2); steps = ctx.sfx('steps');                             // 十秒的脚步声和倒计时一起走
    let left = t.countMs, shown = Math.ceil(left / 1000), beat = 0; const THUMP = [.15, .9, 1.6, 2.25, 2.9, 3.7, 4.5, 5.1, 5.85, 6.5, 7.35, 8, 8.7, 9.45], allDone = () => onMat && items.every(i => i.done);
    await new Promise(done => ctx.frame(dt => {
      left -= dt * 1000; if (allDone()) left = Math.min(left, t.allDoneMs);
      if (beat < THUMP.length && t.countMs - left > THUMP[beat] * 1000) { beat++; jolt = Math.max(jolt, mix(3, .3, left / t.countMs)); }     // 脚步越近，地面震得越明显
      const n = Math.max(0, Math.ceil(left / 1000));
      if (n !== shown) { shown = n; num.textContent = n; num.className = ''; void num.offsetWidth; num.className = n <= 3 ? 't hot' : 't'; ctx.sfx('tick', { volume: n <= 3 ? 1 : .45, rate: n <= 3 ? 1.12 : 1 }); }
      if (left <= 0) { done(); return false; }
    }));

    // ---------- 时间到，门开，老板侧身走进来 ----------
    playing = false; wiping = null; ctx.hint.hide(); steps.stop(.2); num.className = 'end'; stats.leftover = items.length - stats.cleaned;
    if (drag) { const ok = overMat(); drag = null; ok ? land() : runBack(); }
    const rest = type => items.filter(i => !i.done && i.type === type);
    const flutter = (it, up, dx) => {       // 纸被带起来飘一下，落在旁边一点
      const x0 = it.x, r0 = it.r || 0, r1 = r0 + dx * .5; it.x += dx; it.r = r1; ctx.sfx('paper', { volume: .4 });
      return ctx.tween(900, (e, k) => { const a = S(PI * k); it.el.style.left = mix(x0, it.x, k) + 'px'; it.el.style.transform = 'translateY(' + -up * a + 'px) rotate(' + (mix(r0, r1, k) + S(k * PI * 3) * 13 * (1 - k)) + 'deg) scaleY(' + (1 + .25 * a) + ')'; }, 'linear');
    };
    ctx.sfx('door'); ctx.tween(200, k => { door.style.opacity = k; }, 'linear'); jolt = 5; h.look(330, 200);
    if (h.state.view === 'front' && !drag) h.act('idle');
    rest('paper').forEach((it, i) => ctx.wait(120 + i * 90).then(() => flutter(it, 26 + i * 8, i % 2 ? 8 : -9)));
    await ctx.wait(620); count.remove();

    // 老板。全程只换姿势和转关节，任何一截都不缩放。五种样子：side 侧身走路、turn 转身到一半、front 正面站着、half 蹲到一半，再加上后面握手用的蹲姿
    const B = M.boss, V = M.bossSide, boss = el('div', 's6-boss', wf), pct = v => (v * 100).toFixed(2) + '%', R2D = 180 / PI, one = (key, r, parent) => box(pic(key, '', parent), r[0], r[1], r[2], r[3]);
    const look = {}, face = (name, right) => { look[name].style.transform = 'translate(' + look[name].x + 'px,' + B.y + 'px)' + (right ? ' scaleX(-1)' : ''); };      // 图都朝左，要朝右就整张翻过来
    const stand = (name, x) => { const n = look[name] = el('div', 's6-look', boss); n.x = x; face(name); return n; };
    const side = stand('side', t.bossX + V.dx), front = stand('front', t.bossX), turn = stand('turn', t.bossX + 8), half = stand('half', t.bossX + 20);
    [B.foot.map(v => [(v - .5) * B.w, -8]), [[-36, -54], [44, -8]], [[-46, -50], [76, -8]]].forEach((ps, i) => ps.forEach(p => box(el('div', 's6-shade', [front, turn, half][i]), p[0], p[1], 120, 28)));
    box(pic('boss_legs', '', front), -B.w / 2, -B.h, B.w, B.h); one('boss_turn', V.turn, turn); one('boss_half', V.half, half);
    const show = name => { for (const k in look) look[k].classList.toggle('in', k === name); };

    // 侧身走路：躯干一层，两条腿各有大腿、小腿、鞋三层，共用一套图。踩在地上的脚钉死不动，膝盖弯多少由胯和脚的位置反算。坐标以落脚点为原点，朝前是负的 x
    const legs = [1, 0].map(far => { const g = el('div', 's6-leg' + (far ? ' far' : ''), side), sh = box(el('div', 's6-shade', g), 0, -8, 130, 26), o = { sh }; for (const k of ['shoe', 'shin', 'thigh']) { o[k] = one('boss_side_' + k, V.parts[k], g); } return o; });
    const torso = one('boss_side_torso', V.parts.torso, side), pin = (n, r, q) => { n.style.transformOrigin = (q[0] - r[0]) + 'px ' + (q[1] - r[1]) + 'px'; };
    legs.forEach(l => { pin(l.thigh, V.parts.thigh, V.hip); pin(l.shin, V.parts.shin, V.knee); pin(l.shoe, V.parts.shoe, V.ankle); }); pin(torso, V.parts.torso, V.hip);
    const vec = (p, q) => [q[0] - p[0], q[1] - p[1]], ang = v => Math.atan2(v[1], v[0]), len = v => Math.hypot(v[0], v[1]), rot = (v, a) => [v[0] * Math.cos(a) - v[1] * S(a), v[0] * S(a) + v[1] * Math.cos(a)];
    const T0 = vec(V.hip, V.knee), S0 = vec(V.knee, V.ankle), LT = len(T0), LS = len(S0), smooth = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
    const set = (n, from, to, a) => { n.style.transform = 'translate(' + (to[0] - from[0]).toFixed(2) + 'px,' + (to[1] - from[1]).toFixed(2) + 'px) rotate(' + (a * R2D).toFixed(2) + 'deg)'; };
    // 脚踩在离原点 u 的地方，a 是脚掌的角度：负的是脚跟抬起、绕前掌转，正的是脚尖翘起、绕脚跟转。返回脚踝的位置
    const ankleAt = (u, a) => { const c = a < 0 ? V.ball : V.heel, q = rot(vec(c, V.ankle), a); return [c[0] + q[0] - u, c[1] + q[1]]; };
    // plants 是每一次落脚的位置（朝前为正），头两个是起步前两只脚的位置，之后每过一拍落一次脚，左右交替
    const stride = async (dir, plants, ms, o) => {
      show('side'); face('side', dir > 0); const n = plants.length - 2, P = j => plants[j + 2], mid = Array.from({ length: n + 1 }, (_, i) => (P(i - 1) + P(i - 2)) / 2), slope = i => i <= 0 ? (o.rest0 ? 0 : mid[1] - mid[0]) : i >= n ? (o.rest1 ? 0 : mid[n] - mid[n - 1]) : (mid[i + 1] - mid[i - 1]) / 2;
      const bodyAt = q => { const i = Math.min(n - 1, Math.floor(q)), k = q - i, k2 = k * k, k3 = k2 * k; return (2 * k3 - 3 * k2 + 1) * mid[i] + (k3 - 2 * k2 + k) * slope(i) + (3 * k2 - 2 * k3) * mid[i + 1] + (k3 - k2) * slope(i + 1); };
      const footAt = (leg, q) => {
        let j = (leg + n) % 2 ? -1 : -2; while (j + 2 <= n - 1 && j + 3 <= q) j += 2;                 // 这只脚最近一次落在第 j 次
        const at = P(j), next = j + 2 <= n - 1 ? P(j + 2) : null, soft = j >= 0 && !(o.rest1 && j === n - 1) ? .2 * (1 - smooth((q - j - 1) / .16)) : 0; if (next == null || j + 1 > q) return { p: ankleAt(at, soft), a: soft, on: 1 };
        const land = j + 3, off = land - .86, big = Math.min(1, (next - at) / t.stride), from = Math.max(o.rest0 && j < 0 ? 0 : -9, off - .34), up = -.56 * big * smooth((q - from) / (off - from)); if (q < off) return { p: ankleAt(at, up || soft), a: up || soft, on: 1 };
        const k = (q - off) / (land - off), a1 = o.rest1 && j + 2 === n - 1 ? 0 : .2, p0 = ankleAt(at, -.56 * big), p1 = ankleAt(next, a1), e = smooth(k) * .7 + k * .3; return { p: [mix(p0[0], p1[0], e), mix(p0[1], p1[1], e) - S(PI * k) * 26 * big], a: mix(-.56 * big, a1, smooth(k * 1.15)), on: 0 };
      };
      const draw = q => {
        const u = bodyAt(q), f = [0, 1].map(i => footAt(i, q)), hx = V.hip[0] - u, reach = LT + LS - .3; let sum = Math.exp((V.hip[1] + .2) / .9); f.forEach(v => { const dx = v.p[0] - hx; if (v.on) sum += Math.exp((v.p[1] - Math.sqrt(Math.max(0, reach * reach - dx * dx))) / .9); });
        const hip = [hx, .9 * Math.log(sum)], go = clamp((bodyAt(Math.min(n, q + .05)) - u) / .05 / t.stride, 0, 1);      // 胯的高度以两只脚都够得着为准，一步一伏就是这么来的
        f.forEach((v, i) => { const l = legs[i], d = vec(hip, v.p), D = clamp(len(d), 60, LT + LS - .01), al = ang(d) + Math.acos(clamp((LT * LT + D * D - LS * LS) / (2 * LT * D), -1, 1)), knee = [hip[0] + LT * Math.cos(al), hip[1] + LT * S(al)]; set(l.thigh, V.hip, hip, al - ang(T0)); set(l.shin, V.knee, knee, ang(vec(knee, v.p)) - ang(S0)); set(l.shoe, V.ankle, v.p, v.a); l.sh.style.left = (v.p[0] - 40) + 'px'; l.sh.style.opacity = v.on ? 1 : .55; });
        set(torso, V.hip, hip, -.022 * go);
      };
      let q = 0, rate = 1, hold = 0, done = 0; draw(0); boss.classList.add('in');
      await new Promise(end => ctx.frame(dt => {
        hold = Math.max(0, hold - dt * 1000); rate += ((hold ? 0 : 1) - rate) * (1 - Math.exp(-dt * 22)); q = Math.min(n, q + dt * 1000 / ms * rate); draw(q);
        while (done < Math.floor(q + 1e-6)) hold = stepOn(side.x + dir * P(done++)) ? t.crunchPauseMs : 0;                       // 落脚对上一声脚步；踩到饼干渣愣一下
        if (q >= n) { end(); return false; }
      }));
    };
    const stepOn = ankle => {
      const x = ankle - 45; Game.assets.audio(t.stepSound) ? ctx.sfx(t.stepSound, { rate: t.stepRate, volume: t.stepVolume }) : ctx.sfx('paw_pat', { rate: .6, volume: t.stepVolume }); jolt = Math.max(jolt, 3);
      const pp = rest('paper').find(it => !it.hit && Math.abs(it.x - x) < 110 && it.y > 640); if (pp) { pp.hit = true; flutter(pp, 60, x > pp.x ? -16 : 14); }
      const c = rest('crumbs').find(it => !it.hit && Math.abs(it.x - x) < 90 && it.y > 730); if (!c) return false;
      c.hit = true; c.el.classList.add('crushed'); ctx.sfx('crunch'); jolt = 6; bits(c.x, c.y - 4, 14, { a: -PI / 2, spread: 2.6, v: 74, g: 60, r: 7, w: 90, colors: cookie }); return true;
    };
    const follow = ctx.frame(() => { if (h.state.view === 'front') h.look(clamp(t.bossX, 0, 390), 20); }), L = t.stride;
    ctx.sfx(t.stepSound, { rate: t.stepRate, volume: t.stepVolume * .8 }); await stride(-1, [-2 * L, -L, 0, 0], t.stepMs, { rest1: true });

    // 侧着脸看见红爪印，镜头顿一下
    const seen = rest('paw')[0];
    if (seen) { await camTo({ x: mix(195, seen.x, .35), y: mix(422, seen.y, .5), s: 1.13 }, 260, 'out'); rest('paw').forEach(i => i.el.classList.add('seen')); ctx.sfx('boing', { volume: .35 }); await ctx.wait(t.lookMs); await camTo(HOME, 340); }
    else await ctx.wait(260);
    const pivot = async list => { for (const [name, ms, right] of list) { face(name, right); show(name); if (ms) await ctx.wait(ms); } };
    ctx.sfx(t.stepSound, { rate: t.stepRate * 1.12, volume: t.stepVolume * .5 }); await pivot([['turn', t.turnMs], ['front', 200]]);

    const says = async (n, o, cls) => { const p = ctx.bossSay('S6.boss.l' + n, o); Game.ui.stage.querySelectorAll('.say.boss').forEach(e => e.classList.add(cls || 's6-above')); await ctx.vo('boss_l' + n, { ms: t.voMs['boss_l' + n] }); await p; };
    await says(1);

    // ---------- Happy 蹿到老板跟前坐下，抬爪，老板蹲下来和它握手 ----------
    follow(); h.look(null); const spot = M.happyBoss;
    while (moving) await ctx.wait(40);
    const a = Object.assign({}, W), b = onMat ? { x: 132, y: 706, size: 142 } : { x: 112, y: 712, size: 154 }; h.view(t.runView); W.flip = true; ctx.sfx('boing', { volume: .6 });      // 从桌上跳下来，或者从垫子上蹿出来
    await ctx.tween(onMat ? t.jumpMs * .8 : t.jumpMs, (e, k) => { W.x = mix(a.x, b.x, k); W.size = mix(a.size, b.size, k); W.y = mix(a.y, b.y, onMat ? k : k * k) - S(PI * k) * (onMat ? 26 : 46); }, 'linear'); ctx.sfx('paw_pat'); jolt = 3;
    wb.appendChild(boss);                     // 从这一刻起 Happy 在老板前面
    h.view('front'); h.act('idle'); await go({ x: spot.x, y: spot.y, size: spot.size, flip: true }, 300, { ease: 'out', hop: true });      // 整只翻过来：抬起来的是靠老板那边的爪子，尾巴在外侧
    ctx.sfx('paw_pat'); h.look(250, 60); const push = camTo(t.camera, t.camera.ms); await ctx.wait(260);
    h.act('pawUp'); ctx.sfx('squeak', { volume: .5 }); await ctx.wait(t.pawMs); await push;

    // 蹲着的老板：身体一层在 Happy 后面，上臂和前臂在它前面。上臂绕肩转，前臂绕肘转，两截长度都是定死的，手够到哪里全靠转
    // 真模型能报出抬着的爪子此刻的位置，蹲下的位置就按「手自然伸出去正好握住」来定；替身没有，用场景方给的位置
    const pawAt = () => { const p = h.anchor && h.anchor('pawR'); return p && isFinite(p.x) ? unmap(p) : null; }, paw = pawAt() || { x: spot.paw[0], y: spot.paw[1] };
    const Z = M.bossCrouch, sh = Z.shoulder, U0 = vec(sh, Z.elbow), LU = len(U0), LF = len(Z.grip), LP = len(Z.print), hand = [Z.elbow[0] + Z.grip[0], Z.elbow[1] + Z.grip[1]], zx = paw.x - hand[0], zy = paw.y - hand[1];
    const layer = world => { const n = box(el('div', 's6-low', world), zx, zy, Z.w, Z.h); n.style.transformOrigin = '62% ' + pct(Z.sole / Z.h); return n; }, low = layer(wb), fore = layer(wf);
    Z.feet.forEach(f => box(el('div', 's6-shade', low), f[0], f[1], 116, 26)); one('boss_crouch', [0, 0, Z.w, Z.h], low);
    const limb = (key, r) => { const n = box(el('div', 's6-limb', fore), -r[0], -r[1], r[2], r[3]); one(key, [0, 0, r[2], r[3]], n); n.style.transformOrigin = r[0] + 'px ' + r[1] + 'px'; return n; };
    const upper = limb('boss_upper', Z.upper), fist = limb('boss_fist', Z.fist), palm = limb('boss_palm', Z.palm); palm.classList.add('off');
    const print = ctx.paw(palm, { x: Z.palm[0] + Z.print[0], y: Z.palm[1] + Z.print[1], size: 25, rot: -66 });
    // 手臂的姿势就是两个角度：上臂的方向 u，前臂的方向 f。从手的位置反算，肘朝后朝下
    const solve = (x, y, n, off) => { const d = [x - sh[0], y - sh[1]], D = clamp(len(d), Math.abs(LU - n) + 1, LU + n - .5), u = ang(d) - Math.acos(clamp((LU * LU + D * D - n * n) / (2 * LU * D), -1, 1)), e = [sh[0] + LU * Math.cos(u), sh[1] + LU * S(u)]; let f = Math.atan2(y - e[1], x - e[0]) - off; if (f < 0) f += PI * 2; return { u, f }; };
    const FA = Z.fistAxis / R2D, PA = Z.palmAxis / R2D, arm = { u: 0, f: 0 };
    const poseArm = q => { Object.assign(arm, q); const e = [sh[0] + LU * Math.cos(q.u), sh[1] + LU * S(q.u)], put = (n, p, a) => { n.style.transform = 'translate(' + p[0].toFixed(2) + 'px,' + p[1].toFixed(2) + 'px) rotate(' + (a * R2D).toFixed(2) + 'deg)'; }; put(upper, sh, q.u - ang(U0)); put(fist, e, q.f - FA); put(palm, e, q.f - PA); };
    const swing = (to, ms) => { const from = Object.assign({}, arm); return ctx.tween(ms, k => poseArm({ u: mix(from.u, to.u, k), f: mix(from.f, to.f, k) }), 'out'); };
    // 手沿一条弯路走，每一帧都由位置反算两个角度。伸出去和收回来都从 Happy 右侧绕，不从它脸前扫过
    const FO = ang(Z.grip) - FA, trail = (pts, ms, ease) => ctx.tween(ms, k => { const j = 1 - k, w = [j * j * j, 3 * j * j * k, 3 * j * k * k, k * k * k], at = i => pts.reduce((v, p, n) => v + p[i] * w[n], 0); poseArm(solve(at(0), at(1), LF, FO)); }, ease);
    const tuck = solve(t.tuck[0], t.tuck[1], LF, FO), gripAt = (dx, dy) => solve(hand[0] + dx, hand[1] + dy, LF, FO), lean = d => { low.style.transform = fore.style.transform = 'rotate(' + d.toFixed(2) + 'deg)'; };      // lean：整个人绕脚底前倾、后仰，也只是转

    ctx.sfx('whoosh', { volume: .4, rate: .6 }); ctx.music(null);          // 配乐停住，留出安静
    await pivot([['turn', t.squatMs * .28], ['half', t.squatMs * .42]]); show(''); poseArm(tuck); lean(3); low.classList.add('in'); fore.classList.add('in'); jolt = Math.max(jolt, 2);
    await ctx.tween(200, k => lean(mix(3, 1.2, k)), 'out'); h.look(255, 330); await ctx.wait(t.handStopMs);
    await Promise.all([trail([t.tuck, [62, 402], [44, 462], hand], t.reachMs, 'inOut'), ctx.tween(t.reachMs, k => lean(1.2 * (1 - k)), 'inOut')]); ctx.sfx('paw_pat', { volume: .8 });
    const shaken = h.act('shakeHand'); let grip = true;
    if (pawAt()) { ctx.frame(() => { if (!grip) return false; const p = pawAt(); poseArm(gripAt(clamp(p.x - paw.x, -24, 24), clamp(p.y - paw.y, -36, 30))); }); await ctx.wait(t.shakeDelayMs + t.holdMs); }
    else await ctx.tween(t.shakeMs, (e, k) => { const v = -t.shakePx * S(PI * 4 * k - PI / 2) - t.shakePx; poseArm(gripAt(0, v * Math.min(1, k * 6, (1 - k) * 6))); }, 'linear');
    if (!pawAt()) await shaken; h.act('pawUp');                              // 接着举着，爪子一直在老板手里
    await ctx.wait(t.beatMs);                                             // 安静一拍

    await says(2, { y: map({ x: 0, y: zy }).y - t.sayUp }, 's6-below');          // 气泡在他头顶上方，箭头朝下指着他
    // 握完手，手松开收回来，边抬边摊开，低头一看：掌心多了一个红爪印。换手的那一刻肘和袖口都在原处
    grip = false; h.act('joy'); h.look(null); ctx.music('m_main'); const show2 = solve(t.palmAt[0], t.palmAt[1], LP, ang(Z.print) - PA);
    await trail([hand, [52, 462], [68, 392], [52, 326]], t.releaseMs, 'inOut'); fist.classList.add('off'); palm.classList.remove('off'); print.classList.add('new'); await swing(show2, t.releaseMs * .8); await ctx.wait(t.printMs);
    ctx.sfx('whoosh', { volume: .3, rate: .7 }); low.remove(); fore.remove(); await pivot([['half', t.squatMs * .42], ['turn', t.squatMs * .28], ['front', 420]]);      // 站起来
    await says(3);
    // 转过身，朝门口走出去
    camTo(HOME, 1100); side.x = t.bossX - V.dx; ctx.sfx(t.stepSound, { rate: t.stepRate * 1.12, volume: t.stepVolume * .5 }); await pivot([['turn', t.turnMs, true]]);
    const gone = stride(1, [0, 0, L * .85, L * 1.85, L * 2.85], t.stepMs * .94, { rest0: true });
    await ctx.wait(700); h.act('idle'); go({ x: 195, y: 806, size: 200 }, 460, { hop: true }).then(() => { h.act('joy'); }); await gone; boss.remove();

    // ---------- 群里炸了 ----------
    let y = 14; const posts = [], post = (body, from, wait) => { ctx.sfx('msg_in'); const n = ctx.notice(body, { from, y, ms: 0, wait, mark: false }); posts.push(n); y += n.el.offsetHeight + 8; };
    ctx.sfx('door', { volume: .6 }); ctx.tween(200, k => { door.style.opacity = 1 - k; }, 'linear'); await ctx.wait(300);
    post(ctx.text('S6.group.boss'), ctx.text('S5.boss.name')); await ctx.wait(t.noticeGapMs * 1.7);
    const cheer = ctx.text('S6.group.cheer'); for (let i = 0; i < cheer.length; i++) { const [who, what] = cheer[i].split('：'), end = i === cheer.length - 1; post(what, who, end); await ctx.wait(end ? 300 : t.noticeGapMs); }      // 最后一条出来以后，等你看完点一下
    const more = el('div', 's6-next', ctx.front); el('i', '', more);            // 群消息在顶上，点这里继续的示意放在底部，手指够得着。点画面任何地方都算
    ctx.sfx('cheer'); ctx.bark('double', { act: false });
    for (let i = 0; i < 14; i++) {                                         // 画面外的同事把文件抛上了天
      const p = pic('paper' + (1 + i % 3), 's6-rain', i % 3 ? wf : wb), w = 46 + Math.random() * 40, x = 10 + Math.random() * 350, v = 1500 + Math.random() * 900, sw = 20 + Math.random() * 34, ph = Math.random() * 6; p.style.width = w + 'px'; p.style.top = '-90px'; p.style.opacity = 0;
      ctx.wait(i * 90).then(() => { p.style.opacity = 1; return ctx.tween(v, (e, k) => { p.style.transform = 'translate(' + (x + S(k * 7 + ph) * sw) + 'px,' + k * 1000 + 'px) rotate(' + (S(k * 6 + ph) * 60) + 'deg) scaleY(' + (.55 + .45 * Math.cos(k * 9 + ph)) + ')'; }, 'linear'); }).then(() => p.remove());
    }
    await Promise.all([posts[posts.length - 1].tapped.then(() => { posts.forEach(n => n.close()); more.classList.add('bye'); }), ctx.wait(t.cheerMs)]);
  }
});
