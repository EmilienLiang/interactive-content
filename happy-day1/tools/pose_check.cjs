// 试看页检查：node tools/pose_check.cjs <playwright-core 路径>  截图存到 qa/happy_poses/
const path=require('path'),fs=require('fs'),{chromium}=require(process.argv[2]);const root=path.resolve(__dirname,'..'),qa=root+'/qa/happy_poses/';
(async()=>{
 const base=process.env.HOME+'/Library/Caches/ms-playwright/',d=fs.readdirSync(base).filter(x=>/^chromium-/.test(x)).sort().pop();
 const find=p=>{for(const f of fs.readdirSync(p,{withFileTypes:true})){const q=p+'/'+f.name;if(f.isDirectory()&&!f.isSymbolicLink()){const r=find(q);if(r)return r}else if(/^(Google Chrome for Testing|Chromium)$/.test(f.name)&&q.includes('MacOS'))return q}};
 const b=await chromium.launch({headless:true,executablePath:find(base+d),args:['--use-angle=metal','--ignore-gpu-blocklist']}),errs=[];
 const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:3});p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>['error','warning'].includes(m.type())&&errs.push(m.text()));p.on('request',r=>!/^(file|data|blob):/.test(r.url())&&errs.push('外部请求 '+r.url()));
 await p.goto('file://'+root+'/audition/happy_poses.html');await p.waitForFunction('window.__poses&&window.__poses.ready');await p.waitForTimeout(1200);
 const fps=await p.evaluate(()=>new Promise(r=>{let n=0,t0=performance.now();const f=()=>{n++;performance.now()-t0<2000?requestAnimationFrame(f):r(n/2)};requestAnimationFrame(f)}));
 await p.screenshot({path:qa+'page_top.png'});await p.evaluate(()=>{__poses.at('run',195);__poses.at('run_b',195);__poses.at('creep',195)});await p.screenshot({path:qa+'page_full.png',fullPage:true});
 await p.addStyleTag({content:'#bar{visibility:hidden}'});const cyc={back:.37,creep:.435,run:.4545,run_b:.476,eat:.37,trot:.476};
 for(const n in cyc)for(let i=0;i<6;i++){await p.evaluate(([n,s,i])=>{const k=n==='trot'?.0+.15:n==='eat'?0:n==='creep'?205:195;if(i===0)__poses.step(1);__poses.step(s);__poses.at(n,n==='trot'?.15:k);__poses.step(0)},[n,cyc[n]/6,i]);await p.locator('#'+n).screenshot({path:qa+n+'_'+i+'.png'})}
 for(const k of [0,1,2,3]){for(const z of [0.05,.8,2,3.2]){await p.evaluate(z=>{__poses.at('trot',z);__poses.step(0)},z);if(k===0)await p.locator('#trot').screenshot({path:qa+'trot_depth_'+z+'.png'})}await p.evaluate(()=>{__poses.at('run',195);__poses.at('run_b',195);__poses.at('creep',195);__poses.at('trot',.15);__poses.step(.07)});await p.screenshot({path:qa+'bg_'+k+'.png',fullPage:true});await p.evaluate(()=>document.getElementById('bg').click())}
 console.log('fps',fps,'errors',errs);await b.close();
})().catch(e=>{console.error(String(e).slice(0,600));process.exit(1)});
