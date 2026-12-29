// happy-live.js — Happy 的动作时序。移植自 HappyLab.Interaction/src/live.js 的 tick，去掉了页面控件。
// 输出的 q 直接交给 rig.pose()。
function createHappyLive(stage) {
  'use strict';
  const pi = Math.PI, { sin, cos, max, min, exp } = Math;
  const clamp = (x, a, b) => min(b, max(a, x)), sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, gauss = v => exp(-v * v);
  const ease = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
  const ACT = { tilt: [.65, 2.8], shake: [.76, 3.1], ball: [.86, 4.8], sniff: [.8, 3.8], pet: [.58, 3.5], rest: [.5, 0], wag: [.82, 4], idle: [0, 0] };
  const q = { tilt: 0, yaw: 0, up: 0, nod: 0, heave: 0, lean: 0, sway: 0, perk: 0, blink: 0, lookX: 0, lookY: 0, paw: 0, reach: 0, load: 0, tail: Array(7).fill(0) };
  let now = 0, started = 0, turn = 0, plan = { action: 'idle', intensity: 0, duration: 0 }, nextBlink = 2.38, blinkAt = -2;
  let point = { x: 0, y: 0, time: -10 }, petSide = 1, playhead = 0, slow = false, slowStart = -3, onDone = null;
  const api = { q, vigor: .4, hold: null };

  function fire(action, o = {}) {
    if (!ACT[action]) action = 'idle';
    const [power, seconds] = ACT[action];
    if (action === 'pet') petSide = o.side || (turn % 2 ? 1 : -1);
    plan = { action, intensity: o.intensity === undefined ? power : o.intensity, duration: o.duration === undefined ? seconds : o.duration };
    started = now; turn++; slow = false; point.time = -20; onDone = o.done || null;
    return plan.duration;
  }
  api.fire = fire;
  api.lookAt = (x, y) => { point = { x: clamp(x, -1, 1), y: clamp(y, -1, 1), time: now }; };
  api.slowBlink = () => { slow = true; slowStart = now; };
  Object.defineProperty(api, 'action', { get: () => plan.action });

  api.tick = function (dt) {
    now += dt; const elapsed = now - started;
    if (plan.duration && elapsed >= plan.duration) { plan = { action: 'idle', intensity: 0, duration: 0 }; const f = onDone; onDone = null; if (f) f(); }
    const id = plan.action, v = plan.intensity, t = plan.duration ? elapsed / plan.duration : 0;
    const active = sm(0, .13, t) * sm(1, .80, t), rest = id === 'rest';
    let xx = point.x * sm(3.7, 2.2, now - point.time), yy = point.y * sm(3.7, 2.2, now - point.time);
    if (api.hold) { xx = api.hold[0]; yy = api.hold[1]; }
    let tilt = 0, up = 0, nod = 0, blink = 0, amt = 0, lift = 0, lean = 0, load = 0, reach = 0, perk = 0;
    const e = active * (.33 + .67 * v); let breath = sin(now * 2.48 + .23 * sin(now * 1.75));
    const toys = stage.happy.toys, toyShadow = stage.happy.toyShadow;
    if (toys) { toys.ball.visible = toys.cookie.visible = false; toyShadow.visible = false; }
    if (id === 'tilt') {
      tilt += e * (.295 + .016 * sin(21 * t)) * (turn % 2 === 1 ? -1 : 1); perk = e * .076; xx *= .18; yy = .27 * e;
    } else if (id === 'wag') {
      nod = sin(17 * t) * 9 * e; tilt += .095 * sin(2 * pi * t) * e; perk = .06 * e; amt = e;
    } else if (id === 'shake') {
      const height = .61 + .39 * v, prep = sm(0, .184, t) * sm(.967, .768, t), offer = sm(.100, .342, t) * sm(.838, .572, t);
      load = gauss((t - .103) / .071) + .52 * gauss((t - .836) / .056);
      lift = height * offer * (1 - .027 * sm(.352, .47, t) + .015 * gauss((t - .588) / .068)); reach = lift;
      lean = prep * (7 + 5 * v); nod = -5.6 * load - 9.6 * reach; tilt -= .059 * e; yy = -.22 * e - .42 * reach; amt = e * .46;
    } else if (id === 'pet') {
      tilt += petSide * e * .146; up = .12 * e; blink = sm(.13, .23, t) * sm(.91, .73, t) * (.9 + .1 * cos(11 * t)); amt = e * .48;
    } else if (rest) {
      blink = sm(0, .65, elapsed); up = -.168; nod = -26; tilt += .065; breath = .85 * sin(now * 1.45); xx = yy = 0;
    }
    if (id === 'ball' || id === 'sniff') {
      const r = id === 'ball', toy = toys && (r ? toys.ball : toys.cookie), lim = min(527, stage.happy.cam.right * .756), p = clamp(t, 0, 1);
      const x = r ? lim * (-cos(pi * 2 * p)) : lim * .85 * (-1 + .31 * sin(p * 5.1)); let y;
      if (r) {
        const peaks = [530, 313, 184, 109, 59, 26, 11], factors = peaks.map(a => Math.sqrt(a)); let total = factors.reduce((a, b) => a + b, 0), u = p * total, k = 0;
        while (k < peaks.length - 1 && u > factors[k]) u -= factors[k++];
        u /= factors[k]; y = 54 + peaks[k] * 4 * u * (1 - u);
      } else y = 550 + 126 * sin(p * 4.1);
      const size = (r ? 64 : 61) * sm(0, .065, t) * sm(1, .936, t);
      if (toy) {
        toy.visible = true; toy.position.set(x, y, 360); toy.scale.setScalar(max(.01, size));
        toy.rotation.set(r ? .48 * sin(p * 9) : .125, r ? .42 : -.18, r ? .24 - x / 70 : sin(t * 6) * .31);
        toyShadow.position.set(x, -9, -350); toyShadow.visible = r; toyShadow.userData.opacity = (.59 - .46 * sm(48, 464, y)) * sm(0, 35, size); toyShadow.scale.setScalar(.85 + y / 730);
      }
      xx = clamp(x / lim, -1, 1); yy = (y - 513) / 558;
      if (!r) { nod = 13 * (gauss((t - .38) / .043) + gauss((t - .55) / .048)); up = .057 * e; }
      amt = e * (r ? .87 : .45); tilt -= xx * e * (r ? .06 : .126); perk = e * .070;
    }
    if (now >= nextBlink) { blinkAt = now; nextBlink = now + 2.57 + Math.random() * 3.3; }
    const age = now - blinkAt; blink = max(blink, sm(0, .084, age) * sm(.235, .097, age));
    if (slow) { const a = now - slowStart; blink = max(blink, sm(0, .64, a) * sm(1.84, .8, a)); if (a > 1.85) slow = false; }
    q.blink = ease(q.blink, blink, blink > q.blink ? 68 : 22, dt);
    const rate = id === 'shake' ? 21 : 9.5;
    q.paw = ease(q.paw, lift, rate, dt); q.reach = ease(q.reach, reach, rate, dt); q.load = ease(q.load, load, 16, dt);
    const prior = q.tilt;
    q.tilt = ease(q.tilt, clamp(tilt + .014 * sin(.92 * now) + xx * .022, -.324, .324), 8.45, dt);
    q.sway = ease(q.sway, clamp((prior - q.tilt) / max(.004, dt) * .108, -.083, .083), 10, dt);
    q.yaw = ease(q.yaw, xx * .163 + .009 * sin(.888 * now), 8.85, dt);
    q.up = ease(q.up, up + yy * .117 + .014 * sin(now * 1.81), 8, dt);
    q.lookX = ease(q.lookX, xx * 1.94, 19, dt); q.lookY = ease(q.lookY, -yy * 1.46, 19, dt);
    q.heave = ease(q.heave, breath * 3.66 + nod * .16 - q.load * 4.6, 9, dt);
    q.nod = ease(q.nod, nod + .93 * sin(1.24 * now), 8.5, dt); q.lean = ease(q.lean, lean, 8, dt);
    q.perk = ease(q.perk, perk + .006 * sin(now * 2.17), 7, dt);
    const drive = rest ? .012 : clamp(api.vigor + .88 * amt, 0, 1.27);
    playhead += dt * (2.52 + drive * 6.75);
    const signal = (sin(playhead) + .11 * sin(playhead * 2.06)) * (.042 + .171 * drive) * min(1, drive * 6);
    q.tail[0] = ease(q.tail[0], signal, 20, dt);
    for (let i = 1; i < q.tail.length; i++) q.tail[i] = ease(q.tail[i], q.tail[i - 1] * (i === 1 ? .435 : .92), 14, dt);
  };
  return api;
}
