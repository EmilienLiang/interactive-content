/* 背对镜头坐着。后脑勺和背影，尾巴在身子左边使劲摇，偶尔歪一下头、抖一下耳朵。坐姿和正面坐姿一样高，可以直接在原地和正面互换。
   叼着东西往后拽：转到背面后 h.act('tug')，力度跟着 h.set({pull: 0 到 1}) 走，h.act('idle') 松口。咬住的地方在后脑勺挡住的那一侧，用 h.anchor('bite') 取。
   图是两张对齐的：一张没有尾巴的做身体，一张带尾巴的只取尾巴（见 tools/pose_key.py、tools/pose_layers.py）。 */
HappyActor.registerView('back', {
  assets: ['back'], premultiplied: true,
  photo: { w: .86, x: -.045, y: 1.075 },            // 证件照取景：宽是坐姿高的多少倍、左右偏多少、上沿在脚底上方多少。比正面放宽一些，把尾巴拍进去
  create(THREE, textures, actor) {
    const R = window.HappyPoseRig, { clamp, smooth, spring, TAU, D } = R;
    const atlas = /*ATLAS*/{"size":[797,752],"layers":[{"n":"body","a":[0,0,477,752],"p":[101,19],"h":[440,730,388,741,93,738,30,723,8,699,43,175,83,113,192,16,257,11,356,59,393,91,441,152,458,220,468,701]},{"n":"tail","a":[481,0,312,325],"p":[25,472],"h":[262,304,180,318,88,300,64,292,28,227,12,177,34,31,65,14,282,193,268,293]}]}/*END*/;
    const CX = 339, FY = 752, up = (x, y) => 1 - smooth(330, 740, y), headW = (x, y) => 1 - smooth(250, 345, y), T0 = [306, 707], T1 = [222, 692], T2 = [150, 622];
    const J = {
      sway: { p: [CX, FY] }, breath: { p: [CX, FY] }, bun: { p: [CX, FY] }, head: { p: [CX, 318] }, earL: { p: [190, 120] }, earR: { p: [490, 120] }, tuft: { p: [340, 90] }, t0: { p: T0 }, t1: { p: T1 }, t2: { p: T2 }
    };
    /* 尾巴上每一点离根部多远（沿着尾巴走的方向），决定哪一节骨头带着它动 */
    const along = (x, y) => (T0[0] - x) * .8 + (T0[1] - y) * .6;
    const rig = R.build(THREE, textures.back, atlas, {
      origin: [CX, FY], joints: J,          // 前爪被身子挡着，红爪印露不出来，不用染
      layers: {
        body: {
          step: 18, ops: [['tuft', (x, y) => smooth(95, 40, y)], ['earL', (x, y) => smooth(130, 290, y) * (1 - smooth(195, 262, x)) * (1 - smooth(318, 345, y))], ['earR', (x, y) => smooth(130, 290, y) * smooth(420, 485, x) * (1 - smooth(318, 345, y))],
            ['head', headW], ['bun', (x, y) => smooth(480, 640, y) * (1 - smooth(690, 745, y))], ['breath', up], ['sway', up]]
        },
        tail: { step: 14, ops: [['t2', (x, y) => smooth(120, 200, along(x, y))], ['t1', (x, y) => smooth(40, 120, along(x, y))], ['t0', (x, y) => smooth(-20, 40, along(x, y))]] }
      }
    });
    const sL = spring(2.2, .28), sR = spring(2.3, .28), s1 = spring(3.2, .34), s2 = spring(2.7, .3), sH = spring(1.6, .7), sT = spring(3, .3), bump = k => k <= 0 || k >= 1 ? 0 : Math.sin(Math.PI * k);
    let t = 0, lastH = 0, e = 0, pull = 0, beat = 0, wag = 0;            // e 是「正在拽」的程度，不拽的时候一直是 0，下面加的那几项就都不起作用
    const head = [0, 0], bite = [0, 0], local = (out, y) => { const q = rig.where([['head', 1], ['breath', 1], ['sway', 1]], [CX, y]); out[0] = (q[0] - CX) / R.U; out[1] = (FY - q[1]) / R.U; };
    return {
      object3D: rig.group,
      tick(dt) {
        dt = Math.min(dt, .05); t += dt; const s = Math.sin, br = s(t * TAU * .42), w = t * TAU * 2.7;
        /* 尾巴：根部带着整条甩，中段和尾尖慢半拍。甩得时快时慢 */
        const amp = 15 + 4 * s(t * 1.9), a = D * amp * s(w); J.t0.r = a + 14 * D; J.t1.r = s1(a * .55 + 2 * D, dt); J.t2.r = s2(a * .6 + 2 * D, dt);
        /* 往后拽：身体猛地往后一坐，再被纸一点一点带回来；头压低，左右小幅甩。越用力坐得越深、甩得越勤 */
        const on = !!actor && actor.front.name === 'tug'; e = on || e > .002 ? e + ((on ? 1 : 0) - e) * (1 - Math.exp(-dt * (on ? 11 : 8))) : 0; pull += (clamp(actor ? actor.F.pull : 0, 0, 1) - pull) * (1 - Math.exp(-dt * 8));
        beat += dt * (1.15 + .5 * pull); wag += dt * TAU * (2.5 + .8 * pull); const k = beat % 1, back = e * (.5 + .5 * pull) * (k < .2 ? smooth(0, .2, k) : 1 - smooth(.2, 1, k)), shake = e * (3 + 5 * pull) * (.45 + .55 * s(beat * 2.1) * s(beat * 2.1)) * s(wag);
        J.breath.sy = 1 + .007 * br; J.breath.sx = 1 - .003 * br; J.sway.r = D * .5 * s(w - .6) * .8; J.bun.x = 2.6 * s(w - .5);
        if (e) { J.breath.sy -= .055 * back + .02 * e; J.breath.sx += .035 * back + .012 * e; J.sway.r += D * e * (1 + 1.2 * pull) * s(beat * TAU * .5) - D * shake * .12; J.bun.x -= shake * .5; }
        /* 头：大部分时间直直地对着前面，隔两秒多歪一下 */
        const c = t % 2.6, tilt = sH((c > 1.1 && c < 1.9 ? (Math.floor(t / 2.6) % 2 ? -9 : 9) : 0) * (1 - e) + 1.2 * s(t * 1.3), dt) + shake; J.head.r = D * tilt; J.head.y = -1.5 * br; J.head.x = tilt * .5; if (e) J.head.y += 9 * e + 12 * back;
        const v = dt > 0 ? (tilt - lastH) / dt * D : 0; lastH = tilt; J.earL.r = sL(-v * .05 - .1 * bump((c - .5) / .14), dt); J.earR.r = sR(-v * .05 + .1 * bump((c - .56) / .14), dt); J.tuft.r = sT(-v * .06, dt);
        local(head, 200); local(bite, 232);
        rig.deform();
      },
      /* 身体某处的位置（本地坐标，单位是坐姿高），给取景框跟随用。bite 是嘴叼着东西的位置（在后脑勺背后），其他名字都给头 */
      anchor: n => n === 'bite' ? bite : head,
      rect: rig.rect
    };
  }
});
