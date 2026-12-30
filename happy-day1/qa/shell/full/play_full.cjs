'use strict';
// 从标题页开始按真人的节奏连着玩到报告页，记录每个环节的用时、叫声、工牌照和统计数字，每个环节截两三张图。
//   node qa/shell/full/play_full.cjs [图片前缀，写 - 不截图] [宽x高] [玩几遍] [查询参数]
//   前缀里带 / 时按项目根目录算，比如 qa/fix_final/正脸；不带就存在本文件旁边
//   想拍哪种照片：WANT=back（front side blur tail eyes tongue nose back），默认 front。back 是等它转过身背对镜头时再按快门
const path = require('node:path'), { open } = require('../../../tools/shot.cjs');
const [pre = '390', size = '390x844', rounds = '1', query = ''] = process.argv.slice(2), WANT = process.env.WANT || 'front', OUT = pre.includes('/') ? path.join(__dirname, '../../..', pre) : path.join(__dirname, pre);
const sleep = ms => new Promise(r => setTimeout(r, ms)), rnd = (a, b) => a + Math.random() * (b - a);
(async () => {
  const { b, p, log } = await open(query, size.split('x').map(Number)), T0 = Date.now(), checks = [], bad = [];
  const shot = async n => { if (pre !== '-') await p.screenshot({ path: OUT + '_' + n + '.png' }); };
  const until = (f, a, ms = 40000) => p.waitForFunction(f, a, { timeout: ms, polling: 30 }), has = s => p.evaluate(q => !!document.querySelector(q), s), see = (s, ms) => until(q => !!document.querySelector(q), s, ms);
  const G = await p.evaluate(() => [Game.ui.x, Game.ui.y, Game.ui.scale]), X = (x, y) => [G[0] + x * G[2], G[1] + y * G[2]];
  const move = (x, y, o) => p.mouse.move(...X(x, y), o), down = () => p.mouse.down(), up = () => p.mouse.up(), tap = (x, y) => p.touchscreen.tap(...X(x, y));
  const inScene = id => until(i => Game.current === i && document.querySelector('#veil').hidden, id), leave = id => until(i => Game.current !== i, id);
  const check = (ok, text) => { checks.push((ok ? '' : '【不对】') + text); if (!ok) bad.push(text); };
  // 读完再点：等一段看字的时间，再点一下画面，然后确认它真的收走了
  const read = async (sel, n, x = 195, y = 740) => { await see(sel); const len = (await p.textContent(sel)).length; await sleep(n ? 700 : 0); if (n) await shot(n); await sleep((n ? 200 : 900) + len * 125); await tap(x, y); await until(q => !document.querySelector(q), sel, 3000).catch(() => check(false, sel + ' 点了没收走')); };
  const readNarr = n => read('.narr:not(.bye)', n), readNotice = n => read('.notice-wait .notice:not(.bye)', n);
  const same = async (sel, name, photo) => { const s = await p.evaluate(q => { const e = document.querySelector(q); return e && e.src; }, sel); check(s === photo, name + (s === photo ? ' 是同一张' : s ? ' 不是同一张' : ' 没找到')); };
  // 每个环节的用时，和实际叫了哪几声（ctx.bark 每叫一次都会问外壳要一次素材键名，从那里记）
  await p.evaluate(() => {
    window.MARK = []; let last = '', t = performance.now(), g = Game.time.now, n = 0; (function f() { n++; if (Game.current !== last) { MARK.push([last, performance.now() - t, Game.time.now - g, n]); last = Game.current; t = performance.now(); g = Game.time.now; n = 0; } requestAnimationFrame(f); })();
    window.BARKS = []; const key = Game.audio.barkKey; Game.audio.barkKey = k => { const r = key(k); BARKS.push([Game.current, k, Math.round(Game.time.now), Game.audio.info().state === 'running']); return r; };
  });

  await sleep(1500); await shot('T'); await sleep(1200); await p.click('.t-start');
  for (let round = 1; round <= +rounds; round++) {
    const tag = round > 1 ? 'r' + round + '_' : '', snap = n => shot(tag + n); let photo;
    // ---------- S0：通知在画面正中间，点了才打开 ----------
    await inScene('S0'); await see('.notice'); await sleep(2200); await snap('S0a_通知');
    const mid = await p.evaluate(() => { const r = document.querySelector('.notice').getBoundingClientRect(); return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight]; }); check(Math.abs(mid[0] - .5) < .03 && Math.abs(mid[1] - .5) < .06, 'S0 通知的中心在画面的 ' + mid.map(v => Math.round(v * 100) + '%').join('，'));
    await tap(195, 420); await see('.s0-btn'); await sleep(6000); await snap('S0b_登记表'); await p.click('.s0-btn'); await until(() => Game.happy.state.act === 'popUp'); await sleep(330); await snap('S0c_蹦出来'); await readNarr();
    // ---------- S1：先逗一次看看会怎样，再认真拍 ----------
    await inScene('S1'); await see('.hint'); await sleep(4200); await snap('S1a_取景'); await p.click('.s1-tease'); if (WANT !== 'nose') await sleep(4500);
    await p.evaluate(w => new Promise(done => { let t = 0; const f = () => { const ok = Game.scenes.S1.judge(Game.happy.state) === w; if (!ok) t = 0; else if (!t) t = Game.time.now; if (ok && Game.time.now - t > (w === 'back' ? 420 : 150)) { document.querySelector('.s1-shot').click(); done(); } else requestAnimationFrame(f); }; f(); }), WANT);
    await see('.s1-card'); await sleep(900); await snap('S1b_评语'); await read('.s1-read:not(.bye)'); await see('.s1-badge'); await see('.s1-read:not(.bye)'); await sleep(600); await snap('S1c_录入'); await read('.s1-read:not(.bye)');
    await see('.narr'); photo = await p.evaluate(() => Game.ui.badge.photo); if (!photo || photo.length < 5000) check(false, '没有取到工牌照'); await same('.thumb img', '右上角', photo); await readNarr('S1d_旁白'); const type = await p.evaluate(() => Game.stats.photoType); check(type === WANT, '照片类型 ' + type);
    // ---------- S2：先看它咬着不放，再往上拖三次 ----------
    await inScene('S2'); await until(() => Game.happy.state.act === 'tug'); await sleep(1100); await snap('S2a_咬住'); let n = 0;
    while (await p.evaluate(() => Game.happy.state.act === 'tug') && n < 14) { await move(230, 480); await down(); for (let i = 0; i <= 14; i++) { await move(230 + i, 480 - i * 16); await sleep(30); if (i === 9 && n === 1) await snap('S2b_拖'); } await sleep(200); await up(); n++; await sleep(260); }
    await see('.s2-pad.call'); await snap('S2c_松口'); checks.push('S2 拖了 ' + n + ' 次，' + (await has('.torn') ? '被咬下一个角' : '赢了')); await sleep(1500); await p.click('.s2-pad'); await see('.s2-sign.call'); await sleep(900); await p.click('.s2-sign');
    await see('.s2-stop'); await sleep(1700); await snap('S2d_乱按'); await p.click('.s2-stop'); await see('.notice-wait'); const word = await p.textContent('.notice p'); await readNotice('S2e_归档'); await readNarr();
    const paws = await p.evaluate(() => Game.stats.extraPaws); checks.push('S2 系统语「' + word + '」，多按 ' + paws + ' 枚'); check(word.includes(String(paws + 1)), 'S2 系统语里的爪印数和统计一致');
    // ---------- S3：按住讲课，犯规了松手去点它 ----------
    await inScene('S3'); let held = false, skip = 0, bad0 = 0, plan = 0, nap = 0, said = ''; const lines = [], got = {}; const press = async on => { if (on !== held) { if (on) { await move(195, 776); await down(); } else await up(); held = on; } };
    await sleep(2200); await press(true);
    for (; ;) {
      const s = await p.evaluate(() => { const h = Game.happy, r = h.rect(), q = x => document.querySelector(x), y = q('.say.you:not(.bye)'); return { cur: Game.current, view: h.state.view, act: h.state.act, r, say: y ? y.textContent : '', glitch: !!q('.s3-screen.glitch'), end: !!q('.notice-wait') || !!q('.narr'), title: (q('.s3-slide:last-child h4') || {}).textContent || '' }; });
      if (s.cur !== 'S3' || s.end) break; if (s.say !== said) { said = s.say; if (said) lines.push(said); }
      const wrong = /^run/.test(s.view) && !s.say && /一/.test(s.title) || s.view === 'creep' && !s.say || s.view === 'eat' || s.glitch || s.act === 'sleep' && !nap;
      for (const [k, v] of [['S3a_run', /^run/.test(s.view)], ['S3b_creep', s.view === 'creep'], ['S3c_eat', s.view === 'eat'], ['S3d_chew', s.glitch], ['S3e_sleep', s.act === 'sleep'], ['S3g_joy', s.act === 'joy']]) if (v && !got[k]) { got[k] = 1; await sleep(k === 'S3b_creep' ? 420 : 260); await snap(k); }
      if (wrong && Date.now() > skip) {
        if (!bad0) { bad0 = Date.now(); plan = Math.random() < .3 && !s.glitch && s.act !== 'sleep' ? rnd(1500, 2400) : rnd(500, 850); }
        if (Date.now() - bad0 > plan) { await press(false); await sleep(280); const q = await p.evaluate(() => Game.happy.rect()), x = q.x + q.w / 2, y = q.y + q.h * .5; if (x > 10 && x < 380) { await move(x, y); await down(); await sleep(50); await up(); if (s.act === 'sleep') nap = 1; bad0 = 0; skip = Date.now() + 500; if (!got.tap) { got.tap = 1; await sleep(250); await snap('S3f_say'); } await sleep(280); } }
      } else if (!wrong) bad0 = 0;
      if (!wrong || !bad0 || Date.now() - bad0 < plan) await press(true); await sleep(35);
    }
    await press(false); checks.push('S3 说过的话：' + lines.join(' / ')); await readNotice('S3h_讲完'); await readNarr();
    // ---------- S4：先把三道题看完，再试着往低分拉三次 ----------
    await inScene('S4'); const box = await p.evaluate(() => { const r = document.querySelector('.s4-track').getBoundingClientRect(); return { x: r.x, y: r.y + r.height / 2, w: r.width }; }), cur = () => p.evaluate(() => +document.querySelector('.s4-num').textContent);
    const drag = async to => { const a = await cur(), P = v => box.x + box.w * v / 100; await p.mouse.move(P(a), box.y); await down(); for (let i = 1; i <= 14; i++) { await p.mouse.move(P(a + (to - a) * i / 14), box.y); await sleep(38); } await sleep(300); await up(); };
    await sleep(3000); await snap('S4a_开场'); await sleep(8500); await drag(40); await sleep(2600); await snap('S4b_及格'); await drag(25); await sleep(2600); await drag(10); await sleep(2600); await p.click('.s4-btn'); await sleep(700); await snap('S4c_通过'); await readNarr();
    // ---------- S5：看完旁白，跟着它一条一条撤回 ----------
    await inScene('S5'); await same('.thumb img', 'S5 右上角', photo); await readNarr('S5a_旁白'); let seen = 0, pic = 0, boss = 0, ime = 0, hidden = 0;
    for (; ;) {
      const s = await p.evaluate(() => { const L = document.querySelector('.s5-list'), l = L && L.getBoundingClientRect(); return { cur: Game.current, img: !!document.querySelector('.s5-bub.pic img'), boss: document.querySelectorAll('.s5-row.boss').length, off: !!document.querySelector('.s5-recall:disabled'), ime: !!document.querySelector('.s5-ime:not([hidden])'), hint: !!document.querySelector('.hint'), b: [...document.querySelectorAll('.s5-recall:not(:disabled)')].map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.top >= l.top - 1 && r.bottom <= l.bottom + 1]; }) }; });
      if (s.cur !== 'S5') break; if (s.ime && !ime) { ime = 1; await sleep(200); await snap('S5b_候选'); } if (s.hint && !got.h5) { got.h5 = 1; await sleep(300); await snap('S5c_等撤回'); }
      if (s.img && !pic) { pic = 1; await same('.s5-bub.pic img', 'S5 图片消息', photo); await sleep(250); await snap('S5d_工牌照'); } if (s.off && !got.off) { got.off = 1; await sleep(250); await snap('S5f_撤不回来'); } if (s.boss === 2 && !boss) { boss = 1; await sleep(900); await snap('S5e_老板'); checks.push('S5 老板显示名「' + await p.textContent('.s5-row.boss b') + '」'); }
      const go = s.b.filter(q => q[2]); if (s.b.length && !go.length) hidden++;
      if (go.length) { if (!seen) { seen = Date.now(); plan = rnd(900, 1300); } else if (Date.now() - seen > plan) { await p.touchscreen.tap(go[0][0], go[0][1]); seen = 0; } } else seen = 0; await sleep(35);
    }
    check(hidden < 20, 'S5 撤回按钮滚到看不见的地方 ' + hidden + ' 次（35 毫秒查一次）');
    // ---------- S6：看清要干什么再动手，一动手才开始倒数 ----------
    await inScene('S6'); await readNarr(); await see('.s6-count'); await sleep(2600); const c0 = await p.textContent('.s6-count b'); check(c0 === '10', 'S6 动手之前停在 ' + c0); await snap('S6a_残局');
    const items = await p.evaluate(() => [...document.querySelectorAll('.s6-item')].map(e => ({ x: parseFloat(e.style.left), y: parseFloat(e.style.top), paw: !!e.querySelector('.paw') }))); const start6 = Date.now();
    await move(118, 270); await down(); await move(130, 480, { steps: 12 }); await snap('S6b_拎起来'); await move(104, 690, { steps: 12 }); await sleep(120); await up(); await sleep(350);
    for (const i of items) { if (Date.now() - start6 > 7600 || !await has('.s6-count')) break; if (i.paw) { await move(i.x - 30, i.y); await down(); for (let k = 0; k < 6; k++) await move(i.x + (k % 2 ? -34 : 34), i.y + k, { steps: 7 }); await up(); await sleep(420); } else { await tap(i.x, i.y); await sleep(520); } }
    await see('.say.boss'); await sleep(900); await snap('S6c_老板进来'); await until(() => Game.happy.state.act === 'shakeHand'); await sleep(600); await snap('S6d_握手'); await until(() => Game.happy.state.act === 'joy'); await sleep(700); await snap('S6e_爪印'); await see('.notice-wait'); await sleep(1100); await snap('S6f_群消息'); await sleep(2600); await tap(195, 600); await leave('S6');
    // ---------- S7：举进框里，看完比对结果，点一下出门 ----------
    await inScene('S7'); await sleep(2900); await snap('S7a_举之前'); await move(195, 800); await down(); await move(196, 420, { steps: 26 }); await sleep(500); await snap('S7b_举着'); await see('.s7-status.ok'); await up();
    await see('.s7-tap'); await sleep(500); await same('.s7-card img', 'S7 比对', photo); const sim = await p.textContent('.s7-panel b'), want = await p.evaluate(t => Game.tune('S7').match[t], WANT); check(+sim === want, 'S7 相似度 ' + sim); await snap('S7c_比对'); await sleep(1800); await tap(195, 500); await until(() => Game.happy.state.view === 'trot'); await sleep(1700); await snap('S7d_出门'); await readNarr();
    // ---------- E ----------
    await inScene('E'); await sleep(2500); await snap('E_报告'); await same('.e-photo img', '报告页', photo);
    const st = await p.evaluate(() => Game.stats), nums = await p.evaluate(() => [...document.querySelectorAll('.e-cell strong')].map(e => +e.textContent)), cells = await p.evaluate(() => [...document.querySelectorAll('.e-cell')].map(e => e.innerText.replace(/\s+/g, ' ')).join('，')), say = await p.evaluate(() => document.querySelector('.e-say p').textContent.slice(0, 14));
    const should = [st.steals, st.stops, st.extraPaws + 1, st.examScore, st.recalls, st.leftover]; check(String(nums) === String(should), '报告页六个数字 ' + nums + (String(nums) === String(should) ? ' 和统计一致' : ' 和统计不一致：' + should));
    console.log('第 ' + round + ' 遍\n  统计 ' + JSON.stringify(st) + '\n  报告 ' + cells + '\n  评语 ' + say + '……\n  ' + checks.splice(0).join('\n  '));
    // 叫声：按环节数次数，连着的同一种合起来写
    const barks = await p.evaluate(() => BARKS.splice(0)), by = {}; for (const [id, k] of barks) { by[id] = by[id] || {}; by[id][k] = (by[id][k] || 0) + 1; }
    console.log('  叫声 ' + ['T', 'S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'E'].map(id => id + '：' + (Object.entries(by[id] || {}).map(([k, v]) => k + ' ' + v).join(' ') || '无')).join('；') + (barks.some(q => !q[3]) ? '（有 ' + barks.filter(q => !q[3]).length + ' 声当时声音还没解锁）' : ''));
    await sleep(1500); await p.click('.e-again');
    if (round === +rounds) { const ok = await until(() => Game.current === 'S0', null, 8000).then(() => true, () => false); console.log('  点「重来」' + (ok ? '回到了 S0' : '【不对】没有回到 S0')); }
  }
  const M = await p.evaluate(() => MARK.slice(1).map(m => m.map((v, i) => i === 1 || i === 2 ? +(v / 1000).toFixed(1) : v))); let sum = 0;
  console.log('环节用时（秒，含转场）：' + M.map(m => { sum += /^S/.test(m[0]) ? m[1] : 0; return m[0] + ' ' + m[1] + '（每秒 ' + (m[3] / m[1]).toFixed(0) + ' 帧）'; }).join('，')); console.log('S0 到 S7 合计 ' + sum.toFixed(1) + ' 秒，全程 ' + ((Date.now() - T0) / 1000).toFixed(1) + ' 秒');
  const L = log.filter(l => !/GL Driver|GPU stall/.test(l)); console.log(L.length ? '控制台：\n' + L.join('\n') : '控制台没有警告和报错'); if (bad.length) console.log('不对的地方：\n  ' + bad.join('\n  ')); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
