// 把配乐录下来试听（v3b，只在自测时用，不改游戏代码）：页面加载前挂一个钩子，凡是接到扬声器的节点同时接一份到录音流；
// 跳到邀请卡（配乐 mystery 在放），关掉环境声，录 24 秒。地址参数沿用当前页（比如 &music=synth）。
// 结果留在 window.__rec（base64 的 webm/opus），再用 browser_evaluate 存成文件。
async (page) => {
  const url = page.url(), q = new URL(url).searchParams.get('music');
  await page.addInitScript(() => {
    const orig = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest) {
      const r = orig.apply(this, arguments);
      try { if (dest instanceof AudioDestinationNode) { const c = this.context; if (!c.__recDest) c.__recDest = c.createMediaStreamDestination(); orig.call(this, c.__recDest); window.__recCtx = c; } } catch (e) { }
      return r;
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url.split('?')[0] + '?at=invite' + (q ? '&music=' + q : '') + '&rec=' + (new URL(url).searchParams.get('rec') || '') + '&v=' + Date.now());
  await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 40000 }); await page.waitForTimeout(300); await page.click('#stGo');
  await page.waitForFunction(() => !document.getElementById('invite').hidden && window.__recCtx, null, { timeout: 40000 });
  if (q && /end/.test(new URL(url).searchParams.get('rec') || '')) { await page.waitForTimeout(800); await page.click('#ivYes'); await page.waitForFunction(() => !document.getElementById('final').hidden, null, { timeout: 20000 }); }   // &rec=end：录接受邀请之后的配乐
  await page.evaluate(() => window.__fh.audio.setAmb(null));
  await page.waitForTimeout(1500);
  const info = await page.evaluate(() => new Promise(res => {
    const rec = new MediaRecorder(window.__recCtx.__recDest.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 128000 }), parts = [];
    rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = () => { const fr = new FileReader(); fr.onload = () => { window.__rec = String(fr.result).split(',')[1]; res({ bytes: window.__rec.length, music: window.__fh.audio.musicInfo() }); }; fr.readAsDataURL(new Blob(parts, { type: 'audio/webm' })); };
    rec.start(); setTimeout(() => rec.stop(), 24000);
  }));
  return info;
}
