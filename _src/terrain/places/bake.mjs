// node --max-old-space-size=3500 bake.mjs <участок>  → work/<имя>.H (высоты сетки, м), .alb .nx .nz .hor .ao (карты N×N)
import fs from 'node:fs'; import sharp from 'sharp'; import { C as CF } from './config.mjs';
const G='./work/',name=process.argv[2],Q=CF[name],N=Q.N,t0=Date.now(),log=s=>console.log(((Date.now()-t0)/1000).toFixed(0)+'с',s);
const F=f=>{const b=fs.readFileSync(G+f);return new Float32Array(b.buffer,b.byteOffset,b.length/4)},J=n=>JSON.parse(fs.readFileSync(G+n+'.json')); const M=J(name),S=M.N,D=F(name+'.dem'),km=M.km,cell=km*1000/N,m=km*1000/(S-1),K=Q.kind;
for(let i=0;i<D.length;i++)D[i]*=Q.ys;
const ss=(a,b,v)=>{const t=v<=a?0:v>=b?1:(v-a)/(b-a);return t*t*(3-2*t)}; const sd=(a,b,v)=>1-ss(b,a,v); const cl=(v,a,b)=>v<a?a:v>b?b:v;
const blur=(A,w,h,r)=>{r=Math.max(1,Math.round(r));const B=new Float32Array(A.length);for(let p=0;p<2;p++){for(let j=0;j<h;j++){let s=0;const o=j*w;for(let i=-r;i<=r;i++)s+=A[o+cl(i,0,w-1)];for(let i=0;i<w;i++){B[o+i]=s/(2*r+1);s+=A[o+Math.min(w-1,i+r+1)]-A[o+Math.max(0,i-r)];}}
 for(let i=0;i<w;i++){let s=0;for(let j=-r;j<=r;j++)s+=B[cl(j,0,h-1)*w+i];for(let j=0;j<h;j++){A[j*w+i]=s/(2*r+1);s+=B[Math.min(h-1,j+r+1)*w+i]-B[Math.max(0,j-r)*w+i];}}}return A;};
