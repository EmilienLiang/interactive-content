// 拔河过程连拍，看嘴和纸角有没有脱开：node qa/fix_flow/s2strip.cjs 输出目录
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), sleep = ms => new Promise(r => setTimeout(r, ms)), D = process.argv[2];
(async () => {
  const { b, p, log } = await open('?scene=S2&mute=1'); await p.waitForFunction(() => Game.happy.state.act === 'tug'); await sleep(700); let n = 0;
  const snap = () => p.screenshot({ path: D + '/strip' + n++ + '.png', clip: { x: 0, y: 420, width: 300, height: 300 } });
  await p.mouse.move(236, 560); await p.mouse.down(); for (let i = 0; i <= 9; i++) { await p.mouse.move(236 - i * 3, 560 - i * 12); await sleep(60); await snap(); } await p.mouse.up(); await sleep(150); await snap(); await snap();
  console.log(log.join('\n') || '没有报错'); await b.close();
})();
