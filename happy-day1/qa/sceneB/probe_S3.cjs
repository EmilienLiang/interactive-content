'use strict';
// 定点检查 S3 的几个瞬间：不理它让它吃到、正吃着被抓、咬线、叫醒、两根手指同时按。node qa/sceneB/probe_S3.cjs
const path = require('node:path'), { open } = require('./shot.cjs'), sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S3&mute=1'), shot = n => p.screenshot({ path: path.join(__dirname, 'S3x_' + n + '.png') }), until = (f, ms = 20000) => p.waitForFunction(f, null, { timeout: ms, polling: 16 });
  const tapDog = async (dy = .5) => { const q = await p.evaluate(() => Game.happy.rect()); await p.mouse.up(); await p.mouse.move(q.x + q.w / 2, q.y + q.h * dy); await p.mouse.down(); await sleep(30); await p.mouse.up(); }, hold = async () => { await p.mouse.move(195, 776); await p.mouse.down(); };
  await p.evaluate(() => { window.L = []; let last = ''; const t0 = performance.now(); Game.time.frame(() => { const s = Game.happy.state, h4 = document.querySelector('.s3-slide:last-child h4'), k = s.view + ' ' + s.act + ' ' + (h4 && h4.textContent) + ' ' + JSON.stringify([Game.stats.steals, Game.stats.stops]) + document.querySelector('#happy').dataset.layer; if (k !== last) { last = k; L.push(((performance.now() - t0) / 1000).toFixed(2) + ' ' + k); } }); });
  try {
  await sleep(1500); await hold(); await until(() => Game.happy.state.view === 'run'); await sleep(1500); await shot('01_run_ring'); await until(() => document.querySelector('#happy').dataset.layer === 'back'); await sleep(500); await shot('02_run_back');
  await until(() => Game.happy.state.view === 'eat'); await sleep(620); await shot('03_eat'); await sleep(500); await shot('03b_eat'); await tapDog(); await sleep(260); await shot('04_caught'); await sleep(520); await shot('05_caught2'); await sleep(300); await shot('06_slink');
  await until(() => Game.happy.state.view === 'creep' && Game.happy.state.facing === 'right'); await sleep(450); await shot('06b_creep'); await until(() => Game.happy.state.view === 'eat'); await sleep(1750); await p.mouse.up(); await shot('07_strut'); await until(() => Game.happy.state.act === 'tongue'); await sleep(250); await shot('08_smug'); await hold();
  await until(() => document.querySelector('.s3-screen.glitch')); await sleep(400); await shot('09_chew'); await sleep(1300); await shot('10_chew_ring'); await tapDog(); await sleep(120); await shot('11_letgo'); await hold();
  await until(() => Game.happy.state.act === 'sleep'); await sleep(800); await shot('12_sleep'); await tapDog(.7); await sleep(450); await shot('13_peek'); await sleep(400); await hold();
  await until(() => Game.happy.state.act === 'stamp'); await sleep(40); await shot('14_leap'); await sleep(140); await shot('15_smack'); await sleep(200); await shot('16_fall');
  } catch (e) { console.log(e.message); }
  if (process.argv[2]) console.log((await p.evaluate(() => L)).join('\n'));
  console.log(JSON.stringify(await p.evaluate(() => Game.stats)), log.filter(l => !/GL Driver/.test(l)).join('\n') || '控制台无报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
