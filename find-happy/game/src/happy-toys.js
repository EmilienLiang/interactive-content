function happyToys(T,scene){
 const tau=2*Math.PI, V=(x,y,z)=>new T.Vector3(x,y,z);
 let seed=53024;const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const group=name=>{const g=new T.Group();g.name=name;g.renderOrder=9;g.visible=false;scene.add(g);return g};
 const ball=group('Happy · 蓝绒球'),cookie=group('Happy · 爪印饼干');
 function add(g,geo,options,n){
  const obj=new T.Mesh(geo,new T.MeshStandardMaterial({roughness:.91,metalness:0,...options,transparent:true,depthTest:true,depthWrite:true}));
  obj.renderOrder=9+n;g.add(obj);return obj;
 }
 const ambient=new T.HemisphereLight(0xfffbf7,0xf5dbc3,1.59);
 const key=new T.DirectionalLight(0xfff6e6,2.13),rim=new T.DirectionalLight(0xd9efff,1.4);
 key.position.set(-3,5,4);rim.position.set(3,2,-3);
 scene.add(ambient,key,rim);
 function surface(w,h,fn,isColor=true){
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
  fn(canvas.getContext('2d'),w,h);
  const t=new T.CanvasTexture(canvas);t.anisotropy=4;if(isColor)t.colorSpace=T.SRGBColorSpace;return t;
 }
 const nap=surface(512,256,(p,w,h)=>{
  p.fillStyle='#6281cc';p.fillRect(0,0,w,h);
  for(let i=0;i<21000;i++){
   const x=rnd()*w,y=rnd()*h,a=rnd()*tau,r=1+rnd()*3;
   p.strokeStyle=rnd()<.54?'#fffef038':'#14266150';p.lineWidth=.5+rnd();
   p.beginPath();p.moveTo(x,y);p.lineTo(x+r*Math.cos(a),y+r*Math.sin(a));p.stroke();
  }
 });
 add(ball,new T.SphereGeometry(.992,56,36),{map:nap,bumpMap:nap,bumpScale:.023},0);
 const path=new T.Curve();
 path.getPoint=(t,point=new T.Vector3())=>{
  const u=t*tau,x=Math.cos(u),y=Math.sin(u);
  return point.set(x*x*x,y*y*y,Math.sqrt(3)*x*y).multiplyScalar(.971);
 };
 add(ball,new T.TubeGeometry(path,144,.062,10,true),{color:0x445f9d},1);
 add(ball,new T.TubeGeometry(path,144,.048,10,true),{color:0xfff6dd},2).scale.setScalar(1.022);
 function baked(height){
  return surface(384,384,(p,w,h)=>{
   const radial=p.createRadialGradient(192,182,45,192,192,192);
   for(const [q,c] of [[0,'#ebb05e'],[.75,'#e8a653'],[.93,'#cc7e35'],[1,'#a75221']])radial.addColorStop(q,c);
   p.fillStyle=height?'#a4a4a4':radial;p.fillRect(0,0,w,h);
   for(let i=0;i<15630;i++){
    const x=rnd()*w,y=rnd()*h,d=rnd(),r=.32+Math.pow(d,7)*2.82;
    p.fillStyle=height?(rnd()<.5?'#4747478c':'#efefef66'):(rnd()<.47?'#75390c57':'#fff5b956');
    p.beginPath();p.ellipse(x,y,r,r*.68,rnd()*tau,0,tau);p.fill();
   }
   function stamp(draw){
    p.save();p.translate(192,192);
    for(const [dy,col] of [[3,height?'#c8c8c8':'#ffda89'],[-3,height?'#2a2a2a':'#8c4315'],[0,height?'#545454':'#b15f22']]){
     p.save();p.translate(0,dy);p.strokeStyle=col;p.fillStyle=col;draw();p.restore();
    }
    p.restore();
   }
   stamp(()=>{
    p.lineWidth=6;p.beginPath();p.arc(0,0,151,0,tau);p.stroke();
    for(let j=0;j<12;j++){const a=j*tau/12;p.beginPath();p.arc(Math.sin(a)*127,Math.cos(a)*127,4.1,0,tau);p.fill()}
    for(const s of [-1,1]){
     p.beginPath();p.ellipse(s*26,-62,20,28,s*.16,0,tau);p.fill();
     p.beginPath();p.ellipse(s*73,-22,18,26,s*.42,0,tau);p.fill();
    }
    p.beginPath();p.moveTo(0,-19);p.bezierCurveTo(-34,-19,-80,47,-60,69);p.bezierCurveTo(-40,91,-21,65,0,65);
    p.bezierCurveTo(21,65,40,91,60,69);p.bezierCurveTo(80,47,34,-19,0,-19);p.fill();
   });
  },!height);
 }
 const pos=[],uv=[],idx=[],N=96;
 const rings=[[.001,.182],[.72,.18],[.89,.168],[.96,.14],[.992,.085],[1,.03],[.998,-.076],[.96,-.14],[.9,-.17],[.001,-.175]];
 rings.forEach(([r,h],i)=>{
  for(let j=0;j<N;j++){
   const a=j/N*tau,rr=r*(1+.008*Math.cos(17*a)+.009*Math.sin(5*a)+.004*Math.cos(26*a));
   const x=Math.cos(a)*rr,y=Math.sin(a)*rr;
   pos.push(x,y,h);uv.push(.5+x*.489,.5+y*.489);
   if(i){const lo=(i-1)*N+j,hi=(i-1)*N+(j+1)%N;idx.push(lo,lo+N,hi+N,lo,hi+N,hi)}
  }
 });
 const shape=new T.BufferGeometry();shape.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 shape.setAttribute('uv',new T.Float32BufferAttribute(uv,2));shape.setIndex(idx);shape.computeVertexNormals();
 add(cookie,shape,{map:baked(false),bumpMap:baked(true),bumpScale:.057},0);
 return {ball,cookie};
}
