// The opening: a giant black name that melts under the pointer into balloon letters, then floods the screen with black.
// A small fluid runs on the graphics card; the letters are blown up from any font, so the name can be any short word.
import{Pace,ratioFor}from'../three/pace.js';
export function createInk(cv, name, ghost) {
const gl=cv.getContext('webgl2',{antialias:false,alpha:false,preserveDrawingBuffer:true});
const still=matchMedia('(prefers-reduced-motion:reduce)').matches;
if(!gl||!gl.getExtension('EXT_color_buffer_float')&&!gl.getExtension('EXT_color_buffer_half_float'))throw Error('This browser has no WebGL 2');
const VS=`#version 300 es
out vec2 uv;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);uv=p*.5+.5;gl_Position=vec4(p,0,1);}`;
const HEAD=`#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform float asp,dt,time;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float seg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/max(dot(d,d),1e-6),0.,1.));}
`;
const prog=fs=>{const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,VS],[gl.FRAGMENT_SHADER,HEAD+fs]]){const h=gl.createShader(t);gl.shaderSource(h,s);gl.compileShader(h);if(!gl.getShaderParameter(h,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(h));gl.attachShader(p,h)}gl.linkProgram(p);const u={};for(let i=0,n=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i<n;i++){const a=gl.getActiveUniform(p,i);u[a.name.replace('[0]','')]=gl.getUniformLocation(p,a.name)}return{p,u}};
// velocity: heights per second. The pointer drags the fluid along.
const P={
vel:prog(`uniform sampler2D V;uniform vec2 a,b,push;uniform float rad;
void main(){vec2 v=texture(V,uv).xy;v=texture(V,uv-v*dt/vec2(asp,1)).xy*exp(-2.6*dt);
float d=seg(uv*vec2(asp,1),a,b);v=mix(v,push,.55*exp(-d*d/(rad*rad+1e-5))*step(.001,rad));o=vec4(v,0,1);}`),
div:prog(`uniform sampler2D V;void main(){vec2 e=1./vec2(textureSize(V,0));
o=vec4(.5*(texture(V,uv+vec2(e.x,0)).x-texture(V,uv-vec2(e.x,0)).x+texture(V,uv+vec2(0,e.y)).y-texture(V,uv-vec2(0,e.y)).y));}`),
prs:prog(`uniform sampler2D Q,D;void main(){vec2 e=1./vec2(textureSize(Q,0));
o=vec4((texture(Q,uv+vec2(e.x,0)).x+texture(Q,uv-vec2(e.x,0)).x+texture(Q,uv+vec2(0,e.y)).x+texture(Q,uv-vec2(0,e.y)).x-texture(D,uv).x)*.25);}`),
sub:prog(`uniform sampler2D V,Q;void main(){vec2 e=1./vec2(textureSize(Q,0));
o=vec4(texture(V,uv).xy-.5*vec2(texture(Q,uv+vec2(e.x,0)).x-texture(Q,uv-vec2(e.x,0)).x,texture(Q,uv+vec2(0,e.y)).x-texture(Q,uv-vec2(0,e.y)).x),0,1);}`),
// ink: x and y are the amounts of the two balloon looks on screen, zw is how far the black letters are dragged
ink:prog(`uniform sampler2D V,I;uniform vec2 a,b;uniform float rad,slot;
void main(){vec2 p=uv*vec2(asp,1);vec2 v=texture(V,uv).xy;
float run=pow(noise(vec2(p.x*13.,floor(time*.7)*0.+3.)),3.)*.34+.02;
vec2 q=uv-(v*.55-vec2(0,run*smoothstep(.0,.5,texture(I,uv+vec2(0,.012)).x+texture(I,uv+vec2(0,.012)).y)))*dt/vec2(asp,1);
vec2 m=texture(I,q).xy;float all=m.x+m.y;
float eat=dt*(.45+3.1*pow(noise(p*11.+vec2(0,time*.35)),1.7));m*=max(0.,all-eat)/max(all,1e-4);
float s=smoothstep(rad,rad*.55,seg(p,a,b)+(noise(p*7.+time)-.5)*rad*.35)*step(.001,rad);
vec2 me=slot<.5?vec2(1,0):vec2(0,1);m=mix(m,me,s);
vec2 g=texture(I,uv-v*dt*.5/vec2(asp,1)).zw*exp(-2.3*dt)-v*dt*.32;o=vec4(m,clamp(g,-.16,.16));}`),
out:prog(`uniform sampler2D I,A,F;uniform vec2 px,lean;uniform vec4 box[12],cell[12];uniform int n;uniform float styleA,styleB,fh,flood;uniform vec2 fo;
vec4 cubic(vec2 st){vec2 s=vec2(textureSize(F,0)),c=st*s-.5,i=floor(c),f=c-i;vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3;
vec2 h0=(i-.5+w1/g0+0.)/s,h1=(i+1.5+w3/g1)/s;return (texture(F,h0)*g0.x+texture(F,vec2(h1.x,h0.y))*g1.x)*g0.y+(texture(F,vec2(h0.x,h1.y))*g0.x+texture(F,h1)*g1.x)*g1.y;}
vec3 band(float t){ // studio light strip seen in the foil
 return vec3(.08+.95*pow(.5+.5*sin(t*6.283),3.)+.35*pow(.5+.5*sin(t*15.+1.),6.));}
vec3 look(float s,vec3 N,float u,vec2 q,float k){vec3 L=normalize(vec3(-.35,.75,.6)),R=reflect(vec3(0,0,-1),N);float dif=max(dot(N,L),0.),rim=1.-N.z,spec=pow(max(dot(R,L),0.),26.);
 if(s<.5){vec3 c=mod(k,2.)<.5?vec3(.90,.55,.67):vec3(.45,.68,.90);vec3 d=c*(.66+.48*dif)+.05;d=mix(d,c*c*.95,smoothstep(.35,1.,rim)*.55);return d+spec*.3+pow(max(dot(R,normalize(vec3(.6,-.5,.6))),0.),8.)*.12*vec3(1,.85,.95);}
 if(s<1.5){float t=R.x*.8+R.y*.22+q.x*1.5;vec3 b=band(t);vec3 v=mix(vec3(.60,.50,.80),vec3(.88,.86,.92),smoothstep(.05,.45,b.x));v=mix(v,vec3(.25,.45,1.),.55*pow(.5+.5*sin(t*11.+2.),8.));v=mix(v,vec3(.95,.6,.95),.4*pow(.5+.5*sin(t*8.),6.));return v*(.50+.58*b)+spec*.5;}
 if(s<2.5){float t=R.y*.75+R.x*.55+.1;vec3 b=band(t);return mix(vec3(.30,.15,.02),vec3(1.,.72,.22),clamp(b.x*1.05+.18,0.,1.))+vec3(1,.9,.6)*(pow(b.x,4.)*.22+spec*.7);}
 if(s<3.5){float t=R.x*.9+R.y*.7;vec3 ir=.5+.5*cos(6.283*(t*.8+vec3(.0,.33,.62)));vec3 c=mix(vec3(.90,.86,.95),ir,.16)*(.74+.34*dif);return c+spec*.5+.12*pow(band(t*.7),vec3(2));}
 float t=R.x*.6+R.y*.1+q.x*2.6;vec3 b=band(t);return mix(vec3(.25,.40,.02),vec3(.64,.88,.13),clamp(b.x*.95+.22,0.,1.))+vec3(.9,1,.6)*(pow(b.x,5.)*.18+spec*.35);}
void main(){vec4 I0=texture(I,uv);float all=I0.x+I0.y;vec2 p=uv*vec2(asp,1);vec3 paper=vec3(.953,.953,.933),black=vec3(.035);
 float e=max(fwidth(all),.006),d=(all-.34)/e;
 // black word, dragged by the fluid and torn where it is dragged
 vec2 g=I0.zw;float pull=length(g);g.x+=(noise(vec2(p.y*70.,p.x*9.))-.5)*pull*.9;g.y+=(noise(vec2(p.x*60.,p.y*8.+4.))-.5)*pull*.7;
 vec2 w=p+g;float flat_=0.;
 vec3 bal=black;
 bool open=d>-1.;
 for(int i=0;i<n;i++){vec4 b=box[i],c=cell[i];
  vec2 l=(w-b.xy)/fh+.5;if(l.x>0.&&l.x<1.&&l.y>0.&&l.y<1.)flat_=max(flat_,textureLod(A,c.xy+l*c.zw,max(0.,log2(1024./float(textureSize(A,0).x)*0.+fwidth(p.y)*c.w*float(textureSize(A,0).y)/fh))).r);
  if(!open)continue;
  float an=b.z+lean.x*.25*sin(float(i)*1.7+1.);float cs=cos(an),sn=sin(an);vec2 r=p-b.xy-lean*.55-vec2(0,b.w);r=mat2(cs,-sn,sn,cs)*r/fh/1.04;vec2 m=r+.5;
  if(m.x<0.||m.x>1.||m.y<0.||m.y>1.)continue;
  vec2 st=c.xy+m*c.zw;float mk=texture(A,st).g,fs=fwidth(p.y)/fh*c.z*0.+1.;float seam=texture(A,st).b;
  if(seam<.02)continue;
  float cur=I0.y/max(all,1e-4);vec3 col=vec3(0);
  float ee=.0035;vec2 dx=vec2(ee,0)*c.zw,dy=vec2(0,ee)*c.zw;float u=cubic(st).r;vec2 gr=vec2(cubic(st+dx).r-cubic(st-dx).r,cubic(st+dy).r-cubic(st-dy).r)/(2.*ee);
  float cover=0.;
  for(int j=0;j<2;j++){float wt=j==0?1.-smoothstep(.35,.65,cur):smoothstep(.35,.65,cur);if(wt<.01)continue;float s=j==0?styleA:styleB;bool foil=(s>.5&&s<3.5);
   float U=max(u,.0006);vec2 slope=gr/(2.*sqrt(U));
   if(foil){float amp=s>2.5?.35:1.;vec2 t=normalize(vec2(-gr.y,gr.x)+1e-5);float near=exp(-U*13.);float x=dot(m,t)*46.;float cr=noise(vec2(x,floor(b.x*9.)+2.))-.5,c2=noise(vec2(x*2.3+7.,dot(m,gr)*3.))-.5;slope+=t*(cr*4.2+c2*2.6)*near*amp;slope+=(vec2(noise(m*9.+b.x*7.),noise(m*9.+31.+b.x*5.))-.5)*.5*amp;}
   vec3 N=normalize(vec3(-(mat2(cs,sn,-sn,cs)*slope)*.95,1.));vec3 cc=look(s,N,U,p,float(i));
   if(foil)cc=mix(cc*(.55+.5*noise(m*vec2(90.,90.))),cc,smoothstep(.2,.9,mk));
   col+=cc*wt;cover+=wt*(foil?smoothstep(.35,.65,seam):smoothstep(.35,.65,mk));}
  // the next letter sits in front and throws a little shade
  bal=mix(bal,col,cover);
 }
 vec3 base=mix(paper,black,smoothstep(.35,.65,flat_));
 base=mix(base,paper,smoothstep(-3.6,-2.4,d)*step(.012,e));
 vec3 c=mix(base,bal,smoothstep(-.9,.6,d));float fd=length(p-fo)+(noise(p*3.5+time*.7)-.5)*.34+(noise(p*9.-time)-.5)*.09;o=vec4(mix(c,vec3(0),smoothstep(0.,.006,flood-fd)),1);}`)};
