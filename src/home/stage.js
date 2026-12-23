import * as THREE from 'three';
import { STAGE_BODY, STAGE_LOOK, stageFor } from '../data/stage.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
const picture=(p,side)=>`${import.meta.env.BASE_URL}stage/${p.id}-${side}.webp`;
const NOISE=`float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}`;

// The black stage: an outfit walks on the spot under glowing rings, and pieces burn away in sparks when they are changed.
// onChange({ list, piece, worn }) tells the page what to show; onTouch() when the customer takes over from the tour.
export function createStage(cv, onChange) {
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches,off=new AbortController();
const gl=new THREE.WebGLRenderer({canvas:cv,antialias:false,powerPreference:'high-performance'});gl.outputColorSpace=THREE.SRGBColorSpace;gl.setClearColor(0x000000);
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(30,1,.1,40),comp=new EffectComposer(gl);comp.addPass(new RenderPass(scene,cam));
const bloom=new UnrealBloomPass(new THREE.Vector2(256,256),.07,.2,1.);comp.addPass(bloom);comp.addPass(new OutputPass());
const girth={value:0},time={value:0},phase={value:0},walk={value:1};

// ---- the room: black floor with glowing rings, curved rails, a curtain with lamps behind it
const sh=(fs,o={})=>new THREE.ShaderMaterial({uniforms:{time},vertexShader:'varying vec2 vUv;varying vec3 w;void main(){vUv=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',fragmentShader:'varying vec2 vUv;varying vec3 w;uniform float time;'+NOISE+fs,...o});
const floor=new THREE.Mesh(new THREE.PlaneGeometry(40,40),sh(`void main(){float r=length(w.xz);float g=0.;g+=exp(-abs(r-1.25)*7.)*.26+exp(-abs(r-2.35)*8.)*.11+exp(-abs(r-3.9)*6.)*.06;
float a=.72+.28*noise(vec2(atan(w.z,w.x)*3.,time*.25));vec3 c=vec3(1.,.30,.045)*g*a;c+=vec3(.010,.004,.002)*exp(-r*.8);c+=vec3(.5,.13,.02)*pow(max(0.,noise(vec2(w.x*1.4,3.)))*.9,4.)*exp(-pow(w.z+4.6,2.)*.18)*.3;gl_FragColor=vec4(c*smoothstep(15.,5.,r),1.);}`));floor.rotation.x=-Math.PI/2;scene.add(floor);
const wall=new THREE.Mesh(new THREE.CylinderGeometry(9,9,7,96,1,true),sh(`void main(){float a=vUv.x*150.;float f=pow(.5+.5*sin(a*2.+sin(a*.37)*2.),3.);float on=smoothstep(.45,.7,noise(vec2(a*.12,7.)));vec3 c=vec3(.11,.010,.004)*f*on*smoothstep(4.8,.8,w.y)*smoothstep(-.4,1.,w.y);
for(int k=0;k<2;k++){float s=k==0?1.:1.7;vec2 p=vec2(vUv.x*110.,w.y*2.)*s+float(k)*7.3;vec2 i=floor(p);vec2 q=fract(p)-.5-(vec2(hash(i),hash(i+9.))-.5)*.5;float on2=step(.62,hash(i+3.))*exp(-pow(w.y-1.95,2.)*3.2);float R=.13+.17*hash(i+5.);float d=smoothstep(R,R-.09,length(q*vec2(1.,.9)));c+=d*on2*mix(vec3(1.,.26,.04),vec3(1.,.55,.2),hash(i+1.))*(.55+.25*sin(time*(.5+hash(i))+hash(i)*20.))*(k==0?.6:.3);}
gl_FragColor=vec4(c,1.);}`,{side:THREE.BackSide}));wall.position.y=2.6;scene.add(wall);
const glow=(r,t,y,arc=6.2832,k=1)=>{const m=new THREE.Mesh(new THREE.TorusGeometry(r,t,8,160,arc),new THREE.MeshBasicMaterial({color:new THREE.Color(2.3*k,.72*k,.13*k)}));m.rotation.x=Math.PI/2;m.rotation.z=arc<6?Math.PI+(Math.PI-arc)/2:0;m.position.y=y;scene.add(m)};
glow(1.25,.012,.012);glow(2.35,.01,.01,6.2832,.6);glow(4.3,.016,.42,2.9);glow(4.3,.012,.62,2.9,.7);glow(5.6,.016,.9,2.7,.7);glow(2.7,.028,3.35);glow(3.3,.014,3.5,6.2832,.6);

// ---- clothes: each piece is a front and a back shell of the real picture, bowed like a body and moved by one walk
const MOVE=`uniform float phase,walk,girth;
// a heavier or lighter person: wider from the shoulders down, most at the belly
vec3 body(vec3 p){float w=smoothstep(1.60,1.30,p.y)*(.72+.28*smoothstep(1.45,1.12,p.y))*mix(.62,1.,smoothstep(.1,.8,p.y));float b=exp(-pow((p.y-1.10)/.19,2.));p.x*=1.+girth*w*(1.+.25*b);p.z*=1.+girth*w*(1.+1.1*b);return p;}uniform float pit;float arm(vec2 p){float e=pit+max(0.,1.36-p.y)*.13;return smoothstep(e-.012,e+.018,abs(p.x))*smoothstep(1.47,1.36,p.y);}vec3 leg(vec3 p,float s){float k=clamp((1.-p.y),0.,1.),a=phase+(s>0.?0.:3.14159),z=sin(a);p.z+=z*k*.25*walk;p.y+=(max(0.,cos(a))*k*k*.075+(1.-cos(z*k*.3))*.5)*walk;p.x-=s*k*.012*walk;return p;}
vec3 stride(vec3 p,float arms){float s=smoothstep(-.035,.035,p.x);vec3 q=mix(leg(p,-1.),leg(p,1.),s);float up=smoothstep(.75,1.05,p.y);if(arms>.5)q=p;
float tw=sin(phase)*.085*walk*smoothstep(.8,1.4,p.y);if(arms>.5){float w=smoothstep(.2,.36,abs(p.x))*clamp((1.42-p.y)/.6,0.,1.);q.z-=sign(p.x)*sin(phase)*w*.2*walk;q.z+=.02*sin(phase*2.)*(1.-up)*walk;}
q=vec3(q.x*cos(tw)-q.z*sin(tw),q.y,q.x*sin(tw)+q.z*cos(tw));q.y+=.011*cos(phase*2.)*walk+.004*sin(phase*.35);return q;}`;
const VERT=MOVE+`uniform float W,H,top,back,kind,D,tuck;varying vec2 vUv;varying vec3 vN;varying float vy;varying vec2 vp;void main(){vUv=uv;vec3 p=vec3(position.x*W,top+(position.y-.5)*H,0.);vp=p.xy;
float u=p.x/(W*.5);float whole=sqrt(max(0.,1.-u*u));float bx=u;float z=D*whole;
if(kind<.5){float c=W*.26;float l=(abs(p.x)-c)/(W*.25);float legz=sqrt(max(0.,1.-l*l));float k=smoothstep(.95,.7,p.y);z=mix(z,D*.95*legz,k);bx=mix(u,l,k);}
z+=.006*sin(p.y*16.+phase+p.x*9.)*walk;float b=back>.5?-1.:1.;if(kind>.5&&kind<1.5)z*=mix(1.,.45,smoothstep(.14,.03,top-p.y));p.z=z*b;p.x*=b;
if(kind>2.5){float w=arm(p.xy),s=sign(p.x),t=-tuck*w,k=clamp((.85-p.y)/.85,0.,1.);vec2 q=vec2(p.x-s*.19,p.y-1.42);p.xy=vec2(s*.19,1.42)+vec2(q.x*cos(t)+s*q.y*sin(t)*-1.,q.y*cos(t)+s*q.x*sin(t));p.x*=1.-.26*k*(1.-w);p=body(p);vec3 a=stride(p,1.),l=stride(p,0.);p=mix(l,a,max(w,smoothstep(.92,1.05,p.y)));}
else 
if(kind<1.5)p=stride(body(p),kind);vN=normalize(mat3(modelMatrix)*vec3(bx*b,.12,(.25+sqrt(max(0.,1.-bx*bx)))*b));vy=uv.y;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(p,1.);}`;
const FRAG=NOISE+`uniform vec4 cover;uniform float cuff;uniform float pit;float arm(vec2 p){float e=pit+max(0.,1.36-p.y)*.13;return smoothstep(e-.012,e+.018,abs(p.x))*smoothstep(1.47,1.36,p.y);}
uniform sampler2D map;uniform float gone,seed,W,H,near,time;varying vec2 vUv;varying vec3 vN;varying float vy;varying vec2 vp;uniform float kind,under;void main(){vec4 t=texture2D(map,vUv);
float f=noise(vUv*vec2(W,H)*17.+seed)*.6+noise(vUv*vec2(W,H)*46.+seed)*.22+(1.-vy)*.3;float e=gone*1.32-f;if(e>0.||t.a<.02)discard;
vec3 n=normalize(vN);float d=max(0.,dot(n,normalize(vec3(-.35,.45,.9))));float side=1.-abs(n.z);vec3 c=t.rgb*(.36+.62*d)+t.rgb*vec3(1.,.36,.10)*pow(side,1.6)*1.1+vec3(1.,.30,.05)*pow(side,4.)*.05;
if(near<.5&&(abs(vp.x)>.07||vUv.y<.84||kind<.5))discard;if(under>.5&&abs(vp.x)>.2)discard;
if(kind>2.5){float w=arm(vp);if(near<.5)discard;float lum=dot(t.rgb,vec3(.33)),sat=max(t.r,max(t.g,t.b))-min(t.r,min(t.g,t.b));bool hair=lum<.05&&vp.y>1.3;if(cover.z>0.&&vp.y>1.2&&vp.y<1.52&&sat<.10*lum+.02&&lum>.12)discard;
if(w<.5&&((cover.x>.5&&vp.y<1.095)||(cover.y>.5&&vp.y<.1)||(cover.z>0.&&vp.y>cover.z&&vp.y<1.33)))discard;if(cuff>0.&&vp.y>cuff&&abs(vp.x)>.105&&vp.y<1.5&&!hair)discard;}c=near>.5?c:t.rgb*.16;if(under>.5){float e=.012+max(0.,1.47-vp.y)*.1;c*=1.-.5*smoothstep(e-.06,e+.01,abs(vp.x));}float h=smoothstep(-.10,0.,e)*step(.001,gone);c=mix(c,vec3(3.4,1.05,.18),h*h);c=mix(c,c*.25,smoothstep(-.24,-.10,e)*(1.-h)*step(.001,gone));gl_FragColor=vec4(c,t.a);}`;
const loader=new THREE.TextureLoader(),plane=new THREE.PlaneGeometry(1,1,44,60),TEX={};
const tex=u=>TEX[u]||=loader.loadAsync(u).then(t=>{t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=Math.min(8,gl.capabilities.getMaxAnisotropy());gl.initTexture(t);return t});
const topOf=p=>p.slot==='shoes'||p.slot==='body'?p.height:TOP[p.id]||TOP[p.slot];
const TOP={bottom:1.115,hoodie:1.565,'round-tee':1.515,polo:1.55,'crop-top':1.5,'basic-top':1.515,outer:1.575},LAYER={body:-.5,shoes:0,bottom:1,top:2,outer:3};
const body=new THREE.Group();scene.add(body);const worn={},parts=new Set();
async function dress(p){const[f,b]=await Promise.all([tex(picture(p,'front')),tex(picture(p,'back'))]);const g=new THREE.Group();g.userData={p,gone:1,to:0,wait:.16,shells:[]};
 const shell=(map,A,back,x,flip)=>{const m=new THREE.Mesh(plane,new THREE.ShaderMaterial({uniforms:{map:{value:map},gone:{value:1},seed:{value:Math.random()*50},W:{value:A*(p.height)*flip},H:{value:p.height},top:{value:topOf(p)},back:{value:back},kind:{value:{bottom:0,shoes:2,body:3}[p.slot]??1},D:{value:p.slot==='body'?.105:p.slot==='bottom'?.1:p.slot==='shoes'?.05:p.slot==='outer'?.15:.135},near:{value:1},under:{value:0},cover:{value:new THREE.Vector4()},cuff:{value:0},pit:{value:p.pit??.18},tuck:{value:0},girth,phase,walk,time},vertexShader:VERT,fragmentShader:FRAG,transparent:true,depthTest:false,depthWrite:false,side:THREE.DoubleSide}));m.frustumCulled=false;m.position.x=x;m.userData={back,foot:x};g.add(m);g.userData.shells.push(m)};
 for(const s of p.slot==='shoes'?[-1,1]:[0]){shell(f,p.front,0,s*.125,s||1);shell(b,p.back,1,s*.125,s||1)}
 body.add(g);parts.add(g);return g}
const sizeOf=p=>[p.slot==='body'?.4:p.front*(p.height),p.height,topOf(p)];
let job=0;async function wear(p,on=true){const old=worn[p.slot];if(on&&old?.userData.p===p||!on&&!old)return;const id=++job;worn[p.slot]=null;const slot=p.slot;let g=null;if(on){g=await dress(p);if(worn[slot]&&worn[slot]!==old){worn[slot].userData.to=1}worn[slot]=g}if(old)old.userData.to=1;paint()}

// ---- sparks that fly off while a piece burns away or appears
const N=420,sp={pos:new Float32Array(N*3),life:new Float32Array(N),v:new Float32Array(N*3)};let at=0;const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.BufferAttribute(sp.pos,3));sg.setAttribute('life',new THREE.BufferAttribute(sp.life,1));
const px={value:1};const sparks=new THREE.Points(sg,new THREE.ShaderMaterial({uniforms:{px},vertexShader:'attribute float life;varying float l;uniform float px;void main(){l=life;vec4 p=modelViewMatrix*vec4(position,1.);gl_PointSize=px*(.012+.012*fract(position.x*77.))*step(.001,life)/-p.z;gl_Position=projectionMatrix*p;}',fragmentShader:'varying float l;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(vec3(3.2,1.1,.2)*l,l*(1.-d*2.));}',transparent:true,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending}));sparks.frustumCulled=false;sparks.renderOrder=40;scene.add(sparks);
const spark=(w,h,t)=>{const i=at++%N;sp.pos[i*3]=(Math.random()-.5)*w*.8;sp.pos[i*3+1]=t-Math.random()*h;sp.pos[i*3+2]=(Math.random()-.3)*.3;sp.v[i*3]=(Math.random()-.5)*.35;sp.v[i*3+1]=.25+Math.random()*.7;sp.v[i*3+2]=(Math.random()-.5)*.3;sp.life[i]=.6+Math.random()*.4};

