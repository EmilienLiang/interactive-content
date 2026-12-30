'use strict';
// 模拟一个正常玩家玩 S3：按住讲课，看到它犯规后过一段反应时间松手去点它，再回来按住。
//   node qa/sceneB/play_S3.cjs [截图前缀，不要截图写 -] [反应时间毫秒] [漏看概率 0 到 1] [从按钮移到狗身上的时间]
const path = require('node:path'), { open } = require('./shot.cjs');
const [name = '-', react = '650', miss = '0.25', travel = '280'] = process.argv.slice(2);
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { b, p, log } = await open('?scene=S3&mute=1'), t0 = Date.now(), shot = async n => { if (name !== '-') await p.screenshot({ path: path.join(__dirname, name + '_' + n + '.png') }); };
  const S = () => p.evaluate(() => { const h = Game.happy, r = h.rect(), q = s => document.querySelector(s); return { cur: Game.current, view: h.state.view, act: h.state.act, face: h.state.facing, r, say: !!q('.say.you'), page: document.querySelectorAll('.s3-dots b').length ? [...document.querySelectorAll('.s3-dots b')].filter(e => parseFloat(e.style.width) > 0).length : 0, glitch: !!q('.s3-screen.glitch'), narr: !!q('.narr'), notice: !!q('.notice'), hint: !!q('.hint'), slides: (q('.s3-slide:last-child h4') || {}).textContent, st: { ...Game.stats } }; });
  const B = [195, 776]; let down = false; const press = async () => { if (!down) { await p.mouse.move(...B); await p.mouse.down(); down = true; } }, lift = async () => { if (down) { await p.mouse.up(); down = false; } };
  const seen = {}, evs = []; let skipUntil = 0, badSince = 0, plan = 0, lastSlide = '', stage = Date.now();
  const once = async (k, ms = 0) => { if (seen[k]) return; seen[k] = 1; if (ms) await sleep(ms); await shot(k); };
  await sleep(2600); await once('00_hint'); await press();
  for (; ;) {
    const s = await S(); if (s.cur !== 'S3') break;
    if (s.slides !== lastSlide) { if (lastSlide) evs.push(lastSlide + ' 用时 ' + ((Date.now() - stage) / 1000).toFixed(1) + ' 秒'); lastSlide = s.slides; stage = Date.now(); }
    if (s.notice) await once('90_done', 500);
    if (s.narr) { await lift(); await once('91_narr', 600); await sleep(2200); await p.mouse.click(195, 760); break; }
    const pg = s.slides || '';
    const bad = s.view === 'run' && !s.say && /一/.test(pg) || s.view === 'creep' && !s.say || s.view === 'eat' || s.glitch || s.act === 'sleep' && !seen.nap;
    if (s.view === 'run') await once('p' + pg + '_run', 500); if (s.view === 'creep') await once('p' + pg + '_creep', 500); if (s.view === 'eat') { await once('eat1', 250); await once('eat2', 420); } if (s.glitch) await once('chew', 500); if (s.act === 'sleep') await once('sleep', 700); if (s.act === 'stamp') await once('stamp', 60); if (s.act === 'joy') await once('joy', 200);
    if (bad && Date.now() > skipUntil) {
      if (!badSince) { badSince = Date.now(); plan = Math.random() < +miss && !s.glitch && s.act !== 'sleep' ? 1500 + Math.random() * 900 : +react * (.75 + Math.random() * .5); }
      if (Date.now() - badSince > plan) {
        await lift(); await sleep(+travel); const q = (await S()).r, x = q.x + q.w / 2, y = q.y + q.h * .5;
        if (x > 10 && x < 380) { await p.mouse.move(x, y); await p.mouse.down(); await sleep(50); await p.mouse.up(); if (s.act === 'sleep') seen.nap = 1; await once('tap_' + (s.glitch ? 'chew' : s.act === 'sleep' ? 'sleep' : s.view), 130); badSince = 0; skipUntil = Date.now() + 500; await sleep(+travel); }
      }
    } else if (!bad) badSince = 0;
    if (!bad || !badSince || Date.now() - badSince < plan) await press();
    await sleep(40);
  }
  const s = await S(); console.log('总时长 ' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒，偷吃 ' + s.st.steals + '，制止 ' + s.st.stops + ' | ' + evs.join(' | ')); const bads = log.filter(l => !/GL Driver/.test(l)); if (bads.length) console.log(bads.join('\n')); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
