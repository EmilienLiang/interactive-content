// S3 第三版：咬线的站位、趴着睡觉、叫醒再睡、第五条坐着听、讲完跳下来。node qa/fix_flow/s3v3.cjs [前缀]
process.chdir(require('node:path').join(__dirname, '../..')); process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), tag = process.argv[2] || 'v3_s3', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S3&mute=1'), title = t => p.waitForFunction(q => (document.querySelector('.s3-slide:last-child h4') || {}).textContent === q, t, { timeout: 90000, polling: 50 }), snap = n => p.screenshot({ path: path.join(__dirname, tag + '_' + n + '.png') });
  const box = n => p.evaluate(n => { const h = Game.happy, r = h.rect(); return n + ' 脚底 ' + [h.p.x, h.p.y, h.p.size].map(v => Math.round(v)) + ' 身体左右 ' + Math.round(r.x) + ' 到 ' + Math.round(r.x + r.w); }, n).then(s => console.log(s));
  const hold = async on => { await p.mouse.move(195, 776); await p.mouse[on ? 'down' : 'up'](); }, tapDog = async () => { const r = await p.evaluate(() => Game.happy.rect()); await p.touchscreen.tap(r.x + r.w / 2, r.y + r.h / 2); };
  await sleep(1300); await snap('0_坐姿'); await box('坐姿'); await sleep(300); await hold(1); await title('第三条'); await p.waitForSelector('.s3-screen.glitch'); await sleep(500); await snap('1_咬线'); await box('咬线');
  await hold(0); await tapDog(); await sleep(400); await hold(1); await title('第四条');
  await p.waitForFunction(() => Game.happy.state.act === 'sleep', null, { polling: 16 }); await sleep(1200); await snap('2_睡觉'); await box('睡觉');
  await hold(0); await tapDog(); await sleep(700); await snap('3_叫醒'); await box('叫醒'); await sleep(2600); await box('又睡'); await hold(1);
  await title('第五条'); for (let i = 0; i < 4; i++) { await sleep(90); await snap('4_坐起' + i); } await box('坐起'); await sleep(1300); await snap('5_坐着听'); await box('第五条听课');
  // 讲完以后每帧记位置，另外连拍
  await p.evaluate(() => { window.LOG = []; const f = () => { const h = Game.happy; LOG.push([Math.round(Game.time.now), Math.round(h.p.x), Math.round(h.p.y), h.state.view, h.state.act, (document.querySelector('.s3-prog circle:last-child') || { style: {} }).style.strokeDashoffset]); if (!window.OFF) requestAnimationFrame(f); }; f(); });
  await p.waitForFunction(() => Game.happy.p.y !== 568, null, { polling: 8, timeout: 20000 }); for (let i = 0; i < 7; i++) { await snap('6_跳下' + i); await sleep(20); } await sleep(300); await snap('7_坐好'); await box('坐好');
  const L = await p.evaluate(() => { OFF = 1; return LOG; }), full = L.find(q => q[5] === '0'), jump = L.find(q => q[2] !== 568), land = L.find(q => q[4] === 'joy'); console.log('讲完到起跳 ' + (jump[0] - full[0]) + ' 毫秒，到坐好 ' + (land[0] - full[0]) + ' 毫秒');
  await sleep(1200); await snap('8_通知'); console.log('幕布上的爪印：' + await p.evaluate(() => document.querySelectorAll('.s3-screen .paw, .s3-screen img').length)); await hold(0);
  console.log(log.join('\n') || '没有报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
