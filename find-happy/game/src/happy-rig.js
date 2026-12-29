// 来自 HappyLab.Interaction/src/rig.js，仅增加 tint / fade 两个统一变量，用于场景调色与淡入淡出。
// All coordinates in the rest rig use the original 1672 × 941 portrait.
function happyRig(T,art) {
 const root=new T.Group(),bones=[],links=[],parts=[],eyes=[],ears=[],legs=[],tail=[];
 const V=T.Vector3,lim=(x,l,h)=>Math.min(h,Math.max(l,x)),mix=(a,b,t)=>a+(b-a)*t;
 const sm=(a,b,v)=>{let q=lim((v-a)/(b-a),0,1);return q*q*(3-2*q)};
 const depth=Uint8Array.from(atob(art.depth),v=>v.charCodeAt(0));
 const field=(x,y)=>depth[lim(Math.round(y/4),0,235)*224+lim(Math.round((x-780)/4),0,223)]/255;
 const at=(x,y,z)=>new V(x-1138,895-y,z);
 function bone(parent,name,x,y,z){
  const b=new T.Bone();b.userData.index=bones.length;b.name=name;b.userData.P=at(x,y,z);
  b.position.copy(b.userData.P);if(parent){b.position.sub(parent.userData.P);links.push([parent,b])}
  b.userData.rest=b.position.clone();(parent||root).add(b);bones.push(b);return b;
 }
 const hips=bone(null,'臀部',1136,738,-10);
 const body=bone(hips,'胸口',1138,537,62);
 const head=bone(body,'颈部',1139,385,135);
 const face=bone(head,'头部',1143,255,155);
 const nose=bone(face,'鼻尖',1140,321,229);
 for(let k=0;k<2;k++){
  let side=k?1:-1;
  let ear=bone(face,'耳根'+k,1140+side*158,212,122);
  bone(ear,'耳尖'+k,1138+side*190,407,113);ears.push(ear);
  const upper=bone(body,'肩'+k,k?1238:1030,555,k?60:94);
  const elbow=bone(upper,'肘'+k,k?1242:1029,k?711:683,k?32:56);
  const wrist=bone(elbow,'爪腕'+k,k?1210:1035,k?858:843,k?137:111);
  const toe=bone(wrist,'趾'+k,k?1209:1036.5,883,k?177:124.75);
  legs.push({upper,elbow,wrist,toe});
 }
 [[1271,692],[1314,660],[1352,618],[1387,581],[1419,550],[1456,532],[1509,524]].forEach(([x,y],i)=>tail.push(bone(i?tail[i-1]:hips,'尾'+i,x,y,-110-i*3)));
 root.updateMatrixWorld(true);
 const skeleton=new T.Skeleton(bones);
 const tex=art.fur,tailMask=art.tailMask,tailTex=art.tail;
 const outlines=[
  'M 976 393 Q 945 443 950 494 C 923 544 945 550 928 593 Q 922 642 920 665 Q 893 737 904 752 C 883 800 913 853 956 853 C 964 886 990 903 1042 896 Q 1107 893 1117 883 L 1148 880 Q 1172 893 1217 893 C 1251 895 1274 883 1291 867 Q 1382 852 1420 811 Q 1380 728 1357 681 L 1330 604 Q 1310 561 1305 507 Q 1294 438 1260 395 Q 1112 309 976 393 Z',
  'M 972 144 Q 1004 129 1043 121 Q 1122 33 1200 93 C 1271 119 1326 166 1368 218 Q 1409 305 1380 393 Q 1340 455 1273 444 Q 1139 422 981 440 Q 932 446 899 387 Q 863 358 868 293 Q 885 203 972 144 Z'
 ];
 function stencil(id){
  const c=document.createElement('canvas');c.width=700;c.height=940;const g=c.getContext('2d');g.translate(-790,0);
  g.fillStyle='black';g.fillRect(790,0,700,940);g.filter='blur(19px)';g.fillStyle='white';
  g.fill(new Path2D(outlines[id]));const m=new T.CanvasTexture(c);m.generateMipmaps=false;m.minFilter=T.LinearFilter;return m;
 }
 const common={projectedWrist:{value:new T.Vector2()},rise:{value:0},blink:{value:0},look:{value:new T.Vector2()},light:{value:0},tint:{value:new T.Vector3(1,1,1)},fade:{value:1}};
 const vert=[
  '#include <common>','#include <skinning_pars_vertex>',
  'varying vec2 st;uniform vec2 spread;varying float zz;',
  'void main(){ st=uv; vec3 transformed = vec3(position);',
  '#include <skinbase_vertex>','#include <skinning_vertex>',
  '#if LAYER == 3 || LAYER == 4',
  'float persp = (transformed.z-position.z)/(1320.0-transformed.z);',
  'transformed.xy += (transformed.xy-vec2(37.,158.))*persp;',
  '#endif',
  'zz=transformed.z;transformed.xy+=spread;gl_Position=projectionMatrix*modelViewMatrix*vec4(transformed,1.);}'
 ].join('\n');
 const frag=String.raw`
 precision highp float;
 varying vec2 st;varying float zz;
 uniform sampler2D portrait,mask,plume;
 uniform float blink,light,debugFade,fade;uniform vec3 tint;
 uniform vec2 look,projectedWrist;uniform float rise;
 float S(float l,float h,float x){float t=clamp((x-l)/(h-l),0.,1.);return t*t*(3.-2.*t);}
 vec2 pt(vec2 p){return vec2(p.x/1672.,1.-p.y/941.);}
 // The lid travels on a curved boundary. The original iris texture moves inside it.
 vec2 lid(vec2 p,vec2 center,float roll){
  mat2 rot=mat2(cos(roll),-sin(roll),sin(roll),cos(roll));
  vec2 q=rot*(p-center);
  float w=S(23.,16.,abs(q.x));
  float arc=sqrt(max(0.,1.-q.x*q.x/415.));
  float top=-18.9*arc,bot=18.8*arc, fold=arc*4.+.4;
  float a=mix(top,fold,blink),b=mix(bot,fold+.65,blink);
  float r=(a-top)*S(-38.,a,q.y)*S(a+.62,a,q.y) -(bot-b)*S(39.,b,q.y)*S(b-.62,b,q.y);
  return p-mat2(rot[0].x,rot[1].x,rot[0].y,rot[1].y)*vec2(0.,r*w)-look*w*S(18.,9.,abs(q.y))*(1.-blink);
 }
 void main(){
  vec2 p=vec2(st.x*1672.,(1.-st.y)*941.);float x=p.x,y=p.y;
  vec2 loc=vec2((x-790.)/700.,1.-y/940.);
  float m=texture2D(mask,loc).r;float alpha=0.;vec3 rgb;
  #if LAYER == 0
   vec2 q=vec2((x-1160.)/512.,1.-(y-280.)/570.);
   alpha=texture2D(mask,q).r;
   rgb=texture2D(plume,q).rgb;
   float w=S(1250.,1320.,x)*S(735.,643.,y);
   rgb=mix(vec3(.841,.815,.795),rgb,w);
   rgb+=.088*(1.-alpha);
   float soft=length(vec2((x-1411.)/116.,(y-637.)/132.));
   alpha=max(alpha,S(1.09,.52,soft)*S(.025,.24,alpha)*.96);
  #else
   vec2 pp=p;
   #if LAYER == 2
    pp=lid(lid(p,vec2(1074.2,256.1),-.12),vec2(1210.8,262.2),.16);
   #else
    // Concealed upper neck extends behind the muzzle.
    float n=420.+.00080*(x-1136.)*(x-1136.);
    pp.y+=2.*max(0.,n-y)*S(211.,137.,abs(x-1136.));
   #endif
   rgb=texture2D(portrait,pt(pp)).rgb;
   float u=(x-1120.)/400.,v=(min(y,603.)-300.)/300.;
   float bg=199.45-15.83*u+8.53*v-.35*u*u+2.18*u*v-7.36*v*v-.66*u*u*u-1.51*u*u*v+3.25*u*v*v+2.56*v*v*v;
   float luminance=rgb.g*255.-bg;
   float warmth=(rgb.r-rgb.b)*255.+6.;
   float key=max(S(3.1,38.,luminance),S(2.6,11.,warmth));
   float edge=max(S(.62,.9,m),S(.002,.14,m)*key);
   #if LAYER == 3 || LAYER == 4
    // One optical surface from shoulder to toe. Both pieces share UV,
    // lighting, depth and skin weights in the cuff overlap.
    float d0=sin(y*.22+x*.09)+.68*sin(y*.83-x*.47)+.33*sin(y*.55);
    float dl=x-1035.;
    float a0=abs(dl);
    float outer=950.-14.*S(589.,703.,y)+18.*S(727.,823.,y)+14.*S(835.,864.,y);
    float inner=1060.+46.*S(525.,660.,y)+13.*S(660.,754.,y)-6.*S(809.,863.,y);
    float seam=S(outer-5.,outer+15.,x+d0*2.5)*S(inner+12.,inner-10.,x+d0*2.);
    float bottom=895.25-4.*pow(min(1.,a0/54.),2.)-21.*pow(min(1.,max(0.,(a0-38.)/40.)),2.);
    bottom-=13.*S(65.,82.,a0);
    float rim=84.+3.*S(790.,828.,y)-13.*S(836.,870.,y);
    float claws=1.22*sin(.63*x)+1.05*sin(.31*x+.18*y)+.64*sin(1.32*x);
    float contour=mix(seam,S(rim+3.,rim-8.,a0+1.55*d0),S(769.,841.,y));
    float splitY=816.+.00138*dl*dl+1.3*d0;
    #if LAYER == 3
     alpha=contour*S(475.,564.,y)*S(splitY+17.,splitY+6.,y);
    #else
     alpha=contour*S(splitY-13.,splitY+5.,y)*S(bottom+1.65,bottom-2.1,y-claws);
    #endif
    rgb+=rise*vec3(.11,.103,.088)*S(bottom-10.,bottom,y)*S(.78,.24,rgb.r);
    float arc=S(504.,682.,y)*S(836.,641.,y);
    float roundLight=.029*S(633.,811.,y)-.079*S(848.,892.,y)-.077*S(28.,96.,a0)*S(522.,660.,y)-.046*S(33.,81.,dl)*S(561.,729.,y);
    rgb*=1.+rise*(roundLight-.05*arc);
   #elif LAYER == 2
    alpha=edge;

    float cut=423.+.00060*(x-1136.)*(x-1136.);
    float joining=S(101.,151.,abs(x-1136.));
    alpha*=mix(S(cut+14.,cut-19.,y),S(459.,427.,y),joining);
    alpha*=mix(1.,S(.28,.7,m),S(429.,462.,y)*S(130.,230.,abs(x-1136.)));
   #else
    float toe=879.+17.*S(47.,84.,abs(x-1137.))-34.*S(117.,172.,abs(x-1137.));
    toe-=.0019*pow(max(abs(x-1137.)-170.,0.),2.);
    toe+=2.*sin(.45*x)*sin(.19*x);
    float foot=mix(toe,846.-.30*(x-1340.),S(1310.,1391.,x));
    float bound=1294.+.27*(y-471.)+max(0.,y-690.)*.181+2.*sin(y*.213);
    alpha=edge;
    alpha=mix(alpha,S(bound+10.,bound-9.,x)*S(.022,.37,m),S(1250.,1310.,x)*S(396.,465.,y));
    float left=911.+.00075*pow(y-769.,2.);
    alpha*=mix(1.,S(left-25.,left+5.,x),S(590.,803.,y));
    alpha*=S(foot+4.,foot-4.,y)*S(335.,406.,y);
    float neckline=133.+.27*(y-377.)+2.6*sin(y*.38);
    alpha*=mix(S(neckline+7.,neckline-4.,abs(x-1131.)),1.,S(424.,484.,y));
    alpha*=mix(1.,S(.12,.6,m),S(762.,858.,y));
    // Fur behind the moving leg is projected from the opposite haunch.
    float cx=x-989.;
    float feather=1.8*sin(x*.31+y*.17)+1.4*sin(y*.72-x*.24)+sin(.82*x-.09*y);
    float fill=S(533.,692.,y)*S(1134.,1102.,x+feather)*S(897.,937.,x);
    float sole=825.-.0042*(cx+24.)*(cx+24.)-26.*S(-4.,76.,cx)+204.*S(86.,153.,cx);
    float flank=967.-42.*S(591.,751.,y)+16.*S(775.,844.,y);
    float under=S(sole+5.,sole-5.,y-feather)*S(flank-11.,flank+8.,x+feather);
    float shade=1.-.033*S(576.,716.,y)-.062*S(955.,1090.,x)-.215*S(sole-24.,sole,y);
    vec2 behind=vec2(1328.-cx*.74,725.+(y-719.)*.765+2.*sin(.011*x));
    vec3 hiddenFur=texture2D(portrait,pt(behind)).rgb;
    vec3 deep=texture2D(portrait,pt(vec2(1102.+17.*sin(y*.017)+.34*(x-1070.),566.+.82*(y-522.)))).rgb;
    hiddenFur=mix(hiddenFur,deep,S(1000.,1096.,x));
    float rightEdge=S(1110.,1132.,x);
    rgb=mix(rgb,hiddenFur*shade,fill);
    float cover=S(517.,692.,y)*(1.-rightEdge);
    alpha=mix(alpha,under,cover);
    // A moving shadow travels up the chest beneath the wrist.
    vec2 dst=p-projectedWrist;
    float occl=exp(-dot(dst*vec2(.009,.009),dst*vec2(.009,.009)));
    float sideShadow=S(578.,714.,y)*S(848.,760.,y)*S(1165.,1100.,x)*S(986.,1075.,x);
    rgb*=1.-rise*(.264*occl+.11*sideShadow);

   #endif
   rgb=mix(min(vec3(1.),rgb+max(vec3(.0),rgb-vec3(bg/255.))*(1.-alpha)*1.6),rgb,S(.4,.89,m));
  #endif
  if(alpha<.018)discard;
  rgb*=1.+light*(.31+.002*zz);
  rgb*=tint;
  gl_FragColor=vec4(rgb,alpha*debugFade*fade);
 }`;
 function addPart(name,id,box,step){
  const positions=[],uv=[],idx=[],si=[],sw=[];
  const [x0,y0,x1,y1]=box,W=Math.ceil((x1-x0)/step),H=Math.ceil((y1-y0)/step);
  for(let j=0;j<=H;j++)for(let i=0;i<=W;i++){
   const x=mix(x0,x1,i/W),y=mix(y0,y1,j/H),d=field(x,y);
   let z,w;
   if(!id){
    const u=lim(((x-1271)*.78+(692-y)*.68)/44,0,5.999);
    const k=Math.floor(u),t=u-k;
    w=[[tail[k],1-t],[tail[k+1],t]];z=-126+lim(d-.44,-.065,.11)*166;
   }else if(id===1){
    const side=sm(1107,1154,x),k=x<1136?0:1;
    const leg=legs[k];
    const paw=sm(742,849,y),el=sm(590,725,y);
    const front=k*sm(483,672,y)*sm(215,108,Math.abs(x-1136))*sm(0,.30,Math.abs(side-.5));
    const belly=sm(580,802,y);
    w=[[body,(1-front)*(1-belly)+front*(1-el)],[hips,(1-front)*belly],[leg.elbow,front*el*(1-paw)],[leg.wrist,front*paw]];
    z=55+lim(d-.55,-.090,.235)*370;
   }else if(id===3||id===4){
    const {upper,elbow,wrist}=legs[0];
    const blend=sm(478,607,y),hinge=sm(605,756,y),cuff=sm(786,832,y);
    w=[[body,1-blend],[upper,blend*(1-hinge)],[elbow,blend*hinge*(1-cuff)],[wrist,cuff]];
    // The same cross section and the same bind pose extend through the wrist.
    const u=y-683;
    const rail=56+.0234375*u+.3203125*Math.sqrt(u*u+1030);
    const side=(x-(1029+u*.0375))/99;
    z=rail+10-18*Math.min(1.42,side*side);
   }else{
    const left=x<1138,k=left?0:1;
    const ear=sm(104,204,Math.abs(x-1139))*sm(152,322,y);
    w=[[face,1-ear],[ears[k],ear]];
    const bridge=Math.exp(-(((x-1140)/51)**2+((y-316)/51)**2));
    z=148+lim(d-.635,-.091,.19)*390+bridge*22;
   }
   positions.push(x-1138,895-y,z);uv.push(x/1672,1-y/941);
   for(let r=0;r<4;r++){si.push(w[r]?w[r][0].userData.index:0);sw.push(w[r]?w[r][1]:0)}
   if(i<W&&j<H){const a=i+j*(W+1);idx.push(a,a+W+1,a+1,a+1,a+W+1,a+W+2)}
  }
  const g=new T.BufferGeometry();
  for(const [key,a,n] of [['position',positions,3],['uv',uv,2],['skinWeight',sw,4]])g.setAttribute(key,new T.Float32BufferAttribute(a,n));
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute(si,4));g.setIndex(idx);
  const uniforms={...common,portrait:{value:tex},mask:{value:id===0?tailMask:stencil(id===2?1:0)},plume:{value:tailTex},spread:{value:new T.Vector2()},debugFade:{value:1}};
  const mat=new T.ShaderMaterial({defines:{LAYER:id},uniforms,vertexShader:vert,fragmentShader:frag,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide});
  mat.forceSinglePass=true;
  const part=new T.SkinnedMesh(g,mat);part.bind(skeleton);part.frustumCulled=false;part.name=name;part.renderOrder=[2,3,6,4,5][id];parts.push(part);root.add(part);
 }
 addPart('尾羽',0,[1160,280,1672,850],7);addPart('躯干与支撑腿',1,[801,330,1470,920],6);addPart('头部与垂耳',2,[795,14,1470,482],4);
 addPart('右前腿',3,[891,468,1146,852],3);addPart('右前爪',4,[891,783,1146,909],3);
 function setPart(spread=0,debug=0){
  [[334,-54],[0,-68],[-428,53],[-271,-50],[-530,2]].forEach(([x,y],i)=>{
   parts[i].material.uniforms.spread.value.set(x*spread,y*spread);
   parts[i].material.uniforms.debugFade.value=1-.325*debug;
  });
 }
 // The shoulder initiates a single, low, forward reach. The wrist is passive.
 const arm=legs[0],planted=legs[1];
 const a=arm.elbow.userData.rest,b=arm.wrist.userData.rest;
 const axis=new V(Math.cos(.136),0,Math.sin(.136));
 function solveArm(p){
  const {upper,elbow,wrist}=arm;
  const drive=lim(p.paw,0,1);
  // One phase drives scapular travel and both rotations. A small extension
  // at the elbow keeps the whole foreleg following the shoulder.
  const swing=.767*drive;
  const extension=.288*drive;
  upper.position.copy(upper.userData.rest);
  upper.position.x-=p.lean;
  upper.position.y+=19*drive-p.heave;
  upper.position.z+=34*drive;
  upper.quaternion.setFromAxisAngle(axis,-swing);
  elbow.quaternion.setFromAxisAngle(axis,extension);
  wrist.quaternion.identity();
  const shoulder=body.position.clone().add(hips.position).add(upper.position);
  const wristPos=shoulder.clone().add(a.clone().applyQuaternion(upper.quaternion))
   .add(b.clone().applyQuaternion(elbow.quaternion).applyQuaternion(upper.quaternion));
  arm.goal=wristPos;
  const depth=wristPos.z-wrist.userData.P.z;
  const approach=depth/(1320-wristPos.z);
  common.rise.value=sm(0,.93,drive);
  common.projectedWrist.value.set(1138+wristPos.x+(wristPos.x-37)*approach+12,895-wristPos.y+34);
  planted.elbow.position.copy(planted.elbow.userData.rest);
  planted.elbow.position.x-=p.lean;
  planted.elbow.position.y-=p.heave;
 }
 function pose(p){
  body.position.y=body.userData.rest.y+p.heave;
  body.position.x=p.lean;
  solveArm(p);
  head.rotation.set(-p.up,p.yaw,p.tilt,'YXZ');
  head.position.y=head.userData.rest.y+p.nod;
  ears.forEach((e,i)=>{e.rotation.z=p.sway+(i?1:-1)*p.perk;e.rotation.x=p.sway*.7});
  tail.forEach((b,i)=>{b.rotation.z=p.tail[i];b.rotation.y=p.tail[i]*1.37});
  common.blink.value=p.blink;common.look.value.set(p.lookX,p.lookY);common.light.value=p.up*.106;
 }
 return {root,bones,links,body,head,face,nose,ears,tail,legs,parts,skeleton,setPart,pose,common};
}
