// 模拟玩家玩 S6：node qa/fix_office/play_S6.cjs [收几处，默认 6] [1 表示把 Happy 拖回垫子]
const { open } = require('../../tools/shot.cjs'), path = require('node:path');
const N = +(process.argv[2] || 6), MAT = process.argv[3] !== '0', tag = process.argv[4] || 'S6', out = n => path.join(__dirname, tag + '_' + n + '.png');
(async () => {
  const { b, p, log } = await open('?scene=S6'), t0 = Date.now(), shot = async n => { await p.screenshot({ path: out(n) }); console.log(((Date.now() - t0) / 1000).toFixed(1), n, await p.evaluate(() => JSON.stringify([Game.stats.cleaned, Game.stats.leftover, Game.happy.state.view, Game.happy.state.act]))); };
  const until = async (f, ms = 30000) => p.waitForFunction(f, null, { timeout: ms, polling: 30 });
  await shot('00_open'); await p.waitForTimeout(1200); await shot('01_narr'); await p.mouse.click(195, 760);
  await until(() => document.querySelector('.s6-count')); await p.waitForTimeout(500); await shot('02_hint');
  const at = () => p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => ({ x: +e.style.left.replace('px', ''), y: +e.style.top.replace('px', ''), t: e.querySelector('.paw') ? 'paw' : e.firstChild.src.length + '' })));
  const todo = (await at()); console.log(JSON.stringify(todo)); let done = 0; const T1 = Date.now();
  if (MAT) { await p.mouse.move(118, 270); await p.mouse.down(); await p.mouse.move(130, 480, { steps: 8 }); await p.waitForTimeout(80); await shot('03_drag'); await p.mouse.move(104, 690, { steps: 8 }); await p.waitForTimeout(150); await shot('04_overmat'); await p.mouse.up(); await p.waitForTimeout(350); }
  else { await p.mouse.move(118, 270); await p.mouse.down(); await p.mouse.move(300, 480, { steps: 8 }); await p.waitForTimeout(150); await p.mouse.up(); await p.waitForTimeout(200); await shot('03_back'); }
  for (const i of todo) {
    if (done >= N) break; done++;
    if (i.t === 'paw') { await p.mouse.move(i.x - 30, i.y); await p.mouse.down(); for (let k = 0; k < 8; k++) { await p.mouse.move(i.x + (k % 2 ? -34 : 34), i.y + k, { steps: 5 }); if (k === 2) await shot('05_rub' + done); } await p.mouse.up(); }
    else { await p.mouse.click(i.x, i.y); await p.waitForTimeout(160); await shot('06_tap' + done); await p.waitForTimeout(150); }
  }
  console.log('收拾用时', (Date.now() - T1) / 1000, '（含截图时间）', await p.evaluate(() => Game.stats.cleaned));
  await until(() => (e => !e || e.className.includes('hot') || e.className === 'end')(document.querySelector('.s6-count b'))); await shot('07_last3');
  await until(() => document.querySelector('.s6-boss.in')); await shot('08_door');
  for (let i = 0; i < 5; i++) { await p.waitForTimeout(420); await shot('09_walk' + i); }
  await until(() => document.querySelector('.say.boss')); await p.waitForTimeout(700); await shot('10_l1');
  await until(() => /run/.test(Game.happy.state.view)); for (let i = 0; i < 4; i++) { await p.waitForTimeout(190); await shot('11_run' + i); }
  await until(() => Game.happy.state.act === 'pawUp'); await p.waitForTimeout(500); await shot('12_paw');
  await until(() => document.querySelector('.s6-hand.in')); await p.waitForTimeout(150); await shot('arm2_0伸手'); await until(() => Game.happy.state.act === 'shakeHand'); for (let i = 0; i < 6; i++) { await shot(i === 3 ? 'arm2_1握住' : '13_shake' + i); await p.waitForTimeout(230); }
  await until(() => document.querySelector('.say.boss')); await p.waitForTimeout(500); await shot('14_l2');
  await until(() => Game.happy.state.act === 'joy'); await p.waitForTimeout(560); await shot('arm2_2松开留爪印'); await p.waitForTimeout(300); await shot('arm2_3收手');
  await p.waitForTimeout(500); await until(() => document.querySelector('.say.boss')); await p.waitForTimeout(500); await shot('16_l3');
  await until(() => document.querySelectorAll('.notice').length === 1, 60000); await shot('17_leave'); await p.waitForTimeout(3600); await shot('18_cheer'); await p.waitForTimeout(1300); await shot('19_cheer2');
  await p.waitForTimeout(6000); console.log('没点最后一条通知 6 秒后仍在', await p.evaluate(() => Game.current)); await shot('20_wait'); await p.mouse.click(195, 500); await until(() => Game.current !== 'S6'); console.log('S6 总时长', (Date.now() - t0) / 1000, JSON.stringify(await p.evaluate(() => Game.stats)));
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