const tex=(w,h,f,data)=>{const t=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,f?gl.RGBA16F:gl.RGBA,w,h,0,gl.RGBA,f?(data?gl.FLOAT:gl.HALF_FLOAT):gl.UNSIGNED_BYTE,data||null);for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,v);return t};
const target=(w,h)=>{const t=tex(w,h,1),f=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);return{t,f,w,h}};
const pair=(w,h)=>{const p={a:target(w,h),b:target(w,h),swap(){[p.a,p.b]=[p.b,p.a]}};return p};
const pass=(g,to,set)=>{gl.useProgram(g.p);let k=0;for(const[n,v]of Object.entries(set)){const l=g.u[n];if(l===undefined)continue;if(v&&v.t||v instanceof WebGLTexture){gl.activeTexture(gl.TEXTURE0+k);gl.bindTexture(gl.TEXTURE_2D,v.t||v);gl.uniform1i(l,k++)}else if(Number.isInteger(v)&&n==='n')gl.uniform1i(l,v);else if(typeof v==='number')gl.uniform1f(l,v);else if(v.length===2)gl.uniform2fv(l,v);else gl.uniform4fv(l,v)}
 gl.bindFramebuffer(gl.FRAMEBUFFER,to?to.f:null);gl.viewport(0,0,to?to.w:cv.width,to?to.h:cv.height);gl.drawArrays(gl.TRIANGLES,0,3)};

