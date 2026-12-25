import * as THREE from 'three';
import {EffectComposer} from 'three/examples/jsm/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/examples/jsm/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/examples/jsm/postprocessing/OutputPass.js';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';

let seed=7; const R=()=>(seed=(seed*16807)%2147483647)/2147483647, rr=(a,b)=>a+R()*(b-a);
const V=(x,y,z)=>new THREE.Vector3(x,y,z);
function canvas(n,fn){const c=document.createElement('canvas');c.width=c.height=n;fn(c.getContext('2d'),n);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;}
// panel maps: colour, roughness, height
function maps(){
  const lines=[];for(let i=0;i<26;i++){const x=rr(0,1024),y=rr(0,1024),w=rr(90,330),h=rr(60,240);lines.push([x,y,w,h,rr(-1,1)]);}
  const col=canvas(1024,(g,n)=>{g.fillStyle='#b9bec4';g.fillRect(0,0,n,n);
    for(const [x,y,w,h,s] of lines){g.fillStyle=`rgba(${s>0?255:0},${s>0?255:0},${s>0?255:0},${Math.abs(s)*.09})`;g.fillRect(x,y,w,h);g.strokeStyle='rgba(10,12,15,.8)';g.lineWidth=3;g.strokeRect(x,y,w,h);
      g.fillStyle='rgba(20,22,26,.8)';for(const [a,b] of [[8,8],[w-8,8],[8,h-8],[w-8,h-8]]){g.beginPath();g.arc(x+a,y+b,3.5,0,7);g.fill();}}
    for(let i=0;i<700;i++){const x=R()*n,y=R()*n;g.strokeStyle=R()<.5?'rgba(235,240,245,.35)':'rgba(30,24,18,.3)';g.lineWidth=rr(.5,1.8);g.beginPath();g.moveTo(x,y);g.lineTo(x+rr(-26,26),y+rr(-8,8));g.stroke();}
    for(let i=0;i<260;i++){const x=R()*n,y=R()*n,l=rr(20,150),gr=g.createLinearGradient(x,y,x,y+l);gr.addColorStop(0,'rgba(35,24,14,.4)');gr.addColorStop(1,'rgba(35,24,14,0)');g.fillStyle=gr;g.fillRect(x,y,rr(2,7),l);}});
  const rough=canvas(1024,(g,n)=>{g.fillStyle='#777';g.fillRect(0,0,n,n);for(let i=0;i<900;i++){const v=R()*255|0;g.fillStyle=`rgba(${v},${v},${v},.18)`;g.beginPath();g.arc(R()*n,R()*n,rr(3,46),0,7);g.fill();}});
  const bump=canvas(1024,(g,n)=>{g.fillStyle='#888';g.fillRect(0,0,n,n);g.strokeStyle='#111';g.lineWidth=5;for(const [x,y,w,h] of lines)g.strokeRect(x,y,w,h);g.fillStyle='#eee';for(const [x,y,w,h] of lines)for(const [a,b] of [[8,8],[w-8,8],[8,h-8],[w-8,h-8]]){g.beginPath();g.arc(x+a,y+b,5,0,7);g.fill();}});
  col.colorSpace=THREE.SRGBColorSpace;for(const t of [col,rough,bump])t.repeat.set(.3,.3);return {col,rough,bump};
}
function materials(){const m=maps();
  const metal=(color,o={})=>new THREE.MeshStandardMaterial({color,map:m.col,roughnessMap:m.rough,bumpMap:m.bump,bumpScale:2.2,metalness:.82,roughness:.78,envMapIntensity:1.15,...o});
  return {hull:metal(0x9aa6b2,{metalness:.66}),dark:metal(0x4a525d,{metalness:.7}),frame:metal(0x262b32,{roughness:.55}),chrome:new THREE.MeshStandardMaterial({color:0xd8dee6,metalness:1,roughness:.18}),
    orange:metal(0xff8a24,{metalness:.35,emissive:0x3a1600}),blue:metal(0x24b4dc,{metalness:.4,emissive:0x022430}),hazard:new THREE.MeshStandardMaterial({map:canvas(128,(g)=>{g.fillStyle='#c99a1c';g.fillRect(0,0,128,128);g.fillStyle='#111';for(let x=-128;x<256;x+=44){g.beginPath();g.moveTo(x,128);g.lineTo(x+22,128);g.lineTo(x+150,0);g.lineTo(x+128,0);g.fill();}}),metalness:.4,roughness:.6})};}
