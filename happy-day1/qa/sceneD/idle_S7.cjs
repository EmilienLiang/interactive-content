// S7 完全不操作（正常速度），看兜底：node qa/sceneD/idle_S7.cjs
const { open } = require('./shot.cjs'), path = require('node:path');
(async () => { const { b, p, log } = await open('?scene=S7'), t0 = Date.now(), T = () => ((Date.now() - t0) / 1000).toFixed(1);
  await p.waitForFunction(() => Game.happy.state.act === 'held', null, { timeout: 40000 }); console.log('自动托举', T()); await p.waitForTimeout(700); await p.screenshot({ path: path.join(__dirname, 'S7idle_lift.png') });
  await p.waitForFunction(() => document.querySelector('.s7-status.ok'), null, { timeout: 20000 }); console.log('打卡成功', T()); await p.waitForTimeout(400); await p.screenshot({ path: path.join(__dirname, 'S7idle_ok.png') });
  await p.waitForFunction(() => Game.current === 'E', null, { timeout: 40000 }); console.log('进入报告页', T()); console.log(log.filter(l => !/GPU/.test(l)).join('\n') || '无报错'); await b.close(); })().catch(e => { console.error(e); process.exit(1); });
