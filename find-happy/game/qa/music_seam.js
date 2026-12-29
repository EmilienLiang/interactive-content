// 配乐循环接缝检查（v3b；只有打包了乐曲文件时才有东西可查）：把打包进成品的配乐解码出来，按引擎同样的规则找循环起止点，
// 再用 OfflineAudioContext 渲染一段跨过接缝的循环播放（接缝前 2 秒到接缝后 2 秒），量接缝处有没有空拍、有没有爆音。
// 空拍：接缝前后 10 毫秒一格的响度，和接缝附近 2 秒内的中位数比；爆音：二阶差分（高频突变）在接缝 ±5 毫秒内的最大值，和其余部分的 99.9 分位比。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__seam
async (page) => {
  const r = await page.evaluate(async () => {
    const M = (window.FH_ASSETS || {}).music || {}, out = {};
    for (const key of Object.keys(M)) {
      const bin = atob(M[key]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const probe = new OfflineAudioContext(2, 44100, 44100);
      const buf = await new Promise((res, rej) => probe.decodeAudioData(u.buffer, res, rej));
      const sr = buf.sampleRate, d0 = buf.getChannelData(0), n = d0.length;
      const lb = window.__fh.audio.prepLoop(buf, key);   // 和引擎同一条规则：定循环点并修整接缝
      const a = Math.round(lb.start * sr), b = Math.round(lb.end * sr);
      const ls = lb.start, le = lb.end, pre = 2, post = 2, ctx = new OfflineAudioContext(buf.numberOfChannels, Math.round((pre + post) * sr), sr);
      const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = ls; s.loopEnd = le; s.connect(ctx.destination); s.start(0, le - pre);
      const ren = await ctx.startRendering(), x = ren.getChannelData(0), seam = Math.round(pre * sr);
      // 10 毫秒一格的响度
      const win = Math.round(sr * .01), rms = []; for (let i = 0; i + win <= x.length; i += win) { let q = 0; for (let j = i; j < i + win; j++) q += x[j] * x[j]; rms.push(Math.sqrt(q / win)); }
      const db = v => 20 * Math.log10(Math.max(v, 1e-9)), sorted = rms.slice().sort((p, q) => p - q), med = sorted[sorted.length >> 1];
      const si = Math.floor(seam / win), near = rms.slice(si - 3, si + 4), minNear = Math.min.apply(null, near);
      // 二阶差分
      const dd = new Float32Array(x.length); for (let i = 2; i < x.length; i++) dd[i] = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
      const w5 = Math.round(sr * .005); let seamMax = 0; for (let i = seam - w5; i <= seam + w5; i++) seamMax = Math.max(seamMax, dd[i]);
      const rest = []; for (let i = 2; i < x.length; i++) if (Math.abs(i - seam) > w5) rest.push(dd[i]); rest.sort((p, q) => p - q);
      const p999 = rest[Math.floor(rest.length * .999)], pmax = rest[rest.length - 1];
      // 原文件首尾的静音（MP3 编码器补的）有多长
      out[key] = { dur: +buf.duration.toFixed(3), sr, ch: buf.numberOfChannels, loopStart: +ls.toFixed(4), loopEnd: +le.toFixed(4), trimHead_ms: +(ls * 1000).toFixed(1), trimTail_ms: +((buf.duration - le) * 1000).toFixed(1),
        jumpAtSeam: +Math.abs(d0[b - 1] - d0[a]).toFixed(5), medRms_db: +db(med).toFixed(1), minRmsNearSeam_db: +db(minNear).toFixed(1), dipVsMedian_db: +(db(minNear) - db(med)).toFixed(1),
        seamHF: +seamMax.toFixed(5), restHF_p999: +p999.toFixed(5), restHF_max: +pmax.toFixed(5), seamHFvsP999: +(seamMax / p999).toFixed(2) };
    }
    window.__seam = out; return out;
  });
  return r;
}
