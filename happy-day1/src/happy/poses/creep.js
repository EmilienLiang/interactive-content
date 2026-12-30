/* 侧面走。身体朝右，正常站着走：背基本水平，头自然抬着，四条腿伸直撑着，肚子明显离地。腿从肩和胯前后摆，脚掌平放着落地；对角的两条腿一起动（近前和远后、远前和近后），身子平稳。
   原画里身子压得低、腿短，所以把身子整个抬高（RISE），腿顺着自己的方向拉长去够地面，脚掌反向缩回原来的大小。 */
HappyActor.registerView('creep', {
  assets: ['creep'], premultiplied: true,
  create(THREE, textures) {
    const R = window.HappyPoseRig, { smooth, spring, clamp, TAU, D } = R;
    const atlas = /*ATLAS*/{"size":[1173,722],"layers":[{"n":"farHind","a":[426,458,204,244],"p":[200,312],"h":[192,64,197,106,121,227,106,236,91,238,57,237,45,231,15,196,7,163,14,127,31,71,46,36]},{"n":"farFront","a":[0,458,203,264],"p":[556,311],"h":[192,246,178,255,161,258,107,257,72,248,33,201,5,88,12,48,181,38,196,232]},{"n":"tail","a":[634,458,283,229],"p":[14,269],"h":[271,44,276,106,254,134,138,215,117,217,79,206,39,159,20,125,14,99,37,45,76,17,157,5]},{"n":"body","a":[0,0,952,454],"p":[161,13],"h":[933,281,891,321,672,429,604,446,107,439,67,430,34,396,9,264,118,122,204,88,787,13,906,102]},{"n":"nearHind","a":[207,458,215,256],"p":[168,313],"h":[202,66,208,111,128,238,114,247,94,250,61,249,48,243,15,205,8,171,15,133,33,74,49,37]},{"n":"nearFront","a":[956,0,213,278],"p":[525,312],"h":[200,260,188,268,175,271,115,271,84,265,69,255,34,212,5,96,12,50,190,40,206,244]}]}/*END*/;
    /* 腿：P 肩或胯，F 脚踝；整条腿绕 P 摆，脚掌绕 F 转回水平。远侧两条是近侧的复制（见 tools/pose_layers.py），所以参数也照搬 */
    const far = ([px, py], [qx, qy], k) => p => [qx + (p[0] - px) * k, qy + (p[1] - py) * k], fH = far([284, 346], [310, 344], .95), fF = far([670, 352], [696, 349], .95);
    const FX = 34, legs = { nh: { P: [284, 346], F: [252, 528] }, nf: { P: [636 + FX, 352], F: [650 + FX, 546] } };      // FX：站直以后前腿往前挪一点，正好撑在胸口底下
    legs.fh = { P: fH(legs.nh.P), F: fH(legs.nh.F) }; legs.ff = { P: fF(legs.nf.P), F: fF(legs.nf.F) };
    const front = (x) => smooth(430, 660, x), hind = (x) => 1 - smooth(260, 500, x);
    const headW = (x, y) => smooth(690, 850, x + (250 - y) * .25) * (1 - smooth(330, 400, y) * (1 - smooth(860, 930, x)));
    const body = (cf, ch) => [['hips', ch], ['chest', cf], ['root', 1]];
    const J = {
      root: { p: [480, 420] }, chest: { p: [560, 330] }, hips: { p: [400, 330] }, head: { p: [770, 270] }, earN: { p: [800, 120] }, earF: { p: [1035, 105] }, tuft: { p: [920, 80] },
      skirt: { p: [480, 330] }, breath: { p: [480, 420] }, t1: { p: [232, 345] }, t2: { p: [165, 340] }, t3: { p: [105, 345] }
    };
    const ops = {}, ahead = n => { const [x, y] = atlas.layers.find(l => l.n === n).p; return [x + FX, y]; };
    for (const n in legs) {
      const L = legs[n], [px, py] = L.P; J[n + 'U'] = { p: L.P }; J[n + 'P'] = { p: L.F }; L.dx = L.F[0] - px; L.dy = L.F[1] - py; L.len = Math.hypot(L.dx, L.dy); L.a = Math.atan2(L.dy, L.dx);
      ops[n] = [[n + 'P', (x, y) => smooth(L.F[1] - 22, L.F[1] + 10, y)], [n + 'U', (x, y) => smooth(py - 10, py + 70, y)], ...body(front(px), hind(px))];
    }
    const rig = R.build(THREE, textures.creep, atlas, {
      origin: [520, 574], joints: J, ink: { R: { layer: 'nearFront', tip: [672 + FX, 584], deg: 76, len: 50, r: 84 }, L: { layer: 'farFront', tip: fF([672 + FX, 584]), deg: 76, len: 48, r: 80 } },
      layers: {
        farHind: { ops: ops.fh }, farFront: { at: ahead('farFront'), ops: ops.ff },
        tail: { step: 16, ops: [['t3', (x) => 1 - smooth(60, 135, x)], ['t2', (x) => 1 - smooth(120, 200, x)], ['t1', (x) => 1 - smooth(185, 260, x)], ...body(0, 1)] },
        body: {
          ops: [['tuft', (x, y) => smooth(95, 30, y) * smooth(800, 860, x)], ['earN', (x, y) => smooth(120, 320, y) * smooth(690, 730, x) * (1 - smooth(815, 868, x)) * (1 - smooth(350, 380, y))],
            ['earF', (x, y) => smooth(110, 320, y) * smooth(1015, 1060, x)], ['head', headW], ['skirt', (x, y) => smooth(350, 440, y) * smooth(180, 260, x) * (1 - smooth(820, 900, x))],
            ['breath', (x, y) => smooth(200, 420, x) * (1 - smooth(620, 760, x))], ['hips', hind], ['chest', front], ['root', 1]]
        },
        nearHind: { ops: ops.nh }, nearFront: { at: ahead('nearFront'), ops: ops.nf }
      }
    });
    /* 脚的中立位置和相位。对角同步，后脚比对角的前脚早一点点，看着不机械 */
    const feet = { nf: { x: 652 + FX, y: 540, ph: 0 }, fh: { x: 302, y: legs.fh.F[1] + 9, ph: .035 }, ff: { x: 676 + FX, y: legs.ff.F[1] - 5, ph: .5 }, nh: { x: 272, y: 538, ph: .535 } };
    const SWING = .42, UP = 20, STRIDE = .31, RISE = 78, HEADUP = 20, TAILUP = 14;      // 一条腿在空中的时间占比、抬脚高度、一个周期走多远（坐姿高的倍数）、身子抬高多少、头再抬多少、尾巴往上抬几度
    const sEN = spring(1.7, .28), sEF = spring(1.9, .28), sSk = spring(1.9, .3), sT1 = spring(1.6, .4), sT2 = spring(1.3, .35), sT3 = spring(1.2, .32), sTu = spring(3, .25);
    let go = 0, t = 0, ph = .1, m = 1, v = .6, reach = 44;
    /* go：连着几段 moveTo 之间会有一帧没在移动，留 0.1 秒缓冲，步子不会打嗝 */
    return {
      object3D: rig.group,
      tick(dt, o) {
        dt = Math.min(dt, .05); const speed = o && o.speed != null ? o.speed : 1, moving = (go = !o || o.moving !== false ? .1 : go - dt) > 0;
        /* 步频跟着移动速度走，步幅再按步频算，脚踩在地上不打滑 */
        if (o && o.moving && o.vx) v += (Math.abs(o.vx) - v) * Math.min(1, dt * 14); const f = clamp(v / STRIDE, 1.3, 3.6) * clamp(speed, .7, 1.25);
        reach += (clamp(v * R.U * (1 - SWING) / (2 * f), 26, 64) - reach) * Math.min(1, dt * 10);
        t += dt; m += ((moving ? 1 : 0) - m) * Math.min(1, dt * 10); if (moving) ph += dt * f;
        const p = ph * TAU, c = Math.cos, s = Math.sin, br = s(t * TAU * .45);
        /* 身子很稳：每半个周期轻轻起伏一次，胯和肩几乎不动；头抬着，跟着点一点点 */
        J.root.y = -RISE + m * 2.6 * c(2 * p + .5); J.root.r = m * .5 * D * s(2 * p); J.root.x = m * 1.5 * s(2 * p);
        J.chest.y = m * 1.6 * s(p); J.chest.r = 0; J.hips.y = m * 1.8 * s(p + 1.6); J.hips.r = m * .7 * D * s(p + .3);
        J.breath.sy = 1 + .012 * br; J.breath.sx = 1 - .003 * br;
        J.head.x = m * 3 * s(2 * p - .7); J.head.y = -HEADUP + m * 3 * s(2 * p + .8) + (1 - m) * 1.5 * br; J.head.r = D * (-4 + m * 1.1 * s(2 * p + .2) + (1 - m) * .8 * s(t * 1.3)) - J.root.r;
        const hv = J.head.r + J.root.r, lagX = J.root.x + J.head.x;
        J.earN.r = sEN(-hv * 1.2 + lagX * .008 + m * .05 * s(2 * p), dt); J.earF.r = sEF(-hv * 1.1 + lagX * .008, dt); J.tuft.r = sTu(-lagX * .014 + m * .05 * s(4 * p), dt);
        J.skirt.x = sSk(-lagX * 1.2 + m * 4 * s(2 * p + 1), dt); J.skirt.sy = 1 + .012 * m * s(2 * p + 1);
        const wag = m * s(p + .4) * 7 + (1 - m) * s(t * TAU * .9) * 9;
        J.t1.r = D * (TAILUP + sT1(wag * .7, dt)); J.t2.r = D * sT2(wag * 1.1, dt); J.t3.r = D * sT3(wag * 1.5, dt);
        for (const n in feet) {
          const q0 = feet[n], L = legs[n], q = (ph - q0.ph) - Math.floor(ph - q0.ph); let x, up = 0, air = 0;
          if (q < SWING) { const u = q / SWING; x = -reach + 2 * reach * u * u * (3 - 2 * u); up = Math.pow(s(Math.PI * u), 1.2); air = s(Math.PI * u); }      // 往前摆：腿略微收短离地，脚掌顺着腿走
          else x = reach - 2 * reach * (q - SWING) / (1 - SWING);                                                                                                       // 踩着地往后撑：脚掌始终放平
          const now = rig.where([['hips', hind(L.P[0])], ['chest', front(L.P[0])], ['root', 1]], L.P), tx = q0.x + x * m - now[0], ty = q0.y - UP * up * m - now[1];
          const turn = R.wrap(Math.atan2(ty, tx) - L.a), k = Math.hypot(tx, ty) / L.len, base = J.root.r + J.chest.r * front(L.P[0]) + J.hips.r * hind(L.P[0]);
          J[n + 'U'].r = turn - base; J[n + 'U'].sy = k; J[n + 'U'].sx = 1; J[n + 'P'].sy = 1 / k; J[n + 'P'].r = -turn * (1 - .55 * air * m);
        }
        rig.ink(o); rig.deform();
      },
      rect: rig.rect
    };
  }
});
