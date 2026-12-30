// 不自动往下过的实测：正常模式下走到每个等玩家的地方，什么都不碰等 40 秒，核对环节、统计数字、停留标志都没变，并截图。node qa/fix_flow/idle.cjs [只跑哪个环节]
process.env.PAGE = process.env.PAGE || 'dist/dev_fix_flow.html';
const { open } = require('../../tools/shot.cjs'), path = require('node:path'), sleep = ms => new Promise(r => setTimeout(r, ms)), only = process.argv[2], WAIT = +process.env.WAIT || 40000;
const runs = {
  async T(c) { await c.idle('开始按钮', '.t-start:not(:disabled)'); },
  async S0(c) {
    await c.see('.notice'); await c.idle('开头通知', '.notice:not(.bye)'); await c.tap(195, 600);
    await c.see('.s0-btn'); await c.idle('办理入职按钮', '.s0-btn:not(.bye)'); await c.p.click('.s0-btn'); await c.see('.narr'); await c.idle('旁白', '.narr:not(.bye)');
  },
  async S2(c) {
    await c.p.waitForFunction(() => Game.happy.state.act === 'tug'); await c.idle('抢合同没人按', () => Game.happy.state.act === 'tug' && !document.querySelector('.torn'));
    await c.p.mouse.move(236, 480); await c.p.mouse.down(); await sleep(400); await c.p.mouse.up(); const t0 = await c.now(); await c.see('.torn', 30000); console.log('S2 第一次按住之后 ' + Math.round(await c.now() - t0) + ' 毫秒判输');
    await c.see('.s2-pad.call'); await c.idle('印泥盒', '.s2-pad.call'); await c.p.click('.s2-pad'); await c.see('.s2-sign.call'); await c.idle('签字栏', '.s2-sign.call'); await c.p.click('.s2-sign');
    await c.see('.s2-stop'); await sleep(9000); await c.idle('乱按爪印（先放它按 9 秒）', '.s2-stop:not(.wait)'); await c.p.click('.s2-stop'); await c.see('.notice'); await c.idle('归档通知', '.notice:not(.bye)'); await c.tap(195, 600); await c.see('.narr'); await c.idle('旁白', '.narr:not(.bye)');
  },
  async S3(c) {
    const down = () => c.p.mouse.move(195, 776).then(() => c.p.mouse.down()), up = () => c.p.mouse.up(), title = t => c.p.waitForFunction(q => (document.querySelector('.s3-slide:last-child h4') || {}).textContent === q, t, { timeout: 60000 }), at = t => new Function("return document.querySelector('.s3-slide:last-child h4').textContent==='" + t + "'");
    const dog = async () => { const r = await c.p.evaluate(() => Game.happy.rect()); await c.tap(r.x + r.w / 2, r.y + r.h / 2); };
    await sleep(1600); await c.idle('封面', '.s3-slide.cover');
    await down(); await title('第一条'); await sleep(1500); await up(); await c.idle('第一条讲到一半松手', at('第一条'));
    await down(); await title('第二条'); await c.p.waitForFunction(() => Game.stats.steals === 1, null, { timeout: 20000 }); await up(); await sleep(6000); await c.idle('第二条偷吃一次以后松手', at('第二条'));
    await down(); await title('第三条'); await c.see('.s3-screen.glitch', 20000); await up(); await c.idle('第三条咬线', '.s3-screen.glitch'); await dog(); await sleep(400);
    await down(); await title('第四条'); await sleep(2200); await up(); await c.idle('第四条睡着', at('第四条')); await dog(); await sleep(400);
    await down(); await title('第五条'); await up(); await c.idle('第五条没按', at('第五条'));
    await down(); await c.see('.notice', 20000); await up(); await c.idle('讲完的通知', '.notice:not(.bye)'); await c.tap(195, 600); await c.see('.narr'); await c.idle('旁白', '.narr:not(.bye)');
  },
  async S4(c) {
    await c.see('.hint'); await c.idle('开场', '.s4-btn:not(.s4-sent)'); await c.p.click('.s4-btn'); await sleep(3500); await c.idle('弹到及格线以后', '.s4-btn:not(.s4-sent)'); await c.p.click('.s4-btn'); await c.see('.narr'); await c.idle('旁白', '.narr:not(.bye)');
  },
  async E(c) { await sleep(2500); await c.idle('重来', '.e-again'); await c.p.click('.e-again'); await c.p.waitForFunction(() => Game.current === 'S0', null, { timeout: 8000 }); console.log('E 点「重来」回到 S0'); }
};
(async () => {
  let bad = 0;
  await Promise.all(Object.keys(runs).filter(k => !only || k === only).map(async id => {
    const { b, p, log } = await open('?scene=' + id + '&mute=1'); let n = 0;
    await p.evaluate(() => { window.BARKS = []; const play = Game.audio.play; Game.audio.play = function (k, o) { if (o && o.bus === 'bark') BARKS.push(k); return play.apply(this, arguments); }; });
    const state = () => p.evaluate(() => ({ cur: Game.current, stats: JSON.stringify(Game.stats) })), ok = m => typeof m === 'string' ? p.evaluate(s => !!document.querySelector(s), m) : p.evaluate(m);
    const c = { p, tap: (x, y) => p.touchscreen.tap(x, y), now: () => p.evaluate(() => Game.time.now), see: (s, ms = 25000) => p.waitForSelector(s, { timeout: ms, state: 'attached' }),
      async idle(name, mark) { const a = await state(), g = await c.now(); await sleep(WAIT); const z = await state(), good = a.cur === z.cur && a.stats === z.stats && await ok(mark); if (!good) bad++; n++; await p.screenshot({ path: path.join(__dirname, 'idle_' + id + '_' + n + '.png') }); console.log((good ? '停住了 ' : '没停住 ') + id + ' ' + n + ' ' + name + '，游戏内过了 ' + ((await c.now() - g) / 1000).toFixed(1) + ' 秒' + (good ? '' : ' ' + a.stats + ' → ' + z.stats + ' ' + z.cur)); } };
    try { await runs[id](c); } catch (e) { bad++; console.log(id + ' 脚本中断：' + e.message.split('\n')[0]); await p.screenshot({ path: path.join(__dirname, 'idle_' + id + '_error.png') }); }
    console.log(id + ' 出过的叫声：' + (await p.evaluate(() => BARKS.join(' ')) || '无') + '；控制台：' + (log.join(' / ') || '没有报错')); await b.close();
  }));
  console.log(bad ? '有 ' + bad + ' 处不对' : '全部停住');
})();
