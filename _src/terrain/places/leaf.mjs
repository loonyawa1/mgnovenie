// фактура листвы: кусты-купола, на них десятки тысяч листьев; плитка без швов → leaf-h/c/x/y.webp
import sharp from 'sharp'; import fs from 'node:fs'; const O=process.argv[2]||'../../../assets/world/',N=1024; let s=7; const R=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
const H=new Float32Array(N*N),C=new Float32Array(N*N).fill(.5); const w=v=>((v%N)+N)%N;
const dome=(cx,cy,r,b,k)=>{for(let y=-r|0;y<=r;y++)for(let x=-r|0;x<=r;x++){const d=(x*x+y*y)/(r*r);if(d>=1)continue;const o=w(cy+y|0)*N+w(cx+x|0),h=b+Math.sqrt(1-d)*r*k;if(h>H[o])H[o]=h;}};
for(let i=0;i<260;i++)dome(R()*N,R()*N,34+R()*46,0,.62); for(let i=0;i<1500;i++){const x=R()*N|0,y=R()*N|0;dome(x,y,9+R()*17,H[y*N+x]-4,.8);}
const B=Float32Array.from(H);
for(let i=0;i<95000;i++){const cx=R()*N,cy=R()*N,o0=(cy|0)*N+(cx|0),a=R()*6.283,L=4.2+R()*5.5,W=L*(.34+R()*.2),ca=Math.cos(a),sa=Math.sin(a),h0=B[o0]+(R()-.35)*9,t=.5+(R()-.5)*.62,tx=(R()-.5)*.9,ty=(R()-.5)*.9;
 for(let y=-L|0;y<=L;y++)for(let x=-L|0;x<=L;x++){const u=(x*ca+y*sa)/L,v=(-x*sa+y*ca)/W,wd=1-u*u;if(wd<=0||Math.abs(v)>wd)continue;const o=w(cy+y|0)*N+w(cx+x|0),h=h0+x*tx+y*ty-Math.abs(v)*.9;if(h>H[o]){H[o]=h;C[o]=t+(Math.abs(v)<.12?.12:0);}}}
// местная высота: вычесть сильно размытую
const blur=(A,r)=>{const T=new Float32Array(N*N),Z=Float32Array.from(A);for(let p=0;p<3;p++){for(let y=0;y<N;y++){let q=0;for(let i=-r;i<=r;i++)q+=Z[y*N+w(i)];for(let x=0;x<N;x++){T[y*N+x]=q/(2*r+1);q+=Z[y*N+w(x+r+1)]-Z[y*N+w(x-r)];}}for(let x=0;x<N;x++){let q=0;for(let i=-r;i<=r;i++)q+=T[w(i)*N+x];for(let y=0;y<N;y++){Z[y*N+x]=q/(2*r+1);q+=T[w(y+r+1)*N+x]-T[w(y-r)*N+x];}}}return Z;};
const m=blur(H,38),m2=blur(H,4),F=new Float32Array(N*N); for(let i=0;i<N*N;i++)F[i]=(H[i]-m[i])*.55+(H[i]-m2[i])*1.5;
const out=async(A,f,sd,W,q)=>{let a=0,v=0;for(const x of A)a+=x;a/=A.length;for(const x of A)v+=(x-a)**2;const k=sd/Math.sqrt(v/A.length),P=Buffer.alloc(A.length);for(let i=0;i<A.length;i++)P[i]=Math.max(0,Math.min(255,Math.round(127.5+(A[i]-a)*k)));const n=Math.sqrt(A.length);await sharp(P,{raw:{width:n,height:n,channels:1}}).resize(W,W).webp({quality:q,effort:5}).toFile(O+f);console.log(f,fs.statSync(O+f).size);};
await out(F,'leaf-h.webp',46,1024,58); await out(C,'leaf-c.webp',42,512,50);
const M=512,G=new Float32Array(M*M),X=new Float32Array(M*M),Y=new Float32Array(M*M);for(let y=0;y<M;y++)for(let x=0;x<M;x++){const o=2*y*N+2*x;G[y*M+x]=(H[o]+H[o+1]+H[o+N]+H[o+N+1])/4;}const g=(x,y)=>G[((y+M)%M)*M+(x+M)%M];for(let y=0;y<M;y++)for(let x=0;x<M;x++){X[y*M+x]=Math.max(-14,Math.min(14,g(x+1,y)-g(x-1,y)));Y[y*M+x]=Math.max(-14,Math.min(14,g(x,y+1)-g(x,y-1)));}
await out(X,'leaf-x.webp',42,512,66); await out(Y,'leaf-y.webp',42,512,66);