let asp=1,V,Q,D,I,A,F,letters=null,time=0;
// one square cell per letter: R flat glyph, G fatter balloon outline, B foil seam. F holds the inflated height (a soap film pushed through the outline).
const C=512,S=192;
function inflate(mask){const at=(m,n,x,y)=>m[y*n+x];let u=null,pn=0;
 for(const n of[48,96,S]){const r=S/n,m=new Float32Array(n*n);for(let y=0;y<n;y++)for(let x=0;x<n;x++){let s=0;for(let j=0;j<r;j++)for(let i=0;i<r;i++)s+=mask[(y*r+j)*S+x*r+i];m[y*n+x]=s/(r*r)}
  const v=new Float32Array(n*n);if(u)for(let y=0;y<n;y++)for(let x=0;x<n;x++)v[y*n+x]=at(u,pn,x>>1,y>>1);
  const f=90/(n*n)*1.0,w=n===48?1.8:1.7;for(let k=0;k<(n===48?160:90);k++)for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){const i=y*n+x;if(m[i]<.02){v[i]=0;continue}const t=(v[i-1]+v[i+1]+v[i-n]+v[i+n]+f)*.25*Math.min(1,m[i]*1.0+.0);v[i]+=(t-v[i])*(m[i]>.99?w:1)}
  u=v;pn=n}
 return u}
