/* 侧面疯跑的另一种做法：图生视频抠出来的逐帧图集，正好一个完整步幅，首尾相接。接口和 run 完全一样。 */
HappyActor.registerView('run_b', {
  assets: ['run_b'], premultiplied: true,
  create(THREE, textures) {
    const A = /*ATLAS*/{"size":[3425,2355],"cols":5,"n":24,"cell":[683,469],"pad":2,"unit":420,"ox":344.1,"oy":457.0,"box":[[14,7,663,384],[19,8,655,410],[19,12,652,434],[26,25,640,438],[36,39,623,421],[30,42,616,417],[24,50,615,409],[29,54,610,404],[42,52,596,404],[38,47,600,407],[24,52,613,400],[25,62,611,388],[32,67,600,381],[42,57,586,388],[42,47,582,398],[49,37,571,406],[55,30,562,411],[50,23,566,416],[37,18,579,420],[37,15,580,422],[21,13,598,422],[15,14,633,418],[9,13,658,417],[12,10,663,413]],"dy":[16.1,11.5,6.5,0.4,-1.7,-2.1,-1.2,-0.3,0.9,2.6,4.4,6.2,7.9,9.4,10.5,11.8,13.4,15.0,16.3,17.4,19.0,20.4,20.8,19.0]}/*END*/, R = window.HappyPoseRig, U = A.unit, [CW, CH] = A.cell, [AW, AH] = A.size;
    const geo = new THREE.PlaneGeometry(CW / U, CH / U), mesh = new THREE.Mesh(geo, R.material(THREE, textures.run_b)), g = new THREE.Group(), uv = geo.attributes.uv;
    const px = (CW / 2 - A.ox) / U, py = (A.oy - CH / 2) / U; mesh.position.set(px, py, 0); mesh.renderOrder = 2; mesh.frustumCulled = false; g.add(mesh);
    /* 每帧右前爪爪尖的位置和朝向（格子坐标）：R 朝右时靠近镜头的那只，L 镜像后远侧那只 */
    const INK = { R: [[610,373,30],[592,410,38],[568,441,45],[525,459,62],[485,458,72],[445,457,75],[410,454,76],[378,454,78],[345,453,80],[320,451,82],[318,428,95],[358,436,82],[392,447,82],[405,426,98],[440,432,88],[492,432,85],[542,409,65],[575,378,40],[592,352,35],[602,328,40],[610,322,45],[638,337,36],[610,343,40],[612,360,35]],
      L: [[668,335,35],[666,348,38],[664,362,40],[655,380,42],[648,398,45],[634,426,52],[602,454,68],[562,455,75],[520,454,78],[483,451,78],[452,449,78],[425,448,80],[394,447,82],[366,443,88],[385,415,90],[420,402,90,0.6],[434,398,105],[476,404,95],[524,405,88],[567,387,75],[602,359,70],[642,333,40],[658,320,35],[665,324,35]] };
    const plain = mesh.material, ink = R.inker(THREE, textures.run_b, A.size);
    const STAND = 8; let go = 0, ph = 0, t = 0, cur = -1;
    const show = (i) => { if (i === cur) return; cur = i; const c = i % A.cols, r = Math.floor(i / A.cols), x0 = (c * (CW + A.pad)) / AW, y0 = 1 - (r * (CH + A.pad)) / AH, x1 = x0 + CW / AW, y1 = y0 - CH / AH; uv.setXY(0, x0, y0); uv.setXY(1, x1, y0); uv.setXY(2, x0, y1); uv.setXY(3, x1, y1); uv.needsUpdate = true; };
    show(0);
    /* go：连着几段 moveTo 之间会有一帧没在移动，留 0.1 秒缓冲，步子不会打嗝 */
    return {
      object3D: g,
      tick(dt, o) {
        const speed = o && o.speed != null ? o.speed : 1, moving = (go = !o || o.moving !== false ? .1 : go - dt) > 0; t += dt;
        if (moving) { ph += dt * speed * (o && o.vx ? R.clamp(1.4 + Math.abs(o.vx) * .4, 1.6, 2.7) : 2.1); ph -= Math.floor(ph); show(Math.floor(ph * A.n) % A.n); mesh.scale.y = 1; mesh.position.y = py - A.dy[cur] / U; }
        else { ph = STAND / A.n; show(STAND); const k = 1 + .012 * Math.sin(t * 5); mesh.scale.y = k; mesh.position.y = py - A.dy[cur] / U + (k - 1) * (CH / 2 - (CH - A.oy)) / U; }   // 站住时停在四脚着地的一帧，只留呼吸
        const s = o && o.inkPaw ? INK[o.flip ? 'L' : 'R'][cur] : null; mesh.material = s ? ink.mat : plain; if (s) { const f = 720 / U, a = s[2] * R.D; ink.cell((cur % A.cols) * (CW + A.pad), Math.floor(cur / A.cols) * (CH + A.pad), f); ink.at([s[0] * f, s[1] * f], [Math.cos(a), Math.sin(a)], 50, 72, s[3]); }
      },
      rect: () => { const [x, y, w, h] = A.box[cur]; return { x: (x - A.ox) / U, y: (A.oy - A.dy[cur] - y - h) / U, w: w / U, h: h / U }; }
    };
  }
});