const glowM=(c,i=4)=>new THREE.MeshStandardMaterial({color:0x000000,emissive:c,emissiveIntensity:i});
function add(p,geo,mat,x=0,y=0,z=0,rx=0,ry=0,rz=0){const o=new THREE.Mesh(geo,mat);o.position.set(x,y,z);o.rotation.set(rx,ry,rz);o.castShadow=o.receiveShadow=true;p.add(o);return o;}
// bevelled armour plate from a side profile
function plate(p,pts,d,mat,z=0,bolts=true){const s=new THREE.Shape(pts.map(q=>new THREE.Vector2(q[0],q[1])));const b=Math.min(.14,d*.22);
  const g=new THREE.ExtrudeGeometry(s,{depth:Math.max(.02,d-2*b),bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelOffset:-b,bevelSegments:2});g.translate(0,0,-(d-2*b)/2);
  const o=add(p,g,mat,0,0,z);
  if(bolts){const cx=pts.reduce((a,q)=>a+q[0],0)/pts.length,cy=pts.reduce((a,q)=>a+q[1],0)/pts.length;for(const q of pts)for(const sd of [1,-1])add(p,new THREE.CylinderGeometry(.055,.065,.07,8),new THREE.MeshStandardMaterial({color:0x8a929c,metalness:1,roughness:.35}),q[0]+(cx-q[0])*.17,q[1]+(cy-q[1])*.17,z+sd*(d/2+.01),Math.PI/2);}
  return o;}
