// node mesh.mjs <name> <порог px> <выход> — сетка RTIN с точностью по расстоянию до камеры
import fs from 'node:fs'; import zlib from 'node:zlib'; import {P as PP,L as LL} from './path.mjs';
const G='./work/',[name,thr_,out]=process.argv.slice(2),thr=+thr_; const M=JSON.parse(fs.readFileSync(G+name+'.json')); const b=fs.readFileSync(G+name+'.H'),H=new Float32Array(b.buffer,b.byteOffset,b.length/4),S=M.N,km=M.km; const t0=Date.now();
const q=.25; // шаг высоты, м
// вес: какой угол занимает ошибка в 1 м для самой близкой камеры, которая это видит
const W=129,wt=new Float32Array(W*W); for(let j=0;j<W;j++)for(let i=0;i<W;i++){const x=M.cx+(i/(W-1)-.5)*km,z=M.cz+(j/(W-1)-.5)*km;let best=0;for(let s=0;s<=60;s++){const t=s/60*(PP.length-1),k=Math.min(PP.length-2,t|0),f=t-k;const c=PP[k].map((v,n)=>v+(PP[k+1][n]-v)*f),l=LL[k].map((v,n)=>v+(LL[k+1][n]-v)*f);const dx=x-c[0],dz=z-c[2],d=Math.max(.25,Math.hypot(dx,dz)),a=Math.atan2(dx,-dz)-Math.atan2(l[0]-c[0],-(l[2]-c[2]));const w=Math.atan2(Math.sin(a),Math.cos(a));const vis=Math.abs(w)<.72||d<km/64*1.5?1:.06;best=Math.max(best,vis/d);}wt[j*W+i]=best/1000/.00055;}
const wa=(x,y)=>{const u=x/(S-1)*(W-1),v=y/(S-1)*(W-1),i=Math.min(W-2,u|0),j=Math.min(W-2,v|0),a=u-i,c=v-j,o=j*W+i;return(wt[o]*(1-a)+wt[o+1]*a)*(1-c)+(wt[o+W]*(1-a)+wt[o+W+1]*a)*c};
const cut=process.env.CUT?process.env.CUT.split(',').map(Number):null; // дыра под ближним участком: там детали не нужны
const E=new Float32Array(S*S),n=S-1,nT=n*n*2-2,nP=nT-n*n;
for(let i=nT-1;i>=0;i--){ let id=i+2,ax=0,ay=0,bx=0,by=0,cx=0,cy=0; if(id&1)bx=by=cx=n;else ax=ay=cy=n; while((id>>=1)>1){const mx=(ax+bx)>>1,my=(ay+by)>>1;if(id&1){bx=ax;by=ay;ax=cx;ay=cy;}else{ax=bx;ay=by;bx=cx;by=cy;}cx=mx;cy=my;}
 const mx=(ax+bx)>>1,my=(ay+by)>>1,o=my*S+mx; let e=Math.abs((H[ay*S+ax]+H[by*S+bx])/2-H[o])*wa(mx,my); if(cut){const x=M.cx+(mx/n-.5)*km,z=M.cz+(my/n-.5)*km;if(x>cut[0]&&x<cut[1]&&z>cut[2]&&z<cut[3])e=0;} E[o]=Math.max(E[o],e); if(i<nP){const lc=((ay+cy)>>1)*S+((ax+cx)>>1),rc=((by+cy)>>1)*S+((bx+cx)>>1);E[o]=Math.max(E[o],E[lc],E[rc]);} }
console.log('ошибки',((Date.now()-t0)/1000).toFixed(1)); const bits=[],hs=[]; const seen=new Map(); let tri=0,vc=0; const Q=(x,y)=>Math.round((H[y*S+x]-M.min)/q);
const vtx=(x,y,p)=>{const k=y*S+x;if(seen.has(k))return seen.get(k);const v=Q(x,y);hs.push(v-p);seen.set(k,v);vc++;return v}; const c00=vtx(0,0,0),c10=vtx(n,0,0),c01=vtx(0,n,0),c11=vtx(n,n,0);
const rec=(ax,ay,ha,bx,by,hb,cx,cy,hc)=>{const mx=(ax+bx)>>1,my=(ay+by)>>1; if(Math.abs(ax-cx)+Math.abs(ay-cy)>1){const s=E[my*S+mx]>thr?1:0;bits.push(s);if(s){const hm=vtx(mx,my,(ha+hb)>>1);rec(cx,cy,hc,ax,ay,ha,mx,my,hm);rec(bx,by,hb,cx,cy,hc,mx,my,hm);return;}} tri++;};
rec(0,0,c00,n,n,c11,n,0,c10); rec(n,n,c11,0,0,c00,0,n,c01);
const nb=Math.ceil(bits.length/8),B=Buffer.alloc(16+nb+hs.length*2); B.writeUInt32LE(bits.length,0);B.writeUInt32LE(hs.length,4);B.writeUInt32LE(tri,8);B.writeUInt32LE(S,12); bits.forEach((v,i)=>{if(v)B[16+(i>>3)]|=1<<(i&7)}); hs.forEach((v,i)=>{const z=((v<<1)^(v>>31))&65535;B[16+nb+i]=z>>8;B[16+nb+hs.length+i]=z&255;});
const z=zlib.gzipSync(B,{level:9}); fs.writeFileSync(out,z); console.log(name,'треугольников',tri,'вершин',vc,'файл',(z.length/1024|0)+' КБ',((Date.now()-t0)/1000).toFixed(1)+'с');
