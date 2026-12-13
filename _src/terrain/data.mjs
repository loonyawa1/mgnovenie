// node data.mjs <name> <cx км> <cz км> <размер км> <px снимка> <px высот>  — сетка местная: x восток, z юг от 43.31N 42.46E
import { fromUrl } from 'geotiff'; import sharp from 'sharp'; import fs from 'node:fs';
const F0=globalThis.fetch;globalThis.fetch=async(...a)=>{for(let t=0;;t++){try{const r=await F0(...a);const b=await r.arrayBuffer();return new Response(b,{status:r.status,headers:r.headers});}catch(e){if(t>7)throw e;await new Promise(q=>setTimeout(q,1200*(t+1)));}}};
const G='./work'; const [name,cx_,cz_,km_,P_,N_]=process.argv.slice(2); const cx=+cx_,cz=+cz_,km=+km_,P=+P_,N=+N_;
const R=6378137,rad=Math.PI/180,lat0=43.31,lon0=42.46,k=1/Math.cos(lat0*rad); const mx0=R*lon0*rad,my0=R*Math.log(Math.tan(Math.PI/4+lat0*rad/2));
const ll=(x,z)=>[Math.atan(Math.sinh((my0-z*1000*k)/R))/rad,(mx0+x*1000*k)/R/rad];
function utm37(lat,lon){const a=R,f=1/298.257223563,e2=f*(2-f),ep=e2/(1-e2),k0=.9996,p=lat*rad,l=(lon-39)*rad;const s=Math.sin(p),c=Math.cos(p),t=Math.tan(p),N=a/Math.sqrt(1-e2*s*s),TT=t*t,C=ep*c*c,A=c*l;const M=a*((1-e2/4-3*e2*e2/64-5*e2**3/256)*p-(3*e2/8+3*e2*e2/32+45*e2**3/1024)*Math.sin(2*p)+(15*e2*e2/256+45*e2**3/1024)*Math.sin(4*p)-(35*e2**3/3072)*Math.sin(6*p));
 return [500000+k0*N*(A+(1-TT+C)*A**3/6+(5-18*TT+TT*TT+72*C-58*ep)*A**5/120),k0*(M+N*t*(A*A/2+(5-TT+9*C+4*C*C)*A**4/24+(61-58*TT+TT*TT+600*C-330*ep)*A**6/720))];}
const cs=[[-1,-1],[1,-1],[-1,1],[1,1]].map(([a,b])=>ll(cx+a*km/2,cz+b*km/2));
// высоты Copernicus GLO-30
{ const la0=Math.min(...cs.map(c=>c[0]))-.002,la1=Math.max(...cs.map(c=>c[0]))+.002,lo0=Math.min(...cs.map(c=>c[1]))-.002,lo1=Math.max(...cs.map(c=>c[1]))+.002;
 const S=3600,c0=Math.floor(lo0*S),c1=Math.ceil(lo1*S),r0=Math.floor(la0*S),r1=Math.ceil(la1*S),W=c1-c0+1,H=r1-r0+1,D=new Float32Array(W*H);
 for(let La=Math.floor(la0);La<=Math.floor(la1);La++)for(let Lo=Math.floor(lo0);Lo<=Math.floor(lo1);Lo++){ const nm=`Copernicus_DSM_COG_10_N${La}_00_E0${Lo}_00_DEM`; const im=await (await fromUrl(`https://copernicus-dem-30m.s3.amazonaws.com/${nm}/${nm}.tif`)).getImage(0); const w=im.getWidth(),h=im.getHeight(); if(w!==3600)throw new Error('ширина '+w);
  const X0=Math.max(0,c0-Lo*S),X1=Math.min(w-1,c1-Lo*S),Y0=Math.max(0,(La+1)*S-r1),Y1=Math.min(h-1,(La+1)*S-r0); if(X1<X0||Y1<Y0)continue; const a=(await im.readRasters({window:[X0,Y0,X1+1,Y1+1]}))[0]; const ww=X1-X0+1;
  for(let y=Y0;y<=Y1;y++)for(let x=X0;x<=X1;x++){ const R_=((La+1)*S-y)-r0,C_=Lo*S+x-c0; D[(H-1-R_)*W+C_]=a[(y-Y0)*ww+x-X0]; } console.log(nm,X1-X0+1,Y1-Y0+1); }
 // бикубика
 const cub=(a,b,c,d,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a))); const px=(i,j)=>D[Math.max(0,Math.min(H-1,j))*W+Math.max(0,Math.min(W-1,i))];
 const O=new Float32Array(N*N);let mn=1e9,mx=-1e9; for(let j=0;j<N;j++)for(let i=0;i<N;i++){const[la,lo]=ll(cx+(i/(N-1)-.5)*km,cz+(j/(N-1)-.5)*km);const fx=lo*S-c0,fy=(H-1)-(la*S-r0),ix=Math.floor(fx),iy=Math.floor(fy),a=fx-ix,b=fy-iy;const q=[];for(let u=-1;u<3;u++)q.push(cub(px(ix-1,iy+u),px(ix,iy+u),px(ix+1,iy+u),px(ix+2,iy+u),a));const v=cub(...q,b);O[j*N+i]=v;if(v<mn)mn=v;if(v>mx)mx=v;}
 fs.writeFileSync(`${G}/${name}.dem`,Buffer.from(O.buffer)); fs.writeFileSync(`${G}/${name}.json`,JSON.stringify({lat:lat0,lon:lon0,cx,cz,km,N,P,min:mn,max:mx})); console.log('высоты',mn.toFixed(0),mx.toFixed(0)); }