const hash=(x,y)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296};
const vn=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);return(hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b};
const rdg=(x,y)=>1-Math.abs(vn(x,y)*2-1)*2;
// ---------- 1. снимок: убрать дымку и бывший свет, на четверть размера — местные «тёмный» и «светлый» цвета
const raw=fs.readFileSync(G+name+'.s2'),U=new Uint16Array(raw.buffer,raw.byteOffset,raw.length/2); if(U.length!==N*N*3)throw new Error('снимок '+M.P);
const haze=Q.haze||[0,1,2].map(c=>{const h=new Uint32Array(4096);let n=0;for(let o=c;o<U.length;o+=3*7){if(!U[o])continue;h[Math.min(4095,U[o]>>2)]++;n++;}let q=0,i=0;while(q<n*.004)q+=h[i++];return i*4*.75;}); log('дымка '+haze.map(v=>v|0));
const at=(H,x,z)=>{const u=cl(x,0,S-1.001),v=cl(z,0,S-1.001),i=u|0,j=v|0,a=u-i,b=v-j,o=j*S+i;return(H[o]*(1-a)+H[o+1]*a)*(1-b)+(H[o+S]*(1-a)+H[o+S+1]*a)*b},kS=(S-1)/N;
const n4=N>>2,c4=cell*4,h4=new Float32Array(n4*n4);for(let j=0;j<n4;j++)for(let i=0;i<n4;i++)h4[j*n4+i]=at(D,(i*4+2)*kS,(j*4+2)*kS)/Q.ys; blur(h4,n4,n4,18/c4);
const la=Q.s2[0]*Math.PI/180,le=Q.s2[1]*Math.PI/180,Lx=Math.sin(la)*Math.cos(le),Lz=-Math.cos(la)*Math.cos(le),Ly=Math.sin(le),amb=Q.s2[1]<25?.45:.3; const dl4=new Float32Array(n4*n4);
for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){const a=j*n4+Math.max(0,i-1),b=j*n4+Math.min(n4-1,i+1),c=Math.max(0,j-1)*n4+i,d=Math.min(n4-1,j+1)*n4+i,gx=(h4[b]-h4[a])/(2*c4),gz=(h4[d]-h4[c])/(2*c4),l=Math.hypot(gx,gz,1);dl4[j*n4+i]=cl(amb+(1-amb)*Math.max(0,(-gx*Lx-gz*Lz+Ly)/l)/Ly,.5,1.45);}
const b4=(A,i,j)=>{const u=cl((i+.5)/4-.5,0,n4-1.001),v=cl((j+.5)/4-.5,0,n4-1.001),a=u|0,b=v|0,e=u-a,f=v-b,p=b*n4+a;return(A[p]*(1-e)+A[p+1]*e)*(1-f)+(A[p+n4]*(1-e)+A[p+n4+1]*e)*f};
const rgb4=[0,1,2].map(()=>new Float32Array(n4*n4)),L4=new Float32Array(n4*n4); for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){const o=j*n4+i;for(let c=0;c<3;c++){let q=0;for(let a=0;a<4;a++)for(let b=0;b<4;b++)q+=U[((j*4+a)*N+i*4+b)*3+c];rgb4[c][o]=Math.max(20,q/16-haze[c])/10000/dl4[o];}L4[o]=(rgb4[0][o]+rgb4[1][o]+rgb4[2][o])/3;}
const R1=cl(34/c4,1.2,9),mean=blur(Float32Array.from(L4),n4,n4,R1*1.6),dev=Float32Array.from(L4);for(let o=0;o<dev.length;o++)dev[o]=Math.abs(L4[o]-mean[o]);blur(dev,n4,n4,R1*1.6);
const two=side=>{const w=new Float32Array(n4*n4),P=[0,1,2].map(()=>new Float32Array(n4*n4));for(let o=0;o<w.length;o++){const z=(L4[o]-mean[o])/(dev[o]+1e-4)*side;w[o]=ss(-.1,1.1,z)+.002;for(let c=0;c<3;c++)P[c][o]=rgb4[c][o]*w[o];}blur(w,n4,n4,R1);P.forEach(p=>{blur(p,n4,n4,R1);for(let o=0;o<w.length;o++)p[o]/=w[o];});return P;}; const Dk=two(-1),Br=two(1); log('цвета мест');
// ---------- 2. рельеф: промоины, гребни, скалы
const H=new Float32Array(S*S);H.set(D); const B=blur(Float32Array.from(D),S,S,45/m); const veg4=new Float32Array(n4*n4);for(let o=0;o<veg4.length;o++){const r=rgb4[0][o],g=rgb4[1][o],b=rgb4[2][o];veg4[o]=ss(.0,.22,(g-Math.max(r*1.02,b))/(g+.004));} blur(veg4,n4,n4,1);
const snw4=new Float32Array(n4*n4);for(let o=0;o<snw4.length;o++){const r=rgb4[0][o],g=rgb4[1][o],b=rgb4[2][o],mx=Math.max(r,g,b);snw4[o]=ss(.22,.42,g)*(1-ss(.25,.5,(mx-Math.min(r,g,b))/mx));}
const sea=K==='tundra'?1:0, lake=name==='bai'?456*Q.ys:-1;
{ const E=new Float32Array(257);for(let i=0;i<257;i++)E[i]=Math.exp(-2*i/32); const LAM=[230,110,52,25,12.5],AMP=[.05,.048,.042,.034,.026],ero=Q.ero;
 if(ero>0)for(let j=1;j<S-1;j++){for(let i=1;i<S-1;i++){const o=j*S+i,h0=D[o];if(sea&&h0<.6*Q.ys)continue;if(lake>0&&h0<lake+2)continue; const gx=(B[o+1]-B[o-1])/(2*m),gz=(B[o+S]-B[o-S])/(2*m),g=Math.hypot(gx,gz),x=i*m,z=j*m; const vg=b4(veg4,i,j),sn=K==='tundra'?0:b4(snw4,i,j);
  const rock=K==='green'?(.35+.65*(1-vg))*ss(.16,.6,g):K==='tundra'?ss(.05,.3,g):(1-sn*.8)*ss(.22,.65,g); let h=h0+(h0-B[o])*.5*ss(.2,.7,g)*(1-sn*.5); const amp=(rock+.04*ss(.12,.4,g))*ero;
  if(amp>.012){let dx=-gz,dz=gx;const gl=Math.max(.2,Math.hypot(dx,dz));dx/=gl;dz/=gl;dx*=Math.min(1.3,.6+gl*.6);dz*=Math.min(1.3,.6+gl*.6);let ax=0,az=0,sum=0;
   for(let q=0;q<LAM.length;q++){if(LAM[q]<m*3.2)break;const L=LAM[q]*1.3,px=x/L+q*17.3,pz=z/L+q*9.1,ix=Math.floor(px),iz=Math.floor(pz),fx=px-ix,fz=pz-iz,ddx=dx+ax,ddz=dz+az;let va=0,vx=0,vz=0,wt=0;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const hx=hash(ix+a+q*71,iz+b),hz=hash(ix+a,iz+b+q*37+911),ex=fx-a-hx*.9,ez=fz-b-hz*.9,d=ex*ex+ez*ez;if(d>=8)continue;const w=E[(d*32)|0];wt+=w;const ph=(ex*ddx+ez*ddz)*6.2831853;va+=Math.cos(ph)*w;const s_=Math.sin(ph)*w;vx-=s_*ddx;vz-=s_*ddz;}
    va/=wt;vx/=wt;vz/=wt;const u_=Math.max(.0004,(1-va)/2),r_=Math.sqrt(u_),k_=.5/Math.max(.12,r_);va=1.1-2*r_;vx*=k_;vz*=k_;sum+=va*AMP[q]*LAM[q];ax+=-vz*.45*(q?1:1.2);az+=vx*.45*(q?1:1.2);}
   h+=sum*amp*Q.ys; if(m<13&&K!=='green'){const st=K==='tundra'?1:ss(.45,1.1,g),wx=x+(vn(x/90,z/90)-.5)*60,wz=z+(vn(x/90+40,z/90)-.5)*60;h+=amp*st*Q.ys*((m<17?rdg(wx/64+3,wz/64-3)*4.2:0)+(m<9?rdg(wx/33+11,wz/33-11)*2.8:0)+(m<5?rdg(wx/17+23,wz/17-23)*1.7:0)+(m<3.4?rdg(wx/10.5+41,wz/10.5-41)*1.:0));}}
  H[o]=h;} if(j%1024===0)log('рельеф '+j);} }
