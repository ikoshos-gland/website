// Copied from the AskExM site (site-chat/public/map.js, December 2026). Only changes: opt.awake() pauses the titles, m.kapat() shuts the map down, points stay in place while no gel has grown, m.kapat() also drops the window listeners.
// The expanding map: WebGL2 without a library. Positions are CSS pixels; an animation only changes uT.
// const m = await Harita(el,{graph:'graph.json',panel:()=>({x,y,w,h}),onHover,onPick}); null without WebGL2.
// m.parla(ids) flash, m.genles({cited,read,found}) expand around an answer, m.vurgula(ids|null) highlight, m.sifirla() back to rest,
// m.isaretle(ids|null) dim all others, m.tarih() opening: the field grows year by year, m.yay(ids) light papers, then their citation neighbours,
// m.izle(kind,ids) follow a question: 'soru' (its text), 'found', 'read', 'cited' keep papers lit and name them, 'adim' next step, 'reset', null ends; onTopic(paper,name) a changing title was clicked (without it: onPick), m.merkez() centre and radii, m.ayar({adlar}) changing titles.
// m.derin(on,{x,y}) deep mode: a burning front runs over the map from that point and leaves another background behind; off pulls it back. Without a point: at once.
// m.jel(on,{x,y}) troubleshoot mode: a polymer net grows over the map from that point, strand by strand, and swells; off lets it dry and break up. Without a point: at once.
// Titles are untrusted: this file writes text with textContent only.
import { makeTour } from './tour.js';
const RENK=[[.36,.58,1],[.2,.92,.55],[1,.55,.2],[.72,.5,1],[1,.3,.5],[.16,.82,.92],[.62,.7,.74]];
let R1=.84,R2=.34; // inner edge and thickness of the tissue once expanded (ellipse radii); depends on the number of papers
const DALGA=[[3,.8,.045],[5,2.1,.03],[9,0,.016]]; // organic edge: (order, phase, amplitude)
const YILRENK=y=>{if(!y)return[.4,.42,.45];const t=Math.min(Math.max((y-2015)/11,0),1),A=[[.25,.35,1],[.1,.85,.85],[.75,.95,.3],[1,.5,.15]],k=Math.min(t*3,2.999),i=k|0,f=k-i;return A[i].map((v,c)=>v*(1-f)+A[i+1][c]*f)};
const YAYIK=.86;     // tissue radius at rest
export function focusSet(u,{ix,np,citesOf,hubsOf,genel,deg,oneri,cites}){
 const al=a=>(a||[]).map(x=>ix.get(x)).filter(i=>i!=null&&i<np),c=[...new Set(al(u.cited))],s=new Set(c),no=new Map(c.map((i,j)=>[i,j+1]));
 const r=[...new Set(al(u.read))].filter(i=>!s.has(i));r.forEach(i=>s.add(i));
 // suggestions: linked to at least two cited papers; divided by a log so much-cited classics do not win
 let oner=new Set();
 if(oneri&&c.length>1){const p=new Map(),cs=new Set(c),art=(i,j)=>{if(!cs.has(i)&&i<np){if(!p.has(i))p.set(i,new Set());p.get(i).add(j)}};for(const[a,b]of cites){if(cs.has(a))art(b,a);if(cs.has(b))art(a,b)}
  oner=new Set([...p].filter(([,x])=>x.size>1).map(([i,x])=>[i,x.size/Math.log(6+deg[i])]).sort((a,b)=>b[1]-a[1]).slice(0,3).map(x=>x[0]));for(const i of oner)if(!s.has(i)){s.add(i);r.push(i)}}
 const f=[...new Set(al(u.found))].filter(i=>!s.has(i)).slice(0,14);
 const say=new Map();for(const i of c)for(const h of hubsOf[i])if(!genel.has(h))say.set(h,(say.get(h)||0)+1);
 const hs=[...say].filter(([h,k])=>k>1||c.length<2).map(([h,k])=>[h,k*Math.log(np/deg[h])]).sort((a,b)=>b[1]-a[1]).slice(0,c.length>8?6:4).map(x=>x[0]);
 const odak=[...c,...hs,...r,...f].slice(0,40),o=new Set(odak),state=new Map();
 for(const[L,k]of[[f,1],[r,2],[c,3],[hs,4]])for(const i of L)if(o.has(i))state.set(i,k);
 const kenar=[];
 for(const a of[...c,...r])if(o.has(a))for(const b of citesOf[a])if(o.has(b)&&(state.get(b)??0)>1)kenar.push({a,b,k:0});
 for(const a of c)if(o.has(a))for(const h of hubsOf[a])if(o.has(h))kenar.push({a,b:h,k:1});
 return{odak,state,kenar,oner,no}}