function setName(s){s=(s||'').toUpperCase().replace(/[^A-Z0-9&.\-! ]/g,'').replace(/\s+/g,' ').trim().slice(0,12)||'TRY ON';
 const chars=[...s],show=chars.filter(c=>c!==' '),cols=Math.min(4,show.length),rows=Math.ceil(show.length/cols);
 const k=document.createElement('canvas');k.width=cols*C;k.height=rows*C;const x=k.getContext('2d',{willReadFrequently:true});const px=C*.62;x.font=`800 ${px}px Outfit`;x.textBaseline='alphabetic';x.textAlign='left';x.lineJoin='round';
 const cap=x.measureText('H').actualBoundingBoxAscent;const img=x.createImageData(k.width,k.height);const h=new Float32Array(cols*S*rows*S*4);
 const wide=[];let i=0,pen=0;const pos=[];
 for(const ch of chars){const m=x.measureText(ch),adv=m.width;if(ch===' '){pen+=px*.24;continue}
  const l=m.actualBoundingBoxLeft,r=m.actualBoundingBoxRight,sc=Math.min(1,C*.86/(l+r));pos.push([pen+(r-l)/2,sc]);wide.push(l+r);
  const cx=i%cols*C,cy=(i/cols|0)*C;
  for(const[ci,lw]of[[0,0],[1,px*.088],[2,px*.122]]){x.fillStyle='#000';x.fillRect(cx,cy,C,C);x.save();x.beginPath();x.rect(cx,cy,C,C);x.clip();x.translate(cx+C/2,cy+C/2);x.scale(sc,sc);x.fillStyle=x.strokeStyle='#fff';const ox=-(r-l)/2,oy=cap/2;x.fillText(ch,ox,oy);if(lw){x.lineWidth=lw;x.strokeText(ch,ox,oy)}x.restore();
   const d=x.getImageData(cx,cy,C,C).data;for(let y=0;y<C;y++)for(let q=0;q<C;q++)img.data[((k.height-1-cy-y)*k.width+cx+q)*4+ci]=d[(y*C+q)*4];
   if(ci===1){const t=document.createElement('canvas');t.width=t.height=S;const tx=t.getContext('2d');tx.imageSmoothingQuality='high';tx.drawImage(k,cx,cy,C,C,0,0,S,S);const td=tx.getImageData(0,0,S,S).data,ms=new Float32Array(S*S);for(let j=0;j<S*S;j++)ms[j]=td[j*4]/255;const u=inflate(ms);
    const W=cols*S,H=rows*S;for(let y=0;y<S;y++)for(let q=0;q<S;q++)h[((H-1-(i/cols|0)*S-y)*W+i%cols*S+q)*4]=u[y*S+q]}}
  pen+=adv;i++}
 if(A){gl.deleteTexture(A);gl.deleteTexture(F)}
 A=tex(k.width,k.height,0,new Uint8Array(img.data.buffer));gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);F=tex(cols*S,rows*S,1,h);
 letters={n:show.length,pos,wide,px,cap,cols,rows};place()}
