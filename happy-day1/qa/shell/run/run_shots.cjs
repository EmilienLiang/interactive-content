// 截跑步姿势的不同相位：S3 满屋跑、S6 跑向老板。node qa/shell/run/run_shots.cjs
const { open } = require('../../../tools/shot.cjs'), path = require('path');
const st = p => p.evaluate(() => { const s = Game.happy.state || {}; return { view: s.view, x: Math.round(s.x), y: Math.round(s.y), size: Math.round(s.size), flip: s.flip, speed: s.speed, scene: Game.current }; });
(async () => {
  { const { b, p, log } = await open('?scene=S3'); await p.waitForSelector('.narr', { timeout: 8000 }).catch(() => { });
    for (let i = 0; i < 6 && await p.$('.narr'); i++) { await p.mouse.click(195, 700); await p.waitForTimeout(500); }
    const btn = await p.evaluate(() => { const e = document.querySelector('.s3-talk, .s3-btn, [class*=talk]'); const r = e && e.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : [195, 760]; });
    await p.mouse.move(...btn); await p.mouse.down(); let n = 0; const t0 = Date.now();
    while (n < 7 && Date.now() - t0 < 25000) { const s = await st(p); if (/^run/.test(s.view)) { await p.screenshot({ path: path.join(__dirname, 'S3_' + n + '.png') }); console.log('S3', n, JSON.stringify(s)); n++; await p.waitForTimeout(170); } else await p.waitForTimeout(30); }
    await p.mouse.up(); console.log(log.join('\n') || '无报错'); await b.close(); }
  { const { b, p, log } = await open('?scene=S6'); let n = 0; const t0 = Date.now(); let on = false;
    while (n < 9 && Date.now() - t0 < 60000) { if (await p.$('.narr')) { await p.mouse.click(195, 830); await p.waitForTimeout(300); continue; } const s = await st(p); if (/^run/.test(s.view)) { await p.screenshot({ path: path.join(__dirname, 'S6_' + n + '.png') }); console.log('S6', n, JSON.stringify(s)); n++; } else if (n && s.view === 'front') { await p.screenshot({ path: path.join(__dirname, 'S6_after.png') }); break; } else await p.waitForTimeout(15); }
    console.log(log.join('\n') || '无报错'); await b.close(); }
})();
