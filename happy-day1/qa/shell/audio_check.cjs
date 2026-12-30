// 用成品包核对声音：每个键都能解码；配乐循环、切换；各类声音单独放时的输出峰值和均方根。node qa/shell/audio_check.cjs
const { open } = require('../../tools/shot.cjs');
(async () => { const { b, p, log } = await open(''); await p.mouse.click(195, 100); await p.waitForTimeout(1200);
  const r = await p.evaluate(async () => { const A = Game.audio, keys = Game.assets.audioKeys(), out = {}, wait = ms => new Promise(r => setTimeout(r, ms)); let bad = []; for (const k of keys) { const x = await A.load(k); if (!x || x.duration < .02) bad.push(k); else out[k] = x.duration.toFixed(2); }
    const meas = async ms => { let pk = 0, s = 0, n = 0; const t = performance.now(); while (performance.now() - t < ms) { const v = A.level(); pk = Math.max(pk, v); s += v * v; n++; await wait(16); } return { 峰值: +pk.toFixed(3), 峰值均方根: +Math.sqrt(s / n).toFixed(3) }; };
    const L = {}; L.主题曲 = [A.info(), await meas(2500)]; A.music('m_rush'); await wait(1600); L.忙乱曲 = [A.info(), await meas(2500)]; A.music('m_end'); await wait(1600); L.结尾曲 = [A.info(), await meas(2500)]; A.music(null); await wait(1800); L.静音 = await meas(400);
    for (const [k, bus] of [['bark1', 'bark'], ['bark_double', 'bark'], ['growl', 'bark'], ['stamp', 'sfx'], ['step1', 'sfx'], ['keys', 'sfx'], ['msg_in', 'sfx'], ['ui_tap', 'sfx'], ['boss_l1', 'vo'], ['steps', 'sfx']]) { const h = A.play(k, { bus }); L[k] = await meas(Math.min(1500, +out[k] * 1000)); h.stop(.05); await wait(150); }
    return { 总数: keys.length, 解码失败: bad, 时长: out, L }; });
  console.log(JSON.stringify(r, null, 1)); console.log(log.join('\n') || '无报错'); await b.close(); })();
