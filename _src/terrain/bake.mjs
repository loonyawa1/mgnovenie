// node bake.mjs <mtn|mid> <N> <солнце аз> [сила эрозии]  → geo/<name>.H (float32 N×N), .alb (u8 N×N×3), .nx/.nz/.hor/.ao (u8 N×N)
import fs from 'node:fs'; import sharp from 'sharp';
const G='./work/'; const [name,N_,az_,ero_]=process.argv.slice(2); const N=+N_,ero=+(ero_??1); const t0=Date.now(),log=s=>console.log(((Date.now()-t0)/1000).toFixed(0)+'с',s);
const F=f=>{const b=fs.readFileSync(G+f);return new Float32Array(b.buffer,b.byteOffset,b.length/4)}; const J=n=>JSON.parse(fs.readFileSync(G+n+'.json'));
const M=J(name),S=M.N,D=F(name+'.dem'),km=M.km,cell=km*1000/N; // высоты S×S по узлам, карты N×N по центрам
const ss=(a,b,v)=>{const t=v<=a?0:v>=b?1:(v-a)/(b-a);return t*t*(3-2*t)}; const cl=(v,a,b)=>v<a?a:v>b?b:v;
const blur=(A,w,h,r)=>{ // три прохода «ящиком» ≈ гаусс
 const B=new Float32Array(A.length); for(let p=0;p<2;p++){ for(let j=0;j<h;j++){let s=0;const o=j*w;for(let i=-r;i<=r;i++)s+=A[o+cl(i,0,w-1)];for(let i=0;i<w;i++){B[o+i]=s/(2*r+1);s+=A[o+Math.min(w-1,i+r+1)]-A[o+Math.max(0,i-r)];}}
  for(let i=0;i<w;i++){let s=0;for(let j=-r;j<=r;j++)s+=B[cl(j,0,h-1)*w+i];for(let j=0;j<h;j++){A[j*w+i]=s/(2*r+1);s+=B[Math.min(h-1,j+r+1)*w+i]-B[Math.max(0,j-r)*w+i];}} } return A;};