function place(){if(!letters)return;const{n,pos,wide,px,cols,rows}=letters;const lo=pos[0][0]-wide[0]/2,hi=pos[n-1][0]+wide[n-1]/2;
 const s=Math.min(asp*.962/(hi-lo),.5/letters.cap);letters.fh=C*s;const cy=asp<1?.52:.505;
 letters.box=new Float32Array(48);letters.cell=new Float32Array(48);
 for(let i=0;i<n;i++){letters.box.set([(pos[i][0]-(lo+hi)/2)*s+asp/2,cy,Math.sin(i*2.3+.6)*.07,Math.sin(i*1.9)*.012],i*4);letters.cell.set([i%cols/cols,(rows-1-(i/cols|0))/rows,1/cols,1/rows],i*4)}}
function size(w,h){cv.width=w;cv.height=h;const was=asp;asp=w/h;if(V&&Math.abs(asp/was-1)<.01){place();return} // sharper or softer only: the ink stays as it is
 const m=q=>Math.max(8,Math.round(q*asp));for(const t of[V,Q,I])if(t)for(const z of[t.a,t.b]){gl.deleteTexture(z.t);gl.deleteFramebuffer(z.f)}if(D){gl.deleteTexture(D.t);gl.deleteFramebuffer(D.f)}
 V=pair(m(144),144);Q=pair(m(144),144);D=target(m(144),144);I=pair(m(480),480);place()}

const pt={x:.5,y:.5,on:false},last={x:0,y:0,seen:false};let slot=0,styles=[0,1],look=0,far=0,rad=0,lean=[0,0];
const change=s=>{look=s%5;slot=1-slot;styles[slot]=look;far=0};
function step(dt){time+=dt;const x=pt.x*asp,y=1-pt.y;if(!last.seen){last.x=x;last.y=y;last.seen=pt.on}
 const dx=x-last.x,dy=y-last.y,len=Math.hypot(dx,dy),sp=len/dt;const want=pt.on?.112*Math.min(1,asp/.85)*Math.min(1,Math.max(0,(sp-.05)/.7)):0;const at=f=>1-(1-f)**(dt*60);rad+=(want-rad)*at(want>rad?.35:.16);const r=rad>.012?rad:0;
 far+=len;if(!pt.auto&&far>1.5*asp)change(look+1);
 const a=[last.x,last.y],b=[x,y],lim=Math.min(1,2.2/Math.max(sp,.01));const push=[dx/dt*lim*.5,dy/dt*lim*.5];
 lean[0]+=((x-asp/2)*.05+push[0]*.02-lean[0])*at(.08);lean[1]+=((y-.5)*.22+push[1]*.03-lean[1])*at(.08);
 const k={asp,dt,time,a,b};
 pass(P.vel,V.b,{...k,V:V.a,push,rad:r*.8});V.swap();pass(P.div,D,{V:V.a});for(let i=0;i<14;i++){pass(P.prs,Q.b,{Q:Q.a,D});Q.swap()}pass(P.sub,V.b,{V:V.a,Q:Q.a});V.swap();
 pass(P.ink,I.b,{...k,V:V.a,I:I.a,rad:r,slot});I.swap();last.x=x;last.y=y}
let flood=-1,fo=[0,0];
const draw=()=>pass(P.out,null,{asp,time,dt:0,I:I.a,A,F,lean,box:letters.box,cell:letters.cell,n:letters.n,styleA:styles[0],styleB:styles[1],fh:letters.fh,flood,fo});

