#!/usr/bin/env python3
"""Pack the final files and all candidates into one offline audition page -> audition/sound.html

  ../game/.venv/bin/python -B tools/audio_page.py
"""
import base64, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
A, CAND = ROOT / "assets" / "audio", ROOT / "assets_src" / "audio" / "candidates"
CHOSEN = ["m_main_c", "m_rush_a", "m_end_a"]
DOG = [("bark1", "汪", "清脆的一声，最常用"), ("bark2", "汪", "同一只狗的第二声"), ("bark3", "汪", "第三声，轮着用不重样"), ("bark_double", "汪汪", "连叫两声，打招呼"),
       ("yip", "呀", "被抓到时短促一叫"), ("awoo1", "嗷呜", "低声撒娇"), ("awoo2", "嗷呜呜", "拖长一点，小声学狼嚎"), ("whimper1", "哼唧", "细细的，装可怜"), ("whimper2", "哼唧", "短一点，委屈"),
       ("growl", "呜噜呜噜", "咬着东西不松口的低吼", 1), ("pant", "哈哧哈哧", "跑累了喘气", 1), ("sniff", "嗅嗅", "鼻子贴着地闻"), ("munch", "嘎吱嘎吱", "偷吃饼干", 1),
       ("yawn", "哈欠", "张大嘴，尾音细细的"), ("snore", "呼噜", "睡着了，一呼一吸", 1)]
SFX = [("ui_tap", "点按钮"), ("notify", "新提示"), ("paper", "登记表落桌"), ("stamp", "盖公章"), ("shutter", "拍照快门"), ("squeak", "捏玩具"), ("tear", "撕合同"), ("ink", "蘸印泥"),
       ("paw_pat", "按爪印"), ("slide_next", "幻灯片翻页"), ("glitch", "投影闪烁"), ("boing", "滑块弹回"), ("keys", "踩键盘"), ("msg_send", "消息发出"), ("msg_in", "收到消息"), ("recall", "撤回消息"),
       ("steps", "皮鞋走近，十秒"), ("step1", "皮鞋一步"), ("tick", "倒计时一格"), ("wipe", "擦桌子"), ("pickup", "捡起文件"), ("door", "开门"), ("crunch", "踩碎饼干"), ("cheer", "众人欢呼"), ("beep_ok", "打卡成功"),
       ("beep_no", "打卡失败"), ("whoosh", "飞过去"), ("card", "工牌弹出")]
MUSIC = [("主配乐，三选一", [("m_main_a", "A", "口哨加拨弦，蹦蹦跳跳，最俏皮"), ("m_main_b", "B", "尤克里里加木琴，阳光，像儿歌"), ("m_main_c", "C", "摇摆爵士，单簧管主奏，像老动画片")]),
         ("收拾残局，二选一", [("m_rush_a", "A", "踮脚小跑的拨弦，木鱼像秒针"), ("m_rush_b", "B", "默片追逐的快速钢琴和木琴")]),
         ("下班，二选一", [("m_end_a", "A", "吉他加钢琴，安静温暖"), ("m_end_b", "B", "尤克里里加口哨，慢悠悠走回家")])]
FINAL = ["群里那个放假通知，是谁批的？", "行，明天就放一天，不调休。", "对了，它试用期免了，你走一下流程。"]
BOSS = [("a", "候选 A", "低、冷、干脆，压迫感最强"), ("b", "候选 B", "更厚更松弛，像真在办公室里说话"), ("c", "候选 C", "年纪最大，声音最沉，戏最足")]
LINES = ["这个假，是谁批的？", "行，明天放假。", "这位新员工，留下。"]

