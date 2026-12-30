'use strict';
// S6 垫子和蹲下握手的截图：PAGE=dist/dev_fix_office.html node qa/fix_office/squat_v4.cjs 390x844 [1 全收拾并把 Happy 送回垫子，0 不收拾] [1 表示多截过程]
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', MAT = process.argv[3] !== '0', all = process.argv[4], pre = 'S6_v4_' + size + '_' + (MAT ? '收拾' : '不收拾') + '_';
(async () => {
  const { b, p, log } = await open('?scene=S6', size.split('x').map(Number)), u = (f, a) => p.waitForFunction(f, a, { timeout: 90000, polling: 16 }), shot = n => p.screenshot({ path: path.join(__dirname, pre + n + '.png') });
  const at = (x, y) => p.evaluate(([x, y]) => [Game.ui.x + x * Game.ui.scale, Game.ui.y + y * Game.ui.scale], [x, y]), tap = async (x, y) => p.mouse.click(...await at(x, y)), move = async (x, y, steps) => p.mouse.move(...await at(x, y), { steps: steps || 1 });
  // 把画面停住再截，截完接着走，过程里的瞬间才抓得准
  await p.evaluate(() => { const raf = window.requestAnimationFrame.bind(window); window.__q = []; window.__raf = raf; window.requestAnimationFrame = f => window.__hold ? (window.__q.push(f), 0) : raf(f);
    window.__when = cond => new Promise((done, bad) => { const s = {}, t0 = performance.now(), f = () => { if (cond(s)) { window.__hold = true; return done(); } if (performance.now() - t0 > 15000) return bad(new Error('没等到 ' + cond + '，此刻：' + JSON.stringify({ view: Game.happy.state, low: (document.querySelector('.s6-low') || {}).className, say: !!document.querySelector('.say.boss'), notice: document.querySelectorAll('.notice').length }))); raf(f); }; f(); }); });
  const go = () => p.evaluate(() => { window.__hold = false; window.__q.splice(0).forEach(f => window.__raf(f)); }), freeze = async (cond, n) => { await p.evaluate('window.__when(' + cond + ')'); await shot(n); await go(); };
  await u(() => document.querySelector('.narr')); await p.waitForTimeout(500); await tap(195, 600); await u(() => document.querySelector('.s6-count')); await p.waitForTimeout(500); await shot('01垫子全景');
  if (MAT) {
    await move(118, 270); await p.mouse.down(); await move(150, 450, 6); await move(108, 540, 6); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(450); await shot('02Happy在垫子上');
    const todo = await p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), paw: !!e.querySelector('.paw') })));
    for (const i of todo) if (i.paw) { await move(i.x - 30, i.y); await p.mouse.down(); for (let k = 0; k < 9; k++) await move(i.x + (k % 2 ? -34 : 34), i.y + k, 5); await p.mouse.up(); } else { await tap(i.x, i.y); await p.waitForTimeout(90); }
    console.log('收拾了', await p.evaluate(() => Game.stats.cleaned), '处');
  } else await tap(300, 560);
  await u(() => document.querySelector('.s6-boss.in')); if (all) for (let i = 0; i < 5; i++) { await p.waitForTimeout(330); await shot('过程走' + i); }
  await u(() => document.querySelector('.say.boss')); await p.waitForTimeout(600); await shot('03老板站定');
  await u(() => /run/.test(Game.happy.state.view)); if (all) for (let i = 0; i < 5; i++) { await p.waitForTimeout(230); await shot('过程让' + i); }
  await u(() => Game.happy.state.act === 'pawUp'); await p.waitForTimeout(350); await shot('04抬爪');
  await freeze("() => { const m = /scaleY\\(([\\d.]+)/.exec(document.querySelector('.s6-boss').style.transform); return m && +m[1] < .985; }", '05蹲下过渡a');
  await freeze("() => document.querySelector('.s6-low.in')", '05蹲下过渡b');
  await p.waitForTimeout(170); if (all) await shot('过程伸手');
  const y = up => "s => { const y = Game.happy.anchor('pawR').y, r = Game.happy.state.act !== 'shakeHand' || s.a != null && s.b != null && (" + up + " ? s.b < s.a && y >= s.b : s.b > s.a && y <= s.b); s.a = s.b; s.b = y; return r; }";
  await u(() => Game.happy.state.act === 'shakeHand'); await p.waitForTimeout(640); await freeze(y(true), '06握住高'); await freeze(y(false), '06握住低');
  await u(() => document.querySelector('.say.boss')); await p.waitForTimeout(600); await shot('07说话');
  await u(() => Game.happy.state.act === 'joy'); if (all) for (let i = 0; i < 2; i++) await shot('过程松' + i);
  await u(() => document.querySelector('.s6-palm.in')); if (all) await shot('过程摊开'); await p.waitForTimeout(800); await shot('08亮爪印');
  await freeze("() => document.querySelector('.s6-boss.in')", '09站起来a'); await p.waitForTimeout(260); await shot('09站起来b');
  await u(() => document.querySelector('.say.boss') && !document.querySelector('.s6-low')); await p.waitForTimeout(500); await shot('10第三句'); await p.waitForTimeout(3600); if (all) await shot('过程离开');
  await u(() => document.querySelectorAll('.notice').length >= 1); await p.waitForTimeout(300); await shot('11老板走了');
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
