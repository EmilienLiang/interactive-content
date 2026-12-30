// 五组数据各出一份报告页，核对五种评语都能出现。node qa/shell/comments.cjs
const { open } = require('../../tools/shot.cjs'), C = require('../../content/E.json').text, path = require('path');
const base = { photoType: 'front', extraPaws: 3, steals: 0, stops: 3, examScore: 75, failTries: 0, recalls: 4, cleaned: 9, leftover: 0 };
const sets = { eat: { steals: 4, stops: 6 }, strict: { stops: 11, steals: 2 }, soft: { examScore: 100 }, lucky: { leftover: 7, steals: 2 }, warm: {} };
(async () => { let ok = 0;
  for (const k in sets) { const { b, p, log } = await open('?scene=S7'); await p.evaluate(s => { Object.assign(Game.stats, s); Game.skip(); }, Object.assign({}, base, sets[k]));
    await p.waitForFunction(() => Game.current === 'E' && document.querySelector('.e-say')); await p.waitForTimeout(2500);
    const t = await p.evaluate(() => document.querySelector('.e-say').innerText.replace(/\s+/g, '')), hit = Object.keys(C).find(x => x.startsWith('E.comment.') && t.includes(C[x].replace(/\s+/g, '')));
    await p.screenshot({ path: path.join(__dirname, 'E_' + k + '.png') }); console.log(k, JSON.stringify(sets[k]), '->', hit || t, log.join(' ')); if (hit === 'E.comment.' + k) ok++; await b.close(); }
  console.log(ok + '/5'); })();
