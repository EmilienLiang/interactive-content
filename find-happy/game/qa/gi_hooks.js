// GI 回归用的只读探针：在页面加载前装上，不改游戏本身。
// 1. 记下页面建的每个 DynamicsCompressor（第一个是总线压缩器，第二个是 v3e 的输出限幅器），每帧读它们的 reduction（dB）
// 2. 记下时长超过 30 秒的 AudioBufferSourceNode（配乐）start 了几次、现在有几个在放（查「再玩一次」配乐有没有叠两份）
// 3. 每 40 ms 记一行：各总线全频带和手机频带响度、输出峰值、两级压缩的增益衰减、左上角地点名、来电/邀请卡/结束画面是否显示、配乐位置/圈数/增益
// 用法：browser_run_code_unsafe 跑这个文件，参数从 page.url() 之外的全局拿不到，所以目标地址写在 window 外：先 page.goto 一次任意地址，再跑这个文件；
// 它会用当前地址的路径 + __GI_Q 里的查询串重新打开页面。结果在 window.__gi（rows 列见 COLS）
async (page) => {
  await page.addInitScript(() => {
    if (window.__giInit) return; window.__giInit = 1;
    const C = window.AudioContext || window.webkitAudioContext, comps = window.__comps = [];
    if (C && C.prototype.createDynamicsCompressor) { const o = C.prototype.createDynamicsCompressor; C.prototype.createDynamicsCompressor = function () { const n = o.apply(this, arguments); comps.push(n); return n; }; }
    const ms = window.__msrc = { starts: 0, active: new Set(), log: [] }, st = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function () { if (this.buffer && this.buffer.duration > 30) { ms.starts++; ms.active.add(this); ms.log.push([Math.round(performance.now()), +this.buffer.duration.toFixed(2), arguments[1] || 0]); this.addEventListener('ended', () => ms.active.delete(this)); } return st.apply(this, arguments); };
    const COLS = ['t', 'vo', 'voP', 'music', 'musicP', 'amb', 'ambP', 'sfx', 'sfxP', 'out', 'outP', 'peak', 'compRed', 'limRed', 'chapter', 'call', 'invite', 'final', 'card', 'mpos', 'mloops', 'mgain', 'mbus', 'mname', 'mact'];
    const gi = window.__gi = { COLS, rows: [] };
    const vis = id => { const e = document.getElementById(id); return e && !e.hidden ? 1 : 0; };
    setInterval(() => {
      const f = window.__fh, a = f && f.audio; if (!a || !a.meterBus) return; const m = a.meterBus(); if (!m.t) return;
      const mi = a.musicInfo ? a.musicInfo() : null, ch = document.getElementById('chapter');
      const r = [Math.round(performance.now())];
      for (const k of COLS.slice(1, 12)) r.push(+(m[k] || 0).toFixed(5));
      r.push(comps[0] ? +comps[0].reduction.toFixed(2) : 0, comps[1] ? +comps[1].reduction.toFixed(2) : 0);
      r.push(ch ? ch.textContent : '', vis('call'), vis('invite'), vis('final'), vis('card'));
      r.push(mi ? +(mi.pos || 0).toFixed(2) : -1, mi ? mi.loops || 0 : -1, mi ? +(mi.gain || 0).toFixed(3) : -1, mi ? +(mi.bus || 0).toFixed(3) : -1, mi ? mi.name || '' : '', ms.active.size);
      gi.rows.push(r);
    }, 40);
  });
  const url = page.url().split('#')[0];
  await page.goto(url);
  return 'hooks installed, reloaded ' + url;
}
