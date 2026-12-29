async function happyWorld(T,canvas,assets){
 const renderer=new T.WebGLRenderer({antialias:true,alpha:true,canvas,preserveDrawingBuffer:true});
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,5000);
 camera.position.z=1800;
 const loader=new T.TextureLoader(),art={depth:assets.depth};
 await Promise.all(['tailMask','tail','fur'].map(async k=>{
  const m=await loader.loadAsync(assets[k]);m.minFilter=T.LinearMipMapLinearFilter;m.anisotropy=2;art[k]=m;
 }));
 const dog=happyRig(T,art);scene.add(dog.root);
 const c=document.createElement('canvas');c.width=c.height=192;
 const ctx=c.getContext('2d'),g=ctx.createRadialGradient(96,96,0,96,96,96);
 for(const [n,v] of [[0,1],[.3,.75],[.51,.4],[.79,.12],[1,0]])g.addColorStop(n,'rgba(255,255,255,'+v+')');
 ctx.fillStyle=g;ctx.fillRect(0,0,192,192);
 const map=new T.CanvasTexture(c),shadows=[];
 function shadow(x,y,w,d,opacity,color=0x371e12){
  const m=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({alphaMap:map,map,color,opacity,transparent:true,depthWrite:false,depthTest:false}));
  m.position.set(x,y,-300);m.renderOrder=-1;m.userData.opacity=opacity;scene.add(m);shadows.push(m);return m;
 }
 shadow(95,22,1040,155,.22);shadow(5,24,737,139,.44);
 const feet=[shadow(-104,2,259,26,.84),shadow(77,3,230,31,.84)];
 shadow(9,12,370,39,.6);shadow(188,42,247,43,.52);shadow(-180,38,203,32,.39);
 shadow(331,34,850,139,.22).rotation.z=.1;
 let aspect,stageH,center;
 function resize(w,h,dpr=1){
  aspect=w/h;stageH=Math.max(h<420?1198:1118,1095/aspect);center=stageH*.363;
  renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);
  camera.left=-stageH*aspect/2;camera.right=-camera.left;
  camera.top=center+stageH/2;camera.bottom=center-stageH/2;camera.updateProjectionMatrix();
 }
 function frame(p,spread=0,bones=0){
  dog.pose(p);dog.setPart(spread,bones);
  const sc=1-spread*(1-Math.min(.94,(stageH*aspect-64)/1740));
  dog.root.scale.setScalar(sc);
  dog.root.position.x=-26-7*spread;dog.root.position.y=spread*49+(1-sc)*305;
  for(let sh of shadows){sh.material.opacity=sh.userData.opacity*(1-spread)*(1-.38*bones)}
  const lift=Math.min(1,p.paw*1.3);
  shadows[6].position.set(-207,69,-300);shadows[6].scale.set(.77,1.55,1);
  shadows[6].material.opacity*=1.56+.42*lift;
  const wrist=dog.legs[0].goal,dz=wrist.z-dog.legs[0].wrist.userData.P.z;
  feet[0].position.x=wrist.x+(wrist.x-37)*dz/(1320-wrist.z)+dog.root.position.x;
  feet[0].position.y=2-.136*dz;
  feet[0].material.opacity*=.87*Math.exp(-6.2*lift)+.13;
  feet[0].scale.set(1+.31*lift,1+2.37*lift,1);
  shadows[4].material.opacity*=1-.71*lift;
  renderer.render(scene,camera);
 }
 function pos(bone){
  const v=new T.Vector3();bone.getWorldPosition(v);if(bone===dog.legs[0].upper||bone===dog.legs[0].elbow||bone===dog.legs[0].wrist||bone===dog.legs[0].toe){
   dog.root.worldToLocal(v);
   const f=(v.z-bone.userData.P.z)/(1320-v.z);
   v.x+=(v.x-37)*f;v.y+=(v.y-158)*f;
   dog.root.localToWorld(v);
  }
  v.project(camera);return [(v.x+1)*.5,(1-v.y)*.5];
 }
 return {dog,camera,renderer,scene,shadow,resize,frame,pos};
}
