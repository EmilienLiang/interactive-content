'use strict';
// S6 老板侧身进出、蹲下握手的连续截图：PAGE=dist/dev_fix_office.html node qa/fix_office/boss_v5.cjs 390x844 [1 全收拾并把 Happy 送回垫子，0 不收拾]
// 画面一格一格往前放：每走 n 毫秒（游戏里的时间）就停住截一张，所以不受机器快慢影响。伸手那一段逐帧量两截手臂的显示长度
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', MAT = process.argv[3] !== '0', pre = 'S6_v5_' + size + '_' + (MAT ? '收拾' : '不收拾') + '_';
(async () => {
  const { b, p, log } = await open('?scene=S6', size.split('x').map(Number)), u = (f, a) => p.waitForFunction(f, a, { timeout: 60000, polling: 30 }), only = (process.env.ONLY || '').split(',').filter(Boolean), shot = async n => { if (!only.length || only.includes(n)) await p.screenshot({ path: path.join(__dirname, (only.length ? pre.replace('v5', process.env.TAG) : pre) + n + '.png') }); };      // ONLY=07握住低,10亮爪印 TAG=v5b 只截这几张，文件名换成这个标记
  const at = (x, y) => p.evaluate(([x, y]) => [Game.ui.x + x * Game.ui.scale, Game.ui.y + y * Game.ui.scale], [x, y]), tap = async (x, y) => p.mouse.click(...await at(x, y)), move = async (x, y, steps) => p.mouse.move(...await at(x, y), { steps: steps || 1 });
  await p.evaluate(() => { const raf = window.requestAnimationFrame.bind(window); window.__q = []; window.requestAnimationFrame = f => window.__hold ? (window.__q.push(f), 0) : raf(f);
    window.__go = () => { window.__hold = false; window.__q.splice(0).forEach(f => raf(f)); };
    window.__until = (cond, max) => new Promise((ok, bad) => { const t0 = Game.time.now, w0 = performance.now(), f = () => { let hit = false; try { hit = cond(t0); } catch (e) { } if (hit) { window.__hold = true; return ok(Game.time.now - t0); } if (performance.now() - w0 > (max || 20000)) return bad(new Error('没等到：' + cond)); raf(f); }; window.__go(); raf(f); }); });
  const until = c => p.evaluate('window.__until(' + c + ')'), step = ms => until('t0 => Game.time.now - t0 >= ' + ms), film = async (name, n, ms) => { for (let i = 1; i <= n; i++) { await shot(name + i); await step(ms); } }, on = s => '() => !!document.querySelector(' + JSON.stringify(s) + ')', look = i => '() => document.querySelectorAll(".s6-boss .s6-look")[' + i + '].classList.contains("in") && document.querySelector(".s6-boss").classList.contains("in")';
  await u(() => document.querySelector('.narr')); await p.waitForTimeout(500); await tap(195, 600); await u(() => document.querySelector('.s6-count')); await p.waitForTimeout(400);
  if (MAT) {
    await move(118, 270); await p.mouse.down(); await move(150, 450, 6); await move(108, 540, 6); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(350);
    const todo = await p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), paw: !!e.querySelector('.paw') })));
    for (const i of todo) if (i.paw) { await move(i.x - 30, i.y); await p.mouse.down(); for (let k = 0; k < 9; k++) await move(i.x + (k % 2 ? -34 : 34), i.y + k, 5); await p.mouse.up(); } else { await tap(i.x, i.y); await p.waitForTimeout(90); }
    console.log('收拾了', await p.evaluate(() => Game.stats.cleaned), '处');
  } else await tap(300, 560);
  // 走路时逐帧记：每只鞋平踩在地上时的位置，应该一动不动
  await until(look(0)); await p.evaluate(async () => { window.__walk = [[], []]; const L = [...document.querySelectorAll('.s6-leg')].map(g => g.querySelector('img'));
    const at = n => { const m = /translate\(([-\d.]+)px, ?([-\d.]+)px\) rotate\(([-\d.]+)deg\)/.exec(n.style.transform); return m && m.slice(1).map(Number); };
    Game.time.frame(() => { if (!document.querySelector('.s6-boss')) return false; if (document.querySelector('.s6-boss .s6-look').classList.contains('in')) L.forEach((l, i) => { const a = at(l); if (a) window.__walk[i].push(a); }); }); });
  await film('01进门', 12, 110);
  await until(look(2)); await shot('02转身'); await until(on('.say.boss')); await step(500); await shot('03站定说话');
  await until('() => /run/.test(Game.happy.state.view)'); await film('过程跑过来', 4, 150);
  await until('() => Game.happy.state.act === "pawUp"'); await step(420); await shot('04抬爪');
  await until(look(2)); await shot('05蹲下a'); await until(look(3)); await shot('05蹲下b'); await until(on('.s6-low.in')); await shot('05蹲下c'); await step(200); await shot('05蹲下d');
  // 两截手臂各放两个看不见的记号，量它们在屏幕上的距离
  await p.evaluate(() => { const L = [...document.querySelectorAll('.s6-limb')], dot = (n, x, y) => { const d = document.createElement('i'); d.style.cssText = 'position:absolute;width:0;height:0;left:' + x + 'px;top:' + y + 'px'; n.appendChild(d); return d; };
    window.__arm = L.map((n, i) => { const o = n.style.transformOrigin.split(' ').map(parseFloat); return [dot(n, o[0], o[1]), dot(n, i ? o[0] - 97 : o[0] - 51, i ? o[1] + (i === 1 ? 89 : 2) : o[1] + 132)]; }); window.__len = [];
    const s = Game.ui.scale, q = d => { const r = d.getBoundingClientRect(); return [r.left, r.top]; }; Game.time.frame(() => { if (!document.querySelector('.s6-low.in')) return false; window.__len.push([Game.happy.state.act, ...window.__arm.map(([a, b]) => { const x = q(a), y = q(b); return +(Math.hypot(x[0] - y[0], x[1] - y[1]) / s).toFixed(2); })]); }); });
  await film('06伸手', 10, 75);
  const y = up => "() => { const s = window.__s = window.__s || {}, y = Game.happy.anchor('pawR').y, r = s.a != null && s.b != null && (" + up + " ? s.b < s.a && y >= s.b : s.b > s.a && y <= s.b); s.a = s.b; s.b = y; return r; }";
  await until('() => Game.happy.state.act === "shakeHand"'); await step(600); await until(y(true)); await shot('07握住高'); await until(y(false)); await shot('07握住低');
  await until(on('.say.boss')); await step(500); await shot('08说话'); await until('() => Game.happy.state.act === "joy"'); await film('09松手', 7, 90);
  await step(600); await shot('10亮爪印'); await until(look(3)); await shot('11站起a'); await until(look(2)); await shot('11站起b'); await until(look(1)); await shot('11站起c');
  await until(on('.say.boss')); await step(400); await shot('12第三句'); await until(look(2)); await shot('13转身'); await until(look(0)); await film('14走出去', 11, 110); await until(on('.notice')); await step(300); await shot('15老板走了');
  const slip = await p.evaluate(() => window.__walk.map(w => { let max = 0, n = 0, run = []; const end = () => { if (run.length > 3) { n++; max = Math.max(max, Math.max(...run) - Math.min(...run)); } run = []; }; w.forEach((a, i) => { if (Math.abs(a[2]) < .01 && Math.abs(a[1]) < .01) run.push(a[0]); else end(); }); end(); return [n, +max.toFixed(2)]; }));
  console.log('平踩在地上的脚：左右各', slip.map(s => s[0] + ' 段，最多移动 ' + s[1] + 'px').join('；'));
  const len = await p.evaluate(() => window.__len), sum = i => [...new Set(len.map(v => v[i]).filter(Boolean))].sort((a, b) => a - b); console.log('量了', len.length, '帧；上臂', sum(1).join(' '), '；握着的前臂', sum(2).join(' '), '；摊开的前臂', sum(3).join(' '));
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(String(e).slice(0, 600)); process.exit(1); });