const hash=(x,y)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263);h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296};
const vn=(x,y)=>{const i=Math.floor(x),j=Math.floor(y);let a=x-i,b=y-j;a=a*a*(3-2*a);b=b*b*(3-2*b);return(hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b};
// ---------- 1. снег и скалы по снимку
const b2=fs.readFileSync(G+name+'.s2'),P=M.P,U=new Uint16Array(b2.buffer,b2.byteOffset,b2.length/2); if(P!==N)throw new Error('снимок '+P);
let s=new Float32Array(N*N),miss=0; for(let o=0;o<N*N;o++){const r=U[o*3],g=U[o*3+1],b=U[o*3+2]; if(!g&&!r){s[o]=-1;miss++;continue} const sat=(Math.max(r,g,b)-Math.min(r,g,b))/Math.max(r,g,b,1); s[o]=ss(2200,5200,g)*(1-ss(.32,.6,sat)*.9);} log('без снимка '+(miss/N/N*100).toFixed(1)+'%');
// ---------- 2. рельеф: поднять резкость гребней и добавить кулуары вдоль стока
const H=new Float32Array(S*S); H.set(D); const m=km*1000/(S-1);
if(ero>0){ const R=Math.round(45/m); const B=blur(Float32Array.from(D),S,S,R); const Gm=new Float32Array(S*S);
 for(let j=1;j<S-1;j++)for(let i=1;i<S-1;i++){const o=j*S+i;const gx=(B[o+1]-B[o-1])/(2*m),gz=(B[o+S]-B[o-S])/(2*m);Gm[o]=Math.hypot(gx,gz);}
 log('наклоны'); const E=new Float32Array(257);for(let i=0;i<257;i++)E[i]=Math.exp(-2*i/32);
 const LAM=[230,110,52,25],AMP=[.05,.048,.042,.034];
 for(let j=1;j<S-1;j++){ for(let i=1;i<S-1;i++){ const o=j*S+i,g=Gm[o]; const si=Math.min(N-1,i),sj=Math.min(N-1,j); let sn=s[sj*N+si]; if(sn<0)sn=ss(3000,3600,D[o]);
  const sharp_=(D[o]-B[o]); const rock=(1-sn*.82)*ss(.3,.75,g); let h=D[o]+sharp_*.55*ss(.25,.8,g)*(1-sn*.5);
  const amp=(rock+.05*ss(.15,.5,g))*ero; if(amp>.012){ const x=i*m,z=j*m; let dx=-(B[o+S]-B[o-S])/(2*m),dz=(B[o+1]-B[o-1])/(2*m); const gl=Math.max(.25,Math.hypot(dx,dz)); dx/=gl;dz/=gl; dx*=Math.min(1.3,.6+gl*.6);dz*=Math.min(1.3,.6+gl*.6); let ax=0,az=0,sum=0;
   for(let q=0;q<LAM.length;q++){ if(LAM[q]<m*3.2)break; const L=LAM[q]*1.3,px=x/L+q*17.3,pz=z/L+q*9.1,ix=Math.floor(px),iz=Math.floor(pz),fx=px-ix,fz=pz-iz,ddx=dx+ax,ddz=dz+az; let va=0,vx=0,vz=0,wt=0;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const hx=hash(ix+a+q*71,iz+b),hz=hash(ix+a,iz+b+q*37+911);const ex=fx-a-hx*.9+.0,ez=fz-b-hz*.9; const d=ex*ex+ez*ez; if(d>=8)continue; const w=E[(d*32)|0]; wt+=w; const ph=(ex*ddx+ez*ddz)*6.2831853; va+=Math.cos(ph)*w; const sn_=Math.sin(ph)*w; vx-=sn_*ddx;vz-=sn_*ddz;}
    va/=wt;vx/=wt;vz/=wt; const u_=Math.max(.0004,(1-va)/2),r_=Math.sqrt(u_),k_=.5/Math.max(.12,r_); va=1.1-2*r_; vx*=k_;vz*=k_; sum+=va*AMP[q]*LAM[q]; // следующий слой ветвится от склонов предыдущего
    ax+=-vz*.45*(q?1:1.2);az+=vx*.45*(q?1:1.2); }
   h+=sum*amp; // изломы скал
   if(m<9){ const st2=ss(.45,1.1,g); const wx=x+(vn(x/90,z/90)-.5)*60,wz=z+(vn(x/90+40,z/90)-.5)*60; const rg=(L,s0)=>{const a=vn(wx/L+s0,wz/L-s0)*2-1;return 1-Math.abs(a)*2}; h+=amp*st2*(rg(64,3)*4.2+rg(33,11)*2.8+rg(17,23)*1.7+rg(10.5,41)*1.0); } }
  else h+=(vn(i*m/60,j*m/60)-.5)*.8*ss(.02,.2,g);
  H[o]=h; } if(j%1024===0)log('эрозия '+j); }
 // лёгкая осыпь: срезаем невозможные иглы
 for(let p=0;p<2;p++){const T=m*2.6;for(let j=1;j<S-1;j++)for(let i=1;i<S-1;i++){const o=j*S+i;const q=Math.min(H[o-1],H[o+1],H[o-S],H[o+S]);if(H[o]-q>T)H[o]=q+T;}} }
