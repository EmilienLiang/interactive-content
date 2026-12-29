(async function(){
'use strict';
const $=id=>document.getElementById(id),all=s=>Array.from(document.querySelectorAll(s)),txt=(id,s)=>{$(id).textContent=s};
const stage=$('stage'),view=$('view'),ink=$('ink'),pen=ink.getContext('2d'),T=window.YQThree;
const pi=Math.PI,rad=pi/180,{sin,cos,abs,max,min,exp}=Math,clamp=(x,a,b)=>min(b,max(a,x)),sm=(a,b,v)=>{let t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t)},gauss=v=>exp(-v*v);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
$('poster').src=assets.poster;$('plate').style.backgroundImage='url("'+assets.room+'")';
$('printBtn').onclick=()=>window.print();
const instruction={
 tilt:'转动颈部，眼睛先看向你，耳尖稍后追上。',shake:'重心轻移，肩膀带着整条右前腿向你伸过来，再轻轻收回。',ball:'皮球弹起又落下。眼神先追球，头跟着转。',treat:'目光转向饼干，抬起鼻尖，轻轻嗅两下。',pet:'头向手边靠拢，放松眼睑，轻摆尾巴。',rest:'闭上眼睛，放慢呼吸。新的动作会唤醒他。',wag:'尾根开始摆动，尾尖带着惯性跟上。',idle:'回到自然坐姿，继续呼吸、眨眼。',unknown:'这次没有匹配到已知动作，保持原来的姿势。'};
const says={tilt:'Happy，歪歪头！',wag:'Happy，我回来啦！',shake:'抬起你的前爪',ball:'陪我玩球吧',treat:'看这里，有饼干！',pet:'摸摸头',rest:'打个盹吧',idle:'醒醒'};
const names={tilt:'侧耳听',wag:'摇尾欢迎',shake:'抬前爪',ball:'追着球看',treat:'闻到饼干了',pet:'享受摸头',rest:'打盹中',idle:'自在待机'};
let record;
function report(q,v){
 record={q,v};txt('heard','“'+q+'”');txt('aCode','"'+v.action+'"');txt('iCode',v.intensity.toFixed(2));txt('dCode',v.duration);
 txt('decisionText',instruction[v.action]);
 txt('timing',v.action==='unknown'?'校验未通过，不执行。':v.duration?'动作强度 '+Math.round(v.intensity*100)+'%，持续 '+v.duration+' 秒。':'保持状态，直到下一条指令。');
}
report(says.wag,happyPlan(says.wag));
function unavailable(){
 $('poster').hidden=false;view.hidden=ink.hidden=true;txt('liveStatus','静态预览');txt('tip','动画需要 WebGL 2');
 txt('feedback','当前浏览器无法启动 WebGL 2，已显示静态渲染预览。');
 for(const e of all('.commands button, .modes button, #say button, #toggle, input, #reset, [data-try],#repeat'))e.disabled=true;
}
let world;
try{world=await happyWorld(T,view,assets)}catch(e){console.error(e);unavailable();return}
const {dog,camera,renderer,frame,pos,scene}=world;
const {ball,cookie}=happyToys(T,scene);
const matShadow=world.shadow(0,0,170,44,.34);matShadow.visible=false;
let mode='home',paused=reduce.matches,visible=true,seen=true,now=0,prev=0,turn=0,started=0,nextBlink=2.38,blinkAt=-2,slow=false,slowStart=-3,plan=happyPlan('停下'),last='',point={x:0,y:0,time:-10},petSide=1;
let W=0,H=0,dpr=1,spread=0,showBones=0,playhead=0,pend=0;
const q={tilt:0,yaw:0,up:0,nod:0,heave:0,lean:0,sway:0,perk:0,blink:0,lookX:0,lookY:0,paw:0,reach:0,load:0,tail:Array(7).fill(0)};
const signature=[['blink','#346ae4'],['paw','#1b897b'],['tail','#b77c3d']].map(([id,col])=>({id,col,c:$(id+'Plot'),history:Array(112).fill(0)}));
let historyAt=-1;
function resize(){
 const w=stage.clientWidth,h=stage.clientHeight;
 if(!w||!h)return;
 W=w;H=h;dpr=min(devicePixelRatio||1,1.8,1600/w);
 world.resize(w,h,dpr);ink.width=Math.round(w*dpr);ink.height=Math.round(h*dpr);pen.setTransform(dpr,0,0,dpr,0,0);
 for(const {c} of signature){c.width=Math.round(c.clientWidth*2);c.height=Math.round(c.clientHeight*2)}
 draw();plot(false);
}
function plot(sample){
 signature.forEach(({id,col,c,history},i)=>{
  const v=i===0?q.blink:i===1?q.paw:Math.sin(q.tail.reduce((a,b)=>a+b,0));
  if(sample){history.push(v);history.shift()}
  const val=i<2?Math.round(v*100)+'%':Math.round(v/rad)+'°';txt(id+'Value',val);
  const g=c.getContext('2d'),w=c.width,h=c.height;if(!w||!h)return;
  g.clearRect(0,0,w,h);
  const py=v=>i<2?h*.86-v*h*.70:h*.50-clamp(v,-.46,.46)*h*.9;
  g.lineWidth=1.5;g.strokeStyle='#d6dfeb';
  for(let t=0;t<3;t++){const y=h*(.16+.35*t);g.beginPath();g.moveTo(0,y);g.lineTo(w,y);g.stroke()}
  g.lineWidth=4.2;g.beginPath();g.lineJoin='round';g.strokeStyle=col;
  history.forEach((f,j)=>{g.lineTo((w-11)*j/(history.length-1),py(f))});g.stroke();
  g.beginPath();g.arc(w-11,py(v),7,0,2*pi);g.fillStyle=col;g.fill();
 });
}
function overlay(){
 pen.clearRect(0,0,W,H);pen.textAlign='center';pen.textBaseline='middle';
 const screen=b=>{const xy=pos(b);return [xy[0]*W,xy[1]*H]};
 function tag(x,y,s){
  pen.font='bold '+(W<505?11:13)+'px -apple-system, sans-serif';
  let w=pen.measureText(s).width+19;
  pen.fillStyle='#163452df';pen.beginPath();pen.roundRect(x-w*.5,y-12,w,24,7);pen.fill();pen.fillStyle='white';pen.fillText(s,x,y+.3);
 }
 if(showBones>.02){
  pen.globalAlpha=showBones;pen.lineJoin='round';pen.lineCap='round';
  for(const [a,b] of dog.links){
   let [x,y]=screen(a),[x1,y1]=screen(b),r=3;
   let f=Math.atan2(y1-y,x1-x),len=Math.hypot(x1-x,y1-y);
   pen.save();pen.translate(x,y);pen.rotate(f);pen.beginPath();pen.moveTo(0,0);pen.lineTo(.24*len,r);pen.lineTo(len,0);pen.lineTo(.24*len,-r);pen.closePath();
   pen.fillStyle=b.name.startsWith('尾')?'#bf6c28':b.name.includes('0')?'#147562':'#245ccf';pen.lineWidth=2;pen.strokeStyle='#ffffff';pen.stroke();pen.fill();pen.restore();
  }
  for(const b of dog.bones){const [x,y]=screen(b);pen.beginPath();pen.arc(x,y,3.65,0,pi*2);pen.fillStyle='white';pen.fill();pen.strokeStyle='#274e89';pen.lineWidth=1.7;pen.stroke()}
  const px=min(113,W*.21);
  for(const [b,dir,dy,s] of [[dog.head,-1,4,'颈部'],[dog.legs[0].wrist,-1,-25,'前爪'],[dog.tail[3],1,-12,'尾骨']]){
   const [x,y]=screen(b),x1=clamp(x+px*dir,32,W-34);
   pen.beginPath();pen.moveTo(x,y);pen.lineTo(x1,y+dy);pen.strokeStyle='#3e5c80';pen.lineWidth=1;pen.stroke();tag(x1,y+dy,s);
  }
  if(plan.action==='shake'||(plan.action==='idle'&&last==='shake')){
   pen.save();
   const bw=min(152,W*.205,H*.26),bh=bw*1.08,top=W<505?51:68;
   const tx=W-bw-(W<505?9:18),ty=min(top,H*.49-bh),k=bw/505;
   pen.translate(tx,ty);
   pen.fillStyle='rgba(249,252,255,.91)';pen.beginPath();pen.roundRect(0,0,bw,bh,clamp(.084*bw,7,13));pen.fill();
   pen.fillStyle='#244060';pen.font='600 '+clamp(bw*.117,10,13)+'px -apple-system, sans-serif';
   pen.fillText(bw<83?'侧视 →':'前腿侧视 →',bw*.5,bw*.119);
   const {upper,elbow,wrist,toe}=dog.legs[0];
   const joints=[upper,elbow,wrist,toe];
   const project=v=>[bw*.159+v.z*k,bh-bw*.093-v.y*k];
   const rest=joints.map(b=>project(b.userData.P));
   const actual=joints.map(b=>project(dog.root.worldToLocal(b.getWorldPosition(new T.Vector3()))));
   const stroke=(path,width,color,dash=[])=>{
    pen.beginPath();pen.setLineDash(dash);pen.lineWidth=width;pen.strokeStyle=color;
    for(const [x,y] of path)pen.lineTo(x,y);
    pen.stroke();pen.setLineDash([]);
   };
   stroke([[bw*.1,bh-bw*.075],[bw*.90,bh-bw*.075]],1,'#c3d2e0');
   stroke(rest,max(1,bw*.013),'#93a9bf',[3,3]);
   stroke(actual,max(2,bw*.029),'#17816e');
   for(const [j,[x,y]] of actual.entries()){
    pen.beginPath();pen.arc(x,y,max(2,bw*(j===3?.039:.03)),0,pi*2);
    pen.fillStyle=j===3?'#1c8d74':'white';pen.fill();
    pen.lineWidth=max(1,bw*.012);pen.strokeStyle='#146757';pen.stroke();
   }
   pen.restore();
  }
  pen.globalAlpha=1;
 }
 if(spread>.85){
  pen.globalAlpha=sm(.85,1,spread);
  const z=H/(camera.top-camera.bottom),sc=dog.root.scale.x;
  const sx=dx=>W/2+(dog.root.position.x+sc*dx)*z;
  const sy=dy=>(camera.top-dog.root.position.y-sc*dy)*z;
  const footY=min(H-(H<420?58:80),sy(-48)+23);
  tag(max(34,sx(-566)),sy(478)+13,W<340?'头部':'头与垂耳');
  tag(sx(-10),sy(491)-21,'躯干');tag(sx(656),sy(422)-20,'尾巴');
  tag(sx(-375),footY,'前腿');tag(max(23,sx(-645)),footY,'脚掌');pen.globalAlpha=1;
 }
 if(plan.action==='pet'&&mode!=='layers'){
  const t=(now-started)/plan.duration;
  const [x,y]=screen(dog.face);const u=(t*1.65)%1;
  if(t<.88){pen.save();pen.translate(x+min(W*.27,144)*petSide,y-H*(.085+.11*u));pen.scale(.78+u*.36,.78+u*.36);pen.globalAlpha=sin(pi*u);
   pen.fillStyle='#fd7e74';pen.strokeStyle='#fff';pen.lineWidth=1.3;pen.beginPath();pen.moveTo(0,10);pen.bezierCurveTo(-35,-12,-9,-23,0,-10);pen.bezierCurveTo(9,-23,35,-12,0,10);pen.fill();pen.stroke();pen.restore()}
 }
}
function draw(){
 frame(q,spread,showBones);
 if(matShadow.visible)matShadow.material.opacity=matShadow.userData.opacity;
 overlay();
}
function resetDials(){
 $('angle').value=0;$('vigor').value=40;dials()
}
function dials(){
 for(const id of ['angle','vigor']){const e=$(id);e.style.setProperty('--fill',((Number(e.value)-Number(e.min))/(Number(e.max)-Number(e.min))*100)+'%');txt(id+'Val',e.value+(id==='angle'?'°':'%'))}
}
function modeSet(m){
 mode=m;stage.dataset.mode=m;
 for(const b of all('.modes button'))b.setAttribute('aria-pressed',String(b.dataset.mode===m));
 txt('tip',({home:W<500?'点头顶，摸摸 Happy':'移动指针引导视线，轻点头顶摸摸他',solo:'移动指针观察视差',rig:'选择动作，观察关节',layers:'右前腿和脚掌分别绑定'})[m]);
 if(paused||reduce.matches){spread=m==='layers'?1:0;showBones=m==='rig'?1:0;draw()}
}
function updateUI(){
 const act=plan.action;
 txt('liveStatus',paused?'已暂停':slow?'慢眨眼':names[act]);txt('toggle','');
 const node=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS(node.namespaceURI,'use');
 use.setAttribute('href',paused?'#play':'#pause');node.append(use);$('toggle').append(node);
 const msg=paused?'播放动画':'暂停动画';$('toggle').title=msg;$('toggle').setAttribute('aria-label',msg);
 for(const b of all('.commands button'))b.setAttribute('aria-pressed',String(b.dataset.action===act));
 document.querySelector('[data-action=rest] span').textContent=act==='rest'?'醒一醒':'打个盹';
}
function say(str,bad=false){txt('feedback',str);$('feedback').classList.toggle('err',bad)}
function act(v,text){
 v=checkHappyPlan(v);report(text,v);
 if(v.action==='unknown'){say(v.reason+'，也可以说「再来一次」。',true);return}
 last=v.action==='idle'?last:v.action;plan=v;started=now;turn++;slow=false;paused=false;updateUI();
 say(v.reason+'。'+(v.duration?' 强度 '+Math.round(v.intensity*100)+'% · '+v.duration+' 秒':''));
 point.time=-20;
}
function fire(id){
 if(id==='rest'&&plan.action==='rest')id='idle';
 if(id==='pet')petSide=turn%2?1:-1;
 act(checkHappyPlan({action:id}),says[id]);
}
const ease=(a,b,k,dt)=>b+(a-b)*Math.exp(-k*dt);
function tick(dt){
 now+=dt;let elapsed=now-started;
 if(plan.duration&&elapsed>=plan.duration){plan=checkHappyPlan({action:'idle'});updateUI()}
 const id=plan.action,v=plan.intensity,t=plan.duration?elapsed/plan.duration:0;
 const active=sm(0,.13,t)*sm(1,.80,t),rest=id==='rest',idle=id==='idle';
 const enthusiasm=Number($('vigor').value)/100;
 const f=Number($('angle').value)*rad;
 let xx=point.x*sm(3.7,2.2,now-point.time),yy=point.y*sm(3.7,2.2,now-point.time);
 let tilt=f,up=0,nod=0,blink=0,amt=0,lift=0,lean=0,load=0,reach=0,perk=0;
 let e=active*(.33+.67*v),breath=sin(now*2.48+.23*sin(now*1.75));
 ball.visible=cookie.visible=matShadow.visible=false;
 if(id==='tilt'){
  tilt+=e*(.295+.016*sin(21*t))*(f>0||!f&&turn%2===1?-1:1);
  perk=e*.076;xx*=.18;yy=.27*e;
 }else if(id==='wag'){
  nod=sin(17*t)*9*e;tilt+=.095*sin(2*pi*t)*e;perk=.06*e;amt=e;
 }else if(id==='shake'){
  const height=.61+.39*v;
  const prep=sm(0,.184,t)*sm(.967,.768,t);
  const offer=sm(.100,.342,t)*sm(.838,.572,t);
  load=gauss((t-.103)/.071)+.52*gauss((t-.836)/.056);
  lift=height*offer*(1-.027*sm(.352,.47,t)+.015*gauss((t-.588)/.068));
  reach=lift;
  lean=prep*(7+5*v);nod=-5.6*load-9.6*reach;
  tilt-=.059*e;yy=-.22*e-.42*reach;amt=e*.46;
 }else if(id==='pet'){
  tilt+=petSide*e*.146;up=.12*e;blink=sm(.13,.23,t)*sm(.91,.73,t)*(.9+.1*cos(11*t));amt=e*.48;
 }else if(rest){
  blink=sm(0,.65,elapsed);up=-.168;nod=-26;tilt+=.065;breath=.85*sin(now*1.45);xx=yy=0;
 }
 if(id==='ball'||id==='treat'){
  const r=id==='ball',toy=r?ball:cookie;
  const lim=min(527,camera.right*.756);
  const p=clamp(t,0,1);
  const x=r?lim*(-cos(pi*2*p)):lim*.85*(-1+.31*sin(p*5.1));
  let y;
  if(r){
   const peaks=[530,313,184,109,59,26,11],factors=peaks.map(a=>Math.sqrt(a));
   let total=factors.reduce((a,b)=>a+b,0),u=p*total,k=0;
   while(k<peaks.length-1&&u>factors[k])u-=factors[k++];
   u/=factors[k];y=54+peaks[k]*4*u*(1-u);
  }else y=550+126*sin(p*4.1);
  const size=(r?64:61)*sm(0,.065,t)*sm(1,.936,t);
  toy.visible=mode!=='layers';toy.position.set(x,y,360);toy.scale.setScalar(max(.01,size));
  toy.rotation.set(r?.48*sin(p*9):.125,r?.42:-.18,r?.24-x/70:sin(t*6)*.31);
  matShadow.position.set(x,-9,-350);matShadow.visible=r&&toy.visible;
  matShadow.userData.opacity=(.59-.46*sm(48,464,y))*sm(0,35,size);
  matShadow.scale.setScalar(.85+y/730);
  xx=clamp(x/lim,-1,1);yy=(y-513)/558;
  if(!r){nod=13*(gauss((t-.38)/.043)+gauss((t-.55)/.048));up=.057*e}
  amt=e*(r?.87:.45);tilt-=xx*e*(r?.06:.126);perk=e*.070;
 }
 if(now>=nextBlink){blinkAt=now;nextBlink=now+2.57+Math.random()*3.3}
 const age=now-blinkAt;
 blink=max(blink,sm(0,.084,age)*sm(.235,.097,age));
 if(slow){const age=now-slowStart;blink=max(blink,sm(0,.64,age)*sm(1.84,.8,age));if(age>1.85){slow=false;updateUI()}}
 q.blink=ease(q.blink,blink,blink>q.blink?68:22,dt);
 const rate=id==='shake'?21:9.5;
 q.paw=ease(q.paw,lift,rate,dt);
 q.reach=ease(q.reach,reach,rate,dt);
 q.load=ease(q.load,load,16,dt);
 const prior=q.tilt;
 q.tilt=ease(q.tilt,clamp(tilt+.014*sin(.92*now)+xx*.022,-.324,.324),8.45,dt);
 q.sway=ease(q.sway,clamp((prior-q.tilt)/max(.004,dt)*.108,-.083,.083),10,dt);
 q.yaw=ease(q.yaw,xx*.163+.009*sin(.888*now),8.85,dt);
 q.up=ease(q.up,up+yy*.117+.014*sin(now*1.81),8,dt);
 q.lookX=ease(q.lookX,xx*1.94,19,dt);q.lookY=ease(q.lookY,-yy*1.46,19,dt);
 q.heave=ease(q.heave,breath*3.66+nod*.16-q.load*4.6,9,dt);
 q.nod=ease(q.nod,nod+.93*sin(1.24*now),8.5,dt);q.lean=ease(q.lean,lean,8,dt);
 q.perk=ease(q.perk,perk+.006*sin(now*2.17),7,dt);
 const drive=rest?.012:clamp((enthusiasm+.88*amt),0,1.27);
 playhead+=dt*(2.52+drive*6.75);const signal=(sin(playhead)+.11*sin(playhead*2.06))*(.042+.171*drive)*min(1,drive*6);
 q.tail[0]=ease(q.tail[0],signal,20,dt);
 for(let i=1;i<q.tail.length;i++)q.tail[i]=ease(q.tail[i],q.tail[i-1]*(i===1?.435:.92),14,dt);
 spread=ease(spread,mode==='layers'?1:0,8.4,dt);showBones=ease(showBones,mode==='rig'?1:0,11,dt);
 if(now-historyAt>.044){historyAt=now;plot(true)}
}


function animate(ms){
 requestAnimationFrame(animate);
 if(document.hidden||paused||(!visible&&!seen)){prev=ms;return}
 const delta=ms-prev;
 if(delta<1000/54)return;
 prev=ms;const duration=min(delta*.001,.12),n=Math.ceil(duration/.018);
 for(let i=0;i<n;i++)tick(duration/n);
 if(visible)draw();
}
function pointer(ev){
 const r=view.getBoundingClientRect();const x=(ev.clientX-r.left)/r.width,y=(ev.clientY-r.top)/r.height;
 point={x:clamp((x-.48)*2.52,-1,1),y:clamp((.316-y)*2.2,-1,1),time:now};return {x,y};
}
view.addEventListener('pointermove',e=>{if(!paused)pointer(e)},{passive:true});
view.addEventListener('click',ev=>{
 const n=pointer(ev);
 if(mode==='layers')return;
 if(plan.action==='rest'){fire('idle');return}
 const xy=pos(dog.face);
 if(Math.hypot((n.x-xy[0])*W/H,(n.y-xy[1])*1.18)<.245){
  fire('pet');petSide=n.x>xy[0]?1:-1;
 }
});
view.onkeydown=e=>{
 if(['ArrowDown','ArrowUp','ArrowRight','ArrowLeft'].includes(e.key)){
  e.preventDefault();point={x:e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,y:e.key==='ArrowUp'?1:e.key==='ArrowDown'?-1:0,time:now};
 }else if(e.key==='Enter')fire('pet')
};
function go(){stage.scrollIntoView({block:'center',behavior:reduce.matches?'instant':'smooth'})}
function toggleLarge(){
 const on=stage.classList.toggle('large');$('enlarge').setAttribute('aria-label',on?'退出放大':'放大演示');
 $('enlarge').title=on?'退出放大':'放大演示';$('enlarge').querySelector('use').setAttribute('href',on?'#small':'#full');
 resize();
}
$('enlarge').onclick=toggleLarge;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&stage.classList.contains('large'))toggleLarge()});
$('toggle').onclick=()=>{paused=!paused;updateUI()};
all('.modes button').forEach(b=>b.onclick=()=>modeSet(b.dataset.mode));
all('[data-action]').forEach(b=>b.onclick=()=>{
 const id=b.dataset.action;
 if(mode==='layers'&&['ball','treat'].includes(id))modeSet('home');
 fire(id);
 if(stage.getBoundingClientRect().bottom<min(270,H*.7))go();
});
all('[data-try]').forEach(b=>b.onclick=()=>{
 const id=b.dataset.try;go();paused=false;
 if(id==='blink'){
  plan=checkHappyPlan({action:'idle'});slow=true;slowStart=now;modeSet('solo');updateUI();
 }else{modeSet('rig');fire(id)}
});
$('words').oninput=()=>{if($('feedback').classList.contains('err'))say('文字指令由本地规则解析，可离线体验。')};
$('say').onsubmit=e=>{
 e.preventDefault();const text=$('words').value.trim();if(!text){say('说一句「握个手」或「我回来啦」试试。',true);$('words').focus();return}
 const v=happyPlan(text,{last,resting:plan.action==='rest'});
 if(v.action!=='unknown'){
  $('words').value='';$('words').blur();if(mode==='layers')modeSet('home');
  if(stage.getBoundingClientRect().top<-20)stage.scrollIntoView({block:'start'});
 }
 act(v,text)
};
$('repeat').onclick=()=>{modeSet('home');go();act(record.v,record.q)};
$('reset').onclick=()=>{
 now=turn=playhead=started=0;historyAt=-2;point.time=-40;last='';nextBlink=2.38;blinkAt=-3;slow=false;
 $('words').value='';q.tail.fill(0);plan=checkHappyPlan({action:'idle'});paused=reduce.matches;
 for(const k of Object.keys(q))if(k!=='tail')q[k]=0;
 signature.forEach(o=>o.history.fill(0));spread=showBones=0;
 ball.visible=cookie.visible=matShadow.visible=false;
 modeSet('home');resetDials();updateUI();say('文字指令由本地规则解析，可离线体验。');
 report(says.wag,happyPlan(says.wag));draw();plot(false);
};
for(const e of [$('angle'),$('vigor')])e.oninput=()=>{
 dials();
 if(paused){
  q.tilt=Number($('angle').value)*rad;draw()
 }
};
if(window.IntersectionObserver){
 const vis=new IntersectionObserver(entries=>{for(const e of entries){
  if(e.target===stage){visible=e.isIntersecting;if(visible)draw()}else seen=e.isIntersecting;
 }});vis.observe(stage);vis.observe($('how'));
}
new ResizeObserver(resize).observe(stage);window.addEventListener('resize',resize);
window.addEventListener('beforeprint',resize);window.addEventListener('afterprint',resize);
view.addEventListener('webglcontextlost',()=>{paused=true;unavailable()});
resetDials();resize();$('poster').hidden=true;
modeSet('home');updateUI();stage.dataset.ready='yes';requestAnimationFrame(animate);
})();