// тундра: снег заполняет впадины, скала торчит
let rockH=null; if(K==='tundra'&&Q.ero>0){ rockH=new Float32Array(S*S); const sm=blur(Float32Array.from(H),S,S,13/m); for(let o=0;o<S*S;o++){const d=H[o]-(sm[o]+.35*Q.ys);rockH[o]=d;const k=1.1*Q.ys,e=cl(.5+.5*d/k,0,1);if(D[o]>.6*Q.ys)H[o]=(sm[o]+.35*Q.ys)*(1-e)+H[o]*e+k*e*(1-e)*.6;} }
{const T=m*2.6*Q.ys;for(let p=0;p<2;p++)for(let j=1;j<S-1;j++)for(let i=1;i<S-1;i++){const o=j*S+i,q=Math.min(H[o-1],H[o+1],H[o-S],H[o+S]);if(H[o]-q>T)H[o]=q+T;}}
// край воды: берег крутой и с мелкими заливами
if(sea)for(let j=0;j<S;j++)for(let i=0;i<S;i++){const o=j*S+i;if(D[o]<.5)H[o]=Math.min(H[o],-3-3*vn(i*m/40,j*m/40));else H[o]=Math.max(H[o],1.2+vn(i*m/18,j*m/18)*2.2);}
if(lake>0)for(let o=0;o<S*S;o++)if(D[o]<lake+1)H[o]=lake-14; // лёд рисует сама сцена
fs.writeFileSync(G+name+'.H',Buffer.from(H.buffer)); log('рельеф готов');
const hc=new Float32Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++)hc[j*N+i]=at(H,(i+.5)*kS,(j+.5)*kS);
// ---------- 3. цвет: чёткие края пятен вместо размытых, тон камня, снег, кроны
const cv=blur(Float32Array.from(hc),N,N,Math.max(2,20/cell));for(let o=0;o<N*N;o++)cv[o]-=hc[o]; const cvK=1/Math.max(1.2,cell*.35)/Q.ys;
const alb=Buffer.alloc(N*N*3),enc=v=>cl(Math.round(255*Math.pow(cl(v,0,1),1/2.2)),0,255); const crown=K==='green'&&cell<4?new Float32Array(N*N):null, tint=crown?new Uint8Array(N*N):null, dens=crown?new Float32Array(N*N):null;
// вода под нарисованным льдом и морем: ровный цвет, чтобы не тратить на неё вес файла
let wet=null; if(sea||lake>0){const lv=sea?.5:lake+1;wet=new Uint8Array(N*N);const r=5;for(let j=0;j<N;j++)for(let i=0;i<N;i++){const p=(x,y)=>D[cl(Math.round(y*kS),0,S-1)*S+cl(Math.round(x*kS),0,S-1)]<lv;wet[j*N+i]=p(i,j)&&p(i-r,j)&&p(i+r,j)&&p(i,j-r)&&p(i,j+r)&&p(i-r,j-r)&&p(i+r,j+r)&&p(i+r,j-r)&&p(i-r,j+r)?1:0;}}
const col=[0,0,0],cD=[0,0,0],cB=[0,0,0]; const oct=[14,6.6,3.1].map(v=>Math.max(v,cell*1.6)); const rockSea=[.105,.098,.092];
const slopeAt=(i,j)=>{const a=j*N+Math.max(0,i-1),b=j*N+Math.min(N-1,i+1),c=Math.max(0,j-1)*N+i,d=Math.min(N-1,j+1)*N+i;return Math.hypot((hc[b]-hc[a])/(2*cell),(hc[d]-hc[c])/(2*cell))/Q.ys};
for(let j=0;j<N;j++){for(let i=0;i<N;i++){const o=j*N+i,X=i*cell,Z=j*cell; const dl=b4(dl4,i,j); let LD=0,LB=0,L=0;for(let c=0;c<3;c++){cD[c]=b4(Dk[c],i,j);cB[c]=b4(Br[c],i,j);col[c]=Math.max(20,U[o*3+c]-haze[c])/10000/dl;LD+=cD[c];LB+=cB[c];L+=col[c];}
 const n1=(vn(X/oct[0]+4,Z/oct[0])-.5)*.5+(vn(X/oct[1],Z/oct[1]+6)-.5)*.42+(vn(X/oct[2]+8,Z/oct[2])-.5)*.34; const st=slopeAt(i,j),cc=cl(cv[o]*cvK,-1,1); let t=cl((L-LD)/(LB-LD+1e-4),-.3,1.3); const vg=b4(veg4,i,j); const sharpK=ss(.04,.2,(LB-LD)/(LB+LD+1e-4));
 t+=n1*.95-cc*.22*(K==='green'?1:-1)*(1-.3*vg); const t2=ss(.3,.7,t); for(let c=0;c<3;c++){const q=cD[c]+(cB[c]-cD[c])*t2;col[c]=col[c]+(q-col[c])*(.35+.5*sharpK);}
 const tone=(1+(vn(X/9+3,Z/9)-.5)*.22+(vn(X/70,Z/23)-.5)*.14+n1*.22)*(1-cl(cv[o]*cvK*.3,-.2,.28));
 if(K==='green'){ const dk=cl(1-t2,0,1); if(crown){tint[o]=0;const th=ss(.44,.62,vn(X/150+7,Z/150)*.55+vn(X/52,Z/52+9)*.45+dk*.16);dens[o]=vg*(.05+.5*th+.6*dk)*(1-ss(.8,1.2,st));} for(let c=0;c<3;c++)col[c]*=tone; const bare=(1-vg)*ss(.5,.95,st);for(let c=0;c<3;c++)col[c]*=1-bare*.25; }
 else if(K==='tundra'){ const base=b4(rgb4[1],i,j); let r=0; if(rockH){const u=cl((i+.5)*kS,0,S-1)|0,v=cl((j+.5)*kS,0,S-1)|0,d=rockH[v*S+u]/Q.ys; r=ss(.25,1.25,d+n1*1.9-.4+ss(.5,.95,st)*1.2+ss(.52,.3,base)*.7);} else r=ss(.45,.75,st*1.2+n1*.8+ss(.5,.3,base)*.35); if(hc[o]<2.5*Q.ys)r=Math.max(r,ss(2.6,1.2,hc[o]/Q.ys)); const sn=(.80+n1*.07+(vn(X/60,Z/17)-.5)*.07)*(1-cl(cc,-.3,.5)*.1); const v1=.8+.5*vn(X/23+9,Z/23); for(let c=0;c<3;c++)col[c]=rockSea[c]*tone*v1*r+sn*[.975,.99,1.02][c]*(1-r); }
 else { const sn=b4(snw4,i,j); for(let c=0;c<3;c++)col[c]*=1+(tone-1)*(1-.75*sn); }
 if(wet&&wet[o]){col[0]=.12;col[1]=.13;col[2]=.14;} for(let c=0;c<3;c++)alb[o*3+c]=enc(col[c]);} if(j%1024===0)log('цвет '+j);}
