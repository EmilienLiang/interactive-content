/* 背面埋头吃。屁股对着镜头，脑袋在柜子里拱，尾巴翘着使劲摇。四只脚站住不动。 */
HappyActor.registerView('eat', {
  assets: ['eat'], premultiplied: true,
  create(THREE, textures) {
    const R = window.HappyPoseRig, { smooth, spring, TAU, D } = R;
    const atlas = /*ATLAS*/{"size":[722,574],"layers":[{"n":"body","a":[0,0,426,574],"p":[5,121],"h":[290,17,349,55,413,270,409,546,387,563,346,567,41,562,24,536,14,310,32,116,80,42,111,22,223,7]},{"n":"tail","a":[430,0,288,347],"p":[0,0],"h":[261,25,266,40,272,105,265,212,231,283,171,322,112,322,48,289,10,209,16,131,51,87,111,31,171,15]}]}/*END*/;
    /* 越往上晃得越多，脚底不动 */
    const up = (x, y) => 1 - smooth(300, 672, y), J = {
      sway: { p: [224, 672] }, squash: { p: [224, 672] }, belly: { p: [224, 480] }, bun: { p: [224, 420] }, hem: { p: [224, 480] }, legL: { p: [110, 560] }, legR: { p: [335, 560] },
      t0: { p: [224, 236] }, t1: { p: [224, 150] }, t2: { p: [236, 70] }, tail: { p: [224, 236] }
    };
    const rig = R.build(THREE, textures.eat, atlas, {
      origin: [226, 684], joints: J, ink: { R: { layer: 'body', tip: [264, 639], deg: 88, len: 34, r: 27 }, L: { layer: 'body', tip: [190, 639], deg: 92, len: 34, r: 27 } },
      layers: {
        body: { step: 16, ops: [['bun', (x, y) => smooth(190, 320, y) * (1 - smooth(480, 590, y))], ['hem', (x, y) => smooth(330, 440, y) * (1 - smooth(470, 540, y)) * (1 - smooth(110, 175, Math.abs(x - 224)))], ['legL', (x, y) => (1 - smooth(190, 226, x)) * smooth(520, 600, y) * (1 - smooth(630, 670, y))], ['legR', (x, y) => smooth(226, 262, x) * smooth(520, 600, y) * (1 - smooth(630, 670, y))], ['squash', (x, y) => 1 - smooth(560, 672, y)], ['sway', up]] },
        tail: { at: [104, -86], step: 14, ops: [['t2', (x, y) => 1 - smooth(40, 150, y)], ['t1', (x, y) => 1 - smooth(110, 215, y)], ['t0', (x, y) => 1 - smooth(200, 250, y)], ['squash', 1], ['sway', 1]] }
      }
    });
    const s1 = spring(3.4, .3), s2 = spring(3, .26), hem = spring(2.4, .25), hy = spring(2.6, .25);
    let t = 0, ph = 0, m = 1, gulp = 0;
    return {
      object3D: rig.group,
      tick(dt, o) {
        dt = Math.min(dt, .05); const speed = o && o.speed != null ? o.speed : 1, s = Math.sin, still = o && o.still; t += dt; ph += dt * speed; m += ((still ? 0 : 1) - m) * Math.min(1, dt * 6);
        /* 拱食：两快一慢的节奏，身子跟着一耸一耸；每隔几秒往里再钻一下 */
        const mun = s(ph * TAU * 2.1), slow = s(ph * TAU * .37), dig = Math.pow(Math.max(0, s(ph * TAU * .27 + .6)), 6);
        gulp = m * (.55 + .45 * slow) * mun;
        J.squash.sy = 1 + .016 * gulp - .045 * dig * m + (1 - m) * .008 * s(t * 2.4); J.squash.sx = 1 - .009 * gulp + .028 * dig * m;
        const w = ph * TAU * 2.7, wagA = 1 + .35 * dig;
        J.sway.x = m * (6 * s(w) * .8 + 7 * s(ph * TAU * .5)); J.sway.r = D * m * (1.5 * s(w + .3) + 1.1 * s(ph * TAU * .5 + .6)); J.sway.y = dig * 4 * m;
        J.bun.x = m * 5 * s(w - .7); J.bun.sx = 1 + .012 * s(2 * w) * m; J.hem.x = hem(m * 9 * s(w - .4), dt); J.hem.y = hy(gulp * 5, dt);
        J.legL.x = -2.5 * m * Math.max(0, s(ph * TAU * .5)); J.legR.x = 2.5 * m * Math.max(0, -s(ph * TAU * .5));
        const a = D * (m * 24 * wagA + (1 - m) * 9) * s(w); J.t0.r = a - 7 * D; J.t1.r = s1(a * .55, dt); J.t2.r = s2(a * .75, dt);
        J.t0.sy = 1 + .02 * s(2 * w);
        rig.ink(o); rig.deform();
      },
      rect: rig.rect
    };
  }
});
