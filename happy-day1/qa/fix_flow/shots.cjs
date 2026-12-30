// E 五种评语、S0 通知和登记表的截图：node qa/fix_flow/shots.cjs
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), sleep = ms => new Promise(r => setTimeout(r, ms)), f = n => path.join(__dirname, n + '.png');
(async () => {
  { const { b, p, log } = await open('?scene=S0&mute=1'); await p.waitForSelector('.notice'); await sleep(120); await p.screenshot({ path: f('S0_notice_in') }); await sleep(900); await p.screenshot({ path: f('S0_notice') });
    console.log(await p.evaluate(() => { const r = document.querySelector('.notice').getBoundingClientRect(); return '通知中心 ' + (r.left + r.width / 2) + ',' + (r.top + r.height / 2); }));
    await p.touchscreen.tap(195, 420); await p.waitForSelector('.s0-btn'); await sleep(600); await p.screenshot({ path: f('S0_form') }); await p.click('.s0-btn'); await p.waitForSelector('.narr'); await sleep(600); await p.screenshot({ path: f('S0_narr') }); console.log('S0', log.join('\n') || '没有报错'); await b.close(); }
  const S = { eat: { steals: 9 }, strict: { stops: 12, steals: 0 }, soft: { examScore: 100, steals: 0, stops: 0 }, lucky: { leftover: 9, steals: 0, stops: 0, examScore: 60 }, warm: { steals: 0, stops: 0, examScore: 60, leftover: 0 } };
  for (const k in S) { const { b, p, log } = await open('?scene=T&mute=1');
    await p.evaluate(s => { Object.assign(Game.stats, { steals: 1, stops: 4, extraPaws: 5, examScore: 90, recalls: 4, leftover: 3 }, s); Game.order.splice(1, Game.order.length - 2); }, S[k]); await p.click('.t-start'); await p.waitForFunction(() => Game.current === 'E' && document.querySelector('#veil').hidden); await sleep(2600); await p.screenshot({ path: f('E_' + k) });
    console.log(k, await p.evaluate(() => { const q = s => { const r = document.querySelector(s).getBoundingClientRect(); return s + ' ' + [r.top, r.bottom, r.width].map(Math.round); }; return [q('.e-card'), q('.e-share'), q('.e-again'), q('.e-sign'), '卡片内容溢出 ' + (document.querySelector('.e-card').scrollHeight - document.querySelector('.e-card').clientHeight)].join(' | '); }), log.join('\n')); await b.close(); }
})().catch(e => { console.error(e); process.exit(1); });
