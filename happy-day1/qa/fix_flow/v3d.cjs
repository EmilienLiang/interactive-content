// 要点一下的通知放到底部以后：S2 结尾、S3 落地和结尾、S6 群消息。node qa/fix_flow/v3d.cjs [宽x高] [只跑哪几个环节]
process.chdir(require('node:path').join(__dirname, '../..')); process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), size = process.argv[2] || '390x844', only = (process.argv[3] || 'S2,S3,S6').split(','), sleep = ms => new Promise(r => setTimeout(r, ms));
const info = p => p.evaluate(() => { const k = Game.ui.scale, X = Game.ui.x, Y = Game.ui.y, f = r => r && [r.left, r.top, r.right, r.bottom].map((v, i) => Math.round((v - (i % 2 ? Y : X)) / k)), h = Game.happy, r = h.rect(), q = s => document.querySelector(s), a = n => { const v = h.anchor(n); return [Math.round(v.x), Math.round(v.y)]; }; const n = q('.notice-wait .notice'), b = q('.s3-hold'), g = q('.s6-next');
  return JSON.stringify({ 通知: n && f(n.getBoundingClientRect()), 屏幕底边: Math.round((innerHeight - Y) / k), 示意: g && f(g.getBoundingClientRect()), 讲课按钮透明度: b && getComputedStyle(b).opacity, Happy: [r.x, r.y, r.x + r.w, r.y + r.h].map(Math.round), 嘴: a('mouth'), 右爪: a('pawR'), 三角: document.querySelectorAll('.notice .next').length, 气泡: [...document.querySelectorAll('.woof')].map(e => e.textContent) }); });
(async () => {
  for (const id of only) {
    const { b, p, log } = await open('?scene=' + id + '&mute=1', size.split('x').map(Number)), G = await p.evaluate(() => [Game.ui.x, Game.ui.y, Game.ui.scale]), X = (x, y) => [G[0] + x * G[2], G[1] + y * G[2]], move = (x, y, o) => p.mouse.move(...X(x, y), o), see = (s, ms = 60000) => p.waitForSelector(s, { timeout: ms, state: 'attached' }), snap = n => p.screenshot({ path: path.join(__dirname, 'v3d_' + n + '_' + size + '.png') });
    await p.evaluate(() => { window.BARKS = []; const k = Game.audio.barkKey; Game.audio.barkKey = n => { BARKS.push(n); return k(n); }; });
    if (id === 'S2') {
      await p.waitForFunction(() => Game.happy.state.act === 'tug', null, { timeout: 20000 }); for (let n = 0; n < 14 && await p.evaluate(() => Game.happy.state.act === 'tug'); n++) { await move(230, 480); await p.mouse.down(); for (let i = 0; i <= 14; i++) { await move(230 + i, 480 - i * 16); await sleep(25); } await sleep(150); await p.mouse.up(); await sleep(200); }
      await see('.s2-pad.call'); await p.click('.s2-pad'); await see('.s2-sign.call'); await p.click('.s2-sign'); await see('.s2-stop'); await sleep(1500); await p.click('.s2-stop'); await see('.notice-wait'); await sleep(150); await snap('S2_升起中'); await sleep(700); await snap('S2_通知');
    } else if (id === 'S3') {
      await sleep(1500); await move(195, 776); await p.mouse.down(); const title = t => p.waitForFunction(q => (document.querySelector('.s3-slide:last-child h4') || {}).textContent === q, t, { timeout: 90000, polling: 50 });
      await title('第三条'); await see('.s3-screen.glitch'); await p.mouse.up(); const r = await p.evaluate(() => { const r = Game.happy.rect(); return [r.x + r.w / 2, r.y + r.h / 2]; }); await p.touchscreen.tap(...X(...r)); await sleep(400); await move(195, 776); await p.mouse.down();
      await title('第五条'); await p.waitForFunction(() => Game.happy.state.act === 'joy', null, { polling: 16, timeout: 60000 }); await sleep(420); await snap('S3_落地坐好'); console.log('S3 落地', await info(p)); await see('.notice-wait'); await p.mouse.up(); await sleep(850); await snap('S3_通知');
    } else {
      await see('.narr'); await sleep(900); await p.touchscreen.tap(...X(195, 740)); await see('.s6-count'); await sleep(900); const it = await p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => [parseFloat(e.style.left), parseFloat(e.style.top)])); await p.touchscreen.tap(...X(...it[0]));
      await see('.notice-wait', 120000); await sleep(250); await snap('S6_示意弹出'); await sleep(1300); await snap('S6_群消息'); await sleep(2500); await snap('S6_群消息晚一点');
    }
    console.log(id, size, await info(p)); await p.touchscreen.tap(...X(195, 740)); await sleep(130); await snap(id + '_收走中'); await p.waitForFunction(() => !document.querySelector('.notice-wait'), null, { timeout: 3000 }); await sleep(100); console.log('  点一下收走了，叫声：' + await p.evaluate(() => BARKS.join(' ')) + '；' + (log.filter(l => !/GPU|GL Driver/.test(l)).join('\n') || '没有报错')); await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
