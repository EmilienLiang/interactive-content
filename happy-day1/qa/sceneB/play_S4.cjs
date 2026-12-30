'use strict';
// 模拟玩家玩 S4：先直接提交，再几次往低分拖，最后提交，关键时刻截图。node qa/sceneB/play_S4.cjs [截图前缀]
const path = require('node:path'), { open } = require('./shot.cjs'), name = process.argv[2] || 'S4', sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S4&mute=1'), t0 = Date.now(), shot = n => p.screenshot({ path: path.join(__dirname, name + '_' + n + '.png') });
  const info = async tag => console.log(tag, await p.evaluate(() => [document.querySelector('.s4-num').textContent, JSON.stringify({ e: Game.stats.examScore, f: Game.stats.failTries }), Game.happy.state.act, document.querySelector('.s4-btn').disabled].join(' ')));
  const box = await p.evaluate(() => { const r = document.querySelector('.s4-track').getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; }), X = v => box.x + box.w * v / 100;
  const cur = () => p.evaluate(() => +document.querySelector('.s4-num').textContent), drag = async (to, stop) => { const a = await cur(); await p.mouse.move(X(a), box.y); await p.mouse.down(); for (let i = 1; i <= 14; i++) { await p.mouse.move(X(a + (to - a) * i / 14), box.y); await sleep(35); } if (stop) await stop(); await p.mouse.up(); };
  await sleep(200); await shot('1_open'); await sleep(1900); await shot('2_hint');
  await drag(45, async () => { await sleep(500); await shot('3_drag45'); }); await sleep(250); await shot('4_beg'); await sleep(450); await shot('5_spring'); await sleep(1500); await info('第一次松手后'); await shot('6_pass60');
  await drag(20, async () => { await sleep(700); await shot('7_drag20'); }); await sleep(2400); await info('第二次松手后');
  await drag(5); await sleep(2400); await info('第三次'); await drag(0); await sleep(2400); await info('第四次'); await shot('8_100'); await drag(30); await sleep(2400); await info('第五次');
  await drag(82); await sleep(300); await info('拖到 82'); await p.click('.s4-btn'); await sleep(420); await shot('9_stamp'); await sleep(900); await shot('10_after'); await sleep(1500); await shot('11_narr'); await info('提交后');
  console.log('用时 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒', log.filter(l => !/GL Driver/.test(l)).join('\n') || '控制台无报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
