// 配乐响度快测（v3b）：跳到邀请卡（大堂场景，配乐 mystery 在放、没有配音），先量 10 秒纯配乐，
// 再手动放一句 Spring 的配音（f05）量配音期间配乐被压下去多少；最后点接受邀请，比较前后配乐的增益和响度。两种各量一次：默认（打包了乐曲文件就放文件）和 ?music=synth。
// 数值是各总线（配音 / 配乐 / 环境声）输出的 RMS，单位 dBFS；配音只取 −45 dBFS 以上的时刻（去掉句中停顿）。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__probe
async (page) => {
  const base = page.url().split('?')[0], out = {};
  const db = v => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const mode of ['default']) {
    await page.goto(base + '?at=invite' + (mode === 'synth' ? '&music=synth' : '') + '&v=' + Date.now());
    await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 40000 }); await page.waitForTimeout(300); await page.click('#stGo');
    await page.waitForFunction(() => !document.getElementById('invite').hidden, null, { timeout: 40000 });
    await page.waitForTimeout(4000);   // 配乐淡入 2 秒，再多等一会儿
    const sample = (ms) => page.evaluate(ms => new Promise(res => { const a = window.__fh.audio, rows = []; const id = setInterval(() => { const m = a.meterBus(); rows.push([m.vo, m.music, m.amb]); }, 50); setTimeout(() => { clearInterval(id); res(rows); }, ms); }), ms);
    const alone = await sample(24000);   // 两轮多，含留白
    const info = await page.evaluate(() => window.__fh.audio.musicInfo());
    const vo = await page.evaluate(async () => { const a = window.__fh.audio, r = await a.playVO('f05'); const rows = []; const id = setInterval(() => { const m = a.meterBus(); rows.push([m.vo, m.music, m.amb]); }, 50); await r.done; clearInterval(id); return { dur: r.dur, rows }; });
    const pw = (rows, k) => Math.sqrt(rows.reduce((s, r) => s + r[k] * r[k], 0) / Math.max(1, rows.length));
    const gated = vo.rows.filter(r => r[0] > Math.pow(10, -45 / 20)).slice(4, -2);
    out[mode] = { music: info, alone: { music: db(pw(alone, 1)), amb: db(pw(alone, 2)), musicMin: db(Math.min.apply(null, alone.map(r => r[1]))), musicMax: db(Math.max.apply(null, alone.map(r => r[1]))) },
      underVoice: { voDur: +vo.dur.toFixed(2), voice: db(pw(gated, 0)), music: db(pw(gated, 1)), amb: db(pw(gated, 2)), gap: +(db(pw(gated, 0)) - db(pw(gated, 1))).toFixed(1) } };
    out[mode].alone.gapToVoice = +(out[mode].underVoice.voice - out[mode].alone.music).toFixed(1);
    // 接受邀请前后：配乐的增益（曲子自己的增益节点和配乐总线）和 8 秒的平均响度
    await page.waitForTimeout(3000); const before = await page.evaluate(() => window.__fh.audio.musicInfo()); const winB = await sample(8000);
    await page.click('#ivYes'); await page.waitForFunction(() => !document.getElementById('final').hidden, null, { timeout: 20000 }); await page.waitForTimeout(3000);
    const after = await page.evaluate(() => window.__fh.audio.musicInfo()); const winA = await sample(8000);
    out[mode].accept = { before: { name: before.name, gain: before.gain, bus: before.bus, music: db(pw(winB, 1)) }, after: { name: after.name, gain: after.gain, bus: after.bus, music: db(pw(winA, 1)), loops: after.loops, pos: after.pos } };
  }
  await page.evaluate(o => { window.__probe = o; }, out);
  return out;
}
