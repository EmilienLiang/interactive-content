'use strict';
// 边角情况：S3 两根手指同时按、S3 用替身跑、S4 在 0 分直接提交、S4 弹到一半又抓住。node qa/sceneB/edge.cjs
const { open } = require('./shot.cjs'), sleep = ms => new Promise(r => setTimeout(r, ms)), clean = log => log.filter(l => !/GL Driver/.test(l)).join('\n') || '控制台无报错';
(async () => {
  {
    const { b, p, log } = await open('?scene=S3&mute=1'), c = await p.context().newCDPSession(p), T = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
    const st = () => p.evaluate(() => [document.querySelector('.s3-hold').className, Game.stats.stops, document.querySelector('.s3-dots b').style.width].join(' | '));
    await sleep(1500); await T('touchStart', [[1, 195, 776]]); await p.waitForFunction(() => Game.happy.state.view === 'run' && Game.happy.rect().x > 60, null, { polling: 16 }); await sleep(250); console.log('按住时', await st());
    const q = await p.evaluate(() => Game.happy.rect()); await T('touchStart', [[1, 195, 776], [2, q.x + q.w / 2, q.y + q.h / 2]]); await sleep(60); await T('touchEnd', [[1, 195, 776]]); await sleep(200); console.log('第二根手指点狗之后（第一根还没松）', await st()); await sleep(600); console.log('再过 0.6 秒，进度应该没动', await st());
    await T('touchEnd', []); await T('touchStart', [[1, 195, 776]]); await sleep(300); console.log('重新按住', await st()); await T('touchCancel', []); await sleep(100); console.log('系统取消触摸后应该是松开', await st(), clean(log)); await b.close();
  }
  {
    const { b, p, log } = await open('?scene=S4&mute=1'), num = () => p.evaluate(() => document.querySelector('.s4-num').textContent + ' ' + JSON.stringify([Game.stats.examScore, Game.stats.failTries]) + ' ' + Game.current);
    await sleep(800); await p.click('.s4-btn'); await sleep(2200); console.log('0 分直接提交后', await num()); await sleep(3000); console.log('3 秒后仍停在这一环', await num());
    const x = v => p.evaluate(v => { const r = document.querySelector('.s4-track').getBoundingClientRect(); return [r.x + r.width * v / 100, r.y + 4]; }, v);
    await p.mouse.move(...await x(60)); await p.mouse.down(); await p.mouse.move(...await x(10), { steps: 8 }); await p.mouse.up(); await sleep(700); await p.mouse.move(...await x(70)); await p.mouse.down(); await p.mouse.move(...await x(88), { steps: 5 }); await p.mouse.up(); await sleep(300); console.log('弹到一半抓住拖到 88', await num());
    await p.click('.s4-btn'); await sleep(600); console.log('提交', await num(), await p.evaluate(() => !!document.querySelector('.stamp')), clean(log)); await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
