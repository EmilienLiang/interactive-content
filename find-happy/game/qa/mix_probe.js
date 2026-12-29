// 混音实测（v3e）：逐个场景量配乐、环境底噪、配音、音效的响度，全频带和「手机频带」（250 Hz 四阶高通）各一份，单位 dBFS（RMS）。
// 场景都选在等玩家操作的时刻（没有配音在放）：来电（响铃 4.8 秒）、序章回放（等点击播放）、808 房间（谜题一）、廊吧（谜题二）、大堂（等点击放大）、邀请卡、结束画面。
// 每个场景先量 6 秒「没有配音」的配乐和底噪，再放一句 Spring 的配音（f05，走电话音色）量配音期间配乐被压到多少。
// 序章另外按剧情里的「调大声音」那一步把底噪调上去再量一次，再按剧情放一次远处的那声 Happy（x01），量它在手机频带里比配乐、底噪高多少。
// 输出端记最大的近似真峰值。用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__mix
async (page) => {
  const base = page.url().split('?')[0], out = {};
  const db = v => +(20 * Math.log10(Math.max(v, 1e-9))).toFixed(1);
  await page.setViewportSize({ width: 390, height: 844 });
  const sample = ms => page.evaluate(ms => new Promise(res => { const a = window.__fh.audio, rows = []; const id = setInterval(() => rows.push(a.meterBus()), 40); setTimeout(() => { clearInterval(id); res(rows); }, ms); }), ms);
  const pw = (rows, k) => Math.sqrt(rows.reduce((s, r) => s + r[k] * r[k], 0) / Math.max(1, rows.length));
  const lv = (rows, keys) => { const o = {}; for (const k of keys) { o[k] = db(pw(rows, k)); o[k + 'P'] = db(pw(rows, k + 'P')); } return o; };
  const peak = rows => db(Math.max.apply(null, rows.map(r => r.peak)));
  const open = async (at) => { await page.goto(base + '?at=' + at + '&v=' + Date.now()); await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 40000 }); await page.waitForTimeout(300); await page.click('#stGo'); };
  const voice = async () => {   // 放 f05，量配音期间各路响度（只取配音响的时刻）
    const rows = await page.evaluate(async () => { const a = window.__fh.audio, r = await a.playVO('f05', { fx: 'phone' }), rows = []; const id = setInterval(() => rows.push(a.meterBus()), 40); await r.done; clearInterval(id); return rows; });
    const g = rows.filter(r => r.vo > Math.pow(10, -45 / 20)).slice(3, -2); const o = lv(g, ['vo', 'music', 'amb']);
    o.gapFull = +(o.vo - o.music).toFixed(1); o.gapPhone = +(o.voP - o.musicP).toFixed(1); return o;
  };
  // 1. 来电
  await open('opening'); await page.waitForFunction(() => !document.getElementById('call').hidden, null, { timeout: 20000 }); await page.waitForTimeout(400);
  const ring = await sample(4800), on = ring.filter(r => r.sfx > Math.pow(10, -50 / 20));
  out.call = { ringingShortTerm: lv(ring, ['sfx']), whileSounding: lv(on, ['sfx']), peak: peak(ring) };
  const o01 = await page.evaluate(async () => { const a = window.__fh.audio, r = await a.playVO('o01', { fx: 'phone' }), rows = []; const id = setInterval(() => rows.push(a.meterBus()), 40); await r.done; clearInterval(id); return rows; });
  out.call.springO01 = lv(o01.filter(r => r.vo > Math.pow(10, -45 / 20)).slice(3, -2), ['vo']); out.call.peakWithVoice = peak(o01);
  // 2. 场景
  for (const [name, at, extra] of [['prologue', 'replay'], ['room', 'puzzle1'], ['bar', 'puzzle2'], ['lobby', 'zoom'], ['invite', 'invite'], ['final', 'invite', 'accept']]) {
    await open(at); await page.waitForTimeout(3500);
    if (extra === 'accept') { await page.waitForFunction(() => !document.getElementById('invite').hidden, null, { timeout: 20000 }); await page.waitForTimeout(600); await page.click('#ivYes'); await page.waitForFunction(() => !document.getElementById('final').hidden, null, { timeout: 20000 }); await page.waitForTimeout(2500); }
    const rows = await sample(6000), r = { noVoice: lv(rows, ['music', 'amb', 'out']), peak: peak(rows), music: await page.evaluate(() => window.__fh.audio.musicInfo()) };
    r.noVoice.musicOverBedPhone = +(r.noVoice.musicP - r.noVoice.ambP).toFixed(1); r.noVoice.musicOverBedFull = +(r.noVoice.music - r.noVoice.amb).toFixed(1);
    if (name === 'prologue') {
      const lvl = await page.evaluate(() => { const st = window.__fh.STORY.flow.find(s => s.t === 'amb' && s.level > 1); return st ? st.level : 1; });
      await page.evaluate(l => window.__fh.audio.ambLevel(l, .3), lvl); await page.waitForTimeout(600);
      const up = await sample(4000); r.turnedUp = { level: lvl, ...lv(up, ['music', 'amb']) }; r.turnedUp.musicOverBedPhone = +(r.turnedUp.musicP - r.turnedUp.ambP).toFixed(1);
      const cl = await page.evaluate(async () => { const a = window.__fh.audio, rows = []; const id = setInterval(() => rows.push(a.meterBus()), 30); await window.__fh.exec({ t: 'clip', id: 'x01' }); await new Promise(r => setTimeout(r, 1500)); clearInterval(id); return rows; });
      const g = cl.filter(x => x.vo > Math.pow(10, -50 / 20)); r.x01 = { ...lv(g, ['vo', 'music', 'amb']), samples: g.length }; r.x01.overMusicPhone = +(r.x01.voP - r.x01.musicP).toFixed(1); r.x01.overBedPhone = +(r.x01.voP - r.x01.ambP).toFixed(1);
      const after = await sample(2500); r.x01.musicAfterClip = lv(after.slice(-20), ['music']);
      await page.evaluate(() => window.__fh.audio.ambLevel(1, .3)); await page.waitForTimeout(500);
    }
    r.underVoice = await voice(); r.underVoice.noVoiceGapPhone = +(r.underVoice.voP - r.noVoice.musicP).toFixed(1); r.underVoice.noVoiceGapFull = +(r.underVoice.vo - r.noVoice.music).toFixed(1);
    out[name] = r;
  }
  await page.evaluate(o => { window.__mix = o; }, out);
  return out;
}