// снимок Sentinel-2, каналы 4/3/2 без пересвета снега
const ids=(process.env.IDS||'S2B_37TGJ_20190702_1_L2A,S2B_37TGH_20190702_1_L2A').split(','); const uc=cs.map(c=>utm37(...c)); const e0=Math.min(...uc.map(c=>c[0]))-60,e1=Math.max(...uc.map(c=>c[0]))+60,n0=Math.min(...uc.map(c=>c[1]))-60,n1=Math.max(...uc.map(c=>c[1]))+60;
const LV=+(process.env.LV||0); const out=Buffer.alloc(P*P*3*2); const U16=new Uint16Array(out.buffer,out.byteOffset,P*P*3);
for(let b=0;b<3;b++){ let px=10*2**LV; const W=Math.ceil((e1-e0)/px)+2,H=Math.ceil((n1-n0)/px)+2,X0=Math.floor(e0/px)*px,Y1=Math.ceil(n1/px)*px,A=new Float32Array(W*H);
 for(const id of ids){ const m=id.match(/_(\d\d)([A-Z])([A-Z]{2})_(\d{4})(\d\d)/); const t=await fromUrl(`https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/${m[1]}/${m[2]}/${m[3]}/${m[4]}/${+m[5]}/${id}/${['B04','B03','B02'][b]}.tif`); const [ox,oy]=(await t.getImage(0)).getOrigin(); const im=await t.getImage(LV),w=im.getWidth(),h=im.getHeight();
  const x0=Math.max(0,Math.round((X0-ox)/px)),x1=Math.min(w,Math.round((X0-ox)/px)+W),y0=Math.max(0,Math.round((oy-Y1)/px)),y1=Math.min(h,Math.round((oy-Y1)/px)+H); if(x1<=x0||y1<=y0)continue; const r=(await im.readRasters({window:[x0,y0,x1,y1]}))[0]; const dx=Math.round((X0-ox)/px),dy=Math.round((oy-Y1)/px); let cnt=0;
  for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){const v=r[(y-y0)*(x1-x0)+x-x0];const o=(y-dy)*W+x-dx;if(v>0&&!A[o]){A[o]=v;cnt++;}} console.log(id.slice(4,9),b,cnt); }
 for(let j=0;j<P;j++)for(let i=0;i<P;i++){const[E,Nn]=utm37(...ll(cx+((i+.5)/P-.5)*km,cz+((j+.5)/P-.5)*km));const fx=(E-X0)/px-.5,fy=(Y1-Nn)/px-.5,ix=fx|0,iy=fy|0,a=fx-ix,c=fy-iy,o=iy*W+ix;U16[(j*P+i)*3+b]=(A[o]*(1-a)+A[o+1]*a)*(1-c)+(A[o+W]*(1-a)+A[o+W+1]*a)*c;} }
fs.writeFileSync(`${G}/${name}.s2`,out); console.log('снимок готов');
// обзор: снимок и отмывка
const q=900,v=Buffer.alloc(q*q*3),v2=Buffer.alloc(q*q*3); const De=new Float32Array(fs.readFileSync(`${G}/${name}.dem`).buffer); for(let j=0;j<q;j++)for(let i=0;i<q;i++){const o=((j*P/q|0)*P+(i*P/q|0))*3;for(let c=0;c<3;c++)v[(j*q+i)*3+c]=Math.min(255,255*Math.pow(U16[o+c]/9500,1/2.2));const s=N/q,a=Math.min(N-2,Math.max(1,i*s|0)),b=Math.min(N-2,Math.max(1,j*s|0)),e=2*km*1000/(N-1),hx=(De[b*N+a+1]-De[b*N+a-1])/e,hz=(De[(b+1)*N+a]-De[(b-1)*N+a])/e,l=Math.hypot(hx,hz,1);const d=Math.max(0,(-hx*.75+hz*.35+.45)/l)*200+20;v2.fill(Math.min(255,d),(j*q+i)*3,(j*q+i)*3+3);}
await sharp({create:{width:2*q+4,height:q,channels:3,background:'#f0f'}}).composite([{input:v,raw:{width:q,height:q,channels:3},left:0,top:0},{input:v2,raw:{width:q,height:q,channels:3},left:q+4,top:0}]).jpeg({quality:88}).toFile(`${G}/${name}.prev.jpg`);