// кроны: каменная берёза и ольховник — купола 3–11 м, трава между ними
if(crown){ const put=(cs,rmin,rmax,hmin,hmax,seed,ds)=>{const g=Math.floor(N*cell/cs);for(let b=0;b<g;b++)for(let a=0;a<g;a++){const u=hash(a+seed,b),v=hash(a,b+seed*3),w=hash(a+seed*7,b+5),x=(a-.2+1.4*u)*cs/cell,z=(b-.2+1.4*v)*cs/cell,io=cl(z|0,0,N-1)*N+cl(x|0,0,N-1);if(w>dens[io]*ds*(.55+.9*vn(x*cell/21+seed,z*cell/21)))continue;const k=hash(a+3,b+seed),R_=(rmin+(rmax-rmin)*k*k)/cell,h=hmin+(hmax-hmin)*k;const x0=Math.max(0,Math.floor(x-R_)),x1=Math.min(N-1,Math.ceil(x+R_)),z0=Math.max(0,Math.floor(z-R_)),z1=Math.min(N-1,Math.ceil(z+R_));const tn=1+(hash(a+11,b+seed)*254|0);
  for(let q=z0;q<=z1;q++)for(let p=x0;p<=x1;p++){const d=((p+.5-x)**2+(q+.5-z)**2)/(R_*R_);if(d>=1)continue;const y=h*Math.sqrt(1-d)*(.82+.36*hash(p,q));const e=q*N+p;if(y>crown[e]){crown[e]=y;tint[e]=tn;}}}}; put(4.6,1.5,2.9,.7,1.9,71,.75);put(8.5,2.6,5.4,2.4,5.6,13,1.0);log('кроны');
 for(let o=0;o<N*N;o++)if(tint[o]){const t=tint[o]/255,y=t>.86?1:0,k=.72+.5*((t*7.3)%1);const r=Math.pow(alb[o*3]/255,2.2),g=Math.pow(alb[o*3+1]/255,2.2),b=Math.pow(alb[o*3+2]/255,2.2);alb[o*3]=enc((r*k)*(y?1.5:.92));alb[o*3+1]=enc(g*k*(y?1.12:1));alb[o*3+2]=enc(b*k*(y?.8:.85));}
 const cr=Buffer.alloc(N*N);for(let o=0;o<N*N;o++)cr[o]=Math.min(255,Math.round(crown[o]/7*255));fs.writeFileSync(G+name+'.cr',cr); }
