'use strict';
// Run with node tests/checkPaw.cjs. All distances use the original image's pixel scale.
// No WebGL or image decoding is required. Only the geometry and skeleton are evaluated.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
const file = f => path.join(__dirname, f);
const ctx = vm.createContext({
  window:{}, console, atob,
  document:{ createElement:()=>({ getContext:()=>new Proxy({}, {
    get:(target,key)=>target[key] || (()=>{})
  }) }) },
  Path2D: class {}
});
for (const f of ['../vendor/three.js','../src/rig.js']) vm.runInContext(fs.readFileSync(file(f),'utf8'),ctx,{filename:f});
const T = ctx.window.YQThree, V = T.Vector3;
const src = fs.readFileSync(file('../assets/hero.npy'));
assert.equal(src.length, 128+1672*941*4);
const samples=Buffer.alloc(224*236);
for (let j=0;j<236;j++) for (let i=0;i<224;i++) {
  samples[j*224+i]=Math.round(255*src.readFloatLE(128+4*(j*4*1672+Math.min(1671,780+i*4))));
}
const rig = ctx.happyRig(T,{depth:samples.toString('base64')});
const left=rig.legs[0], right=rig.legs[1]; // image left = Happy's right
const paw=rig.parts.length===5 ? rig.parts[4] : rig.parts[1], body=rig.parts[1];
const finite = v=>Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z);
const fixed = n=>Number(n.toFixed(5));
let vertices=0,weightError=0;
for(const mesh of rig.parts) {
  const {position,uv,skinIndex,skinWeight}=mesh.geometry.attributes;
  assert.equal(position.count, skinWeight.count);
  assert.equal(position.count, skinIndex.count);
  for(const attr of [position,uv,skinIndex,skinWeight]) assert(attr.array.every(Number.isFinite),mesh.name+' invalid attributes');
  for(let i=0;i<position.count;i++) {
    let sum=0;
    for(let j=0;j<4;j++){
      const w=skinWeight.getComponent(i,j),b=skinIndex.getComponent(i,j);
      assert(w>=0 && w<=1 && Number.isInteger(b) && b>=0 && b<mesh.skeleton.bones.length,mesh.name+' invalid skin weight/index '+i);
      sum+=w;
    }
    weightError=Math.max(weightError,Math.abs(sum-1));
    vertices++;
  }
}
console.log('Meshes:',rig.parts.map(m=>m.name).join(' / '),'vertices:',vertices,'weight error:',weightError.toExponential(2));
assert(weightError<1e-6);
function landmark(mesh,px,py){
 const {position}=mesh.geometry.attributes;
 let index=-1,min=Infinity;
 for(let i=0;i<position.count;i++){
  const d=Math.hypot(position.getX(i)+1138-px,895-position.getY(i)-py);
  if(d<min){min=d;index=i}
 }
 assert(min<9,'missing landmark '+px+','+py+' on '+mesh.name);
 return ()=>mesh.localToWorld(mesh.getVertexPosition(index,new V()));
}
const tips=[[979,858],[1038,882],[1096,858]].map(([x,y])=>landmark(paw,x,y));
const planted=landmark(body,1211,882);
const edges=[[0,1],[1,2],[2,0]];
const coords = b => b.getWorldPosition(new V());
function read(lift,lean,heave,scan){
 rig.pose({heave,lean,up:0,yaw:0,tilt:0,nod:0,sway:0,perk:0,tail:Array(7).fill(0),paw:lift,blink:0,lookX:0,lookY:0});
 rig.root.updateMatrixWorld(true);
 rig.skeleton.update();
 for(const b of rig.bones) assert(b.matrixWorld.elements.every(Number.isFinite),'invalid bone '+b.name);
 if(scan){
  const v=new V();
  for (const m of rig.parts) for (let i=0;i<m.geometry.attributes.position.count;i++)
   assert(finite(m.getVertexPosition(i,v)),m.name+' non-finite transformed vertex '+i);
 }
 const p=tips.map(get=>get()), shoulder=coords(left.upper),elbow=coords(left.elbow),wrist=coords(left.wrist);
 assert(p.every(finite));
 return {p,edges:edges.map(([a,b])=>p[a].distanceTo(p[b])),arm:[shoulder.distanceTo(elbow),elbow.distanceTo(wrist)],shoulder,elbow,wrist,
         planted:[coords(right.wrist),coords(right.toe),planted()]};
}
const base=read(0,0,0,true);
const tests=[];
for(const name of ['isolated','with breathing + lean']){
 const moving=name!=='isolated';
 let edgeDrift=0,upperDrift=0,foreDrift=0,contact=0,wristDrift=0,toeDrift=0,peak,finalError=0;
 for(let j=0;j<=40;j++){
  const phase=j/40, lift=.5-.5*Math.cos(2*Math.PI*phase);
  const m=read(lift,moving?16*Math.sin(phase*Math.PI):0,moving?3.6*Math.sin(phase*Math.PI*3):0,j===10||j===20||j===30);
  edgeDrift=Math.max(edgeDrift,...m.edges.map((d,i)=>Math.abs(d-base.edges[i])));
  upperDrift=Math.max(upperDrift,Math.abs(m.arm[0]-base.arm[0]));
  foreDrift=Math.max(foreDrift,Math.abs(m.arm[1]-base.arm[1]));
  wristDrift=Math.max(wristDrift,m.planted[0].distanceTo(base.planted[0]));
  toeDrift=Math.max(toeDrift,m.planted[1].distanceTo(base.planted[1]));
  contact=Math.max(contact,m.planted[2].distanceTo(base.planted[2]));
  if(j===20)peak=m;
  if(j===40)finalError=Math.max(...m.p.map((a,i)=>a.distanceTo(base.p[i])));
 }
 const rise=peak.p.map((a,i)=>fixed(a.y-base.p[i].y));
 const deltas=['shoulder','elbow','wrist'].map(k=>peak[k].clone().sub(base[k]).toArray().map(fixed));
 console.log(name,'peak projected rise (outer/center/inner px):',rise,'peak shoulder/elbow/wrist xyz offsets:',deltas);
 console.log('  max 3D drifts (px)',Object.fromEntries(Object.entries({edgeDrift,upperDrift,foreDrift,wristDrift,toeDrift,contact,finalError}).map(([k,v])=>[k,fixed(v)])));
 tests.push({name,edgeDrift,upperDrift,foreDrift,wristDrift,toeDrift,contact,finalError,rise});
}
assert.equal(rig.parts.length,5,'expected separate forelimb and paw meshes');
for(const t of tests){
 assert(Math.min(...t.rise)>10,t.name+': paw did not lift');
 for(const k of ['upperDrift','foreDrift','edgeDrift','finalError'])assert(t[k]<1e-3,t.name+': '+k+' = '+t[k]);
 for(const k of ['wristDrift','toeDrift','contact'])assert(t[k]<.1,t.name+': '+k+' = '+t[k]);
}
console.log('PASS: paw rigidity, link lengths, weights, finite geometry, planted foot, return to rest.');
