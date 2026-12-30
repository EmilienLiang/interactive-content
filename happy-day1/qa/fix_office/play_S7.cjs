// 模拟玩家玩 S7：node qa/fix_office/play_S7.cjs [照片类型，默认 front] [截图前缀]
const { open } = require('../../tools/shot.cjs'), path = require('node:path');
const type = process.argv[2] || 'front', tag = process.argv[3] || 'S7', out = n => path.join(__dirname, tag + '_' + n + '.png');
(async () => {
  const { b, p, log } = await open('?scene=S7'), t0 = Date.now(), shot = async n => { await p.screenshot({ path: out(n) }); console.log(((Date.now() - t0) / 1000).toFixed(1), n, await p.evaluate(() => JSON.stringify([Game.happy.state.view, Game.happy.state.act, Game.happy.rect(), Game.happy.anchor && Game.happy.anchor('nose'), Game.happy.anchor && Game.happy.anchor('top')]).replace(/(\.\d)\d+/g, '$1'))); };
  await p.evaluate(t => { Game.stats.photoType = t; }, type);
  for (let i = 0; i < 6; i++) { await p.waitForTimeout(330); await shot('00_hop' + i); }
  await p.waitForTimeout(700); await shot('01_hint');
  // 第一次：举上去，半路松手
  await p.mouse.move(200, 810); await p.mouse.down(); await p.mouse.move(200, 640, { steps: 8 }); await p.waitForTimeout(150); await shot('02_lift'); await p.mouse.up(); await p.waitForTimeout(250); await shot('03_fall'); await p.waitForTimeout(900);
  // 第二次：举进框里，中途晃出去一次，再举稳
  await p.mouse.move(190, 810); await p.mouse.down(); await p.mouse.move(195, 420, { steps: 14 }); await p.waitForFunction(() => document.querySelector('.s7-frame.hold')); await p.waitForTimeout(200); await p.mouse.move(195, 560, { steps: 4 }); await p.waitForTimeout(250); await shot('05_out'); console.log('掉出框后读条', await p.evaluate(() => document.querySelector('.s7-bar b').style.transform), '是否已判成功', await p.evaluate(() => !!document.querySelector('.s7-status.ok')));
  await p.mouse.move(200, 420, { steps: 6 }); await p.waitForTimeout(500); await shot('06_hold2'); await p.waitForFunction(() => document.querySelector('.s7-status.ok')); await p.waitForTimeout(120); await shot('07_ok'); await p.mouse.up();
  await p.waitForTimeout(900); await shot('08_card'); await p.waitForTimeout(600); await shot('09_match'); await p.waitForTimeout(1100); await shot('10_match2'); await p.waitForTimeout(6000); console.log('没点比对结果 6 秒后按钮还在', await p.evaluate(() => !!document.querySelector('.s7-tap'))); await p.mouse.click(195, 500);
  await p.waitForFunction(() => Game.happy.state.view === 'trot', null, { timeout: 15000 }); for (let i = 0; i < 7; i++) { await p.waitForTimeout(450); await shot('11_trot' + i); }
  await p.waitForFunction(() => document.querySelector('.narr')); await p.waitForTimeout(500); await shot('12_narr'); await p.mouse.click(195, 600);
  await p.waitForFunction(() => Game.current !== 'S7', null, { timeout: 20000 }); console.log('S7 总时长', (Date.now() - t0) / 1000);
  console.log(log.filter(l => !/GPU stall/.test(l)).join('\n') || '控制台没有警告和报错'); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