// the tour the pointer makes by itself: one point every 1/8 s, 6.5 s round
const TOUR=[[.71,.58],[.6,.55],[.31,.47],[.2,.46],[.15,.47],[.13,.5],[.13,.52],[.14,.55],[.145,.555],[.15,.56],[.15,.56],[.15,.56],[.15,.56],[.155,.56],[.17,.55],[.34,.5],[.5,.45],[.62,.42],[.78,.38],[.83,.43],[.81,.47],[.72,.5],[.52,.43],[.38,.36],[.22,.37],[.08,.38],[.01,.42],[.02,.55],[.14,.7],[.32,.8],[.62,.92],[.87,1],[1.1,1.06],[1.15,1.05],[1.15,1],[1.14,.9],[1.12,.8],[1.05,.75],[.93,.76],[.84,.75],[.74,.7],[.64,.62],[.5,.56],[.32,.5],[.18,.52],[.3,.52],[.42,.5],[.6,.52],[.75,.5],[.79,.47],[.8,.5],[.82,.55]];
const CUES=[[8.5,1],[22,2],[36,3],[42.6,4],[51.6,0]];
function tour(t,was){const f=t*8%52,i=f|0,u=f-i,g=k=>TOUR[(i+k+52)%52],[a,b,c,d]=[g(-1),g(0),g(1),g(2)];const cr=j=>.5*(2*b[j]+(c[j]-a[j])*u+(2*a[j]-5*b[j]+4*c[j]-d[j])*u*u+(3*b[j]-a[j]-3*c[j]+d[j])*u*u*u);
 pt.x=cr(0);pt.y=cr(1);pt.on=pt.auto=true;const w=was*8%52;for(const[q,s]of CUES)if(w<=f?(w<q&&q<=f):(w<q||q<=f))change(s)}


const off=new AbortController(),on=(t,f,o)=>addEventListener(t,f,{signal:off.signal,...o});
let idle=9,tt=0,prev=0,run=false,ready=false,going=null,from=0;
const move=e=>{if(!run)return;const r=cv.getBoundingClientRect();if(pt.auto||!pt.on){last.seen=false;pt.auto=false}pt.x=(e.clientX-r.left)/r.width;pt.y=(e.clientY-r.top)/r.height;pt.on=true;idle=0};
on('pointermove',move,{passive:true});on('pointerdown',move,{passive:true});
const pace=new Pace(),fit=()=>{const q=ratioFor(pace.level,innerWidth,innerHeight,devicePixelRatio);pace.rest();size(Math.round(innerWidth*q),Math.round(innerHeight*q))};
function frame(now){if(!run)return;
 if(going){const u=(now-from)/(still?1:1150);flood=-.2+2.6*Math.max(1,asp/1.6)*u*u*(1.6-.6*u);if(u>=1){draw();run=false;const done=going;going=null;done();return}}
 const dt=Math.min(.05,(now-prev)/1000||.016);if(!still&&!going&&pace.frame(now-prev))fit();prev=now;idle+=dt;const auto=!still&&!going&&idle>4;ghost.toggleAttribute('hidden',!auto);
 const k=Math.max(1,Math.round(dt*60));for(let i=0;i<k;i++){if(auto){if(!pt.auto)last.seen=false;tour(tt+dt/k,tt);tt+=dt/k}step(dt/k)}
 if(auto)ghost.style.transform=`translate(${pt.x*innerWidth}px,${pt.y*innerHeight}px)`;draw();requestAnimationFrame(frame)}
const go=()=>{if(run&&ready){prev=performance.now();requestAnimationFrame(frame)}};
document.fonts.load('800 40px Outfit').catch(()=>{}).then(()=>{if(off.signal.aborted)return;fit();setName(name);ready=true;go();let w=innerWidth,h=innerHeight;on('resize',()=>{if(innerWidth!==w||innerHeight!==h){w=innerWidth;h=innerHeight;fit();draw()}})});
return{
 start(){if(run)return;run=true;going=null;flood=-1;idle=9;last.seen=false;go()},
 stop(){run=false},
 // the black grows from a point on the screen until nothing else is left
 flood:(x,y)=>new Promise(done=>{if(!run||!ready){run=false;done();return}fo=[x/innerWidth*asp,1-y/innerHeight];from=performance.now();going=done;ghost.toggleAttribute('hidden',true)}),
 destroy(){run=false;off.abort();gl.getExtension('WEBGL_lose_context')?.loseContext()}};
}