// ---- camera and page
const VIEW={all:[.93,4.35],outer:[1.26,3.2],top:[1.26,3.1],bottom:[.86,4.1],shoes:[.23,1.55]};let list=[],cur=0,focus='all',turn=0,yaw=0,vy=0,drag=null;
const cp={y:1,z:7.5,vy:0,vz:0};const mouse={x:0,y:0,sx:0,sy:0};
const on=p=>worn[p.slot]?.userData.p===p;
const paint=()=>onChange({list,piece:list[cur],worn:Object.values(worn).filter(g=>g&&g.userData.p.slot!=='body').map(g=>g.userData.p.id)});
function pick(i,put){cur=(i+list.length)%list.length;if(put){focus=list[cur].slot;wear(list[cur])}paint()} // looking through the rack never changes what is worn
let grow=1,fat=0,sleeve=0;
function people(sex){list=stageFor(sex);wear(STAGE_BODY[sex]);const look=STAGE_LOOK[sex].map(id=>list.find(p=>p.id===id));
 for(const slot of['outer','top','bottom','shoes']){const p=look.find(x=>x.slot===slot);if(p)wear(p);else if(worn[slot])wear(worn[slot].userData.p,false)}
 cur=list.indexOf(look[0]);focus='all';paint()}
function size(w,h,dpr=Math.min(devicePixelRatio||1,1.5)){gl.setPixelRatio(dpr);gl.setSize(w,h,false);comp.setPixelRatio(dpr);comp.setSize(w,h);cam.aspect=w/h;px.value=h*dpr*1.8;const tall=w<760;cam.setViewOffset(w,h,0,tall?h*.12:0,w,h);cam.userData.far=tall?Math.max(1.42,.74/(w/h)):w/h<1.35?1.12:1;cam.updateProjectionMatrix()}
function step(dt){time.value+=dt;phase.value+=dt*Math.PI*2/1.12;
 const[ty,tz]=VIEW[focus],F=cam.userData.far||1;const k=26,c=2*Math.sqrt(k)*.95;cp.vy+=((ty-cp.y)*k-cp.vy*c)*dt;cp.y+=cp.vy*dt;cp.vz+=((tz*F-cp.z)*k-cp.vz*c)*dt;cp.z+=cp.vz*dt;
 mouse.sx+=(mouse.x-mouse.sx)*Math.min(1,dt*4);mouse.sy+=(mouse.y-mouse.sy)*Math.min(1,dt*4);cam.position.set(mouse.sx*.35,cp.y+.12-mouse.sy*.12,cp.z);cam.lookAt(0,cp.y,0);
 if(!drag){const want=turn*Math.PI+Math.sin(time.value*.55)*.30;vy+=((want-yaw)*30-vy*9.5)*dt;yaw+=vy*dt}body.rotation.y=yaw;girth.value+=(fat-girth.value)*Math.min(1,dt*5);body.scale.setScalar(body.scale.x+(grow-body.scale.x)*Math.min(1,dt*5));
 // what the clothes hide of the person, and how far the arms come in to fill long sleeves
 const has=k=>worn[k]&&worn[k].userData.gone<.5?worn[k].userData.p:null,o=has('outer'),t=has('top'),long=o||t;sleeve+=((long?long.sleeve[1]:0)-sleeve)*Math.min(1,dt*9);const cov=[has('bottom')?1:0,has('shoes')?1:0,t||o?topOf(t||o)-(t||o).height+.065:0];if(!t)cov[2]=0;
 const front=Math.cos(yaw)>=0;
 for(const g of parts){const u=g.userData;if(u.to===0&&u.wait>0)u.wait-=dt;else u.gone+=Math.sign(u.to-u.gone)*Math.min(Math.abs(u.to-u.gone),dt/.62);
  if(u.gone>.05&&u.gone<.95){const[w,h,t]=sizeOf(u.p);for(let i=0;i<3;i++)if(Math.random()<.75)spark(w,h,t)}
  const L=u.p.tucked?.5:LAYER[u.p.slot],under=u.p.slot==='top'&&worn.outer&&worn.outer.userData.gone<.5?1:0; // the basic top is tucked in
  for(const m of u.shells){const near=(m.userData.back===0)===front;m.material.uniforms.gone.value=u.gone;m.material.uniforms.near.value=near?1:0;m.material.uniforms.under.value=under;if(u.p.slot==='body'){m.material.uniforms.cover.value.set(...cov,0);m.material.uniforms.cuff.value=long?long.sleeve[0]:0;m.material.uniforms.tuck.value=sleeve}m.renderOrder=near?10+L*2+(u.to?1:0):8-L;
   if(u.p.slot==='shoes'){const s=Math.sign(m.userData.foot),a=phase.value+(s>0?0:Math.PI),z=Math.sin(a),w=walk.value;m.position.set(m.userData.foot-s*.012*w,(Math.max(0,Math.cos(a))*.065+(1-Math.cos(z*.28))*.45)*w,z*.235*w);m.rotation.x=Math.max(0,Math.cos(a+.7))*.35*w;m.visible=near}}
  if(u.to===1&&u.gone>=1){body.remove(g);g.userData.shells.forEach(m=>m.material.dispose());parts.delete(g)}}
 for(let i=0;i<N;i++)if(sp.life[i]>0){sp.life[i]=Math.max(0,sp.life[i]-dt*1.1);for(let j=0;j<3;j++)sp.pos[i*3+j]+=sp.v[i*3+j]*dt;sp.v[i*3]+=Math.sin(time.value*7+i)*dt*.8}sg.attributes.position.needsUpdate=sg.attributes.life.needsUpdate=true}
