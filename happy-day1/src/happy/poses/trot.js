/* 背面小跑离开。两条后腿交替蹬，屁股左右扭，耳朵一颠一颠，尾巴翘得很高。 */
HappyActor.registerView('trot', {
  assets: ['trot'], premultiplied: true,
  create(THREE, textures) {
    const R = window.HappyPoseRig, { smooth, spring, clamp, TAU, D } = R;
    const atlas = /*ATLAS*/{"size":[987,923],"layers":[{"n":"farLeft","a":[224,683,154,198],"p":[62,560],"h":[144,180,124,189,80,191,57,188,41,177,35,167,9,71,7,33,11,21,138,21,142,30,144,54]},{"n":"farRight","a":[382,683,154,198],"p":[316,559],"h":[142,21,146,32,144,71,118,167,112,177,96,188,74,191,29,189,9,180,9,54,15,21]},{"n":"body","a":[0,0,514,679],"p":[8,9],"h":[304,21,374,74,497,221,436,640,388,666,72,659,56,649,25,411,25,182,71,113,130,68,233,14]},{"n":"nearLeft","a":[0,683,220,240],"p":[66,564],"h":[183,209,154,226,127,234,99,229,82,219,66,197,19,102,11,34,203,34,213,75,193,198]},{"n":"nearRight","a":[784,0,199,249],"p":[259,564],"h":[179,34,185,50,185,85,164,169,150,211,143,223,124,237,85,242,36,239,10,228,10,67,14,35]},{"n":"tail","a":[518,0,262,317],"p":[0,0],"h":[237,23,242,37,248,96,244,194,210,258,158,293,101,293,44,264,36,252,9,191,14,120,46,80,101,29,154,15]}]}/*END*/;
    const J = {
      root: { p: [265, 780] }, hipRoll: { p: [265, 520] }, rump: { p: [265, 560] }, chest: { p: [265, 330] }, head: { p: [262, 300] }, earL: { p: [105, 110] }, earR: { p: [415, 110] }, tuft: { p: [262, 70] }, hem: { p: [265, 560] },
      lU: { p: [178, 600] }, lP: { p: [186, 740] }, rU: { p: [345, 600] }, rP: { p: [338, 750] }, fl: { p: [142, 600] }, fr: { p: [322, 600] }, t0: { p: [286, 330] }, t1: { p: [292, 240] }, t2: { p: [310, 160] }
    };
    const rump = (x, y) => smooth(230, 420, y), headW = (x, y) => (1 - smooth(235, 320, y));
    const rig = R.build(THREE, textures.trot, atlas, {
      origin: [258, 800], joints: J, ink: { R: { layer: 'farRight', tip: [380, 757], deg: 90, len: 40, r: 72 }, L: { layer: 'farLeft', tip: [153, 757], deg: 90, len: 40, r: 72 } },
      layers: {
        farLeft: { step: 20, ops: [['fl', (x, y) => smooth(590, 700, y)], ['hipRoll', .5], ['root', 1]] }, farRight: { step: 20, ops: [['fr', (x, y) => smooth(590, 700, y)], ['hipRoll', .5], ['root', 1]] },
        body: {
          ops: [['tuft', (x, y) => smooth(85, 35, y)], ['earL', (x, y) => smooth(110, 290, y) * (1 - smooth(120, 170, x)) * (1 - smooth(318, 345, y))], ['earR', (x, y) => smooth(110, 290, y) * smooth(362, 405, x) * (1 - smooth(318, 345, y))],
            ['head', headW], ['hem', (x, y) => smooth(560, 670, y)], ['rump', (x, y) => smooth(330, 520, y)], ['hipRoll', rump], ['root', 1]]
        },
        nearLeft: { step: 16, ops: [['lP', (x, y) => smooth(690, 770, y)], ['lU', (x, y) => smooth(585, 690, y)], ['rump', 1], ['hipRoll', 1], ['root', 1]] },
        nearRight: { step: 16, ops: [['rP', (x, y) => smooth(690, 770, y)], ['rU', (x, y) => smooth(585, 690, y)], ['rump', 1], ['hipRoll', 1], ['root', 1]] },
        tail: { at: [176, 42], step: 14, ops: [['t2', (x, y) => 1 - smooth(120, 220, y)], ['t1', (x, y) => 1 - smooth(200, 290, y)], ['t0', (x, y) => 1 - smooth(290, 345, y)], ['rump', .3], ['hipRoll', .8], ['root', 1]] }
      }
    });
    const eL = spring(2.6, .2), eR = spring(2.7, .2), tu = spring(3.6, .22), h1 = spring(2.6, .25), h2 = spring(2.4, .25), s1 = spring(2.6, .28), s2 = spring(2.4, .24), hd = spring(3, .35);
    let go = 0, t = 0, ph = 0, m = 1, lastB = 0;
    /* go：连着几段 moveTo 之间会有一帧没在移动，留 0.1 秒缓冲，步子不会打嗝 */
    return {
      object3D: rig.group,
      tick(dt, o) {
        dt = Math.min(dt, .05); const speed = o && o.speed != null ? o.speed : 1, moving = (go = !o || o.moving !== false ? .1 : go - dt) > 0, s = Math.sin, c = Math.cos;
        t += dt; m += ((moving ? 1 : 0) - m) * Math.min(1, dt * 8); if (moving) ph += dt * speed * 2.1;
        const p = ph * TAU, br = s(t * TAU * .6), hop = Math.abs(s(p)), b = -Math.pow(hop, .8) * 20 * m, vb = dt > 0 ? clamp((b - lastB) / dt / 260, -1, 1) : 0; lastB = b;
        /* 每半拍换一条后腿蹬地，身子起伏两次，屁股朝抬起的那条腿那边歪 */
        J.root.y = b + 5 * m; J.root.x = 7 * m * c(p); J.root.r = D * 1.4 * m * c(p);
        J.hipRoll.r = D * 4.2 * m * c(p); J.hipRoll.x = 5 * m * c(p - .4); J.rump.sy = 1 + m * (.03 * hop - .035 * Math.pow(1 - hop, 3)) + (1 - m) * .006 * br; J.rump.sx = 1 - m * (.015 * hop - .025 * Math.pow(1 - hop, 3));
        J.head.y = hd(vb * 7 * m, dt) + (1 - m) * br * 1.5; J.head.r = -D * 3.2 * m * c(p - .5) + (1 - m) * D * 1.2 * s(t * 1.1); J.head.x = -4 * m * c(p - .3);
        const flap = vb * .34 * m; J.earL.r = eL(-flap + .05 * m * c(p), dt) + (m * .06); J.earR.r = eR(flap + .05 * m * c(p), dt) - (m * .06); J.earL.sy = J.earR.sy = 1 - .05 * vb * m; J.tuft.r = tu(.1 * m * c(p), dt); J.tuft.sy = 1 - .12 * vb * m;
        J.hem.x = h1(-9 * m * c(p), dt); J.hem.y = h2(vb * 6 * m, dt);
        const leg = (k, q, side) => {
          const u = Math.max(0, s(q)), lift = Math.pow(u, .9) * m, push = Math.max(0, -s(q)) * m;
          J[k + 'U'].sy = 1 - .3 * lift + .05 * push - (1 - m) * 0; J[k + 'U'].x = side * (-7 * lift + 3 * push); J[k + 'U'].r = side * D * 5 * lift; J[k + 'P'].y = -14 * lift; J[k + 'P'].sy = 1 - .16 * lift; J[k + 'P'].x = side * -4 * lift;
          J[k + 'P'].y -= b + 5 * m; J[k + 'P'].y += lift * b * .55;
        };
        leg('l', p, -1); leg('r', p + Math.PI, 1);
        J.lP.y += 9 * (1 - Math.max(0, s(p)) * m); J.lP.y += 0; const fu = Math.max(0, s(p + Math.PI)) * m, gu = Math.max(0, s(p)) * m; J.fl.sy = 1 - .26 * fu; J.fr.sy = 1 - .26 * gu; J.fl.y = -(b + 5 * m) * (1 - .5 * fu); J.fr.y = -(b + 5 * m) * (1 - .5 * gu);
        const wag = D * (m * 13 * s(p * 1 + .8) + (1 - m) * 12 * s(t * TAU * 1.6)); J.t0.r = wag + 5 * D; J.t1.r = s1(wag * .7 + vb * .06, dt); J.t2.r = s2(wag * .9 + vb * .1, dt); J.t0.sy = 1 - .03 * vb;
        rig.ink(o); rig.deform();
      },
      rect: rig.rect
    };
  }
});
