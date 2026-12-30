/* 侧面疯跑。身体朝右，小型犬的奔跑：腾空伸展 → 前脚落地 → 收腹、后腿抡到前面 → 后脚蹬地 → 再腾空。 */
HappyActor.registerView('run', {
  assets: ['run'], premultiplied: true,
  create(THREE, textures) {
    const R = window.HappyPoseRig, { smooth, spring, curve, clamp, TAU, D } = R;
    const atlas = /*ATLAS*/{"size":[1283,1071],"layers":[{"n":"farHind","a":[702,597,295,244],"p":[206,438],"h":[278,108,260,148,32,237,13,231,8,224,6,198,14,148,53,82,131,22,206,10]},{"n":"farFront","a":[0,865,303,206],"p":[875,417],"h":[294,164,284,175,255,189,199,198,125,172,37,127,6,103,7,92,62,14,98,6,219,73,282,128,296,145]},{"n":"tail","a":[914,0,365,298],"p":[13,136],"h":[359,187,158,276,137,281,80,241,35,175,16,69,47,16,174,21,225,35,357,119]},{"n":"body","a":[0,0,910,593],"p":[196,18],"h":[860,126,893,262,792,447,686,533,584,583,105,544,41,508,6,438,25,333,93,241,712,11,757,22,819,58]},{"n":"nearHind","a":[385,597,313,261],"p":[67,400],"h":[199,13,280,134,284,147,281,155,31,254,13,247,8,240,6,211,15,157,56,87,137,24]},{"n":"nearFront","a":[0,597,381,264],"p":[692,433],"h":[374,217,372,226,356,242,328,251,255,254,206,249,88,199,52,177,27,151,118,32,258,108,363,179]},{"n":"ear","a":[307,865,240,202],"p":[621,51],"h":[215,117,204,141,124,194,52,193,47,191,16,123,11,80,19,45,58,34,179,18,189,33]}]}/*END*/;
    const legs = {
      nf: R.leg([762, 482], [898, 584], [1012, 634], { bend: -1, top: -30, topEnd: 70, soft: 40 }), nh: R.leg([318, 446], [176, 522], [112, 604], { bend: 1, top: -20, topEnd: 85, soft: 38 }),
      ff: R.leg([886, 452], [1010, 540], [1112, 572], { bend: -1, top: -20, topEnd: 60, soft: 34 }), fh: R.leg([440, 482], [308, 553], [248, 629], { bend: 1, top: -20, topEnd: 80, soft: 36 })
    };
    const front = (x) => smooth(470, 740, x), hind = (x) => 1 - smooth(250, 540, x);
    const headW = (x, y) => smooth(740, 880, x + (300 - y) * .3) * (1 - smooth(340, 430, y) * (1 - smooth(900, 1000, x)));
    const J = {
      root: { p: [560, 420] }, mid: { p: [540, 420] }, chest: { p: [540, 360] }, hips: { p: [500, 360] }, head: { p: [830, 330] }, ear: { p: [850, 140] }, tuft: { p: [950, 90] },
      skirt: { p: [560, 440] }, t1: { p: [340, 285] }, t2: { p: [240, 235] }, t3: { p: [150, 235] }
    };
    for (const n in legs) Object.assign(J, legs[n].joints(n));
    const at = (n) => { const [x] = legs[n].P; return [['hips', hind(x)], ['chest', front(x)], ['mid', 1], ['root', 1]]; };
    const rig = R.build(THREE, textures.run, atlas, {
      origin: [600, 788], joints: J, ink: { R: { layer: 'nearFront', tip: [1060, 672], deg: 38, len: 50, r: 74 }, L: { layer: 'farFront', tip: [1164, 604], deg: 32, len: 48, r: 66 } },
      layers: {
        farHind: { ops: [...legs.fh.ops('fh'), ...at('fh')] }, farFront: { ops: [...legs.ff.ops('ff'), ...at('ff')] },
        tail: { step: 16, ops: [['t3', (x) => 1 - smooth(90, 200, x)], ['t2', (x) => 1 - smooth(180, 290, x)], ['t1', (x) => 1 - smooth(290, 365, x)], ['hips', 1], ['mid', 1], ['root', 1]] },
        body: { ops: [['tuft', (x, y) => smooth(100, 40, y) * smooth(850, 900, x)], ['head', headW], ['skirt', (x, y) => smooth(470, 590, y) * smooth(330, 460, x) * (1 - smooth(720, 800, x))], ['hips', hind], ['chest', front], ['mid', 1], ['root', 1]] },
        nearHind: { ops: [...legs.nh.ops('nh'), ...at('nh')] }, nearFront: { ops: [...legs.nf.ops('nf'), ...at('nf')] },
        ear: { step: 14, ops: [['ear', (x) => 1 - smooth(680, 850, x) * .999], ['head', 1], ['chest', 1], ['mid', 1], ['root', 1]] }
      }
    });
    /* 每条腿：方向角（度，90 是竖直向下）和长度比例随相位变化。相位 0 就是原图那一帧 */
    const L0 = {}; for (const n in legs) { const l = legs[n], dx = l.F[0] - l.P[0], dy = l.F[1] - l.P[1]; L0[n] = { d: Math.atan2(dy, dx) / D, r: Math.hypot(dx, dy) }; }
    const gait = {
      nf: { off: 0, dir: curve([[0, L0.nf.d], [.14, 44], [.26, 72], [.4, 112], [.5, 128], [.62, 108], [.76, 62], [.9, 34]]), len: curve([[0, 1], [.14, 1.02], [.26, 1], [.4, 1], [.5, .96], [.62, .8], [.76, .82], [.9, .96]]) },
      ff: { off: .055, dir: curve([[0, L0.ff.d], [.14, 42], [.26, 72], [.4, 110], [.5, 124], [.62, 108], [.76, 62], [.9, 32]]), len: curve([[0, 1], [.14, 1.04], [.26, 1.06], [.4, 1.06], [.5, .94], [.62, .8], [.76, .82], [.9, .96]]) },
      nh: { off: 0, dir: curve([[0, L0.nh.d], [.14, 140], [.28, 118], [.42, 76], [.54, 56], [.64, 66], [.78, 104], [.9, 130]]), len: curve([[0, 1], [.14, .9], [.28, .78], [.42, .82], [.54, .98], [.64, 1.04], [.78, 1.06], [.9, 1.04]]) },
      fh: { off: -.055, dir: curve([[0, L0.fh.d], [.14, 146], [.28, 118], [.42, 78], [.54, 58], [.64, 68], [.78, 104], [.9, 132]]), len: curve([[0, 1], [.14, .9], [.28, .78], [.42, .84], [.54, 1], [.64, 1.08], [.78, 1.1], [.9, 1.05]]) }
    };
    const bodyY = curve([[0, -6], [.14, 6], [.3, 34], [.46, 16], [.56, 8], [.7, 26], [.86, 8]]), pitch = curve([[0, 0], [.2, 3.5], [.34, 5], [.5, 1], [.68, -5.5], [.84, -4]]), arch = curve([[0, 0], [.2, .25], [.38, .8], [.5, 1], [.62, .75], [.82, .1]]);
    const sE = spring(2.6, .22), sTu = spring(3.4, .25), sSk = spring(2.6, .3), sT1 = spring(2.3, .35), sT2 = spring(2, .3), sT3 = spring(1.9, .28);
    let go = 0, t = 0, ph = 0, m = 1, lastY = 0;
    /* go：连着几段 moveTo 之间会有一帧没在移动，留 0.1 秒缓冲，步子不会打嗝 */
    return {
      object3D: rig.group,
      tick(dt, o) {
        dt = Math.min(dt, .05); const speed = o && o.speed != null ? o.speed : 1, moving = (go = !o || o.moving !== false ? .1 : go - dt) > 0, s = Math.sin;
        t += dt; m += ((moving ? 1 : 0) - m) * Math.min(1, dt * 9); if (moving) ph += dt * speed * (o && o.vx ? clamp(1.5 + Math.abs(o.vx) * .45, 1.7, 2.9) : 2.2);
        const br = s(t * TAU * .8), a = arch(ph) * m, y = bodyY(ph), vy = dt > 0 ? (y - lastY) / dt : 0; lastY = y; const K = clamp(vy / 700, -1, 1) * m;
        J.root.y = y * m + 16 * (1 - m); J.root.r = pitch(ph) * D * m;
        J.mid.sx = 1 - .055 * a; J.mid.sy = 1 + .03 * a + (1 - m) * .008 * br;
        J.hips.r = -10 * D * a; J.hips.y = 12 * a; J.hips.x = 14 * a; J.chest.r = 5 * D * a; J.chest.y = 4 * a;
        J.head.r = -J.root.r * .75 - 4 * D * a + D * (m * 1.5 * s(ph * TAU + 1) + (1 - m) * 1.2 * s(t * 1.7)); J.head.y = -K * 7 + (1 - m) * br * 2; J.head.x = -3 * a;
        J.ear.r = sE(K * .5 - m * .05 - (1 - m) * .42, dt); J.tuft.r = sTu(K * .25 - (1 - m) * .1, dt);
        J.skirt.y = sSk(-K * 7, dt); J.skirt.x = -4 * m * a;
        J.t1.r = sT1(K * .32 + m * .1 * s(ph * TAU + 2) + (1 - m) * .1 * s(t * TAU * 1.7), dt); J.t2.r = sT2(K * .3 + (1 - m) * .12 * s(t * TAU * 1.7), dt); J.t3.r = sT3(K * .36 + (1 - m) * .14 * s(t * TAU * 1.7), dt);
        for (const n in gait) {
          const g = gait[n], L = legs[n], q = ph - g.off, dir = (g.dir(q) * m + 90 * (1 - m)) * D, h = hind(L.P[0]), f = front(L.P[0]);
          const now = rig.where([['hips', h], ['chest', f], ['mid', 1], ['root', 1]], L.P), body = J.root.r + J.hips.r * h + J.chest.r * f, tgtY = n[0] === 'n' ? 780 : 758;
          let r = L0[n].r * (g.len(q) * m + (1 - m)); if (m < 1) r = r * m + (1 - m) * Math.min(r * 1.12, tgtY - 18 - now[1]);
          const over = now[1] + Math.sin(dir) * r - (tgtY - 14); if (over > 0) r -= over / Math.max(.5, Math.sin(dir));
          const st = clamp(r / (L.l1 + L.l2) / .985, 1, 1.12), rot = dir - L0[n].d * D, plant = smooth(.55, .98, Math.sin(dir)) * (n[1] === 'f' ? smooth(.1, .22, frac(q)) * (1 - smooth(.42, .5, frac(q))) : smooth(.5, .58, frac(q)) * (1 - smooth(.8, .9, frac(q))));
          const flat = n[1] === 'f' ? .2 : -.55, curl = n[1] === 'f' ? .5 * smooth(.5, .62, frac(q)) * (1 - smooth(.8, .95, frac(q))) : .4 * smooth(.05, .2, frac(q)) * (1 - smooth(.35, .5, frac(q)));
          L.solve(J, n, now, [now[0] + Math.cos(dir) * r, now[1] + Math.sin(dir) * r], body, st, (rot * (1 - plant * .75) + flat * plant * .3 + curl) * m + (1 - m) * rot * .3);
        }
        rig.ink(o); rig.deform();
      },
      rect: rig.rect
    };
    function frac(x) { return x - Math.floor(x); }
  }
});