fs.writeFileSync(G+name+'.H',Buffer.from(H.buffer)); log('рельеф');
// ---------- 3. нормали и местная вогнутость
const at=(x,z)=>{const u=cl(x,0,S-1.001),v=cl(z,0,S-1.001),i=u|0,j=v|0,a=u-i,b=v-j,o=j*S+i;return(H[o]*(1-a)+H[o+1]*a)*(1-b)+(H[o+S]*(1-a)+H[o+S+1]*a)*b}; const k=(S-1)/N;
const hc=new Float32Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++)hc[j*N+i]=at((i+.5)*k,(j+.5)*k);
const nx=Buffer.alloc(N*N),nz=Buffer.alloc(N*N),ny=new Float32Array(N*N); for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*N+i,a=j*N+Math.max(0,i-1),b=j*N+Math.min(N-1,i+1),c=Math.max(0,j-1)*N+i,d=Math.min(N-1,j+1)*N+i;const gx=(hc[b]-hc[a])/(2*cell),gz=(hc[d]-hc[c])/(2*cell),l=Math.hypot(gx,gz,1);nx[o]=cl(Math.round(127.5-gx/l*127),0,255);nz[o]=cl(Math.round(127.5-gz/l*127),0,255);ny[o]=1/l;}
fs.writeFileSync(G+name+'.nx',nx);fs.writeFileSync(G+name+'.nz',nz); log('нормали');
const cv=blur(Float32Array.from(hc),N,N,Math.max(2,Math.round(22/cell)));for(let o=0;o<N*N;o++)cv[o]=(cv[o]-hc[o]); // >0 ложбина
// ---------- 4. цвет
// бывший свет на снимке: солнце аз 145, выс 66
const la=145*Math.PI/180,le=66*Math.PI/180,Lx=Math.sin(la)*Math.cos(le),Lz=-Math.cos(la)*Math.cos(le),Ly=Math.sin(le); const bd=blur(Float32Array.from(hc),N,N,Math.max(1,Math.round(12/cell)));
const del=o=>{const j=o/N|0,i=o-j*N,a=j*N+Math.max(0,i-2),b=j*N+Math.min(N-1,i+2),c=Math.max(0,j-2)*N+i,d=Math.min(N-1,j+2)*N+i;const gx=(bd[b]-bd[a])/(4*cell),gz=(bd[d]-bd[c])/(4*cell),l=Math.hypot(gx,gz,1);return cl((.28+.72*Math.max(0,(-gx*Lx-gz*Lz+Ly)/l)/Ly),.5,1.25)};
// цвет камня без снега: взвешенное размытие по нескольким масштабам
const w=new Float32Array(N*N),C=[0,1,2].map(()=>new Float32Array(N*N)); const bins=[...Array(64)].map(()=>[0,0,0,0]);
for(let o=0;o<N*N;o++){ if(s[o]<0)continue; const q=Math.pow(1-s[o],4)*(s[o]<.5?1:0); const dl=del(o); w[o]=q+1e-7; for(let c=0;c<3;c++){const v=U[o*3+c]/10000/dl;C[c][o]=v*w[o];} const B=bins[cl(hc[o]/100|0,0,63)]; B[3]+=q;for(let c=0;c<3;c++)B[c]+=U[o*3+c]/10000*q; }
for(let i=1;i<64;i++)if(bins[i][3]<50)bins[i]=bins[i-1].slice(); log('цвет: сбор');
const w0=Float32Array.from(w),C0=C.map(c=>Float32Array.from(c)); const rr=Math.max(2,Math.round(40/cell)); blur(w,N,N,rr);C.forEach(c=>blur(c,N,N,rr)); const w2=Float32Array.from(w),C2=C.map(c=>Float32Array.from(c)); blur(w2,N,N,rr*5);C2.forEach(c=>blur(c,N,N,rr*5)); log('цвет: камень');
const sb=Float32Array.from(s);for(let o=0;o<N*N;o++)if(sb[o]<0)sb[o]=ss(2900,3500,hc[o]+(ny[o]-.75)*900+(vn((o%N)*cell/300,(o/N|0)*cell/300)-.5)*700); const s1=blur(Float32Array.from(sb),N,N,Math.max(1,Math.round(9/cell)));
const lb=new Float32Array(N*N),lw=new Float32Array(N*N);for(let o=0;o<N*N;o++){const q=s[o]>.6?s[o]:0;lw[o]=q+1e-6;lb[o]=(s[o]<0?.8:(U[o*3]+U[o*3+1]+U[o*3+2])/30000/del(o))*lw[o];}blur(lb,N,N,Math.max(2,Math.round(130/cell)));blur(lw,N,N,Math.max(2,Math.round(130/cell)));
const alb=Buffer.alloc(N*N*3),enc=v=>cl(Math.round(255*Math.pow(cl(v,0,1),1/2.2)),0,255); const cvK=1/Math.max(1.2,cell*.35);
for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*N+i,X=i*cell,Z=j*cell; const st=1-ny[o]; const base=s1[o];
 const win=ss(.02,.25,base)*(1-ss(.8,.99,base)*.55); const fb=(vn(X/61+4,Z/61)-.5)*.5+(vn(X/29,Z/29+6)-.5)*.34+(vn(X/13.7+8,Z/13.7)-.5)*.3+(vn(X/7.3,Z/7.3+2)-.5)*.22; let t=base+win*(cl(cv[o]*cvK,-1,1)*.42+fb*.75-ss(.24,.5,st)*.55); const sn=ero>0?ss(.36,.6,t):ss(.3,.7,t);
 const A=cl(w2[o]*5000,0,1),B=cl(w[o]*900,0,1),nr=ss(.5,.93,Math.pow(1-Math.max(0,s[o]),2)); let dl=s[o]<0?1:del(o); const bi=bins[cl(hc[o]/100|0,0,63)];
  const tone=(1+(vn(X/9+3,Z/9)-.5)*.34+(vn(X/70,Z/23)-.5)*.2)*(1-cl(cv[o]*cvK*.35,-.22,.3));
 const rt=s[o]>.5?cl((U[o*3]+U[o*3+1]+U[o*3+2])/30000/dl/(lb[o]/lw[o]),.45,1.5):1; const sl=cl(.8*mixn(1,Math.pow(rt,2.1),ss(.72,.97,s1[o]))*(1-ss(.3,.6,st)*.12),.4,.93);
 for(let c=0;c<3;c++){ let rk=bi[3]?bi[c]/bi[3]:.12; if(s[o]>=0){const r2=C2[c][o]/w2[o],r1=C[c][o]/w[o],r0=U[o*3+c]/10000/dl; rk=rk*(1-A)+r2*A; rk=rk*(1-B)+r1*B; rk=rk*(1-nr)+r0*nr;} rk=cl(rk*tone,.012,.5); const sv=cl(sl*[.985,.995,1.01][c],.3,.94); alb[o*3+c]=enc(rk*(1-sn)+sv*sn);} }
