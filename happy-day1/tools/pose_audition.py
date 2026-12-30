#!/usr/bin/env python3
"""打包 audition/happy_poses.html：单文件、离线可开。姿势插件原样内联，一个字不改；宿主是下面这段最小实现。"""
import base64, io, sys
from pathlib import Path
from PIL import Image
ROOT = Path(__file__).resolve().parent.parent
POSES = ["_rig", "creep", "run", "run_b", "eat", "trot", "back"]
b64 = lambda b, m: f"data:{m};base64," + base64.b64encode(b).decode()
js = lambda p: p.read_text(encoding="utf-8").replace("</script", "<\\/script")
im = Image.open(ROOT.parent / "HappyLab.Interaction/assets/hero.png").convert("RGB").crop((800, 20, 1640, 930)); buf = io.BytesIO(); im.save(buf, "JPEG", quality=88)
assets = {n: b64((ROOT / f"assets/happy/poses/{n}.webp").read_bytes(), "image/webp") for n in ("creep", "run", "run_b", "eat", "trot", "back")}
import json
HTML = """<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Happy 新姿势试看</title>
<style>
*{box-sizing:border-box;margin:0}body{background:#e9e8ec;color:#2b2930;font:15px/1.5 -apple-system,"PingFang SC","Noto Sans SC",sans-serif;-webkit-font-smoothing:antialiased}
main{max-width:430px;margin:0 auto;background:#f6f5f7;min-height:100vh;padding-bottom:110px}
h1{font-size:20px;font-weight:600;padding:18px 18px 2px}p{padding:0 18px 12px;color:#6b6772;font-size:13px}
section{position:relative;border-top:1px solid #dedce2}section b{position:absolute;left:18px;top:10px;font-weight:500;font-size:13px;color:#6b6772;z-index:2}
body.dark section b:has(~canvas){color:#e4e2ea}canvas{display:block;width:100%}.pair{display:flex;height:270px}.pair>div{flex:1;position:relative;overflow:hidden}.pair img{position:absolute;height:226px;left:50%;top:32px;transform:translateX(-52%)}
#bar{position:fixed;left:0;right:0;bottom:0;background:#fffffff2;border-top:1px solid #dedce2;padding:10px 18px calc(12px + env(safe-area-inset-bottom))}#bar>div{max-width:394px;margin:0 auto;display:flex;align-items:center;gap:12px}
input[type=range]{flex:1;min-width:0;accent-color:#c8452f}output{width:44px;font-variant-numeric:tabular-nums;font-size:13px}button{border:1px solid #cfccd5;background:#fff;color:inherit;border-radius:8px;padding:8px 12px;font:inherit;font-size:14px;white-space:nowrap}button:active{background:#eee}button.on{background:#c8452f;border-color:#c8452f;color:#fff}#bar button{padding:8px 9px;font-size:13px}#bar output{width:32px}#bar>div{gap:8px}
</style></head><body><main>
<h1>Happy 新姿势试看</h1><p>左边是原画，右边和下面是新做的姿势，全部按同一只狗的大小摆放。</p>
<section class="pair" data-bg="1"><div><b>原画</b><img id="hero" alt="Happy 原画"></div><div><b>埋头吃</b><canvas id="eat"></canvas></div></section>
<section><b>背对镜头坐着</b><canvas id="back"></canvas></section>
<section><b>侧面走</b><canvas id="creep"></canvas></section>
<section><b>疯跑，绑定做的</b><canvas id="run"></canvas></section>
<section><b>疯跑，视频做的</b><canvas id="run_b"></canvas></section>
<section><b>小跑离开</b><canvas id="trot"></canvas></section>
</main><div id="bar"><div><span>速度</span><input id="spd" type="range" min="0.2" max="1.8" step="0.05" value="1"><output id="out">1.00</output><button id="stop">站住</button><button id="ink">红爪</button><button id="flip">镜像</button><button id="bg">背景</button></div></div>
<script>@THREE@</script>
<script>
/* 最小宿主：只实现约定里的 registerView，另加一块地面影子 */
window.THREE=window.YQThree;window.HappyActor={views:{},registerView(name,def){this.views[name]=def}};
</script>
@POSES@
<script>
(async()=>{
const ASSET=@ASSETS@,T=THREE,$=id=>document.getElementById(id);$('hero').src='@HERO@';
const dpr=Math.min(3,window.devicePixelRatio||1),gl=document.createElement('canvas'),R=new T.WebGLRenderer({canvas:gl,alpha:true,premultipliedAlpha:true,antialias:false});R.outputColorSpace=T.LinearSRGBColorSpace;R.setClearColor(0,0);
const W=Math.min(430,document.documentElement.clientWidth),scene=new T.Scene(),cam=new T.OrthographicCamera(0,1,1,0,-1e3,1e3);R.setPixelRatio(dpr);R.setSize(W,300,false);
const load=async(name)=>{const d=HappyActor.views[name],tex={};for(const k of d.assets){const im=new Image();im.src=ASSET[k];await im.decode();const t=new T.Texture(im);t.colorSpace=T.NoColorSpace;t.premultiplyAlpha=!!d.premultiplied;t.minFilter=T.LinearMipmapLinearFilter;t.anisotropy=4;t.needsUpdate=true;tex[k]=t}const p=d.create(T,tex);const g=new T.Group();g.add(p.object3D);g.visible=false;scene.add(g);return{p,g}};
const BG=[['#dcdae0','#cbc8d0','#f6f5f7'],['#efe2cf','#d9b98f','#f6f5f7'],['#8a93a8','#6c7488','#f6f5f7'],['#3a3f4d','#2a2e39','#f6f5f7']];let bg=0,speed=1,moving=true,ink=false,flip=false;const opt=r=>({speed:r.v?1:speed,moving,inkPaw:ink,flip,vx:r.v});
const rows={
 eat:{w:.5,h:270,size:200,step(r,dt){r.x=r.W*.5;r.y=248}},
 back:{w:1,h:262,size:205,step(r,dt){r.x=r.W*.5;r.y=236}},
 creep:{w:1,h:190,size:172,step(r,dt){r.v=.62*speed;r.x+=moving?r.v*r.size*dt:0;if(r.x>r.W+r.size*.8)r.x=-r.size*.86;r.y=168},x:W*.32},
 run:{w:1,h:214,size:150,step(r,dt){const v=1.75*speed*r.size;r.x+=moving?v*dt:0;if(r.x>r.W+r.size*1.1)r.x=-r.size*1.1;r.y=190},x:W*.5},
 run_b:{w:1,h:214,size:150,step(r,dt){const v=1.75*speed*r.size;r.x+=moving?v*dt:0;if(r.x>r.W+r.size*1.1)r.x=-r.size*1.1;r.y=190},x:W*.5},
 trot:{w:1,h:300,size:200,z:0,step(r,dt){r.z+=moving?dt*speed*.62:0;if(r.z>3.6)r.z=0;const k=1/(1+r.z);r.size=205*k;r.x=r.W*.5;r.y=112+174*k;r.a=Math.min(1,(3.6-r.z)*3,r.z*8+.02)}}
};
for(const n in rows){const r=rows[n];Object.assign(r,await load(n));r.cv=$(n);r.W=W*r.w;r.cv.width=Math.round(r.W*dpr);r.cv.height=Math.round(r.h*dpr);r.cv.style.height=r.h+'px';r.c=r.cv.getContext('2d');r.x=r.x==null?0:r.x;r.a=1}
function draw(n,dt){
 const r=rows[n],c=r.c,[a,b]=BG[bg];r.step(r,dt);r.p.tick(dt,opt(r));
 for(const k in rows)rows[k].g.visible=k===n;const F=flip?-1:1,X=flip?r.W-r.x:r.x;r.g.position.set(X,-r.y,0);r.g.scale.set(F*r.size,r.size,r.size);
 cam.left=0;cam.right=W;cam.top=0;cam.bottom=-300;cam.updateProjectionMatrix();R.render(scene,cam);
 c.setTransform(dpr,0,0,dpr,0,0);const gy=n==='trot'?112:r.y-14;c.fillStyle=a;c.fillRect(0,0,r.W,r.h);c.fillStyle=b;c.fillRect(0,gy,r.W,r.h-gy);
 c.globalAlpha=r.a;const q=r.p.rect(),cx=X+F*(q.x+q.w/2)*r.size,rx=q.w*.42*r.size;c.save();c.translate(cx,r.y);c.scale(1,.075);const g=c.createRadialGradient(0,0,0,0,0,rx);g.addColorStop(0,'rgba(40,30,28,.36)');g.addColorStop(.6,'rgba(40,30,28,.16)');g.addColorStop(1,'rgba(40,30,28,0)');c.fillStyle=g;c.fillRect(-rx,-rx,rx*2,rx*2);c.restore();
 c.drawImage(gl,0,0,Math.round(r.W*dpr),Math.round(r.h*dpr),0,0,r.W,r.h);c.globalAlpha=1;
}
let last=performance.now(),manual=false;
function frame(t){if(!manual){const dt=Math.min(.05,(t-last)/1000);for(const n in rows)draw(n,dt)}last=t;requestAnimationFrame(frame)}requestAnimationFrame(frame);
$('spd').oninput=e=>{speed=+e.target.value;$('out').textContent=speed.toFixed(2)};$('stop').onclick=e=>{moving=!moving;e.target.textContent=moving?'站住':'走动'};const sw=(id,f)=>$(id).onclick=e=>e.target.classList.toggle('on',f());sw('ink',()=>ink=!ink);sw('flip',()=>flip=!flip);$('bg').onclick=()=>{bg=(bg+1)%BG.length;document.body.classList.toggle('dark',bg>1)};
/* 给自动检查用：手动推进时间 */
window.__poses={rows,step(s){manual=true;for(let i=0;i<Math.round(s*60);i++)for(const n in rows){rows[n].step(rows[n],1/60);rows[n].p.tick(1/60,opt(rows[n]))}for(const n in rows)draw(n,0)},at(n,x){rows[n].x=x;rows[n].z=x},play(){manual=false},ready:true};
})();
</script></body></html>"""
out = HTML.replace("@THREE@", js(ROOT.parent / "game/vendor/three.js")).replace("@POSES@", "\n".join(f"<script>{js(ROOT / f'src/happy/poses/{n}.js')}</script>" for n in POSES)).replace("@ASSETS@", json.dumps(assets)).replace("@HERO@", b64(buf.getvalue(), "image/jpeg"))
f = ROOT / "audition/happy_poses.html"; f.parent.mkdir(exist_ok=True); f.write_text(out, encoding="utf-8"); print(f, round(f.stat().st_size / 1e6, 2), "MB")
