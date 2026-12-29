// 文案覆盖：用引擎自己的 auto 模式（每一屏字幕都会出现、不跳）各走一遍两侧回应，记下舞台上出现过的全部文字。
// 用法：先打开 dist/find-happy.html，再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__auto（texts 合并两遍）。
async (page) => {
  const base = page.url().split('?')[0], all = new Map(), runs = [];
  await page.addInitScript(() => {
    const seen = new Map(); window.__texts = seen;
    const go = () => { const stage = document.getElementById('stage'); if (!stage) return setTimeout(go, 30);
      const grab = () => { const w = document.createTreeWalker(stage, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) { const v = n.nodeValue; if (!v || !v.trim()) continue; const el = n.parentElement; if (!el || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') continue;
          const host = el.classList.contains('ln') && el.parentElement && el.parentElement.dataset.wt !== undefined ? el.parentElement : el;
          const k = host !== el ? host.dataset.wt.trim() : v.trim(); if (k && !seen.has(k)) seen.set(k, host.id || String(host.className || host.tagName)); } };
      new MutationObserver(grab).observe(stage, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] }); setInterval(grab, 60); };
    go();
  });
  for (const k of [0, 1]) {
    await page.goto(base + '?mute=1&auto=1&speed=3&accept=no&choice=' + k + '&v=' + Date.now());
    await page.waitForFunction(() => !document.getElementById('final').hidden, null, { timeout: 240000 });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => ({ texts: [...window.__texts.entries()], clues: window.__fh.state.clues.size, flags: window.__fh.state.flags }));
    r.texts.forEach(([t, w]) => { if (!all.has(t)) all.set(t, w); }); runs.push({ choice: k, n: r.texts.length, clues: r.clues, flags: r.flags });
  }
  await page.evaluate(r => { window.__auto = r; }, { texts: [...all.entries()], runs });
  return runs;
}