function mixn(a,b,t){return a+(b-a)*t}
fs.writeFileSync(G+name+'.alb',alb); log('цвет готов');
// ---------- 5. горизонт солнца и рассеянный свет
const LD=n=>{const q=J(n);return{...q,cx:q.cx||0,cz:q.cz||0,D:F(n+'.dem')}}; const far=[name==='mtn'?LD('mid'):null,LD('elbfar')].filter(Boolean);
const fs_=(x,z)=>{for(const q of far){const u=((x-q.cx)/q.km+.5)*(q.N-1),v=((z-q.cz)/q.km+.5)*(q.N-1);if(u<0||v<0||u>=q.N-1||v>=q.N-1)continue;const i=u|0,j=v|0,a=u-i,b=v-j,o=j*q.N+i;return(q.D[o]*(1-a)+q.D[o+1]*a)*(1-b)+(q.D[o+q.N]*(1-a)+q.D[o+q.N+1]*a)*b}return null};
const az=+az_*Math.PI/180,sx=Math.sin(az),sz=-Math.cos(az); const hor=Buffer.alloc(N*N); const steps=[];for(let d=cell*1.5;d<60000;d*=d<400?1.07:1.035)steps.push(d); log('шагов '+steps.length);
for(let j=0;j<N;j++){for(let i=0;i<N;i++){const o=j*N+i,h=hc[o]+.6; let t=-.08; for(let q=0;q<steps.length;q++){const d=steps[q],u=i+sx*d/cell,v=j+sz*d/cell; let g; if(u>=0&&v>=0&&u<N-1&&v<N-1){const a=u|0,b=v|0,e=u-a,f=v-b,p=b*N+a;g=(hc[p]*(1-e)+hc[p+1]*e)*(1-f)+(hc[p+N]*(1-e)+hc[p+N+1]*e)*f;} else {g=fs_(M.cx+((u+.5)/N-.5)*km,M.cz+((v+.5)/N-.5)*km);if(g===null)break;} const a=(g-h-d*d*6.8e-8)/d; if(a>t)t=a; if((5700-h)/d<t)break; }
 hor[o]=cl(Math.round((Math.atan(t)*57.2958+3)/15*255),0,255);} if(j%1024===0)log('тени '+j);}
