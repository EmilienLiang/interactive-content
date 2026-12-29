// 版式检查（v3）：三种窗口尺寸下，序章回放（定格、旁白、系统字）、大堂放大提示、逐个打开来电、三处回应、两道谜题（含提示）、邀请卡、再想想、结束画面、线索簿，
// 每屏截一张图，并用元素的包围盒检查：有没有出舞台、有没有互相压住、需不需要滚动。
// 用法：先打开 dist/find-happy.html（任意参数），再用 browser_run_code_unsafe 跑这个文件。结果留在 window.__layout。
async (page) => {
  const base = page.url().split('?')[0], out = [], shots = [];
  const lv = new URL(page.url()).searchParams.get('lvps');   // 只查部分尺寸：打开页面时带 &lvps=360x640,390x844
  const VPS = lv ? lv.split(',').map(x => x.split('x').map(Number)) : [[360, 640], [390, 844], [1440, 900]];
  const shot = async (vp, name) => { const f = `.playwright-mcp/v3L-${vp}-${name}.jpg`; await page.screenshot({ path: f, type: 'jpeg', quality: 80, scale: 'css' }); shots.push(f); };
  // 在页面里量：sel 列表里每个元素都要在舞台内；pairs 里的两两不能重叠；scroll 里的不能出现滚动
  const measure = (o) => page.evaluate(o => {
    const R = e => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
    const vis = e => { for (let x = e; x && x.id !== 'stage'; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < .05) return false; } return true; };
    const st = R(document.getElementById('stage')), bad = [];
    const all = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length && vis(e));
    for (const s of o.inside || []) for (const e of all(s)) { const b = R(e); if (b[0] < st[0] - 1 || b[1] < st[1] - 1 || b[2] > st[2] + 1 || b[3] > st[3] + 1) bad.push('出界 ' + s + ' ' + b.map(Math.round).join(',')); }
    for (const [a, b2] of o.pairs || []) for (const ea of all(a)) for (const eb of all(b2)) { if (ea === eb || ea.contains(eb) || eb.contains(ea)) continue; const p = R(ea), q = R(eb); if (p[0] < q[2] - 1 && q[0] < p[2] - 1 && p[1] < q[3] - 1 && q[1] < p[3] - 1) bad.push('重叠 ' + a + ' × ' + b2); }
    for (const s of o.scroll || []) for (const e of all(s)) if (e.scrollHeight > e.clientHeight + 1) bad.push('要滚动 ' + s + ' ' + e.scrollHeight + '>' + e.clientHeight);
    for (const s of o.oneline || []) for (const e of all(s)) { const cs = getComputedStyle(e), lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.4, ch = e.getBoundingClientRect().height - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth); if (ch > lh * 1.6) bad.push('折行 ' + s + '「' + e.textContent + '」'); }
    return { bad, st: st.map(Math.round) };
  }, o);
  const V = '&v=' + Date.now();   // 每次都带新参数，免得浏览器拿缓存里的旧版本
  const go = async (q) => { await page.goto(base + '?mute=1' + V + q); await page.waitForFunction(() => document.getElementById('stage').dataset.state === 'ready', null, { timeout: 30000 }); await page.waitForTimeout(400); await page.click('#stGo'); };
  const until = async (fn, ms = 15000, arg = null) => { await page.waitForFunction(fn, arg, { timeout: ms }); };
  const rec = async (vp, name, o) => { await shot(vp, name); const m = await measure(o); out.push({ vp, name, bad: m.bad }); };
  const CHOICE = { inside: ['#choice .q', '#choiceOpts button'], pairs: [['#choice .q', '#choiceOpts button'], ['#choice .q', '#feed .tc'], ['#choiceOpts button', '#feed .tc'], ['#choice .q', '#hud'], ['#choiceOpts button', '#prompt']], oneline: ['#choiceOpts button'] };
  const REPLY = { inside: ['#witness', '#subText'], pairs: [['#witness', '#subs'], ['#witness', '#hud']] };
  for (const [w, h] of VPS) {
    const vp = w + 'x' + h; await page.setViewportSize({ width: w, height: h });
    // 开始页、来电
    await page.goto(base + '?mute=1' + V); await until(() => document.getElementById('stage').dataset.state === 'ready'); await page.waitForTimeout(1500);
    await rec(vp, 'start', { inside: ['#start .in'], pairs: [['#stTitle', '#stGo'], ['#stGo', '#start .tip']] });
    await page.click('#stGo'); await until(() => !document.getElementById('call').hidden); await page.waitForTimeout(1200);
    await rec(vp, 'call', { inside: ['#call .who', '#callTrack', '#callAva'], pairs: [['#call .who', '#callTrack'], ['#callAva', '#callFrom'], ['#callFrom', '#callSub']], oneline: ['#callFrom', '#callSub'] });
    // 三处回应：问题和选项，然后回话
    for (const [lab, k] of [['reply1', 0], ['reply2', 1], ['reply3', 0]]) {
      await go('&at=' + lab); await until(() => !document.getElementById('choice').hidden); await page.waitForTimeout(1200);
      await rec(vp, lab + '-ask', CHOICE);
      await page.locator('#choiceOpts button').nth(k).click(); await until(() => !document.getElementById('witness').hidden && document.getElementById('subText').classList.contains('on')); await page.waitForTimeout(700);
      await rec(vp, lab + '-reply', REPLY);
    }
    // 序章回放：定格时的「点一下，播放回放」、旁白字幕（不带说话人）、长按提示、回放上的系统字
    const subOn = () => document.getElementById('subText').classList.contains('on');
    await go('&at=replay'); await until(() => !document.getElementById('prompt').hidden); await page.waitForTimeout(700);
    await rec(vp, 'replay-frozen', { inside: ['#prompt', '#feed .cam', '#feed .rec', '#feed .tc'], pairs: [['#prompt', '#subs'], ['#feed .rec', '#hud'], ['#feed .cam', '#hud']], oneline: ['#promptText'] });
    const sb = await page.locator('#stage').boundingBox(); await page.mouse.click(sb.x + sb.width / 2, sb.y + sb.height * .4);
    await until(subOn); await page.waitForTimeout(600);
    await rec(vp, 'narr-n01', { inside: ['#subText'], pairs: [['#subs', '#prompt'], ['#subs', '#witness']] });
    await until(() => !document.getElementById('prompt').hidden, 20000); await page.waitForTimeout(500);
    await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height * .4); await page.mouse.down(); await page.waitForTimeout(1100); await page.mouse.up();
    await until(() => !document.getElementById('feedSys').hidden && document.getElementById('subText').classList.contains('on'), 20000); await page.waitForTimeout(500);
    await rec(vp, 'sys-call', { inside: ['#feedSys', '#subText'], pairs: [['#feedSys', '#subs'], ['#feedSys', '#hud'], ['#feedSys', '#feed .rec'], ['#feedSys', '#feed .cam']], oneline: ['#feedSys'] });
    await until(() => !document.getElementById('feedSys').hidden && document.getElementById('feedSys').textContent === '回放结束', 20000); await page.waitForTimeout(400);
    await rec(vp, 'sys-end', { inside: ['#feedSys'], pairs: [['#feedSys', '#subs'], ['#feedSys', '#hud']], oneline: ['#feedSys'] });
    // 大堂：放大画面的提示
    await go('&at=zoom'); await until(() => !document.getElementById('prompt').hidden, 20000); await page.waitForTimeout(600);
    await rec(vp, 'lobby-zoom', { inside: ['#prompt'], pairs: [['#prompt', '#feed .tc']], oneline: ['#promptText'] });
    // 人物卡：礼宾员、调酒师的证词卡（a08、a09），调酒师的通话卡（b01）。名字和身份小字各占一行、不压字幕、不出卡
    const WIT = { inside: ['#witness', '#witName', '#witRole', '#subText'], pairs: [['#witness', '#subs'], ['#witness', '#hud'], ['#witName', '#witRole'], ['#witName', '#witness .wave'], ['#witRole', '#witness .wave']], oneline: ['#witName', '#witRole'] };
    const subStarts = async p => until(q => { const t = document.getElementById('subText'); return t.classList.contains('on') && (t.dataset.wt || '').indexOf(q) === 0; }, 20000, p);
    await go('&at=testimony');
    await subStarts('订单备注'); await page.waitForTimeout(600); await rec(vp, 'testimony-bell', WIT);
    await subStarts('大概 20:55'); await page.waitForTimeout(600); await rec(vp, 'testimony-mo', WIT);
    await go('&at=ch2'); await subStarts('金大牙先生您好，我是二楼廊吧'); await page.waitForTimeout(600); await rec(vp, 'b01-call', WIT);
    // 指认谜题：两张错卡、答对
    const PZ = { inside: ['#puzzle .file', '#puzzle .tab'], pairs: [['.pz-card', '#pzFb'], ['#pzAsk', '.pz-card']], scroll: ['#puzzle'] };
    await go('&at=puzzle1'); await until(() => !document.getElementById('puzzle').hidden); await page.waitForTimeout(900);
    await rec(vp, 'pz1', PZ);
    const c1 = page.locator('#pzBody .pz-card');
    await c1.nth(0).click(); await page.waitForTimeout(600); await rec(vp, 'pz1-wrong-spring', PZ);
    await c1.nth(2).click(); await page.waitForTimeout(600); await rec(vp, 'pz1-wrong-mo', PZ);
    await c1.nth(1).click(); await page.waitForTimeout(500); await rec(vp, 'pz1-ok', PZ);
    // 排序谜题：三张两行卡片 + 第一次、第二次提示
    await go('&at=puzzle2'); await until(() => !document.getElementById('puzzle').hidden); await page.waitForTimeout(900);
    await rec(vp, 'pz2', PZ);
    const c2 = page.locator('#pzBody .pz-card'), ids = ['c', 'a', 'b'], tapIds = async seq => { for (const id of seq) { await c2.nth(ids.indexOf(id)).click(); await page.waitForTimeout(120); } };
    await tapIds(['c', 'b', 'a']); await page.waitForTimeout(1100); await rec(vp, 'pz2-hint1', PZ);
    await tapIds(['b', 'a', 'c']); await page.waitForTimeout(1100); await rec(vp, 'pz2-hint2', PZ);
    await tapIds(['a', 'b', 'c']); await page.waitForTimeout(500); await rec(vp, 'pz2-ok', PZ);
    // 邀请卡、再想想、再弹、接受、结束、线索簿
    const INV = { inside: ['#invite .ticket'], pairs: [['#ivBody', '#ivYes'], ['#ivYes', '#ivNo'], ['#ivPlace', '#ivBody']], scroll: ['#invite'] };
    await go('&at=invite'); await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1800);
    await rec(vp, 'invite', INV);
    await page.click('#ivNo'); await until(() => document.getElementById('subText').classList.contains('on')); await page.waitForTimeout(800);
    await rec(vp, 'decline-line', { inside: ['#subText'] });
    await until(() => !document.getElementById('prompt').hidden); await page.waitForTimeout(600);
    await rec(vp, 'decline-prompt', { inside: ['#prompt'], oneline: ['#promptText'] });
    const st = await page.locator('#stage').boundingBox(); await page.mouse.click(st.x + st.width / 2, st.y + st.height * .4);
    await until(() => !document.getElementById('invite').hidden); await page.waitForTimeout(1800);
    await rec(vp, 'invite-again', INV);
    await page.click('#ivYes'); await until(() => !document.getElementById('final').hidden); await page.waitForTimeout(1800);
    await rec(vp, 'final', { inside: ['#final .in'], pairs: [['#fnTitle', '#fnBody'], ['#fnBody', '#fnFoot'], ['#fnFoot', '#fnAgain']], scroll: ['#final'] });
    await page.evaluate(() => document.getElementById('btnClues').click()); await page.waitForTimeout(900);
    const n = await page.locator('#nbList li').count();
    await rec(vp, 'notebook', { inside: ['#notebook .sheet', '#nbList li'], scroll: ['#notebook .sheet'] }); out[out.length - 1].entries = n;
  }
  await page.evaluate(r => { window.__layout = r; }, { out, shots });
  return { screens: out.length, problems: out.filter(x => x.bad.length).map(x => x.vp + ' ' + x.name + ': ' + x.bad.join('；')), notebook: out.filter(x => x.name === 'notebook').map(x => x.vp + ' ' + x.entries) };
}