HTML = r'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>声音试听</title>
<style>
:root{--desk:#e9e2d4;--paper:#fbf8f0;--ink:#2d2a26;--soft:#7b7367;--line:#dcd4c3;--on:#2d2a26;--bar:#c9a15a}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;background:var(--desk);color:var(--ink);font:16px/1.5 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif;-webkit-text-size-adjust:100%}
main{max-width:560px;margin:0 auto;padding:22px 14px 190px}
h1{font-size:25px;line-height:1.3;margin:0 0 6px;font-weight:700}
.tip{margin:0 0 22px;color:var(--soft);font-size:14px}
section{background:var(--paper);border-radius:14px;padding:18px 14px 14px;margin:0 0 16px}
h2{font-size:19px;margin:0 0 2px}
h3{font-size:15px;margin:18px 0 8px;font-weight:600}
.note{margin:0 0 12px;color:var(--soft);font-size:13.5px}
button{font:inherit;color:inherit;background:none;border:0;padding:0;text-align:left;cursor:pointer;touch-action:manipulation}
button:focus-visible{outline:3px solid var(--bar);outline-offset:2px}
.b{position:relative;overflow:hidden;display:block;width:100%;min-height:54px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:#fff;transition:transform .12s ease-out,background .15s,color .15s}
.b:active{transform:scale(.975)}
.b b{display:block;font-size:16px;font-weight:600;line-height:1.35}
.b span{display:block;font-size:13px;color:var(--soft);line-height:1.4}
.b code{font:12px/1.4 ui-monospace,Menlo,monospace;color:var(--soft)}
.b.on{background:var(--on);color:#fff;border-color:var(--on)}
.b.on span,.b.on code{color:#d9d2c4}
.b i{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--bar);transform:scaleX(0);transform-origin:0 50%}
.g{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.m{display:grid;grid-template-columns:1fr auto;gap:8px;margin-bottom:8px}
.seam{padding:0 12px;border:1px solid var(--line);border-radius:10px;background:#fff;font-size:13.5px;min-width:74px;text-align:center}
.seam:active{transform:scale(.97)}
.v{border-top:1px solid var(--line);padding:14px 0 4px}.v:first-of-type{border-top:0;padding-top:4px}
.v p{margin:0 0 8px}.v p b{font-size:16px}.v p span{color:var(--soft);font-size:13.5px;margin-left:8px}
.v .b{margin-bottom:8px;min-height:48px}
.pick{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:6px;background:var(--bar);color:#2d2a26;font-size:12.5px;font-weight:600;vertical-align:1px}
#dock{position:fixed;left:0;right:0;bottom:0;background:var(--paper);border-top:1px solid var(--line);padding:12px 14px calc(12px + env(safe-area-inset-bottom))}
#dock>div{max-width:532px;margin:0 auto}
.row{display:grid;grid-template-columns:1fr auto;gap:8px}
#mix{min-height:58px}
#stop{border:1px solid var(--line);border-radius:10px;background:#fff;padding:0 16px;font-size:15px}
#pick{display:flex;gap:6px;margin:0 0 10px;align-items:center;font-size:13.5px;color:var(--soft)}
#pick button{min-width:40px;min-height:36px;border:1px solid var(--line);border-radius:8px;background:#fff;text-align:center;color:var(--ink);font-size:14.5px}
#pick button.sel{background:var(--on);color:#fff;border-color:var(--on)}
@media (prefers-reduced-motion:reduce){.b,.b:active,.seam:active{transition:none;transform:none}}
</style></head><body>
<main>
<h1>Happy 入职第一天，声音试听</h1>
<p class="tip">点一下就播放，再点一下停。手机没声音时，先关掉静音开关。</p>
<section><h2>Happy 的叫声</h2><p class="note">标着循环的会一直响，再点一下停。</p><div class="g" id="dog"></div></section>
<section><h2>音效</h2><p class="note">按游戏里的用途命名。</p><div class="g" id="sfx"></div></section>
<section><h2>配乐</h2><p class="note">循环播放，标着「已选」的是现在游戏里用的。点「听接头」会从结尾前四秒放起，检查首尾接得顺不顺。</p><div id="music"></div></section>
<section><h2>老板配音</h2><p class="note">先是正式台词，下面三位候选念的是试音时的临时台词。</p><div id="boss"></div></section>
</main>
<div id="dock"><div>
<div id="pick"><span>配乐用</span></div>
<div class="row"><button class="b" id="mix"><b>配乐加叫声同时播放</b><span id="mixs">听叫声会不会被配乐盖住</span><i></i></button><button id="stop">全停</button></div>
</div></div>
<script id="data" type="application/json">__DATA__</script>
<script>
'use strict';
const D=JSON.parse(document.getElementById('data').textContent),$=s=>document.querySelector(s);
let ac,out,unlock;const bufs={},live=new Map();
function ctx(){
  if(!ac){ac=new (window.AudioContext||window.webkitAudioContext)();out=ac.createGain();out.connect(ac.destination)}
  if(ac.state!=='running')ac.resume();
  if(!unlock){unlock=new Audio('data:audio/mpeg;base64,'+D.audio.tick);unlock.loop=true;unlock.volume=.001;unlock.play().catch(()=>{})}
  return ac}
function bytes(k){const s=atob(D.audio[k]),a=new Uint8Array(s.length);for(let i=0;i<s.length;i++)a[i]=s.charCodeAt(i);return a.buffer}
function load(k){return bufs[k]||(bufs[k]=new Promise((ok,no)=>ctx().decodeAudioData(bytes(k),ok,no)))}
async function play(k,{loop=false,at=0,onend}={}){
  const b=await load(k),s=ac.createBufferSource(),g=ac.createGain();s.buffer=b;s.loop=loop;s.connect(g);g.connect(out);  g.gain.value=/^m_/.test(k)?1:D.mix[k]||1;
  s.start(0,at<0?Math.max(0,b.duration+at):at);const h={k,s,g,t0:ac.currentTime-(at<0?b.duration+at:at),d:b.duration,loop,dead:false};
  s.onended=()=>{h.dead=true;onend&&onend()};
  h.stop=()=>{if(h.dead)return;h.dead=true;g.gain.setTargetAtTime(0,ac.currentTime,.02);try{s.stop(ac.currentTime+.12)}catch(e){}};
  return h}
let music=null;
function off(el){const h=live.get(el);if(h){live.delete(el);h.stop&&h.stop()}el.classList.remove('on');el.setAttribute('aria-pressed','false');const i=el.querySelector('i');if(i)i.style.transform='';if(music===el)music=null}
async function toggle(el,k,o={}){
  ctx();const was=live.has(el);if(was&&!o.force){off(el);return}
  if(was)off(el);
  if(o.kind==='music'){if(music&&music!==el)off(music);mixOff();music=el}
  if(o.kind==='boss')document.querySelectorAll('#boss .on').forEach(off);
  const mark={};live.set(el,mark);el.classList.add('on');el.setAttribute('aria-pressed','true');
  let h;try{h=await play(k,{loop:o.loop,at:o.at||0,onend:()=>{if(live.get(el)===h)off(el)}})}catch(e){off(el);return}
  if(live.get(el)!==mark){h.stop();return}live.set(el,h);tick()}
let raf=0;function tick(){if(raf)return;const f=()=>{raf=0;let n=0;for(const[el,h]of live){if(!h.d)continue;n++;const i=el.querySelector('i');let p=(ac.currentTime-h.t0)/h.d;if(h.loop)p%=1;if(i)i.style.transform='scaleX('+Math.min(1,Math.max(0,p))+')'}if(n)raf=requestAnimationFrame(f)};raf=requestAnimationFrame(f)}
function btn(k,title,sub,o={}){const b=document.createElement('button');b.className='b';b.dataset.k=k;b.setAttribute('aria-pressed','false');
  b.innerHTML='<b></b>'+(sub?'<span></span>':'')+(o.code?'<code></code>':'')+'<i></i>';b.querySelector('b').textContent=title;if(sub)b.querySelector('span').textContent=sub;if(o.code)b.querySelector('code').textContent=k;
  b.onclick=()=>toggle(b,k,o);return b}
for(const[k,t,s,l]of D.dog)$('#dog').append(btn(k,t,s+(l?'，循环':''),{loop:!!l,code:1}));
for(const[k,t]of D.sfx)$('#sfx').append(btn(k,t,'',{code:1}));
for(const[title,list]of D.music){const h=document.createElement('h3');h.textContent=title;$('#music').append(h);
  for(const[k,n,s]of list){const r=document.createElement('div');r.className='m';const b=btn(k,'候选 '+n,s,{loop:true,kind:'music',code:1});if(D.chosen.includes(k))tag(b);const j=document.createElement('button');j.className='seam';j.textContent='听接头';j.setAttribute('aria-label','候选 '+n+' 听接头');j.onclick=()=>toggle(b,k,{loop:true,kind:'music',at:-4,force:true});r.append(b,j);$('#music').append(r)}}
function tag(e){const t=document.createElement('em');t.className='pick';t.style.fontStyle='normal';t.textContent='已选';e.querySelector('b').append(t)}
{const d=document.createElement('div');d.className='v';d.innerHTML='<p><b>正式台词</b><span>用候选 A 的声音</span></p>';tag(d);D.final.forEach((t,i)=>d.append(btn('boss_l'+(i+1),t,'',{kind:'boss'})));$('#boss').append(d)}
for(const[v,n,s]of D.boss){const d=document.createElement('div');d.className='v';const p=document.createElement('p');p.innerHTML='<b></b><span></span>';p.firstChild.textContent=n;p.lastChild.textContent=s;d.append(p);if(v==='a')tag(p);
  D.lines.forEach((t,i)=>d.append(btn('boss_'+v+'_l'+(i+1),t,'',{kind:'boss'})));$('#boss').append(d)}
/* music and barks together */
const SEQ=[['bark1','汪'],['awoo1','嗷呜'],['bark_double','汪汪'],['whimper1','哼唧'],['bark3','汪'],['awoo2','嗷呜呜'],['yip','呀'],['growl','呜噜呜噜'],['bark2','汪']];
let pick='m_main_c',mixT=0,mixN=0;const mix=$('#mix');
for(const[k,n]of [['m_main_a','主 A'],['m_main_b','主 B'],['m_main_c','主 C'],['m_rush_a','急 A'],['m_rush_b','急 B']]){const b=document.createElement('button');b.textContent=n;b.className=k===pick?'sel':'';b.onclick=()=>{pick=k;document.querySelectorAll('#pick button').forEach(x=>x.classList.toggle('sel',x===b));if(live.has(mix)){mixOff();mixOn()}};$('#pick').append(b)}
function mixOff(){clearTimeout(mixT);if(live.has(mix))off(mix);$('#mixs').textContent='听叫声会不会被配乐盖住'}
async function mixOn(){ctx();if(music)off(music);const id=++mixN,mark={};live.set(mix,mark);mix.classList.add('on');mix.setAttribute('aria-pressed','true');
  const all=await Promise.all([play(pick,{loop:true}),...SEQ.map(s=>load(s[0]))]);if(live.get(mix)!==mark){all[0].stop();return}live.set(mix,all[0]);tick();
  let i=0;const next=()=>{if(id!==mixN||!live.has(mix))return;const[k,t]=SEQ[i++%SEQ.length];play(k);$('#mixs').textContent='正在叫：'+t;mixT=setTimeout(next,2300)};mixT=setTimeout(next,1800)}
mix.onclick=()=>live.has(mix)?mixOff():mixOn();
$('#stop').onclick=()=>{mixOff();[...live.keys()].forEach(off)};
window.__audition={load,live,keys:Object.keys(D.audio),state:()=>ac&&ac.state,tap:()=>{const a=ac.createAnalyser();a.fftSize=2048;out.connect(a);return a}};
</script></body></html>
'''

keys = [f"boss_l{i}" for i in (1, 2, 3)] + [d[0] for d in DOG] + [s[0] for s in SFX] + [m[0] for _, l in MUSIC for m in l] + [f"boss_{b[0]}_l{i}" for b in BOSS for i in (1, 2, 3)]
path = lambda k: next(p for p in (A / f"{k}.mp3", CAND / f"{k}.mp3") if p.exists())
data = dict(chosen=CHOSEN, final=FINAL, mix=json.loads((A / "mix.json").read_text()), dog=DOG, sfx=SFX, music=MUSIC, boss=BOSS, lines=LINES, audio={k: base64.b64encode(path(k).read_bytes()).decode() for k in keys})
(ROOT / "audition").mkdir(exist_ok=True)
out = ROOT / "audition" / "sound.html"
out.write_text(HTML.replace("__DATA__", json.dumps(data, ensure_ascii=False)))
print(out, len(keys), "sounds", round(out.stat().st_size / 1e6, 2), "MB")