fs.writeFileSync(G+name+'.hor',hor);
const n4=N>>2,c4=cell*4,h4=new Float32Array(n4*n4);for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){let q=0;for(let a=0;a<4;a++)for(let b=0;b<4;b++)q+=hc[(j*4+a)*N+i*4+b];h4[j*n4+i]=q/16;}
let ao=new Float32Array(n4*n4);const DR=[...Array(12)].map((_,q)=>[Math.cos(q*Math.PI/6+.2),Math.sin(q*Math.PI/6+.2)]); for(let j=0;j<n4;j++)for(let i=0;i<n4;i++){const h=h4[j*n4+i];let q=0;for(const[dx,dz]of DR){let mxa=0;for(let d=1;d<n4/5;d*=1.5){const u=Math.round(i+dx*d),v=Math.round(j+dz*d);if(u<0||v<0||u>=n4||v>=n4)break;const a=(h4[v*n4+u]-h)/(d*c4);if(a>mxa)mxa=a;}q+=1/(1+mxa*mxa);}ao[j*n4+i]=q/12;}
const aoB=Buffer.alloc(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++){const u=cl((i+.5)/4-.5,0,n4-1.001),v=cl((j+.5)/4-.5,0,n4-1.001),a=u|0,b=v|0,e=u-a,f=v-b,p=b*n4+a;const q=(ao[p]*(1-e)+ao[p+1]*e)*(1-f)+(ao[p+n4]*(1-e)+ao[p+n4+1]*e)*f;aoB[j*N+i]=cl(Math.round(255*q*(1-cl(cv[j*N+i]*cvK*.22,-.08,.4))),0,255);}
fs.writeFileSync(G+name+'.ao',aoB); log('готово');
// обзорный кадр сверху при солнце 5°
{const q=1000,z=name==='mtn'?2:1,ox=name==='mtn'?700:500,oy=name==='mtn'?200:500,v=Buffer.alloc(q*q*3),el=5*Math.PI/180;for(let j=0;j<q;j++)for(let i=0;i<q;i++){const o=(oy+(j*z*.9|0))*N+ox+(i*z*.9|0);const a=nx[o]/127.5-1,b=nz[o]/127.5-1,y=ny[o],dif=Math.max(0,(a*sx+b*sz)*Math.cos(el)+y*Math.sin(el)),lit=ss(-.5,.6,5.2-(hor[o]/255*15-3));for(let c=0;c<3;c++){const al=Math.pow(alb[o*3+c]/255,2.2);v[(j*q+i)*3+c]=enc(al*(dif*lit*[3.2,1.7,1.1][c]+[.16,.22,.42][c]*aoB[o]/255));}}
await sharp(v,{raw:{width:q,height:q,channels:3}}).jpeg({quality:90}).toFile(G+name+'.bake.jpg');}