let live=false,last=0;let slow=0,dprNow=0;const loop=t=>{if(!live)return;const ms=t-last;step(Math.min(.04,ms/1000||.016));last=t;
 if(ms<200&&(slow=slow*.96+(ms>24?.04:0))>.7&&(dprNow||=gl.getPixelRatio())>.8){dprNow*=.8;slow=0;size(innerWidth,innerHeight,dprNow)} // a weak card gets fewer pixels, never fewer frames
 comp.render();requestAnimationFrame(loop)};
cv.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:yaw};cv.setPointerCapture(e.pointerId)},{signal:off.signal});
addEventListener('pointermove',e=>{mouse.x=e.clientX/innerWidth-.5;mouse.y=e.clientY/innerHeight-.5;if(drag)yaw=drag.y+(e.clientX-drag.x)*.011},{signal:off.signal,passive:true});
const up=()=>{if(drag){turn=Math.round(yaw/Math.PI);vy=0;drag=null}};for(const t of['pointerup','pointercancel'])cv.addEventListener(t,up,{signal:off.signal});
addEventListener('resize',()=>size(innerWidth,innerHeight,dprNow||undefined),{signal:off.signal});
if(calm)walk.value=0;size(innerWidth,innerHeight);
return{people,step,
 // height in cm, weight in kg: the person and the clothes grow together
 fit(height,weight){grow=height/180;const bmi=Math.min(42,Math.max(15,weight/(height/100)**2));fat=Math.max(-.12,Math.min(.38,(bmi/22)**.62-1))},
 view(k){focus=k},render:()=>comp.render(),
 start(){if(live)return;cp.z=7.5;cp.y=1;live=true;last=performance.now();requestAnimationFrame(loop)},pause(){live=false},
 look(p){pick(list.indexOf(p))},pick(p){pick(list.indexOf(p),true)},toggle(p=list[cur],near=true){focus=near?p.slot:'all';wear(p,!on(p))},move(d){pick(cur+d)},turn(){turn++},whole(){focus='all'},
 destroy(){live=false;off.abort();gl.dispose();gl.forceContextLoss()}};
}