else if(K==='green'&&cell<20)for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*N+i;hc[o]+=b4(veg4,i,j)*(vn(i*.9,j*.9)*.6+vn(i*.43,j*.43+7)*.6)*cell*.28;}
fs.writeFileSync(G+name+'.alb',alb); log('цвет готов');
// ---------- 4. нормали
const nx=Buffer.alloc(N*N),nz=Buffer.alloc(N*N),ny=new Float32Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*N+i,a=j*N+Math.max(0,i-1),b=j*N+Math.min(N-1,i+1),c=Math.max(0,j-1)*N+i,d=Math.min(N-1,j+1)*N+i,gx=(hc[b]-hc[a])/(2*cell),gz=(hc[d]-hc[c])/(2*cell),l=Math.hypot(gx,gz,1);nx[o]=cl(Math.round(127.5-gx/l*127),0,255);nz[o]=cl(Math.round(127.5-gz/l*127),0,255);ny[o]=1/l;}
if(wet)for(let o=0;o<N*N;o++)if(wet[o])nx[o]=nz[o]=128;fs.writeFileSync(G+name+'.nx',nx);fs.writeFileSync(G+name+'.nz',nz); log('нормали');
// ---------- 5. тени от солнца и рассеянный свет
const far=(Q.far||[]).map(n=>{const q=J(n),d=F(n+'.dem');for(let i=0;i<d.length;i++)d[i]*=Q.ys;return{...q,D:d}}); const fs_=(x,z)=>{for(const q of far){const u=((x-q.cx)/q.km+.5)*(q.N-1),v=((z-q.cz)/q.km+.5)*(q.N-1);if(u<0||v<0||u>=q.N-1||v>=q.N-1)continue;const i=u|0,j=v|0,a=u-i,b=v-j,o=j*q.N+i;return(q.D[o]*(1-a)+q.D[o+1]*a)*(1-b)+(q.D[o+q.N]*(1-a)+q.D[o+q.N+1]*a)*b}return null};
const ground=crown?Float32Array.from(hc):hc;if(crown)for(let o=0;o<N*N;o++)hc[o]+=crown[o]*Q.ys*.9;
const az=Q.az*Math.PI/180,sx=Math.sin(az),sz=-Math.cos(az),hor=Buffer.alloc(N*N),steps=[],mh=Q.maxH*Q.ys;for(let d=cell*1.5;d<45000;d*=d<400?1.08:1.04)steps.push(d);
for(let j=0;j<N;j++){for(let i=0;i<N;i++){const o=j*N+i,h=hc[o]+.4;if(wet&&wet[o]){hor[o]=0;continue;}let t=-.08;for(let q=0;q<steps.length;q++){const d=steps[q],u=i+sx*d/cell,v=j+sz*d/cell;let g;if(u>=0&&v>=0&&u<N-1&&v<N-1){const a=u|0,b=v|0,e=u-a,f=v-b,p=b*N+a;g=(hc[p]*(1-e)+hc[p+1]*e)*(1-f)+(hc[p+N]*(1-e)+hc[p+N+1]*e)*f;}else{g=fs_(M.cx+((u+.5)/N-.5)*km,M.cz+((v+.5)/N-.5)*km);if(g===null)break;}const a=(g-h-d*d*6.8e-8)/d;if(a>t)t=a;if((mh-h)/d<t)break;}hor[o]=cl(Math.round((Math.atan(t)*57.2958-Q.hr[0])/(Q.hr[1]-Q.hr[0])*255),0,255);}if(j%1024===0)log('тени '+j);}
fs.writeFileSync(G+name+'.hor',hor);if(crown)hc.set(ground);
for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){let q=0;for(let a=0;a<4;a++)for(let b=0;b<4;b++)q+=hc[(j*4+a)*N+i*4+b];h4[j*n4+i]=q/16;}
const ao=new Float32Array(n4*n4),DR=[...Array(12)].map((_,q)=>[Math.cos(q*Math.PI/6+.2),Math.sin(q*Math.PI/6+.2)]);for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){const h=h4[j*n4+i];let q=0;for(const[dx,dz]of DR){let mx=0;for(let d=1;d<n4/5;d*=1.5){const u=Math.round(i+dx*d),v=Math.round(j+dz*d);if(u<0||v<0||u>=n4||v>=n4)break;const a=(h4[v*n4+u]-h)/(d*c4);if(a>mx)mx=a;}q+=1/(1+mx*mx);}ao[j*n4+i]=q/12;}
const c2=blur(Float32Array.from(hc),N,N,Math.max(2,16/cell));const ck=cvK*.22;const aoB=Buffer.alloc(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*N+i;aoB[o]=cl(Math.round(255*b4(ao,i,j)*(1-cl((c2[o]-hc[o])*ck,-.12,.42))),0,255);}
fs.writeFileSync(G+name+'.ao',aoB);log('готово');
{const q=1100,[ox,oy,z]=Q.view,v=Buffer.alloc(q*q*3),el=(K==='tundra'?14:K==='green'?13:Q.az===128?20:8)*Math.PI/180,ed=el*57.3;for(let j=0;j<q;j++)for(let i=0;i<q;i++){const o=Math.min(N-1,oy+(j*z|0))*N+Math.min(N-1,ox+(i*z|0)),a=nx[o]/127.5-1,b=nz[o]/127.5-1,dif=Math.max(0,(a*sx+b*sz)*Math.cos(el)+ny[o]*Math.sin(el)),lit=ss(-.5,.6,ed-(hor[o]/255*(Q.hr[1]-Q.hr[0])+Q.hr[0]));for(let c=0;c<3;c++){const al=Math.pow(alb[o*3+c]/255,2.2);v[(j*q+i)*3+c]=enc(al*(dif*lit*[3.6,2.7,1.9][c]+[.3,.38,.5][c]*aoB[o]/255)*(K==='tundra'?.7:1.5));}}
await sharp(v,{raw:{width:q,height:q,channels:3}}).jpeg({quality:90}).toFile(G+name+'.bake.jpg');}