export async function Harita(kok,opt){
 const rs=await fetch(opt.graph);if(!rs.ok)throw Error('map data');const G=await rs.json(),N=G.nodes,n=N.length,np=G.n,ix=new Map(N.map((r,i)=>[r[0],i])),genel=new Set(G.genel);
 const cv=document.createElement('canvas'),ov=document.createElement('div');cv.className='hr-c';ov.className='hr-l';kok.append(cv,ov);
 const gl=cv.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'});if(!gl){cv.remove();return null}
 const hareketsiz=matchMedia('(prefers-reduced-motion: reduce)');
 const deg=new Float32Array(n),citesOf=Array.from({length:n},()=>[]),hubsOf=Array.from({length:n},()=>[]);
 for(const[a,b]of G.cites){deg[b]++;citesOf[a].push(b)}for(const[a,h]of G.topics){deg[h]++;hubsOf[a].push(h)}
 const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(o);if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(o));return o};
 const prog=(v,f)=>{const p=gl.createProgram();gl.attachShader(p,sh(gl.VERTEX_SHADER,v));gl.attachShader(p,sh(gl.FRAGMENT_SHADER,f));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));const u={};for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){const x=gl.getActiveUniform(p,i).name;u[x]=gl.getUniformLocation(p,x)}return{p,u}};
 const CLIP='vec4 clip(vec2 p){return vec4(p/uR*vec2(2,-2)+vec2(-1,1),0,1);}';
 // points: s = (size, state, light, flash time); state 0 tissue, 1 found, 2 read, 3 cited, 4 topic
 const pNok=prog(`layout(location=0)in vec4 p;layout(location=1)in vec4 c;layout(location=2)in vec4 s;uniform vec2 uR,uM;uniform float uT,uD,uN,uH,uK,uG,uV,uF,uJ,uW;uniform vec2 uQ,uJq,uBs;uniform vec4 uJel;uniform float uLp;uniform sampler2D uYu;out vec4 vc;out float vk,vb;${CLIP}
 void main(){vec2 q=mix(p.xy,p.zw,uT)+uM*c.w*(s.y>.5?5.:16.);float br=0.,je=0.;
 if(uV>.5){vec2 z=q-uQ;float d=length(z),f=uF-d;br=exp(-max(f,0.)/170.)*smoothstep(-40.,0.,f)*uJ;q+=z/max(d,1.)*br*24.;br=max(br,uW*step(0.,f)*(.2+.5*fract(p.x*.37+p.y*.91)))*s.z;}
 // net: the growing front nudges a point outwards, it swings back
 if(uJel.w>0.&&uJel.z>0.){vec2 z=q-uJq;float f=(uJel.x-textureLod(uYu,(q+230.)/uBs,0.).r)*uLp;je=exp(-max(f,0.)/210.)*smoothstep(-40.,30.,f)*uJel.z;q+=z/max(length(z),1.)*je*cos(max(f,0.)/66.)*24.;je*=s.z;}
 gl_Position=clip(q);float dep=abs(c.w),fl=exp(-max(uN-s.w,0.)*1.1)*smoothstep(0.,.3,uN-s.w),a,sz;vk=s.y;
 if(uH>.5){sz=78.+60.*dep;a=.034*uK*s.z;sz*=mix(.6,1.,uK);vb=1.;if(s.y>3.5)a=0.;}
 else if(s.y<.5||uT<.001&&s.y<3.5){sz=s.x*(1.+dep*1.5)*(1.+.9*uT);a=(.8-.5*dep)*(1.-.62*uT)*mix(.5,1.,min(uK,1.))*sqrt(max(uK,1.))*s.z;sz*=mix(.6,1.,uK);vb=.25+dep*.75;}
 else{float k=uT*uT;sz=mix(s.x*1.6,s.y>3.5?15.:s.y>2.5?mix(40.,60.,uK):s.y>1.5?30.:15.,k);a=s.y>3.5?.85*k:s.y>2.5?1.:.7;a*=mix(1.,s.z,k);vb=mix(.4,0.,k);}
 if(uH<.5){a*=mix(1.,smoothstep(0.,.25,uN-s.w),uG);fl*=mix(1.,.5,uG);sz+=fl*26.;a=min(a+fl*.9,1.4);vb=mix(vb,.1,fl);sz*=1.+br*.5+je*.3;a*=1.-br*.25;vb=mix(vb,.1,br);}
 vc=vec4(mix(mix(c.rgb,vec3(1),fl*.45),vec3(1.,.5,.16),min(br*1.1,.9)),a);vc.rgb=mix(vc.rgb,vec3(.5,1.,.68),min(je*.75,.9));gl_PointSize=max(sz*uD,1.);}`,
 `in vec4 vc;in float vk,vb;uniform float uH,uT;out vec4 o;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
 void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float g=exp(-d*d*4.5)-.011;vec3 c=vc.rgb*g;
 if(uH<.5){float co=smoothstep(.5,.2,d);c=mix(c*.75+vc.rgb*co*.8,c,vb);
  if(vk>1.5&&vk<2.5&&uT>.5){float r=smoothstep(.14,0.,abs(d-.6));c=vc.rgb*(g*.35+r*.9);}
  else if(vk>2.5&&vk<3.5){float f=smoothstep(.4,1.,uT),r=smoothstep(.07,0.,abs(d-.56));c=mix(c,vc.rgb*(g*.5+smoothstep(.46,.4,d)*.85+r*.9),f);}
  else if(vk>3.5){float r=smoothstep(.2,0.,abs(d-.6));c=vc.rgb*r;}}
 o=vec4(c*vc.a+(h(gl_FragCoord.xy)-.5)*.004*uH,1);}`);
 // fibres: all 12,900 links are drawn once into a texture, then only bent
 const pLif=prog(`layout(location=0)in vec2 p;layout(location=1)in vec4 c;uniform vec2 uR;out vec4 v;${CLIP}void main(){gl_Position=clip(p);v=c;}`,`in vec4 v;uniform float uS;out vec4 o;void main(){o=vec4(v.rgb*v.a*uS,1);}`);
 const pArk=prog(`out vec2 q;void main(){q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0,1);}`,
 `in vec2 q;uniform sampler2D uX;uniform vec2 uR,uC,uE,uM;uniform sampler2D uZ;uniform vec2 uQ;uniform float uT,uA,uB,uO,uL,uV,uF,uJ,uW,uI,uS;uniform sampler2D uAg,uBu,uYu;uniform vec2 uJq,uBs;uniform float uLp;uniform vec4 uJel;out vec4 o;float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
 void main(){vec2 p=vec2(q.x,1.-q.y)*uR-uM*4.,v=(p-uC)/uE;float th=atan(v.y,v.x),wv=1.+uO*(0.045*sin(3.*th+0.8)+0.03*sin(5.*th+2.1)+0.016*sin(9.*th+0.0)),ua=uA*wv,r=length(v),s=(r-ua*uT)/(1.-uT+uB*uT);vec3 c=vec3(.012,.017,.026);
 // deep mode: f = pixels behind the ragged front, dp = already burnt over, br = burning right now
 float f=0.,dp=0.,br=0.,n2=0.;vec2 ds=vec2(0);
 if(uV>.5){vec2 z=p-uQ,g=p/1100.;float d=length(z),n=texture(uZ,g+uS*.004).r;n2=texture(uZ,g*3.3-uS*.03).g;f=uF-d+(n-.5)*200.+(n2-.5)*90.;dp=smoothstep(0.,70.,f);br=exp(-max(f,0.)/(60.+90.*n2))*smoothstep(-22.,5.,f)*uJ;ds=z/max(d,1.)*br*30.;
  if(dp>0.){float a=texture(uZ,g*.75+vec2(uS*.006,-uS*.004)+(n-.5)*.22).b,b=texture(uZ,g*1.5-vec2(uS*.005,uS*.007)+(a-.5)*.3).r,ve=pow(1.-abs(2.*b-1.),7.)*smoothstep(.35,.75,a);
   c=mix(c,vec3(.026,.010,.030)+vec3(.105,.030,.125)*smoothstep(.35,.85,a)+vec3(.150,.040,.022)*smoothstep(.45,.9,n)+vec3(.30,.10,.05)*ve*.5,dp);}}
  // troubleshoot mode. uJel = (how far the net has grown, how dry it is, light of the young net, on). uBu holds for the nearest strand: r = when the tip
  // passes here, g = its random number, b = 0 in its middle .. 1 at a crosslink; uYu = the same time, smooth. At rest this is one read of the net tile
  float jp=0.;vec3 jel=vec3(0);
  if(uJel.w>0.){vec2 z=p-uJq,m=uC+(p-uC)/(1.+.22*uT)+uM*5.;float d=length(z),a=texture(uZ,p/1500.).b,sa=1.-.75*exp(-dot(z*vec2(.7,1.5),z*vec2(.7,1.5))/9e4),gor=1.,uc=0.,ye=0.;jp=1.;
   if(uJel.z>0.||uJel.y>0.){vec2 y=z/max(d,1.),b=m;float f=0.;
    // the young net is drawn together towards the button and relaxes outwards, a little too far and back
    for(int i=0;i<2;i++){f=(uJel.x-texture(uYu,(b+230.)/uBs).r)*uLp;float g=max(f,0.);b=m+y*110.*exp(-g/300.)*cos(g/235.)*uJel.z;}m=b;
    vec4 F=texture(uBu,(m+230.)/uBs);float u=(uJel.x-F.r)*uLp,g=max(u,0.);
    gor=smoothstep(0.,14.,u);uc=(exp(-g/34.)*1.2+exp(-g/150.)*.5)*gor*uJel.z;ye=exp(-g/300.)*gor*uJel.z;jp=smoothstep(-30.,330.,f);
    // drying: strands break in the middle and draw back to the crosslinks, the far ones first
    float ku=clamp((uJel.y*1.36-.72*(1.-min(d/uLp*1.15,1.))-.14*F.g-.16*a)/.34,0.,1.),kr=ku*1.2;gor*=smoothstep(kr-.14,kr,F.b)*(1.-smoothstep(.55,1.,ku));uc*=1.-ku;jp*=1.-smoothstep(.1,1.,ku);}
   float e=texture(uAg,m/1720.).r*62.,ip=smoothstep(1.5,.3,e)+exp(-e/4.5)*.3,pa=smoothstep(.25,.85,a)*sa;
   c=mix(c,vec3(.005,.021,.017)+vec3(.002,.040,.027)*smoothstep(.3,.9,a),jp*.94);
   jel=gor*ip*(vec3(.20,.86,.50)*(.03+.15*pa+.45*ye*sa)+vec3(.55,1.,.74)*uc*.75*(.3+.7*sa));}
 if(s>0.){vec2 w=uC+uE*v/max(r,1e-4)*s-ds;vec2 t=vec2(w.x/uR.x,1.-w.y/uR.y);if(t==clamp(t,0.,1.)){vec3 x=texture(uX,t).rgb;float hi=min(br*1.3+dp*uW*.8,1.);x=mix(x,dot(x,vec3(.4))*mix(vec3(.5,.8,1.2),vec3(1.5,.62,.2),uI),hi*.85);if(jp>0.)x=mix(x,dot(x,vec3(.4))*vec3(.42,1.25,.78),jp*.28);c+=x*mix(1.,.5,uT)*uL*(1.+br*1.6+dp*(.12+uW*.35));}}
 float k=smoothstep(.05,0.,abs(r-ua*uT))*uT*(1.-uT)*4.;c+=vec3(.25,.6,.75)*k*.35;
 c+=vec3(.012,.02,.03)*uT*smoothstep(1.,0.,r);if(uV>.5){vec3 hot=mix(mix(vec3(.75,.06,.22),vec3(1.,.42,.08),smoothstep(.1,.6,br)),vec3(1.,.93,.78),smoothstep(.55,1.,br)),ice=mix(vec3(.1,.25,.75),vec3(.6,.95,1.),smoothstep(.2,.9,br));
  c+=mix(ice,hot,uI)*(br*(.45+.75*n2)+exp(min(f,0.)/110.)*(1.-dp)*.13*uJ);}
 c+=jel+(h(gl_FragCoord.xy)-.5)*.014;o=vec4(c,1);}`);
 // sparks thrown up by the front, computed from the vertex number alone; uA = seconds since the start, uP = (duration, reach, lead)
 const KOR=520,pKor=prog(`uniform vec2 uR,uQ;uniform vec3 uP;uniform float uA,uD;out vec3 c;${CLIP}float h(float x){return fract(sin(x*91.7+3.1)*43758.5);}
 void main(){float i=float(gl_VertexID),r=sqrt(h(i))*(uP.y-uP.z*3.),an=h(i+.31)*6.2832,g=uA-uP.x*(1.-pow(1.-min((r+uP.z)/uP.y,1.),1./1.7)),l=.7+1.5*h(i+.57),k=g/l;vec2 u=vec2(cos(an),sin(an)),p=uQ+u*(r+(60.+220.*h(i+.73))*(1.-exp(-max(g,0.)*2.2)));
  p+=vec2(sin(g*5.+i)*9.,-34.*g*g);gl_Position=k<0.||k>1.?vec4(2,2,0,1):clip(p);float a=(1.-k)*(1.-k)*(.65+.35*sin(g*34.+i));c=mix(vec3(1.,.25,.08),vec3(1.,.85,.55),(1.-k)*(1.-k))*a;gl_PointSize=(2.5+5.*h(i+.9)*(1.-k))*uD;}`,
 `in vec3 c;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(c*max(exp(-d*d*4.)-.018,0.),1);}`);
 // links of an answer: one curved strip per instance; k=(0 citation / 1 topic, light, bend)
 const SEG=28,pBag=prog(`layout(location=0)in vec2 u;layout(location=1)in vec4 a;layout(location=2)in vec4 b;layout(location=3)in vec3 k;layout(location=4)in vec3 ca;layout(location=5)in vec3 cb;uniform vec2 uR,uM;uniform float uT;out vec3 c;out float s,w,len;flat out vec2 f;${CLIP}
 void main(){vec2 A=mix(a.xy,a.zw,uT)+uM*2.,B=mix(b.xy,b.zw,uT)+uM*2.,d=B-A;len=length(d);vec2 pr=vec2(-d.y,d.x),C=(A+B)*.5+pr*k.z;float t=u.x;vec2 P=mix(mix(A,C,t),mix(C,B,t),t),T=normalize(mix(C-A,B-C,t)+1e-4);P+=vec2(-T.y,T.x)*u.y*5.;gl_Position=clip(P);c=mix(ca,cb,t);s=t;w=u.y*5.;f=k.xy;}`,
 `in vec3 c;in float s,w,len;flat in vec2 f;uniform float uT,uN,uF;out vec4 o;void main(){float e=smoothstep(.35,1.,uT)*f.y,l,d=(1.-s)*len;
 if(f.x<.5){float x=fract(d/90.-uN*.75),pu=smoothstep(.55,1.,x)*smoothstep(1.,.985,x)*uF;l=smoothstep(1.5,.5,abs(w))*(.42+.25*(1.-s))+smoothstep(2.9,0.,abs(w))*pu*.8;o=vec4(mix(vec3(1.,.86,.55),c,.25)*l*e,1);}
 else{l=smoothstep(1.2,.3,abs(w))*step(.5,fract(d/9.))*.42;o=vec4(vec3(.35,.8,.85)*l*e,1);}}`);
 // flashing links at rest: a=(A,B) rest positions, k=(flash time at A, at B, bend, strength), ca/cb=(colour, depth)
 const pIsk=prog(`layout(location=0)in vec2 u;layout(location=1)in vec4 a;layout(location=2)in vec4 k;layout(location=3)in vec4 ca;layout(location=4)in vec4 cb;uniform vec2 uR,uM;uniform float uN,uK;out vec3 c;out float w,fl;${CLIP}
 void main(){vec2 A=a.xy+uM*ca.w*16.,B=a.zw+uM*cb.w*16.,d=B-A,C=(A+B)*.5+vec2(-d.y,d.x)*k.z;float t=u.x,tf=mix(k.x,k.y,t),g=uN-tf;fl=exp(-max(g,0.)*1.1)*smoothstep(0.,.3,g)*k.w*uK;
 vec2 P=mix(mix(A,C,t),mix(C,B,t),t),T=normalize(mix(C-A,B-C,t)+1e-4);P+=vec2(-T.y,T.x)*u.y*(1.+fl*4.5);gl_Position=clip(P);c=mix(mix(ca.rgb,cb.rgb,t),vec3(1),fl*.4);w=u.y;}`,
 `in vec3 c;in float w,fl;out vec4 o;void main(){float l=exp(-w*w*3.2)*.85+smoothstep(.35,0.,abs(w))*.4;o=vec4(c*l*fl*.75,1);}`);
 const buf=(d,u)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);if(d)gl.bufferData(gl.ARRAY_BUFFER,d,u||gl.STATIC_DRAW);return b};
 const att=(b,i,k,st=0,of=0,dv=0)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,k,gl.FLOAT,false,st,of);gl.vertexAttribDivisor(i,dv)};
 const pos=new Float32Array(n*4),col=new Float32Array(n*4),st=new Float32Array(n*4);
 N.forEach((r,i)=>{col.set([...RENK[r[6]],r[9]],i*4);st.set([i<np?4.5+Math.min(Math.sqrt(deg[i])*.75,13):0,0,1,1e9],i*4)});
 const bP=buf(pos,gl.DYNAMIC_DRAW),bC=buf(col),bS=buf(st,gl.DYNAMIC_DRAW),vN=gl.createVertexArray();gl.bindVertexArray(vN);att(bP,0,4);att(bC,1,4);att(bS,2,4);
 const str=[];for(let i=0;i<=SEG;i++)str.push(i/SEG,-1,i/SEG,1);
 const bU=buf(new Float32Array(str)),bE=buf(null),vE=gl.createVertexArray(),FE=17*4;gl.bindVertexArray(vE);att(bU,0,2);[[1,4,0],[2,4,16],[3,3,32],[4,3,44],[5,3,56]].forEach(([i,k,o])=>att(bE,i,k,FE,o,1));
 const bL=buf(null),vL=gl.createVertexArray();gl.bindVertexArray(vL);att(bL,0,2,24,0);att(bL,1,4,24,8);const bI=buf(null),vI=gl.createVertexArray(),FI=16;gl.bindVertexArray(vI);att(bU,0,2);[[1,0],[2,16],[3,32],[4,48]].forEach(([i,o])=>att(bI,i,4,FI*4,o,1));let nI=0,isSon=0;
 const vB=gl.createVertexArray(),tex=gl.createTexture(),fb=gl.createFramebuffer();
 // tileable smooth noise, three independent channels, made when deep mode is first used
 let gur=null;const gurultu=()=>{const S=256,d=new Uint8Array(S*S*4);for(let k=0;k<3;k++){const v=new Float32Array(S*S);let am=1,to=0;
   for(let c=5;c<=40;c*=2){const g=Float32Array.from({length:c*c},Math.random);to+=am;for(let y=0;y<S;y++)for(let x=0;x<S;x++){const X=x*c/S,Y=y*c/S,a=X|0,b=Y|0,e=X-a,f=Y-b,u=e*e*e*(e*(e*6-15)+10),w=f*f*f*(f*(f*6-15)+10),a1=(a+1)%c,b1=(b+1)%c;v[y*S+x]+=am*((g[b*c+a]*(1-u)+g[b*c+a1]*u)*(1-w)+(g[b1*c+a]*(1-u)+g[b1*c+a1]*u)*w)}am*=.5}
   for(let i=0;i<S*S;i++)d[i*4+k]=Math.min(Math.max((v[i]/to-.5)*1.5+.5,0),1)*255}
  gur=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gur);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,S,S,0,gl.RGBA,gl.UNSIGNED_BYTE,d);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.activeTexture(gl.TEXTURE0)};
 // The net. AK x AK cells in a tile of AP pixels, repeated. The same points and the same bending serve the picture (agOr) and the graph (agCiz), so growth can follow the strands.
 const AK=10,AP=1720,AN=Array.from({length:AK*AK},(_,i)=>{const f=v=>v-Math.floor(v),x=i%AK,y=i/AK|0,g=(a,b)=>.5+.4*Math.sin(f(Math.sin(x*a+y*b)*43758.5)*6.2832);return[g(127.1,311.7),g(269.5,183.3)]});
 const agTex=(u,ic,w,h,fm,ty,d,fi)=>{const t=gl.createTexture();gl.activeTexture(gl.TEXTURE0+u);gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,ic,w,h,0,fm,ty,d);for(const[k,x]of[[gl.TEXTURE_MIN_FILTER,fi],[gl.TEXTURE_MAG_FILTER,fi]])gl.texParameteri(gl.TEXTURE_2D,k,x);if(u>2)for(const k of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);return t};
 // r, g = distance to the nearest and second nearest strand (both 0 at a crosslink)
 let ag=null;const agOr=()=>{const S=1024,p=prog(`out vec2 q;void main(){q=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(q*2.-1.,0,1);}`,
  `in vec2 q;uniform highp sampler2D uP;out vec4 o;const int K=${AK};vec2 h(vec2 p){return texelFetch(uP,(ivec2(p)%K+K)%K,0).xy;}
  void main(){vec2 a=q*6.2831853,x=q*float(K)+.10*vec2(sin(a.y*5.+1.)+.6*sin(a.y*11.+a.x*3.),sin(a.x*6.+2.)+.6*sin(a.x*12.-a.y*4.)),n=floor(x),f=x-n,mg=vec2(0),mr=vec2(0);float m=9.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(i,j),r=g+h(n+g)-f;float d=dot(r,r);if(d<m){m=d;mr=r;mg=g;}}
  float e=9.,e2=9.;for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(i,j),r=g+h(n+g)-f,u=r-mr;if(dot(u,u)>1e-4){float d=dot(.5*(mr+r),normalize(u));if(d<e){e2=e;e=d;}else if(d<e2)e2=d;}}
  o=vec4(min(e/.36,1.),min(e2/.36,1.),0,1);}`);
  const no=agTex(3,gl.RG32F,AK,AK,gl.RG,gl.FLOAT,new Float32Array(AN.flat()),gl.NEAREST);ag=agTex(2,gl.RGBA8,S,S,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.LINEAR);gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,ag,0);gl.viewport(0,0,S,S);gl.disable(gl.BLEND);gl.useProgram(p.p);gl.uniform1i(p.u.uP,3);gl.bindVertexArray(vB);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.activeTexture(gl.TEXTURE2);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.activeTexture(gl.TEXTURE0);gl.deleteTexture(no);gl.deleteProgram(p.p)};
 // strands of one tile: ends in cell units and AS+1 points in pixels along the bent strand
 const AS=7;let agK=null;const agCiz=()=>{const L=[],P=(x,y)=>{const n=AN[(y%AK+AK)%AK*AK+(x%AK+AK)%AK];return[x+n[0],y+n[1]]};
  const duz=(X,Y)=>{let u=X/AK,v=Y/AK;for(let i=0;i<26;i++){const a=u*6.2831853,b=v*6.2831853,x=(X-.1*(Math.sin(b*5+1)+.6*Math.sin(b*11+a*3)))/AK,y=(Y-.1*(Math.sin(a*6+2)+.6*Math.sin(a*12-b*4)))/AK;u=(u+x)/2;v=(v+y)/2}return[u*AP,v*AP]};
  for(let y=0;y<AK;y++)for(let x=0;x<AK;x++){const c=P(x,y);let G=[[-3,-3],[3,-3],[3,3],[-3,3]].map(([i,j])=>({p:[c[0]+i,c[1]+j],k:null})); // k = neighbour across the side that starts at p
   for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){if(!i&&!j)continue;const o=P(x+i,y+j),nx=o[0]-c[0],ny=o[1]-c[1],q=(o[0]*o[0]+o[1]*o[1]-c[0]*c[0]-c[1]*c[1])/2,s=v=>v.p[0]*nx+v.p[1]*ny-q,Y=[];
    G.forEach((v,n)=>{const w=G[(n+1)%G.length],a=s(v),b=s(w),z=()=>{const t=a/(a-b);return[v.p[0]+(w.p[0]-v.p[0])*t,v.p[1]+(w.p[1]-v.p[1])*t]};if(a<=0)Y.push(v);if(a<=0&&b>0)Y.push({p:z(),k:[i,j]});if(a>0&&b<=0)Y.push({p:z(),k:v.k})});G=Y}
   G.forEach((v,n)=>{const w=G[(n+1)%G.length],k=v.k;if(!k||k[1]<0||k[1]===0&&k[0]<0||Math.hypot(w.p[0]-v.p[0],w.p[1]-v.p[1])<1e-6)return;const n_=[];for(let i=0;i<=AS;i++){const t=i/AS;n_.push(...duz(v.p[0]+(w.p[0]-v.p[0])*t,v.p[1]+(w.p[1]-v.p[1])*t))}L.push({a:v.p,b:w.p,n:n_})})}
  return L};
 // Growth: the tip runs along the strands from the crosslinks next to the button (shortest time first), fast in some regions and slow in others, so fingers run ahead.
 // A strand that would close a cell starts later. The result is drawn into a texture ahead of the first click (jelHazir) and kept while button and window stay where they are.
 const KEN=230,BU={dal:1,ser:.6,gec:.26,sure:2.4,top:1.5,us:1.55};let pBu=null,bBu=null,vBu=null,tBu=null,tYu=null,zBu=null;
 function buyu(qx,qy){if(tBu&&jl.W===W&&jl.H===H&&Math.hypot(qx-jl.x,qy-jl.y)<40)return;jl.W=W;jl.H=H;jl.x=qx;jl.y=qy;agK=agK||agCiz();const w=W+2*KEN,h=H+2*KEN,V=new Map(),E=[],yol=Math.hypot(Math.max(qx,W-qx),Math.max(qy,H-qy)),F=Array.from({length:7},(_,i)=>{const a=Math.random()*6.2832,k=6.2832/(260+i*75);return[Math.cos(a)*k,Math.sin(a)*k,Math.random()*6.2832]}),hiz=(x,y)=>(1+.7*Math.exp(-((x-qx)**2+(y-qy)**2)/9e4))*Math.exp(BU.dal*F.reduce((s,[a,b,c])=>s+Math.sin(x*a+y*b+c),0)/2);
  const no=(p,i,j,x,y)=>{const k=Math.round((p[0]+i*AK)*400)*1e6+Math.round((p[1]+j*AK)*400);let v=V.get(k);if(!v)V.set(k,v={x,y,t:1e9,L:[],o:null});return v};
  for(let j=Math.floor(-KEN/AP)-1;j*AP<h;j++)for(let i=Math.floor(-KEN/AP)-1;i*AP<w;i++)for(const e of agK){const X=i*AP,Y=j*AP,n=e.n,l=n.length,x=n[0]+X,y=n[1]+Y;if(x<-KEN-60||y<-KEN-60||x>W+KEN+60||y>H+KEN+60)continue;
   let b=0;for(let q=2;q<l;q+=2)b+=Math.hypot(n[q]-n[q-2],n[q+1]-n[q-1]);const A=no(e.a,i,j,x,y),B=no(e.b,i,j,n[l-2]+X,n[l-1]+Y),r=Math.random(),g={A,B,X,Y,n,r,c:b/hiz(x,y)*Math.exp(BU.ser*(Math.random()-.5))};E.push(g);A.L.push(g);B.L.push(g)}
  // shortest times with a sorted bucket queue
  const N_=[...V.values()],BK=[],at=v=>{const b=Math.min(v.t/6|0,99999);(BK[b]=BK[b]||[]).push([v.t,v])};let en=null,ed=1e9;for(const v of N_){const d=Math.hypot(v.x-qx,v.y-qy);if(d<ed){ed=d;en=v}if(d<110){v.t=d*.2;at(v)}}if(en.t>1e8){en.t=0;at(en)}
  for(let b=0;b<BK.length;b++){const Q=BK[b];if(!Q)continue;for(let i=0;i<Q.length;i++){const[t,v]=Q[i];if(t>v.t)continue;for(const g of v.L){const u=g.A===v?g.B:g.A;if(v.t+g.c<u.t-1e-6){u.t=v.t+g.c;u.o=g;at(u)}}}}
  // half of what is in sight is reached at .5, however the fingers fall
  const gz=N_.filter(v=>v.t<1e8&&v.x>0&&v.y>0&&v.x<W&&v.y<H).map(v=>v.t).sort((a,b)=>a-b),en_=Math.max(gz[gz.length>>1]*2,gz.at(-1)/1.25,1)||1;
  const D_=new Float32Array(E.length*AS*10);let o=0;for(const g of E){const z=g.A.o===g||g.B.o===g?0:BU.gec*(.35+g.r),a=Math.min(g.A.t/en_,1.3)+z,b=Math.min(g.B.t/en_,1.3)+z;for(let i=0;i<AS;i++){const n=g.n,q=i*2;D_.set([n[q]+g.X,n[q+1]+g.Y,n[q+2]+g.X,n[q+3]+g.Y,i/AS,(i+1)/AS,a,b,g.c/en_,g.r],o);o+=10}}
  if(!pBu){pBu=prog(`layout(location=0)in vec4 p;layout(location=1)in vec4 k;layout(location=2)in vec2 r;uniform vec2 uB;out vec2 x;flat out vec4 a,b;flat out vec2 c;void main(){vec2 d=p.zw-p.xy;d/=max(length(d),.001);vec2 n=vec2(-d.y,d.x),e=vec2(gl_VertexID&1,gl_VertexID>>1);x=mix(p.xy-d*75.,p.zw+d*75.,e.x)+n*(e.y*2.-1.)*75.;a=p;b=k;c=r;gl_Position=vec4((x+${KEN}.)/uB*2.-1.,0,1);}`,
    `in vec2 x;flat in vec4 a,b;flat in vec2 c;out vec4 o;void main(){vec2 d=a.zw-a.xy,z=x-a.xy;float h=clamp(dot(z,d)/max(dot(d,d),.001),0.,1.),l=length(z-d*h),s=mix(b.x,b.y,h);if(l>75.)discard;gl_FragDepth=l/76.;o=vec4(min(b.z+s*c.x,b.w+(1.-s)*c.x),c.y,abs(s*2.-1.),1);}`);
   bBu=buf(null);vBu=gl.createVertexArray();gl.bindVertexArray(vBu);[[0,4,0],[1,4,16],[2,2,32]].forEach(([i,k,f])=>att(bBu,i,k,40,f,1));zBu=gl.createRenderbuffer()}
  yukle(bBu,D_);const tw=Math.ceil(w/2),th=Math.ceil(h/2),yf=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');gl.deleteTexture(tBu);gl.deleteTexture(tYu);
  // without float targets the time is clipped at 1: the last strands come together
  tBu=yf?agTex(3,gl.RGBA16F,tw,th,gl.RGBA,gl.HALF_FLOAT,null,gl.LINEAR):agTex(3,gl.RGBA8,tw,th,gl.RGBA,gl.UNSIGNED_BYTE,null,gl.LINEAR);gl.activeTexture(gl.TEXTURE0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tBu,0);gl.bindRenderbuffer(gl.RENDERBUFFER,zBu);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,tw,th);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,zBu);
  gl.viewport(0,0,tw,th);gl.disable(gl.BLEND);gl.enable(gl.DEPTH_TEST);gl.clearColor(1,0,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(pBu.p);gl.uniform2f(pBu.u.uB,w,h);gl.bindVertexArray(vBu);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,4,E.length*AS);
  gl.disable(gl.DEPTH_TEST);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,null);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  // the smooth time: every crosslink spreads its own over the grid
  const gw=Math.ceil(w/28)+1,gh=Math.ceil(h/28)+1,U=new Float32Array(gw*gh),R=new Float32Array(gw*gh),Z=9;for(const v of N_){const t=Math.min(v.t/en_,1.3),X=(v.x+KEN)/w*gw-.5,Y=(v.y+KEN)/h*gh-.5;for(let y=Math.max(Math.ceil(Y-Z),0);y<=Math.min(Y+Z,gh-1);y++)for(let x=Math.max(Math.ceil(X-Z),0);x<=Math.min(X+Z,gw-1);x++){const k=Math.exp(-((x-X)**2+(y-Y)**2)/16);U[y*gw+x]+=k*t;R[y*gw+x]+=k}}
  for(let i=0;i<U.length;i++)U[i]=R[i]?U[i]/R[i]:1.3;
  // not steeper than this, or the drawn-together net would fold over itself
  const s=28*1.35/yol;for(const y0 of[0,1,0,1])for(let b=0;b<gh;b++)for(let a=0;a<gw;a++){const x=y0?gw-1-a:a,y=y0?gh-1-b:b,e=y0?1:-1,i=y*gw+x;if(x+e>=0&&x+e<gw)U[i]=Math.min(U[i],U[i+e]+s);if(y+e>=0&&y+e<gh){U[i]=Math.min(U[i],U[i+e*gw]+s);for(const f of[-1,1])if(x+f>=0&&x+f<gw)U[i]=Math.min(U[i],U[i+e*gw+f]+s*1.41)}}
  tYu=agTex(4,gl.R16F,gw,gh,gl.RED,gl.FLOAT,U,gl.LINEAR);gl.activeTexture(gl.TEXTURE0);jl.L=yol;jl.w=w;jl.h=h}
 // dr: p = how far the front has run (0 off, 1 all over), bas = start time, isi = afterglow
 const YAN=1.15,SON=.75,ON=160,dr={on:false,p:0,p0:0,bas:-99,x:0,y:0};
 // deep mode is also livelier: PAR = extra light (less on the points at rest, whose dense side would turn white), HIZ = extra speed, both growing with the front
 const PAR=.6,HIZ=1.3,canli=()=>1+HIZ*dr.p,tz=()=>dr.on?.6:1;let faz=0;
 const erim=()=>Math.hypot(Math.max(dr.x,W-dr.x),Math.max(dr.y,H-dr.y))+ON*4,varis=d=>YAN*(1-Math.pow(1-Math.min((d+ON)/erim(),1),1/1.7)); // when the front reaches a distance
 function derinKare(t){const g=t-dr.bas;if(dr.on)dr.p=1-Math.pow(1-Math.min(g/YAN,1),1.7);else{const x=Math.min(g/SON,1);dr.p=dr.p0*(1-x*x*(3-2*x))}
  const v=dr.p>0?1:0,F=dr.p*erim()-ON,J=v&&dr.p<1?(dr.on?1:.55)*Math.min(1,(1-dr.p)*12):0,I=dr.on&&g>0?Math.exp(-g*1.5)*Math.min(g*6,1):0;
  for(const o of[pArk,pNok]){gl.useProgram(o.p);gl.uniform1f(o.u.uV,v);gl.uniform2f(o.u.uQ,dr.x,dr.y);gl.uniform1f(o.u.uF,F);gl.uniform1f(o.u.uJ,J);gl.uniform1f(o.u.uW,I)}
  gl.useProgram(pArk.p);gl.uniform1i(pArk.u.uZ,1);gl.uniform1f(pArk.u.uI,dr.on?1:0);gl.uniform1f(pArk.u.uS,sal)}
 // jl: g = seconds of growth, k = how dry (0..1): both only run on or back, so it can turn round at any moment
 const KUR=.85,jl={on:false,g:0,k:0,A:0,son:0,x:0,y:0,L:1,w:1,h:1,W:0,H:0},jelis=()=>jl.g>0&&(jl.on?jl.g<BU.sure||jl.k>0:true);
 function jelKare(t){const d=Math.min(t-jl.son,.05);jl.son=t;if(jl.on){jl.g=Math.min(jl.g+d,BU.sure);jl.k=Math.max(jl.k-d*2.2,0)}else if(jl.g>0){if(jl.g<BU.sure)jl.g=Math.min(jl.g+d*.35,BU.sure);jl.k+=d/KUR;if(jl.k>=1)jl.g=jl.k=0}
  const x=jl.g/BU.sure,k=jl.k*(.5+.5*jl.k);jl.A=x<1?BU.top*(1-Math.pow(1-x,BU.us)):9;
  for(const o of[pArk,pNok]){gl.useProgram(o.p);gl.uniform2f(o.u.uBs,jl.w,jl.h);gl.uniform1f(o.u.uLp,jl.L);gl.uniform1i(o.u.uYu,4);gl.uniform2f(o.u.uJq,jl.x,jl.y);gl.uniform4f(o.u.uJel,jl.A,k,Math.min((1-x)*3,1),jl.g>0?1:0);}
  gl.useProgram(pArk.p);gl.uniform1i(pArk.u.uAg,2);gl.uniform1i(pArk.u.uBu,3)}
 let sal=0,sonK=0,W=0,H=0,D=1,q=1,ilk=0,hizli=0,cx=0,cy=0,ex=1,ey=1,T=0,T0=0,T1=0,tb=0,sure=1,ciz=0,aks=0,mx=0,my=0,hx=0,hy=0,odak=[],kenar=[],etk=[],kum=null,vur=null,fps=0,son=0,yavas=0;
 const A={renk:'konu',organik:0,isik:1,hiz:1,bosluk:1,adlar:0,tempo:1.5,oneri:0,yil:0,ara:''};let oner=new Set(),sonU=null,esl=null;
 const bas=i=>{const y=N[i][4];return(A.yil&&i<np&&(!y||y>A.yil)?0:1)*(esl&&i<np&&!esl.has(i)?.1:1)}; // year and search filter
 const boy=i=>(4.5+Math.min(Math.sqrt(deg[i])*.75,13))*(esl?.has(i)?1.3:1)+(esl?.has(i)?7:0); // matches stay visible after the flash
 const dal=(x,y)=>{const h=Math.atan2(y,x);return 1+A.organik*DALGA.reduce((s,[k,f,g])=>s+g*Math.sin(k*h+f),0)};
 const t0=performance.now(),now=()=>(performance.now()-t0)/1000;
 const yukle=(b,d)=>{gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,d,gl.DYNAMIC_DRAW)};
 const yog=()=>Math.min(1,Math.pow(ex*ey/4e5,.45))*A.isik; // the same points are denser on a small screen: less light
 const sik=()=>kum&&(ex<260&&kum.no.size>6||(ex<150||ey<110)&&kum.no.size>2); // small panel and many papers: numbers only, titles on highlight
 function lif(){ // slightly bent, faint fibres
  const S=7,v=new Float32Array((G.cites.length+G.topics.length)*S*12);let o=0;
  const ek=(a,b,al)=>{const ax=pos[a*4],ay=pos[a*4+1],bx=pos[b*4],by=pos[b*4+1],k=((a*7+b*13)%11/11-.5)*.5,mx=(ax+bx)/2-(by-ay)*k,my=(ay+by)/2+(bx-ax)*k;let px=ax,py=ay;
   for(let i=1;i<=S;i++){const t=i/S,u=1-t,x=u*u*ax+2*u*t*mx+t*t*bx,y=u*u*ay+2*u*t*my+t*t*by;for(const[X,Y,s]of[[px,py,(i-1)/S],[x,y,t]]){v[o++]=X;v[o++]=Y;for(let c=0;c<3;c++)v[o++]=col[a*4+c]*(1-s)+col[b*4+c]*s;v[o++]=al}px=x;py=y}};
  for(const[a,b]of G.cites){const z=Math.min(bas(a),bas(b));if(z)ek(a,b,.034*yog()*z)}for(const[a,h]of G.topics)if(!genel.has(h)&&bas(a))ek(a,h,.028*yog()*bas(a));
  yukle(bL,v);const w=cv.width,h=cv.height;gl.bindTexture(gl.TEXTURE_2D,tex);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);for(const[k,x]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE]])gl.texParameteri(gl.TEXTURE_2D,k,x);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fb);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,tex,0);gl.viewport(0,0,w,h);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.useProgram(pLif.p);gl.uniform2f(pLif.u.uR,W,H);gl.uniform1f(pLif.u.uS,D/Math.min(devicePixelRatio||1,2));gl.bindVertexArray(vL);gl.drawArrays(gl.LINES,0,o/6);
  // the haze goes into the texture too: no cost per frame
  gl.useProgram(pNok.p);gl.uniform2f(pNok.u.uR,W,H);gl.uniform2f(pNok.u.uM,0,0);gl.uniform1f(pNok.u.uT,0);gl.uniform1f(pNok.u.uD,D);gl.uniform1f(pNok.u.uN,0);gl.uniform1f(pNok.u.uH,1);gl.uniform1f(pNok.u.uG,0);gl.uniform1f(pNok.u.uV,0);gl.uniform4f(pNok.u.uJel,0,0,0,0);gl.uniform1i(pNok.u.uYu,4);gl.uniform1f(pNok.u.uK,yog());gl.bindVertexArray(vN);gl.drawArrays(gl.POINTS,0,np);gl.bindFramebuffer(gl.FRAMEBUFFER,null)}
 // Flashing links are listed when they are lit: key -> [older end, newer end, time at each, strength]; light runs from the older paper to the newer
 const IZ=new Map(),yanis=i=>st[i*4+3];
 const iz=(a,b,ta,tb,g)=>IZ.set(a*n+b,[a,b,ta,tb,g]);
 const araBag=ids=>{const S=new Set(ids),L=[];for(const a of S)for(const b of citesOf[a])if(S.has(b))L.push([a,b]);const g=Math.min(1,5/Math.sqrt(L.length||1)); // many links: less light each, so titles stay readable
  for(const[a,b]of L){const x=yanis(a),y=yanis(b);iz(b,a,Math.min(x,y),Math.max(x,y),g)}};
 // light a paper at time f, unless it is already glowing or about to: a new time would cut its glow off
 const isit=(i,f)=>{const o=yanis(i),t=now();if(o<1e8&&o>t-2)return;if(bas(i)>.5)st[i*4+3]=f};
 function isik(){const t=now(),v=[];isSon=0;for(const[k,[a,b,ta,tb,g]]of IZ){if(Math.max(ta,tb)<t-4.5){IZ.delete(k);continue}
   v.push(pos[a*4],pos[a*4+1],pos[b*4],pos[b*4+1],ta,tb,((a*7+b*13)%11/11-.5)*.5,g*Math.min(bas(a),bas(b)),col[a*4],col[a*4+1],col[a*4+2],col[a*4+3],col[b*4],col[b*4+1],col[b*4+2],col[b*4+3]);isSon=Math.max(isSon,ta,tb)}
  nI=v.length/FI;yukle(bI,new Float32Array(v));isSon+=4.5}
 function boyut(){W=Math.max(kok.offsetWidth,1);H=Math.max(kok.offsetHeight,1);D=Math.min(Math.max(devicePixelRatio||1,1.5),2)*q;cv.width=Math.round(W*D);cv.height=Math.round(H*D);
  const a=opt.panel?opt.panel():{x:0,y:0,w:W,h:H};cx=a.x+a.w/2;cy=a.y+a.h/2;ex=a.w/2;ey=a.h/2;
  for(let i=0;i<n;i++){const r=N[i],x=r[7]*YAYIK,y=r[8]*YAYIK,l=Math.hypot(x,y)||1e-4,k=(R1*dal(x,y)+R2*l)/l;pos[i*4]=cx+x*ex;pos[i*4+1]=cy+y*ey;pos[i*4+2]=cx+x*k*ex;pos[i*4+3]=cy+y*k*ey}
  yerles();lif();isik();son=0;fps=0;yavas=0;iste()}
 // the focus set opens in its own direction; label boxes push each other away
 function yerles(){if(odak.length){const bl=odak.filter(i=>st[i*4+1]==1);
  const dar=ex<260,F=odak.filter(i=>st[i*4+1]!=1).map(i=>({i,x:pos[i*4],y:pos[i*4+1],w:st[i*4+1]==3||oner.has(i)?(sik()?38:dar?112:172):st[i*4+1]==4?(sik()?24:100):dar?30:46,h:st[i*4+1]==3||oner.has(i)?(sik()?38:dar?68:84):sik()?24:st[i*4+1]==4?40:dar?28:44}));
  if(F.length){const mxx=F.reduce((s,f)=>s+f.x,0)/F.length,myy=F.reduce((s,f)=>s+f.y,0)/F.length,mr=Math.max(...F.map(f=>Math.hypot((f.x-mxx)/ex,(f.y-myy)/ey)),1e-3);
  F.forEach((f,j)=>{f.x=cx+(f.x-mxx)/mr*.6+j%3*.1;f.y=cy+(f.y-myy)/mr*.6+j%5*.1});const at=new Map(F.map((f,j)=>[f.i,j]));
  for(let k=0;k<420;k++){const al=1-k/420;
   for(const e of kenar){const a=F[at.get(e.a)],b=F[at.get(e.b)];if(!a||!b)continue;const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1,g=(d-Math.min(ex,ey)*.55)/d*.035*al;a.x+=dx*g;a.y+=dy*g;b.x-=dx*g;b.y-=dy*g}
   for(let a=0;a<F.length;a++)for(let b=a+1;b<F.length;b++){const A=F[a],B=F[b];let dx=B.x-A.x,dy=B.y-A.y;const ox=(A.w+B.w)/2+8-Math.abs(dx),oy=(A.h+B.h)/2+8-Math.abs(dy);
    if(ox>0&&oy>0){if(ox/ex<oy/ey){const s=(dx<0?-1:1)*ox*.32;A.x-=s;B.x+=s}else{const s=(dy<0?-1:1)*oy*.32;A.y-=s;B.y+=s}}
    else{const d2=(dx/ex)**2+(dy/ey)**2+.01,s=.0016*al/d2;A.x-=dx*s;A.y-=dy*s;B.x+=dx*s;B.y+=dy*s}}
   for(const f of F){const dd=A.organik?.93:1,lx=ex*(R1-.03)*dd-f.w*.36,ly=ey*R1*dd-f.h*.5,vx=(f.x-cx)/lx,vy=(f.y-cy)/ly,r=Math.hypot(vx,vy);if(r>1){f.x=cx+vx/r*lx;f.y=cy+vy/r*ly}}}
  // centre; found papers line up on the inner edge
  const ux=(Math.min(...F.map(f=>f.x))+Math.max(...F.map(f=>f.x)))/2-cx,uy=(Math.min(...F.map(f=>f.y))+Math.max(...F.map(f=>f.y)))/2-cy;
  for(const f of F){pos[f.i*4+2]=f.x-ux;pos[f.i*4+3]=f.y-uy}}
  for(const i of bl){const x=(pos[i*4]-cx)/ex,y=(pos[i*4+1]-cy)/ey,l=Math.hypot(x,y)||1;pos[i*4+2]=cx+x/l*ex*(R1-.015);pos[i*4+3]=cy+y/l*ey*(R1-.015)}}
  yukle(bP,pos);bagyaz();etiket()}
 function bagyaz(){const v=new Float32Array(kenar.length*17);kenar.forEach((e,j)=>{const on=!vur||vur.has(e.a)&&vur.has(e.b)||e.k&&vur.has(e.a)&&vur.has(e.b)?1:.1;v.set([...pos.subarray(e.a*4,e.a*4+4),...pos.subarray(e.b*4,e.b*4+4),e.k,on,e.k?.05:((e.a+e.b)%2?.13:-.13),...col.subarray(e.a*4,e.a*4+3),...col.subarray(e.b*4,e.b*4+3)],j*17)});yukle(bE,v)}
 const kisa=(s,k)=>s.length<=k?s:s.slice(0,k).replace(/\s+\S*$/,'')+'…';
 function etiket(){ov.replaceChildren();ov.classList.toggle('sik',!!sik());etk=[];if(!kum)return;for(const i of odak){const s=oner.has(i)?3:st[i*4+1];if(s<2.5)continue;const r=N[i],e=document.createElement(s==3?'button':'div');e.className=s==3?'hr-e':'hr-e hr-k';
   if(s==3){const b=document.createElement('b');b.textContent=kum.no.get(i)??'+';if(oner.has(i))e.classList.add('hr-o');const t=document.createElement('span');t.textContent=kisa(r[2],ex<260?34:58);e.append(b,t);if(r[4]){const y=document.createElement('i');y.textContent=r[4];e.append(y)}e.style.setProperty('--r',`rgb(${RENK[r[6]].map(x=>x*255|0)})`);e.setAttribute('aria-label',oner.has(i)?`Also relevant, not cited: ${r[2]}`:`Paper ${kum.no.get(i)}: ${r[2]}`);e.onmouseenter=e.onfocus=()=>opt.onHover?.(r[0],true);e.onmouseleave=e.onblur=()=>opt.onHover?.(null);e.onclick=()=>opt.onPick?.(bilgi(i),e)}
   else e.textContent=r[2];ov.append(e);etk.push({i,e})}solgun()}
 function solgun(){for(const{i,e}of etk){e.classList.toggle('sol',!!vur&&!vur.has(i));e.classList.toggle('ac',!!vur&&vur.has(i))}}
 const bilgi=i=>({id:N[i][0],doi:N[i][1],title:N[i][2],authors:N[i][3],year:N[i][4],journal:N[i][5],group:G.groups[N[i][6]],hub:i>=np,no:kum?.no.get(i)});
 const yum=t=>{t=Math.min(Math.max(t,0),1);return 1-Math.pow(1-t,4)*(1+3.2*t*(1-t))}; // gel: opens fast, settles softly
 function kare(ms){ciz=0;const t=now();if(son){const d=ms-son;if(!ilk)ilk=ms;if(d<200&&ms-ilk>3000){fps=fps?fps*.92+d*.08:d;yavas=fps>21?yavas+1:0;hizli=fps<13?hizli+1:0;if(yavas>45&&q>.7){q=Math.max(.7,q*.85);yavas=hizli=0;fps=0;son=0;boyut()}else if(hizli>240&&q<1){q=Math.min(1,q/.85);yavas=hizli=0;fps=0;son=0;boyut()}}}son=ms;
  const p=hareketsiz.matches?1:(t-tb)/sure;T=T0+(T1-T0)*yum(p);{const d=Math.min(ms-(sonK||ms),50)/1000*canli();sal+=d;faz+=d*A.hiz}sonK=ms;if(izl)izKare();const su=hareketsiz.matches?0:.42*(1-T);hx+=(mx+Math.sin(sal*.31)*su-hx)*.09;hy+=(my+Math.cos(sal*.23)*su-hy)*.09;
  gl.viewport(0,0,cv.width,cv.height);gl.disable(gl.BLEND);derinKare(t);jelKare(t);gl.useProgram(pArk.p);gl.uniform2f(pArk.u.uR,W,H);gl.uniform2f(pArk.u.uC,cx,cy);gl.uniform2f(pArk.u.uE,ex,ey);gl.uniform2f(pArk.u.uM,hx,hy);gl.uniform1f(pArk.u.uT,T);gl.uniform1f(pArk.u.uA,R1);gl.uniform1f(pArk.u.uB,R2);gl.uniform1f(pArk.u.uO,A.organik);const G_=dogum?Math.min(1,Math.max(0,1-(t-dogum.s)/.9)):0;gl.uniform1f(pArk.u.uL,(dogum?.1+.9*Math.min(1,Math.max(0,(t-dogum.b)/(dogum.s+.9-dogum.b)))**1.6:1)*izD*(1+PAR*dr.p));if(dogum)yilla(t);gl.bindTexture(gl.TEXTURE_2D,tex);gl.bindVertexArray(vB);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);
  if(kenar.length&&T>.3){gl.useProgram(pBag.p);gl.uniform2f(pBag.u.uR,W,H);gl.uniform2f(pBag.u.uM,hx,hy);gl.uniform1f(pBag.u.uT,T);gl.uniform1f(pBag.u.uN,faz);gl.uniform1f(pBag.u.uF,hareketsiz.matches?0:Math.min(1,Math.max(0,aks-t)/1.5));gl.bindVertexArray(vE);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,str.length/2,kenar.length)}
  if(nI&&T<.5&&t<isSon){gl.useProgram(pIsk.p);gl.uniform2f(pIsk.u.uR,W,H);gl.uniform2f(pIsk.u.uM,hx,hy);gl.uniform1f(pIsk.u.uN,t);gl.uniform1f(pIsk.u.uK,yog()*(1-2*T)*(1+PAR*dr.p));gl.bindVertexArray(vI);gl.drawArraysInstanced(gl.TRIANGLE_STRIP,0,str.length/2,nI)}
  gl.useProgram(pNok.p);gl.uniform2f(pNok.u.uR,W,H);gl.uniform2f(pNok.u.uM,hx,hy);gl.uniform1f(pNok.u.uT,T);gl.uniform1f(pNok.u.uD,D);gl.uniform1f(pNok.u.uN,t);gl.bindVertexArray(vN);
  gl.uniform1f(pNok.u.uH,0);gl.uniform1f(pNok.u.uG,G_);gl.uniform1f(pNok.u.uK,yog()*(1+PAR*dr.p*(1-T)*(1.4-izD)));gl.drawArrays(gl.POINTS,0,n);
  if(dr.on&&t-dr.bas<YAN+2.3){gl.useProgram(pKor.p);gl.uniform2f(pKor.u.uR,W,H);gl.uniform2f(pKor.u.uQ,dr.x,dr.y);gl.uniform3f(pKor.u.uP,YAN,erim(),ON);gl.uniform1f(pKor.u.uA,t-dr.bas);gl.uniform1f(pKor.u.uD,D);gl.bindVertexArray(vB);gl.drawArrays(gl.POINTS,0,KOR)}
  ov.style.opacity=Math.max(0,(T-.6)/.4);ad.style.opacity=Math.max(0,1-T*4);for(const{i,e}of etk)e.style.transform=`translate(${pos[i*4]+(pos[i*4+2]-pos[i*4])*T+hx*col[i*4+3]*5}px,${pos[i*4+1]+(pos[i*4+3]-pos[i*4+1])*T+hy*col[i*4+3]*5}px) translate(-50%,-13px)`;
  opt.onFps?.(fps?1000/fps:0,q);
  if(p<1||t<aks||jelis()||dogum||izl&&izl.dur>.004||Math.abs(mx-hx)+Math.abs(my-hy)>.86-.856*T)iste();else{son=0}}
 let kapali=false;const iste=()=>{if(!ciz&&!kapali)ciz=requestAnimationFrame(kare)};
 const git=(h,s)=>{T0=T;T1=h;tb=now();sure=s;son=0;iste()};
 function kur(u){for(const i of odak){st[i*4+1]=0;st[i*4+2]=bas(i)}oner=new Set();odak=[];kenar=[];vur=null;kum=null;if(!u)return;
  const res=focusSet(u,{ix,np,citesOf,hubsOf,genel,deg,oneri:A.oneri,cites:G.cites});
  for(const[i,k]of res.state)st[i*4+1]=k;
  odak=res.odak;kenar=res.kenar;oner=res.oner;kum={no:res.no}}
 // expansion factor: how much larger a cited paper is drawn than at rest (median; sizes as in the pNok shader).
 // Not the distance between papers: cited papers often lie all over the field already, so that ratio stays near 1.
 const oran=()=>{const k=Math.min(yog(),1),r=odak.filter(i=>st[i*4+1]==3).map(i=>(40+20*k)/(st[i*4]*(1+1.5*Math.abs(col[i*4+3]))*(.6+.4*k))).sort((x,y)=>x-y);return r.length?r[r.length>>1]:null};
 const boya=()=>{for(let i=0;i<n;i++)col.set(A.renk=='yil'?(i<np?YILRENK(N[i][4]):[.4,.5,.55]):RENK[N[i][6]],i*4);yukle(bC,col)};
 // region names: topics whose papers sit closest together
 const ad=document.createElement('div');ad.className='hr-l hr-a';kok.append(ad);
 const tur=makeTour(G),BOL=tur.topics;
 // Changing titles: tour.js picks a topic related to the last one; its papers glow with it, and the citations between the two carry the light over
 const sonlu=new AbortController();const ACIK=[];let tutan=null,dogum=null,zam=0,sus=0,ilgi=performance.now();for(const t of['pointermove','keydown','pointerdown'])addEventListener(t,()=>{ilgi=performance.now()},{passive:true,signal:sonlu.signal});
 const kutu=b=>{const w=Math.min(N[b.j][2].length*8.4+24,ex*1.9);return{w,x:Math.min(Math.max(cx+b.x*YAYIK*ex,cx-ex+w/2+8),cx+ex-w/2-8),y:Math.min(Math.max(cy+b.y*YAYIK*ey,cy-ey+24),cy+ey-24)}};
 const yaz=(b,k,c)=>{const e=document.createElement(c?'button':'span');e.textContent=N[b.j][2];if(c){e.className=c;e.type='button';e.tabIndex=-1}e.style.cssText=`left:${k.x}px;top:${k.y}px;--r:rgb(${RENK[N[b.j][6]].map(v=>v*130+125|0)});--s:${A.tempo*3.2*tz()}s`;ad.append(e);return e};
 function yak(){zam=setTimeout(yak,A.tempo*1000*tz());adim()}
 function adim(){const t=now();for(let i=ACIK.length;i--;)if(ACIK[i].son<t)ACIK.splice(i,1);
  if(document.hidden||opt.awake?.()===false||T>.01||T1||esl||dogum||tutan||izl||t<sus||performance.now()-ilgi>12e4)return; // rest during the opening, answers, search, a held title and long idle time
  let yer;const r=tur.next(b=>{const k=kutu(b);if(ACIK.some(o=>Math.abs(o.x-k.x)<(o.w+k.w)/2&&Math.abs(o.y-k.y)<44))return null;return Math.min(9,...ACIK.map(o=>Math.hypot((o.x-k.x)/ex,(o.y-k.y)/ey)))});
  if(!r)return;const b=r.topic;yer=kutu(b);const e=yaz(b,yer,'yan'),kayit={...yer,son:t+A.tempo*3.2*tz()};ACIK.push(kayit);e.onanimationend=()=>e.remove();tut(e,b,yer,kayit);
  const f=t+A.tempo*.45*tz();r.papers.forEach((i,j)=>isit(i,f+j*.02));r.extra.forEach((i,j)=>isit(i,f+.8+j*.05));araBag([...r.papers,...r.extra]);
  for(const i of r.papers)if(yanis(i)>=t-1)iz(b.j,i,yanis(i),yanis(i)+.4,Math.min(.55,3/Math.sqrt(r.papers.length)));
  for(const[x,y]of r.bridge)if(yanis(y)>t-1){isit(x,t);iz(x,y,t+.05,Math.max(yanis(y),t+.5),1.25)}
  yukle(bS,st);isik();aks=Math.max(aks,t+6);iste()}
 // A title under the pointer stays and points at the paper to start with; a click hands that paper over
 const isaret=document.createElement('div');isaret.className='hr-l hr-g';isaret.hidden=true;isaret.append(...['i','u','p'].map(x=>document.createElement(x)));kok.append(isaret);
 const birak=()=>{if(!tutan)return;const{e,k}=tutan;tutan=null;isaret.hidden=true;e.classList.remove('tut');e.classList.add('bit');k.son=now()+.6;setTimeout(()=>e.remove(),600)};
 function tut(e,b,y,k){const i=tur.best(b),r=N[i],ac=()=>{if(tutan?.e==e||T>.01)return;birak();tutan={e,k};k.son=1e9;e.classList.add('tut');ip.hidden=true;
    const px=pos[i*4]+hx*col[i*4+3]*16,py=pos[i*4+1]+hy*col[i*4+3]*16,dx=px-y.x,dy=py-y.y,d=Math.hypot(dx,dy),[c,h,m]=isaret.children;
    c.style.cssText=`left:${y.x}px;top:${y.y}px;width:${Math.max(d-13,0)}px;transform:rotate(${Math.atan2(dy,dx)}rad)`;h.style.cssText=`left:${px}px;top:${py}px`;
    const g=document.createElement('b'),s=document.createElement('span');g.textContent=r[2];s.textContent=[(r[3]||'').split(',')[0]+((r[3]||'').includes(',')?' et al.':''),r[5],r[4]].filter(Boolean).join(' · ');m.replaceChildren(g,s);
    const w=Math.min(280,W-16);m.style.width=w+'px';isaret.style.setProperty('--r',e.style.getPropertyValue('--r'));isaret.hidden=false;const mh=m.offsetHeight,x=Math.min(Math.max(px-w/2,cx-ex+8),cx+ex-w-8);
    // keep the note off the title and inside the map
    let q=py>=y.y?py+18:py-18-mh;if(q+mh>cy+ey-4)q=Math.min(py,y.y-14)-18-mh;if(q<cy-ey+4)q=Math.max(py,y.y+14)+18;m.style.left=x+'px';m.style.top=q+'px';
    api.parla([r[0]])};
  e.onpointerenter=x=>{if(x.pointerType!='touch')ac()};e.onpointerleave=birak;e.onclick=()=>{ac();isaret.lastChild.style.visibility='hidden';const b2=bilgi(i);opt.onTopic?opt.onTopic(b2,N[b.j][2]):opt.onPick?.(b2,e);if(matchMedia('(hover:none)').matches)setTimeout(()=>{if(tutan?.e==e)birak()},2500)}}
 // Names of the founding protocols, each flashing once beside its paper with the year; `ne` gives the times (s from now)
 const KIL=[];let kilz=[];const kilsil=()=>{kilz.forEach(clearTimeout);kilz=[];KIL.length=0;ad.querySelectorAll('.kil,.kic').forEach(e=>e.remove())};
 function adlandir(ne){kilsil();tur.milestones.forEach((m,j)=>kilz.push(setTimeout(()=>{
   if(document.hidden||T>.01||T1||esl||st[m.i*4+2]<.5)return;const t=now(),x=pos[m.i*4]+hx*col[m.i*4+3]*16,y=pos[m.i*4+1]+hy*col[m.i*4+3]*16,e=document.createElement('button');e.type='button';e.tabIndex=-1;e.className='kil';e.append(m.name);const s=document.createElement('span');s.textContent=m.year;e.append(s);ad.append(e);
   const w=e.offsetWidth,h=e.offsetHeight;for(let i=KIL.length;i--;)if(KIL[i].son<t)KIL.splice(i,1);
   // nearest free place around the paper, inside the map and above the page's heading (opt.floor)
   const alt=Math.min(cy+ey,opt.floor?.()??1e9);let en=null;for(const r of[24,46,72,102,136,170]){for(const a of[-90,90,-45,-135,45,135,0,180]){const u=a*Math.PI/180,X=x+Math.cos(u)*(r+w*.5),Y=y+Math.sin(u)*r;if(X-w/2<cx-ex+4||X+w/2>cx+ex-4||Y-h/2<cy-ey+4||Y+h/2>alt-4)continue;if(KIL.some(o=>Math.abs(o.x-X)<(o.w+w)/2+4&&Math.abs(o.y-Y)<(o.h+h)/2+3))continue;const d=Math.hypot(X-x,Y-y);if(!en||d<en.d)en={x:X,y:Y,d}}if(en)break}
   if(!en){e.remove();return}KIL.push({...en,w,h,son:t+2.2});
   e.style.cssText=`left:${en.x}px;top:${en.y}px;--r:rgb(${RENK[N[m.i][6]].map(v=>v*110+145|0)})`;const l=document.createElement('i');l.className='kic';l.style.cssText=`left:${x}px;top:${y}px;width:${en.d}px;transform:rotate(${Math.atan2(en.y-y,en.x-x)}rad)`;ad.prepend(l);
   e.onclick=()=>{const b=bilgi(m.i);opt.onTopic?opt.onTopic(b,m.name):opt.onPick?.(b,e)};e.onanimationend=()=>{e.remove();l.remove()};
   if(!dogum){isit(m.i,t);yukle(bS,st)}aks=Math.max(aks,t+4);iste()},Math.max(0,ne(m,j))*1000)))}
 // The trail of a question. Light changes smoothly and stays; only a paper that is new to the trail flashes, once.
 let izl=null,izD=1,izC=null,izB=null;const IZK=new Map();
 function izKare(){const t=now(),h=hareketsiz.matches?1:1-Math.exp(-Math.min(t-(izl.t??t-.016),.5)*4.5*canli());let d=0;izl.t=t;for(let i=0;i<np;i++){const z=bas(i)*(izl.bit?1:izl.iz.light(i)),f=z-izC[i];izC[i]+=f*h;d=Math.max(d,Math.abs(f));const u=izl.bit?0:izl.iz.light(i),b=(u<.5?0:(u-.35)*13)-izB[i];izB[i]+=b*h;d=Math.max(d,Math.abs(b)/14);if(st[i*4+1]<.5){st[i*4+2]=izC[i];st[i*4]=boy(i)+izB[i]}}
  const g=(izl.bit?1:.5)-izD;izD+=g*h;izl.dur=Math.max(d,Math.abs(g));if(izl.bit&&izl.dur<.01){for(let i=0;i<np;i++){if(st[i*4+1]<.5)st[i*4+2]=bas(i);st[i*4]=boy(i)}izl=null;izC=izB=null;izD=1}yukle(bS,st)}
 const izSil=k=>{const o=IZK.get(k);if(!o)return;IZK.delete(k);o.e.classList.add('git');setTimeout(()=>{o.e.remove();o.l?.remove()},500);o.l?.classList.add('git')};
 const izBit=()=>{if(!izl||izl.bit)return;izl.bit=1;izl.dur=1;for(const k of[...IZK.keys()])izSil(k);halka.hidden=true;sus=now()+4;iste()};
 const halka=document.createElement('u');halka.className='izh';halka.hidden=true;
 // nearest free place around a point, inside the map
 function izYer(x,y,w,h,ilk){const L=[...IZK.values()];let en=null;for(const r of ilk?[0,30,56,84,120]:[24,46,72,102,136]){for(const a of[-90,90,-45,-135,45,135,0,180]){const u=a*Math.PI/180,X=x+Math.cos(u)*(r+(r?w*.5:0)),Y=y+Math.sin(u)*r;if(X-w/2<cx-ex+4||X+w/2>cx+ex-4||Y-h/2<cy-ey+4||Y+h/2>cy+ey-4)continue;if(L.some(o=>Math.abs(o.x-X)<(o.w+w)/2+6&&Math.abs(o.y-Y)<(o.h+h)/2+4))continue;const d=Math.hypot(X-x,Y-y);if(!en||d<en.d)en={x:X,y:Y,d}}if(en)break}return en}
 function izAd(k,yazi,x,y,renk,sinif,ac){const e=document.createElement(ac?'button':'span');if(ac){e.type='button';e.tabIndex=-1;e.onclick=ac}e.className=sinif;e.textContent=yazi;ad.append(e);const w=e.offsetWidth,h=e.offsetHeight,en=izYer(x,y,w,h,!ac);if(!en){e.remove();return}
  e.style.cssText=`left:${en.x}px;top:${en.y}px;--r:rgb(${renk.map(v=>v*110+145|0)})`;let l=null;if(ac){l=document.createElement('i');l.className='izc';l.style.cssText=`left:${x}px;top:${y}px;width:${en.d}px;transform:rotate(${Math.atan2(en.y-y,en.x-x)}rad)`;ad.prepend(l)}IZK.set(k,{...en,w,h,e,l});return e}
 function izYaz(){const kk=ex<260,R=[...izl.iz.read],C=[...izl.iz.cited],P=[...new Set([...C.slice(-(kk?4:9)),...R.reverse()])].slice(0,kk?4:9),B=izl.iz.themes(kk?1:3),is=new Set([...P,...B.map(b=>b.j)]);for(const k of[...IZK.keys()])if(!is.has(k))izSil(k);
  for(const b of B)if(!IZK.has(b.j)){const y=kutu(b);izAd(b.j,N[b.j][2],y.x,y.y,RENK[N[b.j][6]],'izt')}
  for(const i of P){const r=N[i];if(!IZK.has(i)){const y=(r[3]||'').split(',')[0].trim().split(/\s+/).pop()||kisa(r[2],22),e=izAd(i,[y,r[4]].filter(Boolean).join(' '),pos[i*4],pos[i*4+1],RENK[r[6]],'izo',()=>opt.onPick?.(bilgi(i),e));if(e)e.title=r[2]}IZK.get(i)?.e.classList.toggle('ci',izl.iz.cited.has(i))}
  const o=izl.oku;halka.hidden=o==null;if(o!=null){if(!halka.isConnected)ad.append(halka);halka.style.cssText=`left:${pos[o*4]}px;top:${pos[o*4+1]}px;--r:rgb(${RENK[N[o][6]].map(v=>v*110+145|0)})`}}
 // Opening: every paper is born in its year, reached by a citation from an older paper
 const yil=document.createElement('div');yil.className='hr-l hr-y';yil.hidden=true;yil.append(document.createElement('b'),document.createElement('span'));kok.append(yil);
 function yilla(t){if(t>dogum.s+.9){dogum=null;yil.classList.add('git');setTimeout(()=>{yil.hidden=true},700);return}
  const k=dogum.yil[Math.min(Math.max(Math.floor((t-dogum.b)/(dogum.s-dogum.b)*dogum.yil.length),0),dogum.yil.length-1)];if(dogum.k!==k){dogum.k=k;yil.firstChild.textContent=k.year;yil.lastChild.textContent=k.papers.toLocaleString('en')+(k.papers==1?' paper':' papers')}}
 const bitir=()=>{if(!dogum)return;const t=now();dogum=null;yil.hidden=true;for(let i=0;i<np;i++)if(yanis(i)>t)st[i*4+3]=t-9;IZ.clear();isik()};
 function adla(){clearTimeout(zam);birak();kilz.length&&KIL.length?kilsil():0;ad.replaceChildren();ACIK.length=0;IZK.clear();if(!A.adlar)return;if(izl&&!izl.bit){izYaz();if(hareketsiz.matches)return}if(!hareketsiz.matches){zam=setTimeout(yak,500);return}
  const K=[];for(const b of BOL){if(K.length>=(ex<260?7:18))break;const k=kutu(b);if(K.some(o=>Math.abs(o.x-k.x)<(o.w+k.w)/2&&Math.abs(o.y-k.y)<26))continue;K.push(k);yaz(b,k)}}
 const api={
  ayar(y){const e={...A};Object.assign(A,y);const d=k=>e[k]!==A[k];if(d('ara')){const q=A.ara.trim().toLowerCase();esl=q?new Set(N.slice(0,np).map((r,i)=>r[2].toLowerCase().includes(q)||(r[3]||'').toLowerCase().includes(q)?i:-1).filter(i=>i>=0)):null}
   if(d('renk'))boya();if(d('yil')||d('ara'))for(let i=0;i<np;i++){st[i*4]=boy(i);if(!odak.includes(i))st[i*4+2]=bas(i)}yukle(bS,st);if(d('ara')&&esl&&esl.size<200)api.parla([...esl].map(i=>N[i][0]));
   if(sonU&&(d('oneri')||d('bosluk')))return api.genles(sonU);if(Object.keys(e).some(k=>k!='tempo'&&k!='hiz'&&k!='oneri'&&d(k)))boyut();adla();return{eslesen:esl?.size,yilda:A.yil?N.slice(0,np).filter(r=>r[4]&&r[4]<=A.yil).length:np}},
  tarih(sn=5.6){if(hareketsiz.matches||T>.01)return;const h=tur.history(),b=now()+.25,s=b+sn;for(let i=0;i<np;i++)st[i*4+3]=b+h.birth[i]*sn;for(const[p,i]of h.links)iz(p,i,Math.max(yanis(p),yanis(i)-.45),yanis(i),.7);
   dogum={b,s,yil:h.years};yil.style.left=Math.max(cx-ex,0)+'px';yil.style.top=cy-ey+'px';yil.classList.remove('git');yil.hidden=false;yukle(bS,st);isik();aks=Math.max(aks,s+5);let o=-1;adlandir(m=>o=Math.max(yanis(m.i)-now()+.1,o+.27));iste()},
  // follow one question; returns the counts
  izle(k,ids=[]){if(k===null){izBit();return null}
   if(!izl||izl.bit){bitir();birak();kilsil();for(const o of ACIK)o.son=0;ad.querySelectorAll('.yan,span').forEach(e=>e.remove());izC=izC||Float32Array.from({length:np},(_,i)=>bas(i));izB=izB||new Float32Array(np);izl={iz:tur.trail(),oku:null,bit:0,dur:1}}
   const z=izl.iz,t=now();izl.dur=1;if(k=='reset')z.forget();else if(k=='adim')izl.oku=null;else{const a=k=='soru'?tur.match(ids):ids.map(x=>ix.get(x)).filter(i=>i!=null&&i<np),yeni=z.add(k=='soru'?'guess':k,a);if(k=='read')izl.oku=a.at(-1)??null;if(k=='cited'){izl.oku=null;if(!yeni.length)return z.count()}
    if(!hareketsiz.matches&&k!='soru'){yeni.forEach((i,j)=>{st[i*4+3]=t+Math.min(j*.05,1.5)});const L=z.links(yeni).slice(0,60),g=Math.min(1,5/Math.sqrt(L.length||1));for(const[x,y]of L){const s=Math.max(yanis(x)<1e8?yanis(x):t,t),e=Math.max(yanis(y)<1e8?yanis(y):t,t);iz(x,y,Math.min(s,e),Math.max(s,e)+.25,g)}isik();aks=Math.max(aks,t+6)}}
   yukle(bS,st);izYaz();iste();return z.count()},
  derin(on,yer){if(on===dr.on)return;if(on&&!gur)gurultu();const t=now();dr.on=on;
   if(!yer||hareketsiz.matches){dr.p0=0;dr.bas=t-99;iste();return}
   dr.p0=dr.p;if(dr.p===0||dr.p===1){dr.x=yer.x;dr.y=yer.y}dr.bas=on?t-YAN*(1-Math.pow(1-dr.p,1/1.7)):t;aks=Math.max(aks,t+4);
   // citations catch fire as the front reaches them; not while a question draws its own trail
   if(on&&!izl&&!dogum&&T<.01){const ad=Math.max(1,G.cites.length/260);for(let j=Math.random()*ad;j<G.cites.length;j+=ad){const[a,b]=G.cites[j|0];if(Math.min(bas(a),bas(b))<.5||IZ.has(a*n+b)||IZ.has(b*n+a))continue;const z=i=>dr.bas+varis(Math.hypot(pos[i*4]-dr.x,pos[i*4+1]-dr.y));iz(b,a,z(b),z(a)+.12,.3)}isik();aks=Math.max(aks,t+6)}
   iste()},
  jel(on,yer){if(on===jl.on)return;if(on){if(!gur)gurultu();if(!ag)agOr()}const t=now();jl.on=on;jl.son=t;
   if(!yer||hareketsiz.matches){jl.g=on?BU.sure:0;jl.k=0;if(on&&yer){jl.x=yer.x;jl.y=yer.y}iste();return}
   const yeni=jl.g===0;if(yeni||jl.g===BU.sure&&jl.k===0){buyu(yer.x,yer.y);if(yeni)jl.g=1e-3}
   iste()},
  // prepares the net for a click at that point, so the click itself costs nothing
  jelHazir(yer){if(hareketsiz.matches||jl.g>0)return;if(!gur)gurultu();if(!ag)agOr();buyu(yer.x,yer.y)},
  // papers first, then what they are linked to
  yay(ids){if(!ids.length)return;api.parla(ids);if(hareketsiz.matches)return;const a=ids.map(x=>ix.get(x)).filter(i=>i!=null&&i<np),t=now();tur.around(a).forEach(([f,i],j)=>{isit(i,yanis(f)+.45+j*.02);if(yanis(i)>t)iz(f,i,yanis(f),yanis(i),.9)});yukle(bS,st);isik();aks=Math.max(aks,t+6);iste()},
  merkez:()=>({x:cx,y:cy,ex,ey}),bilgi:id=>ix.has(id)?bilgi(ix.get(id)):null,yer:id=>{const i=ix.get(id);return i==null||i>=np?null:[N[i][7],N[i][8],RENK[N[i][6]]]},doku:()=>N.slice(0,np).map(r=>[r[7],r[8],RENK[r[6]]]),
  oneriler:()=>[...oner].map(i=>N[i][0]),
  parla(ids){bitir();const t=now();sus=t+4;ids.forEach((x,j)=>{const i=ix.get(x);if(i!=null)st[i*4+3]=hareketsiz.matches?t:t+j*.045});araBag(ids.map(x=>ix.get(x)).filter(i=>i!=null&&i<np));yukle(bS,st);isik();aks=Math.max(aks,t+4);iste()},
  genles(u){izBit();bitir();birak();kilsil();kur(u);const ca=odak.filter(i=>st[i*4+1]==3).length;sonU=u;R1=Math.min(.9,(ex<260?.86:ca<3?.56:ca<7?.7:.84)*A.bosluk);R2=1.2-R1;if(!odak.some(i=>st[i*4+1]==3)){api.sifirla();return null}T=T>.5?.35:T;boyut();yukle(bS,st);git(1,1.7/A.hiz/(1+.5*dr.p));aks=now()+14;return{oran:oran(),atif:kenar.filter(e=>!e.k).length,konu:kenar.filter(e=>e.k).length}},
  vurgula(ids){if(!kum)return;const v=ids&&ids.map(x=>ix.get(x)).filter(i=>i!=null);if(v&&v.length){vur=new Set(v);for(const e of kenar)if(e.k&&vur.has(e.a)&&(v.length<2||kenar.some(f=>f.k&&f.b==e.b&&f.a!=e.a&&v.includes(f.a))))vur.add(e.b)}else vur=null;for(const i of odak)st[i*4+2]=(!vur||vur.has(i)?1:.13);yukle(bS,st);bagyaz();solgun();aks=Math.max(aks,now()+(vur?8:1.5));iste()},
  komsu(id){const i=ix.get(id),s=new Set([id]);for(const e of kenar){if(e.a==i)s.add(N[e.b][0]);if(e.b==i)s.add(N[e.a][0])}return[...s]},
  sifirla(){izBit();if(T1==0&&T==0)return;sonU=null;git(0,1.1/A.hiz);ov.replaceChildren();etk=[];setTimeout(()=>{if(T1==0){kur(null);yukle(bS,st);iste()}},1150/A.hiz)},
  boyut(){boyut();adla()},isaretle(ids){izBit();bitir();kilsil();const a=A.ara;A.ara='';esl=ids?new Set(ids.map(x=>ix.get(x)).filter(i=>i!=null)):null;for(let i=0;i<np;i++){st[i*4]=boy(i);if(!odak.includes(i))st[i*4+2]=bas(i)}yukle(bS,st);boyut();adla();if(ids)api.parla(ids);if(!ids&&a)api.ayar({ara:a})},groups:G.groups,renk:RENK,durum:()=>({T,q,fps:fps?1000/fps:0,odak:odak.length}),atiflar:()=>odak.filter(i=>st[i*4+1]==3).map(i=>N[i][0])};
 const bul=(x,y)=>{let b=-1,m=T>.5?20:9;const k=T>.5?odak:null;for(let j=0;j<(k?k.length:np);j++){const i=k?k[j]:j;if(!k&&(st[i*4+2]<.05||esl&&!esl.has(i)))continue;const z=k?5:16,d=Math.hypot(pos[i*4]+(pos[i*4+2]-pos[i*4])*T+hx*col[i*4+3]*z-x,pos[i*4+1]+(pos[i*4+3]-pos[i*4+1])*T+hy*col[i*4+3]*z-y);if(d<m){m=d;b=i}}return b};
 const ip=document.createElement('div');ip.className='hr-ip';ip.hidden=true;kok.append(ip);
 kok.addEventListener('pointermove',e=>{const b=kok.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;if(!hareketsiz.matches&&e.pointerType=='mouse'){mx=-(x/W-.5)*2;my=-(y/H-.5)*2;iste()}if(e.target.closest?.('.yan,.kil')){ip.hidden=true;return}const i=bul(x,y);if(i<0||st[i*4+1]==3&&T>.5){ip.hidden=true;cv.style.cursor='';return}ip.textContent=N[i][2]+(N[i][4]?` (${N[i][4]})`:'');ip.hidden=false;ip.style.left=Math.min(x+14,W-270)+'px';ip.style.top=Math.min(y+14,H-80)+'px';cv.style.cursor='pointer'});
 kok.addEventListener('pointerleave',()=>{ip.hidden=true});cv.addEventListener('click',e=>{const b=kok.getBoundingClientRect(),i=bul(e.clientX-b.left,e.clientY-b.top);opt.onPick?.(i<0?null:bilgi(i))});
 const izle_=new ResizeObserver(()=>{if(Math.abs(kok.offsetWidth-W)+Math.abs(kok.offsetHeight-H)>1){boyut();adla()}});izle_.observe(kok);
 api.kapat=()=>{kapali=true;sonlu.abort();clearTimeout(zam);kilsil();izle_.disconnect();cancelAnimationFrame(ciz);kok.replaceChildren();gl.getExtension('WEBGL_lose_context')?.loseContext()};
 boyut();yukle(bS,st);return api}