const box=(p,w,h,d,mat,x,y,z,rz=0)=>{const g=new THREE.Group();g.position.set(x,y,0);g.rotation.z=rz;p.add(g);const c=Math.min(w,h)*.18;plate(g,[[-w/2+c,-h/2],[w/2-c,-h/2],[w/2,-h/2+c],[w/2,h/2-c],[w/2-c,h/2],[-w/2+c,h/2],[-w/2,h/2-c],[-w/2,-h/2+c]],d,mat,z,false);return g;};
const cyl=(p,r,len,mat,x,y,z,axis='z',seg=24)=>add(p,new THREE.CylinderGeometry(r,r,len,seg),mat,x,y,z,axis==='z'?Math.PI/2:0,0,axis==='x'?Math.PI/2:0);
function rod(p,a,b,r,mat){const d=b.clone().sub(a),o=add(p,new THREE.CylinderGeometry(r,r,d.length(),14),mat);o.position.copy(a).addScaledVector(d,.5);o.quaternion.setFromUnitVectors(V(0,1,0),d.normalize());return o;}
function piston(p,M,a,b,r){const mid=a.clone().lerp(b,.55);rod(p,a,mid,r,M.frame);rod(p,mid,b,r*.55,M.chrome);for(const q of [a,b])cyl(p,r*1.35,r*2.6,M.dark,q.x,q.y,q.z,'z',16);}
function hose(p,M,pts,r=.09){const c=new THREE.CatmullRomCurve3(pts);add(p,new THREE.TubeGeometry(c,40,r,8),M.frame);for(let i=1;i<14;i++){const t=i/14,o=add(p,new THREE.TorusGeometry(r*1.15,r*.28,6,12),M.dark);o.position.copy(c.getPoint(t));o.quaternion.setFromUnitVectors(V(0,0,1),c.getTangent(t));}}
function greebles(p,M,x,y,z,w,h,n){if(SLIM)n=Math.ceil(n/4);for(let i=0;i<n;i++){const gx=x+rr(-w,w),gy=y+rr(-h,h);if(R()<.6)add(p,new THREE.BoxGeometry(rr(.1,.45),rr(.06,.25),rr(.08,.25)),R()<.5?M.frame:M.dark,gx,gy,z+rr(-.1,.1));else cyl(p,rr(.05,.13),rr(.1,.3),R()<.3?M.chrome:M.frame,gx,gy,z);}}
function vent(p,M,x,y,z,w,n,col){for(let i=0;i<n;i++){add(p,new THREE.BoxGeometry(w,.07,.12),M.frame,x,y-i*.15,z+.04,.5);add(p,new THREE.BoxGeometry(w*.92,.03,.02),glowM(col,1.6),x,y-i*.15-.075,z);}}
function label(p,text,w,x,y,z,color='#e8edf2'){const t=canvas(256,(g)=>{g.clearRect(0,0,256,256);g.fillStyle=color;g.font=`800 ${text.length>3?70:170}px "Saira Condensed", sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText(text,128,132);g.globalCompositeOperation='destination-out';for(let i=0;i<260;i++)g.fillRect(R()*256,R()*256,rr(1,7),rr(1,3));});t.colorSpace=THREE.SRGBColorSpace;
  add(p,new THREE.PlaneGeometry(w,w),new THREE.MeshStandardMaterial({map:t,transparent:true,roughness:.6,metalness:.2,polygonOffset:true,polygonOffsetFactor:-2}),x,y,z).castShadow=false;}

function leg(p,M,paint,z,k,dx){const g=new THREE.Group();g.position.set(dx,0,z);g.scale.set(SLIM?.78:1.18,1,SLIM?.7:1.12);p.add(g);const s=z>0?1:-1;
  // foot
  plate(g,[[-1.15,0],[1.65,0],[1.65,.3],[1.05,.68],[-.75,.72],[-1.15,.35]],1.35*k,M.hull);
  for(const tz of [-.45,.45])plate(g,[[1.35,0],[2.15,0],[2.0,.22],[1.4,.42]],.34*k,M.dark,tz*k,false);
  plate(g,[[-1.5,0],[-1.05,0],[-.95,.45],[-1.2,.5]],.5*k,M.dark,0,false);
  cyl(g,.36,1.5*k,M.frame,0,.95,0);cyl(g,.16,1.62*k,M.chrome,0,.95,0);
  // shin
  plate(g,[[-.55,.85],[.55,.85],[1.02,2.5],[.95,3.25],[-.15,3.45],[-.75,2.3]],1.05*k,M.hull);
  plate(g,[[.25,1.15],[.78,1.2],[1.2,2.55],[1.05,3.0],[.55,2.75]],.72*k,M.dark,s*.34*k);
  vent(g,M,-.05,2.2,s*.54*k,.55,5,paint===M.orange?0xff7a18:0x22c8ff);
  piston(g,M,V(-.75,1.0,s*.4),V(-.82,2.95,s*.4),.15);piston(g,M,V(.55,1.05,s*.66*k),V(.35,2.0,s*.66*k),.09);
  // knee
  cyl(g,.56,1.35*k,M.frame,.25,3.55,0);cyl(g,.3,1.5*k,M.dark,.25,3.55,0);cyl(g,.1,1.6*k,M.chrome,.25,3.55,0);
  plate(g,[[.55,2.95],[1.35,3.3],[1.3,4.25],[.6,4.4],[.35,3.6]],.95*k,paint);
  // thigh
  plate(g,[[-.45,3.55],[.55,3.6],[.75,4.9],[.5,5.7],[-.7,5.75],[-.95,4.6]],1.0*k,M.dark);
  plate(g,[[-.55,4.0],[.5,4.05],[.9,5.05],[.45,5.55],[-.75,5.4]],.34,M.hull,s*.62*k);
  box(g,.9,.16,.04,M.hazard,-.1,4.4,s*(.8*k+.01),.06);
  piston(g,M,V(-.85,3.9,s*.3),V(-.9,5.5,s*.3),.14);
  hose(g,M,[V(-.6,3.3,s*.55),V(-1.15,3.9,s*.65),V(-1.0,5.0,s*.6),V(-.5,5.7,s*.55)],.08);
  greebles(g,M,.1,3.5,s*.6*k,.55,.3,14);greebles(g,M,.0,1.05,s*.62*k,.6,.18,10);
  cyl(g,.55,.9*k,M.frame,-.1,5.8,0);
  plate(g,[[-.85,5.0],[.75,4.75],[1.05,6.0],[.55,6.45],[-1.0,6.35]],.3,M.hull,s*.92*k);
  plate(g,[[-.6,5.35],[.7,5.15],[.85,5.9],[-.7,6.05]],.14,paint,s*1.1*k);
  plate(g,[[-.9,1.5],[-.35,1.3],[-.2,3.0],[-.85,3.25],[-1.2,2.4]],.8*k,M.hull);
}
function shoulder(p,M,paint,z,k,num,col){const g=new THREE.Group();g.position.set(-.25,8.85,z);if(SLIM){g.scale.setScalar(.62);g.position.y=9.0;g.position.z=z*.75;}p.add(g);const s=z>0?1:-1;
  cyl(g,.7,.8,M.frame,0,-.1,-s*.75);
  plate(g,[[-1.75,-.35],[-1.35,.95],[-.2,1.35],[1.25,1.05],[1.65,.15],[1.1,-.55],[-.9,-.85]],1.25*k,M.hull);
  plate(g,[[-1.55,.45],[-1.25,1.15],[-.15,1.58],[1.35,1.22],[1.55,.75],[-.1,1.05]],1.45*k,paint);
  plate(g,[[-1.2,-.3],[.9,-.2],[1.15,.55],[-.9,.7]],.2,M.dark,s*.68*k);
  label(g,num,1.15,-.25,.2,s*(.79*k+.03));
  box(g,1.5,.2,.05,M.hazard,.0,-.45,s*(.64*k+.02),.12);
  for(const lx of [-1.0,1.05]){cyl(g,.17,.3,M.frame,lx,.62,s*.8*k);cyl(g,.11,.04,glowM(col,3.5),lx,.62,s*(.8*k+.17));}
  vent(g,M,.75,.15,s*.8*k,.5,3,col);greebles(g,M,-.1,-.75,s*.35,1.1,.2,18);
  cyl(g,.05,1.3,M.frame,-1.25,1.9,0,'y');add(g,new THREE.SphereGeometry(.07,8,8),glowM(0xff3020,6),-1.25,2.55,0);
}
function mech(M,o){const g=new THREE.Group(),paint=o.heavy?M.blue:M.orange,col=o.heavy?0x22c8ff:0xff7a18,k=o.heavy?1.2:1;
  leg(g,M,paint,-1.15*k,k,-.55);leg(g,M,paint,1.15*k,k,.45);
  // pelvis, waist
  plate(g,[[-1.15,5.45],[.55,5.35],[.95,5.9],[.6,6.35],[-.95,6.4],[-1.3,5.95]],2.0*k,M.dark);
  plate(g,[[-.1,4.95],[.75,5.1],[1.05,5.95],[.25,6.1]],.95,M.hull);plate(g,[[.3,5.25],[.8,5.35],[.98,5.85],[.45,5.9]],.5,paint,0,false);
  for(let i=0;i<4;i++)cyl(g,.72-i*.04,.14,i%2?M.frame:M.dark,-.3,6.45+i*.2,0,'y');
  for(const s of [-1,1]){piston(g,M,V(.55,6.1,s*.72),V(.8,7.35,s*.9),.13);hose(g,M,[V(-.9,6.2,s*.8),V(-1.25,6.9,s*1.1),V(-.9,7.7,s*1.05)],.11);}
  // torso
  plate(g,[[-1.55,7.05],[.25,6.95],[1.5,7.65],[1.75,8.75],[1.0,9.55],[-1.15,9.65],[-1.95,8.8]],2.35*k,M.hull);
  plate(g,[[.2,7.15],[1.4,7.8],[1.55,8.2],[.3,8.0]],2.5*k,M.dark);
  plate(g,[[.55,8.7],[1.9,8.65],[1.45,9.45],[.35,9.7]],2.0*k,paint);
  plate(g,[[-1.3,7.5],[-.05,7.4],[.35,8.3],[-.4,9.2],[-1.6,8.9]],.18,M.dark,1.2*k);
  // reactor, faces forward
  const rc=new THREE.Group();rc.position.set(1.62,8.32,0);rc.rotation.y=Math.PI/2;g.add(rc);
  add(rc,new THREE.TorusGeometry(.62,.16,12,36),M.frame);add(rc,new THREE.TorusGeometry(.43,.06,10,36),M.chrome,0,0,.08);add(rc,new THREE.CircleGeometry(.4,32),glowM(col,3.2),0,0,.04);
  for(let i=0;i<8;i++){const a=i*Math.PI/4;add(rc,new THREE.BoxGeometry(.42,.07,.09),M.frame,Math.cos(a)*.25,Math.sin(a)*.25,.11,0,0,a);}
  const rl=new THREE.PointLight(col,14,7,2);rl.position.set(2.5,8.3,.3);g.add(rl);
  for(const s of [-1,1]){vent(g,M,-.55,8.35,s*1.33*k,.85,6,col);greebles(g,M,-.55,7.3,s*1.2*k,.9,.25,22);greebles(g,M,.6,9.4,s*.85,.6,.2,12);}
  label(g,o.tag,1.6,-.4,9.0,1.31*k+.03);
  // head, sunk between shoulders
  plate(g,[[-.35,9.55],[.85,9.5],[1.3,10.05],[1.05,10.65],[.2,10.9],[-.45,10.4]],1.15,M.hull);
  plate(g,[[-.25,10.45],[.25,11.05],[1.0,10.85],[1.2,10.5],[.35,10.62]],1.3,paint,0,false);
  plate(g,[[.45,9.45],[1.15,9.55],[1.38,10.0],[.7,9.95]],.8,M.dark,0,false);
  add(g,new THREE.BoxGeometry(.16,.14,.95),glowM(col,5),1.25,10.22,0);add(g,new THREE.BoxGeometry(.55,.1,.04),glowM(col,4),.92,10.22,.6);
  plate(g,[[-.7,9.5],[-.2,9.55],[-.35,10.35],[-.9,10.15]],1.7,M.dark);
  for(const s of [-.45,.45]){rod(g,V(-.3,10.6,s),V(-1.15,11.7,s*1.3),.035,M.frame);}
  // thrusters
  for(const [ty,s] of [[9.15,1],[7.85,1],[9.15,-1],[7.85,-1]]){const tz=s*.75;box(g,1.25,.95,.9,M.dark,-2.2,ty,tz);cyl(g,.42,.55,M.frame,-2.95,ty,tz,'x');add(g,new THREE.CylinderGeometry(.34,.44,.3,20,1,true),M.hull,-3.3,ty,tz,0,0,-Math.PI/2);
    if(!o.idle){cyl(g,.27,.05,glowM(col,4),-3.25,ty,tz,'x');for(const [len,r,a] of [[1.5,.26,.5],[2.6,.14,.3]])add(g,new THREE.ConeGeometry(r,len,16,1,true),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:a,blending:THREE.AdditiveBlending,depthWrite:false}),-3.35-len/2,ty,tz,0,0,Math.PI/2);}}
  shoulder(g,M,paint,-2.05*k,k,o.num,col);
  // far arm, then weapon arm
  for(const s of SLIM?[1]:[-1,1]){const z=s*2.2*k*(SLIM?.75:1),a=new THREE.Group();g.add(a);if(SLIM){a.scale.set(1,.72,.72);a.position.set(0,6.4*.28,z*.28);}
    cyl(a,.48,.9,M.frame,-.2,8.0,z);plate(a,[[-.75,6.55],[.15,6.45],[.45,7.9],[-.55,8.05]],.9*k,M.dark,z);piston(a,M,V(-.75,7.9,z+s*.3),V(-.4,6.4,z+s*.3),.12);
    cyl(a,.5,1.15*k,M.frame,-.1,6.4,z);cyl(a,.2,1.3*k,M.chrome,-.1,6.4,z);
    plate(a,[[-1.1,5.85],[1.45,5.6],[2.3,5.95],[2.3,6.75],[1.2,7.1],[-.8,7.05]],1.15*k,M.hull,z);
    plate(a,[[-.6,6.75],[1.15,6.72],[1.6,7.05],[-.45,7.28]],.9*k,paint,z);
    box(a,1.0,.16,.05,M.hazard,.3,6.0,z+s*(.58*k+.01));greebles(a,M,.3,6.55,z+s*.6*k,.9,.22,14);
    if(!o.heavy){cyl(a,.55,.7,M.dark,2.5,6.3,z,'x');for(let i=0;i<6;i++){const an=i*Math.PI/3;cyl(a,.11,2.4,M.frame,3.8,6.3+Math.sin(an)*.3,z+Math.cos(an)*.3,'x',12);}
      for(const bx of [3.3,4.3,4.95])cyl(a,.47,.16,M.dark,bx,6.3,z,'x');hose(a,M,[V(-.6,5.9,z),V(.3,5.0,z+s*.5),V(1.6,5.15,z+s*.45),V(2.3,5.9,z+s*.3)],.17);}
    else{for(const dy of [.42,-.42]){box(a,3.6,.26,.7,M.dark,4.1,6.3+dy,z);for(let i=0;i<7;i++)box(a,.16,.4,.82,M.frame,2.8+i*.46,6.3+dy,z);}
      add(a,new THREE.BoxGeometry(3.4,.1,.3),glowM(col,3),4.1,6.3,z);box(a,.5,1.25,.9,M.hull,2.5,6.3,z);}
  }
  shoulder(g,M,paint,2.05*k,k,o.num,col);
  return g;
}
const sprite=(tex,color,x,y,z,s,op=1)=>{const o=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color,transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false}));o.position.set(x,y,z);o.scale.set(s,s,1);return o;};

let SLIM=false;
window.render=(mode)=>{
  seed=7;const W=1440,H=900,hangar=mode==='hangar';
  const r=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});r.setSize(W,H);r.shadowMap.enabled=true;r.shadowMap.type=THREE.PCFSoftShadowMap;r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.15;
  const S=new THREE.Scene();S.background=new THREE.Color(hangar?0x05080b:0x0b151c);S.fog=new THREE.FogExp2(hangar?0x05080b:0x12222c,hangar?.012:.0105);
  // environment for metal reflections
  const env=new THREE.Scene();env.background=new THREE.Color(0x0e1820);
  for(const [c,i,x,y,z,w,h] of [[0x9fd4ff,5,0,30,10,30,12],[0xff8a3a,4,-30,6,4,8,22],[0x35c8ff,4,30,8,-4,8,22],[0xffffff,2.2,8,12,30,18,6]]){const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,5,0);env.add(m);}
  S.environment=new THREE.PMREMGenerator(r).fromScene(env,.03).texture;
  const cam=new THREE.PerspectiveCamera(30,W/H,.1,400);
  if(hangar){cam.position.set(9,6.2,30);cam.lookAt(.3,5.7,0);}else{cam.position.set(0,3.4,35.5);cam.lookAt(0,6.4,0);}
  S.add(new THREE.HemisphereLight(0x9cc8e6,0x3a2410,1.15));const fill=new THREE.DirectionalLight(0xffe2c4,1.35);fill.position.set(-5,7,30);S.add(fill);
  const key=new THREE.DirectionalLight(0xdbe9ff,3.4);key.position.set(6,22,18);key.castShadow=true;key.shadow.mapSize.set(2048,2048);Object.assign(key.shadow.camera,{left:-24,right:24,top:22,bottom:-6,far:80});key.shadow.bias=-.0004;key.shadow.normalBias=.03;S.add(key);
  const rim=(c,i,x,y,z)=>{const l=new THREE.DirectionalLight(c,i);l.position.set(x,y,z);S.add(l);};
  rim(0xff7a28,3.6,-22,8,-6);rim(0x2fc4ff,4.2,22,11,-10);rim(0xffffff,1.4,0,14,-22);
  const M=materials();
  const soft=canvas(128,(g)=>{const q=g.createRadialGradient(64,64,0,64,64,64);q.addColorStop(0,'rgba(255,255,255,1)');q.addColorStop(.25,'rgba(255,255,255,.45)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,128,128);});
  const smoke=canvas(256,(g)=>{for(let i=0;i<60;i++){const x=128+rr(-70,70),y=128+rr(-50,50),rad=rr(20,55),q=g.createRadialGradient(x,y,0,x,y,rad);q.addColorStop(0,'rgba(255,255,255,.14)');q.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=q;g.fillRect(0,0,256,256);}});
  const puff=(c,x,y,z,sx,sy,op)=>{const o=new THREE.Sprite(new THREE.SpriteMaterial({map:smoke,color:c,transparent:true,opacity:op,depthWrite:false}));o.position.set(x,y,z);o.scale.set(sx,sy,1);S.add(o);};
  // wet floor: mirror under a translucent deck
  const mir=new Reflector(new THREE.PlaneGeometry(160,90),{textureWidth:W,textureHeight:H,color:0x8a98a4});mir.rotation.x=-Math.PI/2;mir.position.y=-.02;S.add(mir);
  const wet=canvas(1024,(g,n)=>{g.fillStyle='#fff';g.fillRect(0,0,n,n);for(let i=0;i<260;i++){const x=R()*n,y=R()*n,rad=rr(10,90),q=g.createRadialGradient(x,y,0,x,y,rad);q.addColorStop(0,'rgba(0,0,0,.75)');q.addColorStop(1,'rgba(0,0,0,0)');g.fillStyle=q;g.fillRect(x-rad,y-rad,2*rad,2*rad);}g.strokeStyle='#fff';g.lineWidth=4;for(let i=0;i<=n;i+=128){g.strokeRect(i,-5,1,n+10);g.strokeRect(-5,i,n+10,1);}});wet.repeat.set(5,3);
  const deck=add(S,new THREE.PlaneGeometry(160,90),new THREE.MeshStandardMaterial({color:0x151b21,metalness:.5,roughness:.5,transparent:true,alphaMap:wet,opacity:hangar?.9:.86}),0,0,0,-Math.PI/2);deck.castShadow=false;
  const A=mech(M,{num:'01',tag:'STRIKER',idle:hangar});
  if(hangar){A.rotation.y=-.62;A.position.set(.2,.25,0);S.add(A);
    add(S,new THREE.CylinderGeometry(5.6,6,.25,64),M.dark,0,.12,0);
    for(const [rad,i] of [[5.3,3],[4.4,1.2],[6.3,1.6]])add(S,new THREE.TorusGeometry(rad,.035,8,96),glowM(0x35c8ff,i),0,.27,0,Math.PI/2);
    for(let x=-26;x<=26;x+=6.5){box(S,1.1,26,1,M.dark,x,13,-14);box(S,.14,4,.1,M.frame,x,7,-13.4);add(S,new THREE.BoxGeometry(.12,3.4,.1),glowM(0x35c8ff,1.3),x,7,-13.3);}
    for(const y of [3,11,17])box(S,60,.5,.6,M.frame,0,y,-13.6);
    for(const s of [-1,1]){for(let y=0;y<18;y+=2){rod(S,V(s*11,y,-6),V(s*13,y+2,-6),.1,M.dark);rod(S,V(s*13,y,-6),V(s*11,y+2,-6),.1,M.dark);}for(const px of [11,13])rod(S,V(s*px,0,-6),V(s*px,18,-6),.2,M.frame);
      box(S,4,.3,2,M.dark,s*9.5,7,-6);box(S,4,.16,.1,M.hazard,s*9.5,7,-4.95);}
    const sp=new THREE.SpotLight(0xdff0ff,900,60,.42,.6,2);sp.position.set(2,22,6);sp.target.position.set(0,3,0);sp.castShadow=true;S.add(sp,sp.target);
    for(let i=0;i<3;i++)puff(0x7fa8c0,rr(-9,9),rr(.3,1.4),rr(-3,3),12,3,.18);
  }else{
    A.position.set(-8.4,0,0);A.rotation.y=-.5;A.scale.setScalar(1.08);S.add(A);
    const B=mech(M,{num:'07',tag:'TITAN',heavy:true});B.position.set(8.8,0,-.4);B.rotation.y=Math.PI+.5;B.scale.setScalar(1.05);
    B.traverse(o=>{if(o.geometry&&o.geometry.type==='PlaneGeometry')o.scale.x=-1*0+1;});S.add(B);
    // skyline
    const win=canvas(128,(g)=>{g.fillStyle='#000';g.fillRect(0,0,128,128);for(let y=4;y<128;y+=9)for(let x=4;x<128;x+=9)if(R()<.16){g.fillStyle=R()<.7?'#ffc56a':'#8fdcff';g.fillRect(x,y,3,4);}});
    for(let i=0;i<60;i++){const w=rr(3,8),h=rr(4,19),z=rr(-95,-55);add(S,new THREE.BoxGeometry(w,h,4),new THREE.MeshStandardMaterial({color:0x0b1318,emissive:0xffffff,emissiveMap:win,emissiveIntensity:.8,roughness:1}),rr(-55,55),h/2,z).castShadow=false;}
    for(const [cx,s] of [[-19,1],[21,-1]]){const z=-22;for(const px of [-1.3,1.3])rod(S,V(cx+px,0,z),V(cx+px,21,z),.22,M.frame);for(let y=0;y<21;y+=2.6){rod(S,V(cx-1.3,y,z),V(cx+1.3,y+2.6,z),.1,M.frame);rod(S,V(cx-1.3,y,z),V(cx+1.3,y,z),.1,M.frame);}
      for(const dy of [20,21.6])rod(S,V(cx-3*s,dy,z),V(cx+13*s,dy,z),.18,M.frame);for(let i=-3;i<13;i+=1.6)rod(S,V(cx+i*s,20,z),V(cx+(i+1.6)*s,21.6,z),.08,M.frame);
      S.add(sprite(soft,0xff4030,cx,22.4,z,1.6));S.add(sprite(soft,0xffb060,cx+9*s,19.5,z,3));rod(S,V(cx+9*s,20,z),V(cx+9*s,12,z),.04,M.frame);box(S,3,1.6,1.4,M.dark,cx+9*s,11.2,z);}
    for(const [x,y,z,w,h,c] of [[-14,0,-10,4,2.4,M.dark],[15,0,-9,5,2.2,M.hull],[19,2.2,-10,4,2,M.dark]]){box(S,w,h,2.4,c,x,y+h/2,z);for(let i=-w/2+.4;i<w/2;i+=.5)add(S,new THREE.BoxGeometry(.12,h*.82,.1),M.frame,x+i,y+h/2,z+1.22);}
    box(S,2.3,1.9,1.6,M.hull,-.5,.95,.6);box(S,2.35,.35,1.65,M.hazard,-.5,.2,.6);greebles(S,M,-.5,1.5,1.45,.8,.3,10);
    for(let x=-30;x<=30;x+=2.4)add(S,new THREE.BoxGeometry(1.2,.03,.35),M.hazard,x,.02,4.6,0,.5);
    // searchlights
    const beam=canvas(128,(g)=>{const q=g.createLinearGradient(0,0,0,128);q.addColorStop(0,'rgba(255,255,255,0)');q.addColorStop(1,'rgba(255,255,255,.9)');g.fillStyle=q;g.fillRect(0,0,128,128);});
    for(const [x,a,c] of [[-24,-.32,0x9fd4ff],[-6,.18,0x9fd4ff],[10,-.22,0x9fd4ff],[27,.36,0xffc890]]){const m=add(S,new THREE.ConeGeometry(3.4,44,32,1,true),new THREE.MeshBasicMaterial({map:beam,color:c,transparent:true,opacity:.085,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}),x,20,-30,0,0,a+Math.PI);m.castShadow=false;}
    for(let i=0;i<18;i++)puff(0x6d8fa2,rr(-30,30),rr(.2,3),rr(-40,-8),rr(12,24),rr(4,8),.3);
    for(let i=0;i<7;i++)puff(0x39444c,rr(-16,-10),rr(.5,5),rr(-5,-2),rr(4,8),rr(4,7),.55);
    S.updateMatrixWorld();
    for(const [x,c] of [[-9,0x5d8fb0],[9.3,0x5d8fb0]]){puff(c,x,7,-7,17,19,.75);puff(c,x,3,-6,14,8,.5);}
    S.add(sprite(soft,0xff8a30,-10,8,-6,15,.28),sprite(soft,0x2fc4ff,10,8,-6,15,.3));
    const tip=A.localToWorld(V(5.3,6.3,2.2)),rail=B.localToWorld(V(5.9,6.3,2.64)),hitA=A.localToWorld(V(1.9,7.9,1.3)),hitB=B.localToWorld(V(1.8,7.4,1.5));
    // railgun beam
    for(const [rad,c,op] of [[.045,0xffffff,1],[.11,0x66e0ff,.45],[.26,0x1a90ff,.12]]){const o=rod(S,rail,hitA,rad,new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(2),transparent:true,opacity:op,blending:THREE.AdditiveBlending,depthWrite:false}));o.castShadow=false;}
    // muzzle flash and tracers
    S.add(sprite(soft,0xffb040,tip.x+.4,tip.y,tip.z,3.2),sprite(soft,0xffffff,tip.x+.2,tip.y,tip.z,1.6));
    for(let i=0;i<9;i++){const a=rr(-.55,.55),l=rr(.7,2.3);rod(S,tip,V(tip.x+Math.cos(a)*l,tip.y+Math.sin(a)*l,tip.z),.035,glowM(0xffb347,5)).castShadow=false;}
    for(let i=0;i<7;i++){const t=rr(.15,.95),p=tip.clone().lerp(hitB,t);p.y+=rr(-.25,.25);rod(S,p,p.clone().addScaledVector(hitB.clone().sub(tip).normalize(),.9),.04,glowM(0xffd070,6)).castShadow=false;}
    for(const [h,c,n] of [[hitA,0x8fe8ff,80],[hitB,0xffa030,55]]){S.add(sprite(soft,c,h.x,h.y,h.z+.4,3,.7),sprite(soft,0xffffff,h.x,h.y,h.z+.5,.8));for(let i=0;i<n;i++){const d=V(rr(-1,1),rr(-.8,1),rr(-.3,1)).normalize(),a=h.clone().addScaledVector(d,rr(.2,2.6)),b=a.clone().addScaledVector(d,rr(.1,.6));b.y-=.15;rod(S,a,b,.018,glowM(R()<.5?0xffb040:c,6)).castShadow=false;}
      const l=new THREE.PointLight(c,30,12,2);l.position.set(h.x,h.y,h.z+1.5);S.add(l);}
    const ml=new THREE.PointLight(0xffa030,35,12,2);ml.position.set(tip.x,tip.y,tip.z+1);S.add(ml);
    for(let i=0;i<60;i++)S.add(sprite(soft,0xff8a30,rr(-18,18),rr(.2,13),rr(-6,8),rr(.06,.2),.8));
    const pos=[];for(let i=0;i<1600;i++){const x=rr(-34,34),y=rr(0,26),z=rr(-30,18),l=rr(.35,1);pos.push(x,y,z,x-l*.22,y-l,z);}
    const rg=new THREE.BufferGeometry();rg.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));S.add(new THREE.LineSegments(rg,new THREE.LineBasicMaterial({color:0xbfe2ff,transparent:true,opacity:.11})));
  }
  const rt=new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,samples:4});
  const c=new EffectComposer(r,rt);c.addPass(new RenderPass(S,cam));c.addPass(new UnrealBloomPass(new THREE.Vector2(W,H),.42,.5,.9));c.addPass(new OutputPass());c.render();
  const out=document.createElement('canvas');out.width=W;out.height=H;const g=out.getContext('2d');g.drawImage(r.domElement,0,0);
  const v=g.createRadialGradient(W/2,H*.48,H*.3,W/2,H/2,H*1.0);v.addColorStop(0,'rgba(0,0,0,0)');v.addColorStop(1,'rgba(0,0,0,.6)');g.fillStyle=v;g.fillRect(0,0,W,H);
  return out.toDataURL('image/jpeg',.92);
};

window.sprite=(heavy)=>{seed=7;SLIM=true;const N=640;
  const r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});r.setSize(N,N);r.toneMapping=THREE.ACESFilmicToneMapping;r.toneMappingExposure=1.15;r.shadowMap.enabled=true;
  const S=new THREE.Scene();const env=new THREE.Scene();env.background=new THREE.Color(0x1a2630);
  for(const [c,i,x,y,z] of [[0x9fd4ff,5,0,30,10],[0xff8a3a,4,-30,6,4],[0x35c8ff,4,30,8,-4],[0xffffff,2,8,12,30]]){const m=new THREE.Mesh(new THREE.PlaneGeometry(14,18),new THREE.MeshBasicMaterial({color:new THREE.Color(c).multiplyScalar(i),side:THREE.DoubleSide}));m.position.set(x,y,z);m.lookAt(0,5,0);env.add(m);}
  S.environment=new THREE.PMREMGenerator(r).fromScene(env,.03).texture;
  S.add(new THREE.HemisphereLight(0x9cc8e6,0x3a2410,1.0));
  for(const [c,i,x,y,z] of [[0xdbe9ff,3.2,6,22,18],[0xffe2c4,1.2,-5,7,30],[0xff7a28,3,-22,8,-6],[0x2fc4ff,3.6,22,11,-10]]){const l=new THREE.DirectionalLight(c,i);l.position.set(x,y,z);S.add(l);}
  const m=mech(materials(),heavy?{num:'07',tag:'TITAN',heavy:true,idle:true}:{num:'01',tag:'STRIKER',idle:true});m.rotation.y=heavy?Math.PI+.22:-.22;m.traverse(o=>{if(o.geometry&&o.geometry.type==='TubeGeometry')o.visible=false;if(o.geometry&&o.geometry.type==='TorusGeometry'&&o.geometry.parameters.radius<.2)o.visible=false;});S.add(m);
  const cam=new THREE.OrthographicCamera(-8,8,8,-8,.1,200);cam.position.set(0,6,50);cam.lookAt(0,6,0);r.render(S,cam);return r.domElement.toDataURL('image/png');
};
