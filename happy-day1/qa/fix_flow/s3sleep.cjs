// S3 趴下睡觉：记下每个时刻眼皮合了多少，「呼噜」什么时候出来，刚趴下和闭眼后各截一张。node qa/fix_flow/s3sleep.cjs [前缀]
process.chdir(require('node:path').join(__dirname, '../..')); process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), tag = process.argv[2] || 'v2_S3', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S3&mute=1'), title = t => p.waitForFunction(q => (document.querySelector('.s3-slide:last-child h4') || {}).textContent === q, t, { timeout: 90000, polling: 50 }), snap = n => p.screenshot({ path: path.join(__dirname, tag + '_' + n + '.png') });
  await sleep(1600); await p.mouse.move(195, 776); await p.mouse.down(); await title('第三条'); await p.waitForSelector('.s3-screen.glitch'); await p.mouse.up();
  const r = await p.evaluate(() => Game.happy.rect()); await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); await sleep(400); await p.mouse.move(195, 776); await p.mouse.down(); await title('第四条');
  await p.evaluate(() => { window.LOG = []; let t0 = 0, old = ''; const f = () => { const h = Game.happy, s = h.state.act === 'sleep', w = [...document.querySelectorAll('.woof')].some(e => e.textContent === '呼噜'); if (s && !t0) t0 = Game.time.now; if (t0) LOG.push([Math.round(Game.time.now - t0), +h.front.o.lidL.toFixed(2), +h.front.o.lidR.toFixed(2), w ? 1 : 0]); if (!t0 || Game.time.now - t0 < 2500) requestAnimationFrame(f); }; f(); });
  await p.waitForFunction(() => Game.happy.state.act === 'sleep', null, { polling: 16 }); await sleep(120); await snap('sleep1_刚趴下'); await p.waitForFunction(() => [...document.querySelectorAll('.woof')].some(e => e.textContent === '呼噜'), null, { polling: 16 }); await sleep(260); await snap('sleep2_闭眼后');
  const L = await p.evaluate(() => LOG), w = L.find(q => q[3]), c = [...L].reverse().find(q => q[0] <= (w ? w[0] : 1e9) && Math.min(q[1], q[2]) < .95); console.log('最后一次眼皮没闭严（不到 95%）在趴下后 ' + (c && c[0]) + ' 毫秒，「呼噜」在 ' + (w && w[0]) + ' 毫秒，那时眼皮 ' + (w && w[1] + ' ' + w[2])); console.log(log.join('\n') || '没有报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
