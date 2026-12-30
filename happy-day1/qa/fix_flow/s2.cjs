// S2 咬纸角的四个状态：刚咬住、拖到一半、赢、输，各截一张全图和一张放大图。node qa/fix_flow/s2.cjs [前缀] [只跑 win 或 lose]
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
process.chdir(require('node:path').join(__dirname, '../..'));
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), tag = process.argv[2] || 'S2', only = process.argv[3];
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  for (const kind of only ? [only] : ['win', 'lose']) {
    const { b, p, log } = await open('?scene=S2&mute=1'), act = () => p.evaluate(() => Game.happy.state.act);
    const snap = async (n, y = 450) => { const f = path.join(__dirname, tag + '_' + n); await p.screenshot({ path: f + '.png' }); await p.screenshot({ path: f + '_zoom.png', clip: { x: 0, y, width: 300, height: 300 } }); };
    await p.waitForFunction(() => Game.happy.state.act === 'tug', null, { timeout: 20000 }); await sleep(250); await snap(kind + '1_bite'); await sleep(1200); await snap(kind + '2_wait', 540);
    if (kind === 'win') {
      for (let n = 0; n < 12 && await act() === 'tug'; n++) {
        await p.mouse.move(236, 480); await p.mouse.down(); for (let i = 0; i <= 14; i++) { await p.mouse.move(236 + i, 480 - i * 16); await sleep(30); if (n === 1 && i === 8) await snap('win3_half', 500); if (await act() !== 'tug') break; } await sleep(60);
        if (await act() !== 'tug') { await sleep(90); await snap('win4_release', 400); break; } await sleep(200); await p.mouse.up(); await sleep(260);
      }
      await sleep(700); await snap('win5_marks', 380); await p.mouse.up();
    } else {
      await p.mouse.move(236, 480); await p.mouse.down(); await sleep(60); await p.mouse.move(236, 455); await p.waitForFunction(() => document.querySelector('.s2-doc.torn'), null, { timeout: 30000 }); await sleep(60); await snap('lose3_rip', 480); await sleep(480); await snap('lose4_show', 480);
      await p.mouse.up(); await sleep(2300); await snap('lose5_after', 380);
    }
    console.log(kind, log.join('\n') || '没有报错'); await b.close();
  }
})().catch(e => { console.error(e); process.exit(1); });
