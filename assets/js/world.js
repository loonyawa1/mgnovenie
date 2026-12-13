/* Ради мгновения — 3D-мир за страницей.
   Одна сцена на весь экран: Земля из космоса → сияние над Териберкой → звёзды над Чуйской степью →
   Эльбрус на рассвете → Долина гейзеров → лёд Байкала и глубина под ним.
   Рельеф и цвет земли настоящие: карты высот и спутниковые снимки (assets/world, источники — в подвале сайта).
   Единицы: в космосе — радиусы Земли, на земле — километры (x восток, y вверх, z юг). */
import * as T from '../vendor/three.min.js';

const BASE = new URL('../world/', import.meta.url).href;
const V = (x, y, z) => new T.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const D2R = Math.PI / 180;

/* ------------------------------------------------------------------ общий код шейдеров */
const GLSL = /* glsl */`
precision highp float;
uniform sampler2D uNoise;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float nz(vec2 p){return texture2D(uNoise,p/64.).r;}
uniform sampler2D uTile;
float soft(vec2 p){return texture2D(uTile,p/64.).g*1.1429;}
float soft2(vec2 p){return (texture2D(uTile,p/64.).g+.125*texture2D(uTile,p/7.9+.37).g)*1.0159;}
float puff(vec2 p){return texture2D(uTile,p/64.).r;}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=nz(p)*a;p=p*2.03+17.1;a*=.5;}return s/.9375;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 film(vec3 x){x=max(x,0.);x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return pow(clamp(x,0.,1.),vec3(1./2.2));}
`;
const FRAG = GLSL + `vec3 dith(vec3 c){return c+(h12(gl_FragCoord.xy)-.5)/170.;}\n`;
// звёздное небо: полоса Млечного Пути в полном разрешении снимка (±30°), остальная сфера поменьше, звёзды — точки не мельче пикселя
const HEAVEN = /* glsl */`
uniform sampler2D tSky,tBand;
vec3 milky(vec3 q,float px){
  float la=asin(clamp(q.y,-1.,1.)),cl=max(.12,sqrt(max(0.,1.-q.y*q.y))),u=atan(q.z,q.x)/6.2831853+.5,v=la/1.0471976+.5,gx=px/(6.2831853*cl);
  vec3 c=lin(textureGrad(tSky,vec2(u,la/3.1415927+.5),vec2(gx,0.),vec2(0.,px/3.1415927)).rgb); float k=smoothstep(.5,.4,abs(v-.5));
  if(k>0.) c=mix(c,lin(textureGrad(tBand,vec2(u,v),vec2(gx,0.),vec2(0.,px/1.0471976)).rgb),k);
  return c; }
vec3 starLayer(vec3 q,float s,float th,float px,float gain){
  vec3 p=q*s,i=floor(p),f=fract(p)-.5; float r=h12(i.xy+i.z*37.7); if(r<th) return vec3(0.);
  vec3 o=vec3(h12(i.yz+3.1),h12(i.zx+7.7),h12(i.xy+i.z+1.3))-.5; float l=length(f-o*.62),w=max(.04,px*s*.95),e=min(1.,.0016/px*.55+.45); if(w>.19){e*=.19/w*.19/w;w=.19;}
  float b=(r-th)/(1.-th); b=.16+b*b*b*1.9; float t=o.x+.5; vec3 c=mix(vec3(1.,.74,.52),vec3(.72,.84,1.),smoothstep(.08,.6,t));
  float tw=.82+.18*sin(uTime*(1.3+t*4.)+r*99.); return c*(smoothstep(w,w*.25,l)+.05*b*exp(-l*27.)*smoothstep(.19,.1,l)*smoothstep(1.3,2.,b))*b*tw*e*gain; }
vec3 starry(vec3 q,float px){
  vec3 m=milky(q,px); float g=dot(m,vec3(.3,.5,.2)),d=smoothstep(.01,.22,g);
  // волокна пыли мельче, чем видит снимок
  float n=nz(q.xy*61.+q.z*37.)*.5+nz(q.yz*143.+q.x*71.)*.3+nz(q.zx*317.+q.y*59.)*.2; m*=1.+(n-.5)*.7*d;
  vec3 c=pow(m*2.5,vec3(1.22)); c=mix(vec3(dot(c,vec3(.33))),c,1.12);
  c+=starLayer(q,31.,.972,px,5.)+starLayer(q,74.,.93-d*.05,px,2.3)+starLayer(q,141.,.90-d*.12,px,1.25); if(px<.0016) c+=starLayer(q,263.,.90-d*.2,px,.75);
  return c; }
`;
const FULL_VERT = /* glsl */`
uniform mat4 uInvP; varying vec3 vDir;
void main(){ vec4 v=uInvP*vec4(position.xy,1.,1.); vDir=mat3(cameraWorldForFull)*v.xyz/v.w; gl_Position=vec4(position.xy,1.,1.); }`
  .replace('uniform mat4 uInvP;', 'uniform mat4 uInvP; uniform mat4 uCamW;').replace('cameraWorldForFull', 'uCamW');

/* ------------------------------------------------------------------ загрузка */
let renderer, low = false, noiseTex, tileTex, done = 0;
const texLoader = new T.TextureLoader();
// картинки раскодируем в стороне от страницы, чтобы прокрутка не подвисала; где браузер так не умеет — по-старому
let flipOk = null;
function canFlip() {
  if (flipOk) return flipOk;
  return flipOk = (async () => {
    try {
      const c = document.createElement('canvas'); c.width = 1; c.height = 2; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1, 1); x.fillStyle = '#000'; x.fillRect(0, 1, 1, 1);
      const b = await createImageBitmap(c, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }), d = document.createElement('canvas'); d.width = 1; d.height = 2; const y = d.getContext('2d', { willReadFrequently: true }); y.drawImage(b, 0, 0);
      return y.getImageData(0, 1, 1, 1).data[0] > 200 && y.getImageData(0, 0, 1, 1).data[0] < 50;
    } catch (e) { return false; }
  })();
}
async function image(name, setup) {
  if (await canFlip()) try {
    const r = await fetch(BASE + name); if (!r.ok) throw new Error(name + ' ' + r.status);
    const b = await createImageBitmap(await r.blob(), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (b.width * b.height < 3e6) { const t = new T.Texture(b); t.flipY = false; t.needsUpdate = true; setup(t); renderer.initTexture(t); return t; }
    return await strips(b, setup);
  } catch (e) { /* ниже обычный путь */ }
  return new Promise((res, rej) => texLoader.load(BASE + name, t => { setup(t); renderer.initTexture(t); res(t); }, undefined, rej));
}
// большую карту заливаем в видеокарту полосами, по одной за кадр: целиком она останавливает прокрутку на десятки миллисекунд
const breath = () => new Promise(r => running && !paused ? setTimeout(r, 18) : r());
async function strips(b, setup) {
  const t = new T.DataTexture(null, b.width, b.height); t.flipY = false; setup(t); const mips = t.generateMipmaps; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t);
  const gl = renderer.getContext(), st = renderer.state, id = renderer.properties.get(t).__webglTexture, f = t.format === T.RedFormat ? gl.RED : gl.RGBA, n = Math.ceil(b.width * b.height / 2.1e6), h = Math.ceil(b.height / n);
  for (let y = 0; y < b.height; y += h) {
    await breath(); st.bindTexture(gl.TEXTURE_2D, id);
    for (const [k, v] of [['UNPACK_FLIP_Y_WEBGL', false], ['UNPACK_PREMULTIPLY_ALPHA_WEBGL', false], ['UNPACK_COLORSPACE_CONVERSION_WEBGL', gl.NONE], ['UNPACK_ALIGNMENT', 1], ['UNPACK_ROW_LENGTH', 0], ['UNPACK_SKIP_PIXELS', 0], ['UNPACK_SKIP_ROWS', y]]) put(gl, st, gl[k], v);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, b.width, Math.min(h, b.height - y), f, gl.UNSIGNED_BYTE, b);
    put(gl, st, gl.UNPACK_SKIP_ROWS, 0); st.unbindTexture();
  }
  b.close(); if (mips) { await breath(); st.bindTexture(gl.TEXTURE_2D, id); gl.generateMipmap(gl.TEXTURE_2D); st.unbindTexture(); }
  return t;
}
const put = (gl, st, k, v) => st.pixelStorei ? st.pixelStorei(k, v) : gl.pixelStorei(k, v);
function tex(name, { repeat = false } = {}) {
  return image(name, t => {
    t.colorSpace = T.NoColorSpace; t.anisotropy = low ? 4 : 8;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
  }).then(t => { done++; api && api.onload && api.onload(done); return t; });
}
const sized = n => low ? n.replace('.webp', '-s.webp') : n;
let sky0 = null, rock0 = null;
const heaven = () => sky0 || (sky0 = heavenOnce()), rockTex = () => rock0 || (rock0 = pack(['rock-h.webp', 'rock-c.webp', 'rock-x.webp', 'rock-y.webp'], true).then(t => (t.userData.keep = true, t)));
async function heavenOnce() { const [tSky, tBand] = await Promise.all([tex('sky-lo.webp', { repeat: true }), tex(sized('mw.webp'), { repeat: true })]); tSky.wrapT = tBand.wrapT = T.ClampToEdgeWrapping; tSky.userData.keep = tBand.userData.keep = true; return { tSky: { value: tSky }, tBand: { value: tBand } }; }

function makeNoise() {
  const n = 64, d = new Uint8Array(n * n * 4);
  let s = 1234567; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < d.length; i++) d[i] = R() * 255;
  const t = new T.DataTexture(d, n, n, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true; return t;
}

// узор облаков, пара и тумана складываем один раз при запуске: дальше это одно чтение текстуры вместо четырёх
function makeTile() {
  const rt = new T.WebGLRenderTarget(1024, 1024, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, depthBuffer: false }); rt.texture.colorSpace = T.NoColorSpace;
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: GLSL + 'varying vec2 v; void main(){ vec2 p=v*64.,o=vec2(0.); float a=.5,b=0.,f=0.; for(int i=0;i<3;i++){ float n=textureLod(uNoise,(p+o)/64.,0.).r; b+=a*(1.-abs(n*2.-1.)); f+=a*n; p*=2.; o+=vec2(13.7,5.1); a*=.5; } gl_FragColor=vec4(b,f,0.,1.); }', uniforms: { uNoise: { value: noiseTex } }, depthTest: false, depthWrite: false })), sc = new T.Scene();
  m.frustumCulled = false; sc.add(m); renderer.setRenderTarget(rt); renderer.render(sc, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(null); m.geometry.dispose(); m.material.dispose(); return rt.texture;
}

/* ------------------------------------------------------------------ строительные детали */
// полноэкранный фон рисуется последним из непрозрачного: там, где уже есть рельеф, видеокарта его пропускает
function full(frag, uniforms, order = 10) {
  const u = Object.assign({ uNoise: { value: noiseTex }, uTile: { value: tileTex }, uInvP: { value: new T.Matrix4() }, uCamW: { value: new T.Matrix4() } }, uniforms);
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader: FRAG + frag, uniforms: u, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = order;
  m.onBeforeRender = (r, sc, cam) => { u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCamW.value.copy(cam.matrixWorld); };
  return m;
}

const TRI = /* glsl */`// фактура с трёх сторон: r — высота, g — цвет, sl — наклоны; почти невидимые стороны не читаем
uniform sampler2D tD;
vec2 tri(sampler2D tD,vec3 p,vec3 w,vec2 gx,vec2 gy,vec2 gz1,vec2 gx2,vec2 a3,vec2 b3,out vec3 sl){ vec2 c=vec2(0.); sl=vec3(0.);
  if(w.x>.03){ vec4 t=textureGrad(tD,p.zy,gx,gy); c+=t.rg*w.x; vec2 s=t.ba*2.-1.; sl+=vec3(0.,s.y,s.x)*w.x; }
  if(w.y>.03){ vec4 t=textureGrad(tD,p.xz+.37,gz1,gx2); c+=t.rg*w.y; vec2 s=t.ba*2.-1.; sl+=vec3(s.x,0.,s.y)*w.y; }
  if(w.z>.03){ vec4 t=textureGrad(tD,p.xy+.71,a3,b3); c+=t.rg*w.z; vec2 s=t.ba*2.-1.; sl+=vec3(s.x,s.y,0.)*w.z; }
  return c; }
#define TRI(X,S,O) tri(X,vW*S,w,dx.zy*S,dy.zy*S,dx.xz*S,dy.xz*S,dx.xy*S,dy.xy*S,O)
vec3 sides(vec3 n){ vec3 w=n*n; w*=w; w/=w.x+w.y+w.z; w=max(w-.06,0.); w/=w.x+w.y+w.z; w*=step(.03,w); return w/(w.x+w.y+w.z); }
`;
// координаты карты считаем из положения: uMap = центр x, центр z, 1/размер
const LAND_VERT = /* glsl */`uniform vec3 uMap; varying vec3 vW; varying vec2 vUv; void main(){ vUv=vec2((position.x-uMap.x)*uMap.z+.5,.5-(position.z-uMap.y)*uMap.z); vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const LAND_FRAG = /* glsl */`
uniform sampler2D tC,tG,tF; uniform vec3 uSun,uSunCol,uSky,uGround,uFog,uFogSun; uniform vec2 uHR; uniform float uSunEl,uFogD,uFogH,uFogY,uExp,uTime,uMist,uMistTop,uFlash,uAur;
varying vec3 vW; varying vec2 vUv;
${TRI}
void main(){
  vec3 V=vW-cameraPosition; float d=length(V); V/=d; vec3 dx=dFdx(vW),dy=dFdy(vW);
  #if KIND==0
  if(vW.y+dot(vW.xz,vW.xz)*.0000785<.0009) discard;
  #endif
  vec3 alb=lin(texture2D(tC,vUv).rgb); vec4 g=texture2D(tG,vUv);
  vec3 n=vec3(g.r*2.-1.,0.,g.g*2.-1.); n.y=sqrt(max(.03,1.-n.x*n.x-n.z*n.z)); n=normalize(n); vec3 n0=n;
  float lum=dot(alb,vec3(.3,.5,.2)), snow=smoothstep(.2,.46,lum);
  #if KIND==2
  float veg=smoothstep(.0,.16,(alb.g-max(alb.r*1.04,alb.b))/(alb.g+.004)); snow*=1.-veg;
  #else
  const float veg=0.;
  #endif
  #ifdef NEAR
  if(d<12.){
    vec3 w=sides(n),ga=vec3(0.),gb=ga,gc=ga,ge=ga; float k1=exp(-d*.2),k2=exp(-d*.55),k3=exp(-d*2.4),k4=exp(-d*9.),r=(1.-snow)*(1.-veg*.85); vec2 a=vec2(.5),b=a,c3=a,c4=a;
    float ra=r+.12*snow; if(ra*k1>.025) a=TRI(tD,6.7,ga); if(ra*k2>.025) b=TRI(tD,23.,gb); if(r*k3>.025) c3=TRI(tD,89.,gc); if(r*k4>.03) c4=TRI(tD,370.,ge);
    alb*=max(.2,1.+r*((a.g-.5)*1.5*k1+(b.g-.5)*1.7*k2+(c3.g-.5)*1.7*k3+(c4.g-.5)*1.5*k4)); alb*=1.+r*(a.r-.5)*.5*k1;
    vec3 dn=r*(ga*.8*k1+gb*1.05*k2+gc*1.2*k3+ge*1.1*k4);
    #if KIND==2
    float kf=exp(-d*.75); if(veg*kf>.03){ vec3 gf=vec3(0.),gh=vec3(0.); float kh=exp(-d*2.6); vec2 f=TRI(tF,27.,gf),h=vec2(.5); if(veg*kh>.03) h=TRI(tF,97.,gh); alb*=1.+veg*((f.r-.42)*1.5*kf+(f.g-.5)*.8*kf+(h.r-.42)*1.2*kh); dn+=veg*(gf*1.1*kf+gh*.9*kh); }
    #else
    if(snow>.02){ // наст: ветер чешет снег в одну сторону
      vec2 q=vec2(vW.x*.94+vW.z*.34,vW.z*.94-vW.x*.34); float s1=nz(q*vec2(30.,120.)),s2=nz(q*vec2(150.,520.)+s1*3.),s3=nz(q*vec2(700.,1900.)+s2*2.); vec3 sv=vec3((s1-.5)*k2*.5+(s2-.5)*k3*.55+(s3-.5)*k4*.5,0.,0.); sv.z=sv.x*.94; sv.x*=.34; dn+=snow*(sv*.75+ga*.12*k1+gb*.12*k2); alb*=1.+snow*((s2-.5)*.16*k3+(s3-.5)*.16*k4); }
    #endif
    dn-=n*dot(dn,n); n=normalize(n-dn); if(dot(n,n0)<.1) n=n0;
  }
  #endif
  float hor=g.b*(uHR.y-uHR.x)+uHR.x, ao=g.a, lit=smoothstep(-.6,.8,uSunEl-hor), dif=max(dot(n,uSun),0.);
  dif=mix(dif,dif*.88+.07,snow);
  vec3 c=alb*(uSunCol*dif*lit+uSky*ao*(.55+.45*n.y)+uGround*(1.-n.y)*.5*ao);
  c+=snow*uSunCol*lit*pow(max(dot(n,normalize(uSun-V)),0.),22.)*.10;
  #if KIND==2
  c+=alb*veg*uSunCol*lit*pow(max(dot(V,uSun),0.),3.)*.35*ao; // листва просвечивает против солнца
  #endif
  #if KIND==1
  c+=alb*uFlash*vec3(.75,.85,1.)*max(dot(n,normalize(vec3(.3,.8,-.5))),0.)*ao;
  #endif
  #if KIND==0
  { float p=.6+.4*sin(uTime*.4+vW.x*.5)+(soft(vW.xz*.5+uTime*.06)-.5); vec3 ac=mix(vec3(.10,.95,.46),vec3(.36,.4,.95),.16+.16*sin(uTime*.23+vW.x*.2)); float up=max(dot(n,normalize(vec3(.12,.62,-.78))),0.);
    c+=alb*ao*uAur*p*(.22+1.5*up*up)*ac; c+=snow*uAur*p*ac*ao*(pow(max(dot(n,normalize(normalize(vec3(.1,.35,-1.))-V)),0.),16.)*.5+pow(1.-max(dot(n,-V),0.),4.)*.22); }
  #endif
  float hh=max(uFogY,min(cameraPosition.y,vW.y)), fo=1.-exp(-d*uFogD*exp(-max(hh-uFogY,0.)*uFogH)), sg=pow(max(dot(V,uSun),0.),6.); vec3 fog=mix(uFog,uFogSun,sg);
  #if KIND==2
  if(vW.y<uMistTop+.7&&d>.4){ float m=soft(vW.xz*.55+vec2(uTime*.02,0.))*.5+soft(vW.xz*1.9-vec2(0.,uTime*.03))*.2,k=smoothstep(uMistTop+.28,uMistTop-.3,vW.y-m*.6)*uMist,sh=soft(vW.xz*1.1+uTime*.015)*.6+soft(vW.xz*4.3-uTime*.02)*.4; c=mix(c,fog*(.72+.75*sh)+uSunCol*.05*lit*sh,k*smoothstep(.4,4.,d)); }
  #endif
  c=mix(c,fog,fo); gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`;

function terrainUniforms(o) {
  const c = a => ({ value: V(...a) }), f = v => ({ value: v });
  const d = Object.assign({ sun: [0, 1, 0], sunCol: [1, 1, 1], sky: [.3, .4, .6], ground: [0, 0, 0], fog: [.5, .6, .7], fogSun: [1, .8, .6], sunEl: 90, fogD: .01, fogH: .3, fogY: 0, exp: 1, mist: 0, mistTop: 0, detail: 1, winter: 0, sat: 1, aur: 0, hole: 0 }, o);
  return { uNoise: f(noiseTex), uTile: f(tileTex), uSun: { value: V(...d.sun).normalize() }, uSunCol: c(d.sunCol), uSky: c(d.sky), uGround: c(d.ground), uFog: c(d.fog), uFogSun: c(d.fogSun), uSunEl: f(d.sunEl), uFogD: f(d.fogD), uFogH: f(d.fogH), uFogY: f(d.fogY), uExp: f(d.exp), uTime: f(0), uMist: f(d.mist), uMistTop: f(d.mistTop), uDetail: f(d.detail), uWinter: f(d.winter), uFlash: f(0), uSat: f(d.sat), uAur: f(d.aur), uHole: f(d.hole) };
}

// небо: градиент + солнце + (если нужно) настоящая панорама Млечного Пути
const SKY_FRAG = /* glsl */`
uniform vec3 uZen,uHor,uSunC,uSun,uFogC; uniform float uStars,uExp,uTime,uGlow,uDisc,uMirror; uniform mat3 uRot; varying vec3 vDir;
${HEAVEN}
void main(){
  vec3 d=normalize(vDir); float px=length(fwidth(d))*.62; float m=1.; if(uMirror>.5&&d.y<0.){ d.y=-d.y; d.x+=(nz(gl_FragCoord.xy*vec2(.02,.11)+uTime*.7)-.5)*.02; d=normalize(d); m=.62; }
  float e=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-e*5.));
  float s=max(dot(d,uSun),0.); c+=uSunC*(pow(s,5.)*.22+pow(s,40.)*.5)*uGlow*exp(-e*2.2); c+=uSunC*uDisc*(smoothstep(.9995,.99988,s)*9.+pow(s,700.)*1.6+pow(s,160.)*.35);
  if(uStars>0.) c+=starry(uRot*d,px)*uStars*smoothstep(-.01,.2,d.y)*m;
  if(uMirror<.5) c=mix(c,uFogC,smoothstep(.015,-.02,vDir.y/length(vDir)));
  gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`;
function sky(o, tSky) {
  const c = a => ({ value: V(...a) });
  return full(SKY_FRAG, { ...(tSky || { tSky: { value: noiseTex }, tBand: { value: noiseTex } }), uZen: c(o.zen), uHor: c(o.hor), uSunC: c(o.sunC || [0, 0, 0]), uSun: { value: V(...(o.sun || [0, 1, 0])).normalize() }, uFogC: c(o.fog || o.hor), uStars: { value: o.stars || 0 }, uExp: { value: o.exp || 1 }, uTime: { value: 0 }, uGlow: { value: o.glow ?? 1 }, uDisc: { value: o.disc || 0 }, uMirror: { value: o.mirror || 0 }, uRot: { value: new T.Matrix3() } });
}

// облако плоских частиц, повёрнутых к камере
function sprites(count, attrs, vert, frag, uniforms, { add = false, order = 5, depthTest = true } = {}) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const k in attrs) g.setAttribute(k, new T.InstancedBufferAttribute(attrs[k].a, attrs[k].n));
  g.instanceCount = count;
  const m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: GLSL + vert, fragmentShader: FRAG + frag, uniforms: Object.assign({ uNoise: { value: noiseTex }, uTile: { value: tileTex }, uTime: { value: 0 } }, uniforms), transparent: true, depthWrite: false, depthTest, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: add ? T.OneFactor : T.OneMinusSrcAlphaFactor }));
  m.frustumCulled = false; m.renderOrder = order; return m;
}
const rnd = (n, k, f) => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) { const v = f(i); if (k === 1) a[i] = v; else for (let j = 0; j < k; j++) a[i * k + j] = v[j]; } return { a, n: k }; };
const R = Math.random;

// маршрут камеры: точки + направления взгляда
function route(points, looks) {
  const a = new T.CatmullRomCurve3(points.map(p => V(...p)), false, 'centripetal'), b = new T.CatmullRomCurve3(looks.map(p => V(...p)), false, 'centripetal');
  const p = V(), l = V();
  return (cam, t) => { t = clamp(t); a.getPoint(t, p); b.getPoint(t, l); cam.position.copy(p); cam.userData.look = l; };
}

/* ================================================================== КОСМОС */
async function space() {
  const [day, night, nightR, mw] = await Promise.all([tex(sized('e-day.webp'), { repeat: true }), tex('e-night.webp', { repeat: true }), tex(sized('e-nightr.webp')), heaven()]);
  day.wrapT = night.wrapT = T.ClampToEdgeWrapping;
  const quad = full(/* glsl */`
uniform sampler2D tDay,tNight,tNightR; uniform vec3 uCam,uSun,uMag,uRay; uniform float uTime,uExp,uAur,uStars,uSteps; uniform mat3 uRot; varying vec3 vDir;
${HEAVEN}
vec2 sph(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(1e9,-1e9);h=sqrt(h);return vec2(-b-h,-b+h);}
void main(){
  vec3 d=normalize(vDir),o=uCam; float px=length(fwidth(d))*.62; vec2 g=sph(o,d,1.); bool hit=g.x>0.&&g.x<1e8; float b=dot(o,d); vec3 cp=o-b*d; float hgt=length(cp)-1.; vec3 c=vec3(0.);
  // край планеты мягко уходит в дымку за пару пикселей — без «лесенки»
  float rim=hit?smoothstep(-2.6*fwidth(hgt),0.,hgt):1.;
  if(!hit) c=starry(uRot*d,px)*uStars;
  else { vec3 n=normalize(o+d*g.x); float lon=atan(-n.z,n.x),lat=asin(n.y); vec2 uv=vec2(lon/6.2831853+.5,lat/3.1415927+.5);
    vec2 gx=dFdx(uv),gy=dFdy(uv); gx.x=gx.x-floor(gx.x+.5); gy.x=gy.x-floor(gy.x+.5);
    float nl=dot(n,uSun); vec3 D=lin(textureGrad(tDay,uv,gx,gy).rgb); float cl=smoothstep(.25,.75,min(D.r,min(D.g,D.b))*1.6);
    vec3 N=lin(textureGrad(tNight,uv,gx,gy).rgb); vec2 r=vec2((uv.x*360.-170.)/120.,(uv.y*180.-120.)/50.);
    vec2 e=smoothstep(vec2(0.),vec2(.04),r)*smoothstep(vec2(1.),vec2(.96),r); float rk=e.x*e.y; if(rk>0.) N=mix(N,lin(textureGrad(tNightR,r,gx*3.,gy*3.6).rgb),rk);
    float dl=smoothstep(-.1,.28,nl); vec3 sc=mix(vec3(1.,.38,.14),vec3(1.,.97,.92),smoothstep(0.,.35,nl));
    c=D*sc*dl*dl*1.25; float lum=dot(N,vec3(.4,.4,.2)); vec3 lights=N*vec3(1.35,1.,.7)*(1.+lum*9.)*2.8; c+=lights*(1.-smoothstep(-.12,.06,nl))*(1.-cl*.55);
    c+=D*vec3(.05,.085,.16)*(1.-dl)*.55;
    vec3 hv=normalize(uSun-d); float oc=1.-smoothstep(.03,.12,D.r+D.g*.6); c+=oc*(1.-cl)*pow(max(dot(n,hv),0.),42.)*sc*dl*.22;
    float fr=pow(1.-max(dot(n,-d),0.),3.2); vec3 at=mix(vec3(.02,.07,.1),mix(vec3(1.,.42,.16),vec3(.28,.56,1.),smoothstep(-.02,.3,nl)),smoothstep(-.22,.1,nl)); c=mix(c,at*(.35+.75*dl),fr*.75); }
  // край атмосферы
  if(b<0.){ vec3 tn=normalize(cp); float nl=dot(tn,uSun)+max(dot(d,uSun),0.)*.1; float sg=max(dot(d,uSun),0.);
    float h=max(hgt,0.); float a=rim*exp(-h/.011),a2=rim*exp(-h/.0045); float L=smoothstep(-.26,.12,nl);
    vec3 col=mix(vec3(.1,.3,1.),vec3(.35,.65,1.),a)*a*L*1.5+mix(vec3(1.,.36,.1),vec3(1.,.8,.55),smoothstep(0.,.3,nl))*a2*smoothstep(-.24,.05,nl)*1.2;
    col+=vec3(1.,.55,.25)*pow(sg,90.)*a*2.5*L;
    col+=rim*(vec3(.1,.32,.2)*exp(-pow((h-.0155)/.0016,2.))*.4+vec3(.05,.12,.22)*exp(-h/.012)*.5)*(1.-L);
    c=c*(1.-a2*.9)+col; }
  // солнце у края
  { float s=max(dot(d,uSun),0.); float vis=hit?0.:smoothstep(-.002,.004,hgt); vec2 ss=sph(o,uSun,1.); float up=(ss.x>0.&&ss.x<1e8)?0.:1.;
    c+=vec3(1.,.93,.82)*(smoothstep(.99988,.99996,s)*30.*vis+pow(s,1400.)*2.6*up+pow(s,220.)*.5*up)+vec3(1.,.62,.34)*(pow(s,34.)*.12+pow(s,8.)*.011)*up; float stk=exp(-abs(dot(d,uRay))*420.)*pow(s,90.); c+=vec3(1.,.8,.6)*stk*.7*up; }
  // овал сияния: идём лучом сквозь слой 100–320 км
  if(uAur>0.){ vec2 s1=sph(o,d,1.06); float t0=max(s1.x,0.),t1=s1.y; if(hit) t1=min(t1,g.x); if(t1>t0&&t0<1e8){
    float st=(t1-t0)/uSteps; float j=h12(gl_FragCoord.xy+fract(uTime)*7.); vec3 A=vec3(0.); vec3 mx=normalize(cross(uMag,vec3(0.,1.,.2))),my=cross(uMag,mx);
    for(float i=0.;i<48.;i++){ if(i>=uSteps)break; vec3 p=o+d*(t0+(i+j)*st); float r=length(p),h=(r-1.013)/.047; if(h<0.||h>1.)continue; p/=r; float ca=dot(p,uMag); if(ca<.886||ca>.97)continue; float co=acos(ca); float an=atan(dot(p,my),dot(p,mx));
      float w=(nz(vec2(an*5.,uTime*.05))-.5)*.07+(nz(vec2(an*17.+9.,uTime*.09))-.5)*.026; float q=(co-.385-w),q2=(co-.335+w*.7);
      float ray=.35+.95*pow(nz(vec2(an*190.,uTime*.25)),2.)+.4*nz(vec2(an*47.,uTime*.12)); float br=.35+1.*nz(vec2(an*2.6+4.,uTime*.03));
      float k=(exp(-q*q/.00010)+.55*exp(-q2*q2/.00022))*ray*br; vec3 cc=mix(vec3(.12,1.,.42),vec3(.5,.22,.95),smoothstep(.16,.62,h)); cc=mix(cc,vec3(1.,.16,.3),smoothstep(.55,1.,h)*.7); A+=cc*k*(smoothstep(0.,.05,h)*exp(-h*3.2)); }
    c+=A*st*uAur*(1.-smoothstep(-.1,.25,dot(normalize(o+d*max(t0,-b)),uSun))*.9); } }
  gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`, { tDay: { value: day }, tNight: { value: night }, tNightR: { value: nightR }, ...mw, uCam: { value: V() }, uSun: { value: V() }, uMag: { value: V() }, uRay: { value: V(0, 1, 0) }, uTime: { value: 0 }, uExp: { value: 1 }, uAur: { value: 60 }, uStars: { value: 1 }, uSteps: { value: low ? 26 : 44 }, uRot: { value: new T.Matrix3() } });
  const u = quad.material.uniforms, sc = new T.Scene(); sc.add(quad);
  const geo = (la, lo) => V(Math.cos(la * D2R) * Math.cos(lo * D2R), Math.sin(la * D2R), -Math.cos(la * D2R) * Math.sin(lo * D2R));
  u.uMag.value.copy(geo(80.7, -72.7));
  u.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationX(1.05).multiply(new T.Matrix4().makeRotationY(2.2)));
  const cam = new T.PerspectiveCamera(48, 1, .01, 100);
  // s: шир., долг., высота, наклон, курс, сдвиг x/y, солнце (азимут, высота над местным горизонтом), яркость
  const K = [
    [0, 51, 24, .0628, -10, 6, 0, -.02, 33, -18.4, 1.45],
    [1, 50, 34, .30, -29, 4, 0, -.1, 40, -27, 1.4],
    [1.5, 40, 58, 1.5, -78, 0, .42, 0, 80, 20, 1.15],
    [2, 30, 78, 3.2, -90, 0, .46, 0, 95, 48, 1.1],
    [2.6, 25, 92, 15, -90, 0, .4, .1, 100, 55, 1.1],
    [3, 25, 96, 46, -90, 0, .36, .12, 100, 58, 1.2],
    [3.4, 40, 70, 9, -88, 0, 0, 0, 90, 20, 1.15],
    [4, 56, 40, .5, -42, 0, 0, -.2, 40, -44, 1.4],
    [5, 64, 36, .07, -24, 0, 0, 0, 30, -40, 1.6],
    // вывод: рассвет над Землёй
    [6, 44, 60, .12, -17, 52, 0, -.06, 60, -27.6, 1.5],
    [7, 45, 62, .115, -15, 55, 0, .02, 61, -22, 1.35],
    // галерея: Земля за спиной, медленно плывём вдоль Млечного Пути
    [8, 51, 24, 40, -14, -10, 0, 0, 190, -30, 1.3],
    [9, 51, 24, 40, 22, 26, 0, 0, 190, -30, 1.3]
  ].map(k => { const n = geo(k[1], k[2]), N = V(0, 1, 0).addScaledVector(n, -n.y).normalize(), E = V().crossVectors(N, n), A = k[8] * D2R, H = k[9] * D2R;
    const q = N.multiplyScalar(Math.cos(A)).addScaledVector(E, Math.sin(A)).multiplyScalar(Math.cos(H)).addScaledVector(n, Math.sin(H)); k[8] = Math.asin(q.y) / D2R; k[9] = Math.atan2(-q.z, q.x) / D2R; return k; });
  for (let i = 1; i < K.length; i++) while (K[i][9] - K[i - 1][9] > 180) K[i][9] -= 360; for (let i = 1; i < K.length; i++) while (K[i][9] - K[i - 1][9] < -180) K[i][9] += 360;
  const s = new Array(11);
  const at = t => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], q = clamp((t - a[0]) / (b[0] - a[0])), e = q * q * (3 - 2 * q), m = a[0] === 5 ? (q < .5 ? 0 : 1) : mix(q, e, .75); for (let k = 1; k < 11; k++) s[k] = k === 3 ? Math.exp(mix(Math.log(a[k]), Math.log(b[k]), m)) : mix(a[k], b[k], m); return s; };
  let alt = .0628; const n = V(), north = V(), east = V(), head = V(), dir = V(), up = V();
  return {
    scene: sc, camera: cam, height: () => alt * 6371000,
    update(t, p, ptr, asp) {
      const k = at(p), tall = asp < .85; n.copy(geo(k[1], k[2])); north.set(0, 1, 0).addScaledVector(n, -n.y).normalize(); east.crossVectors(north, n);
      const az = (k[5] + ptr.x * 5) * D2R, pi = (k[4] - ptr.y * 2.5) * D2R;
      head.copy(north).multiplyScalar(Math.cos(az)).addScaledVector(east, Math.sin(az));
      dir.copy(head).multiplyScalar(Math.cos(pi)).addScaledVector(n, Math.sin(pi)); up.copy(head).multiplyScalar(-Math.sin(pi)).addScaledVector(n, Math.cos(pi));
      alt = tall && k[3] > 1 ? k[3] * 1.5 : k[3];
      u.uCam.value.copy(n).multiplyScalar(1 + alt); cam.position.set(0, 0, 0); cam.up.copy(up); cam.lookAt(dir); cam.fov = tall ? 66 : 48;
      cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] = tall ? 0 : -k[6]; cam.projectionMatrix.elements[9] = k[7] + (tall && k[6] ? -.42 * Math.min(1, Math.abs(k[6]) * 3) : 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); cam.updateMatrixWorld();
      { const r = 1 + alt, c = V().copy(n).multiplyScalar(-r).applyMatrix4(cam.matrixWorldInverse), f = cam.projectionMatrix.elements; api.earth = c.z < 0 ? { x: ((f[0] * c.x + f[8] * c.z) / -c.z + 1) / 2, y: (1 - (f[5] * c.y + f[9] * c.z) / -c.z) / 2, r: f[5] / Math.sqrt(Math.max(.001, r * r - 1)) / 2 } : null; }
      u.uSun.value.copy(geo(k[8], k[9])); u.uRay.value.crossVectors(u.uSun.value, east.crossVectors(dir, up)).normalize();  u.uTime.value = t; u.uExp.value = k[10];
    }
  };
}

/* ================================================================== СИЯНИЕ */
async function aurora() {
  const az = 250 * D2R, el = 13;
  const sh = terrainUniforms({ sun: [Math.sin(az), Math.tan(el * D2R), -Math.cos(az)], sunCol: [.085, .115, .17], sky: [.010, .020, .030], fog: [.004, .017, .024], fogSun: [.004, .017, .024], sunEl: el, fogD: .022, fogH: .25, exp: 1.9, aur: .1 });
  const hr = [-3, 24], rock = await rockTex(), [a, b, mw] = await Promise.all([ground('ter', sh, 0, { hr, near: true, rough: { rock } }), ground('terf', sh, 0, { hr, order: 1, hole: [-5, 7, -9, 3, .4, .5] }), heaven()]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(58, 1, .02, 260);
  const sk = sky({ zen: [.0015, .004, .011], hor: [.006, .03, .035], stars: .95, exp: 1.5, mirror: 1 }, mw); sc.add(sk, a, b);
  sk.material.uniforms.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationX(1.2).multiply(new T.Matrix4().makeRotationY(.5)));
  // занавесы: длинные ленты со складками; второй комплект отражается в море
  const vert = /* glsl */`uniform float uTime,uMir; uniform vec4 uA,uB; varying vec2 vU; varying float vS; varying vec3 vW;
    void main(){ float u=uv.x,s=u*uA.x; float t=uTime*.05+uB.w;
      float fold=sin(s*.9+t*3.+uB.w*3.)*.55+sin(s*2.3-t*4.)*.28;
      float x=(u-.5)*uA.x+fold*uA.y*.6; float z=uA.z+sin(s*.16+t+uB.w)*uA.y*2.4+sin(s*.47-t*1.7+uB.w*2.)*uA.y+cos(s*1.6+t*3.)*uA.y*.34+(nz(vec2(s*1.1,t*2.+uB.w*9.))-.5)*uA.y*.7;
      float y=uB.x+uv.y*uB.y*(.65+.7*nz(vec2(s*.35+uB.w*7.,uTime*.06))); x+=uv.y*uv.y*1.2; z-=uv.y*1.4;
      vU=vec2(s,uv.y); vS=u; vW=vec3(x,y*uMir,z); gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
  const frag = /* glsl */`uniform float uTime,uI,uMir; uniform vec4 uB; varying vec2 vU; varying float vS; varying vec3 vW;
    void main(){ float s=vU.x,v=vU.y; if(uMir<0.){ float w=(nz(gl_FragCoord.xy*vec2(.02,.1)+uTime*.8)-.5); s+=w*.6; v=clamp(v+w*.1,0.,1.); }
      float r=nz(vec2(s*5.5+uB.w*31.,uTime*.22)),r2=nz(vec2(s*17.-uTime*.3,uB.w*5.+uTime*.2)),sl=nz(vec2(s*.55-uTime*.09+uB.w*13.,uTime*.05));
      float ray=.22+.9*r*r+.55*r2*r; float br=smoothstep(.18,.85,sl)*1.15+.1;
      v=clamp(v-r2*.07,0.,1.); float prof=smoothstep(0.,.17,v)*(exp(-v*4.2)+.16*exp(-v*1.5))*smoothstep(1.,.55,v); prof*=1.+.6*r2*smoothstep(0.,.3,v);
      vec3 c=mix(vec3(.08,1.,.4),vec3(.2,.5,.95),smoothstep(.18,.5,v)); c=mix(c,vec3(.75,.22,.95),smoothstep(.35,.8,v)); c=mix(vec3(.9,.35,.7),c,smoothstep(.0,.09,v)*.5+.5);
      float k=ray*br*prof*smoothstep(0.,.08,vS)*smoothstep(1.,.92,vS)*uI*exp(-length(vW-cameraPosition)*.006); if(uMir<0.)k*=.5;
      vec3 o=1.-exp(-c*k*1.35); gl_FragColor=vec4(pow(o,vec3(.8)),1.); }`;
  const rib = []; const seg = low ? 360 : 700;
  const g = new T.PlaneGeometry(1, 1, seg, 10);
  [[120, 2.2, -16, 8.6, 7.5, .1, 1.1], [110, 2.8, -27, 9, 9, .43, 1.15], [130, 2.0, -9, 8.8, 6.5, .77, .85], [260, 5, -74, 8, 17, .21, 1.5], [90, 1.8, -3.5, 9, 6, .61, .55]].forEach(r => {
    for (const mir of [1, -1]) {
      const m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: GLSL + vert, fragmentShader: FRAG + frag, side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uNoise: { value: noiseTex }, uTime: { value: 0 }, uMir: { value: mir }, uI: { value: r[6] }, uA: { value: new T.Vector4(r[0], r[1], r[2], 0) }, uB: { value: new T.Vector4(r[3], r[4], 0, r[5]) } } }));
      m.material.blending = T.CustomBlending; m.material.blendSrc = T.OneFactor; m.material.blendDst = T.OneMinusSrcColorFactor; m.frustumCulled = false; m.renderOrder = mir < 0 ? -5 : 4; sc.add(m); rib.push(m);
    }
  });
  const go = route([[-9,17,14],[-5,14.5,4],[-2.8,10.5,0],[-1.7,5,1.6],[-1.15,1.5,0.6],[-0.75,0.46,-1.9],[-0.62,0.17,-3.05]], [[2,13,-12],[2,13.5,-16],[1,12,-18],[0.5,9,-20],[0.8,4.4,-18],[1.4,1.7,-16],[1.5,1.3,-19]]);
  return {
    scene: sc, camera: cam, height: p => mix(112000, 200, smooth(.02, .85, p)),
    update(t, p, ptr, asp) {
      sh.uTime.value = t; sk.material.uniforms.uTime.value = t; rib.forEach(m => { m.material.uniforms.uTime.value = t; });
      sh.uAur.value = .11 + .035 * Math.sin(t * .5) + .012 * Math.sin(t * 1.7);
      go(cam, p); cam.fov = asp < .85 ? 74 : 60;
    }
  };
}

/* ================================================================== ЗВЕЗДОПАД */
async function stars() {
  const az = 128 * D2R, el = 20, hr = [-3, 27], TURN = 146 * D2R; // камера смотрит на юго-запад: там в августе стоит Млечный Путь
  const sh = terrainUniforms({ sun: [Math.sin(az), Math.tan(el * D2R), -Math.cos(az)], sunCol: [.50, .61, .88], sky: [.034, .050, .098], fog: [.012, .02, .042], fogSun: [.03, .04, .07], sunEl: el, fogD: .016, fogH: .55, fogY: 2.4, exp: 1.5 });
  const rock = await rockTex(), [n, a, b, mw] = await Promise.all([ground('altn', sh, 1, { hr, near: true, rough: { rock } }), ground('alt', sh, 1, { hr, near: true, order: 1, rough: { rock }, hole: [-18, -12, 15.2, 21.2, .05, .3] }), ground('altf', sh, 1, { hr, order: 2, hole: [-40, -8, 10, 42, .6, 1] }), heaven()]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(62, 1, .01, 320);
  const sk = sky({ zen: [.002, .004, .013], hor: [.018, .026, .05], stars: 1.5, exp: 1.6 }, mw); sc.add(sk, n, a, b);
  const N = 28, mA = new Float32Array(N * 3), mB = new Float32Array(N * 3), mT = new Float32Array(N * 3).fill(-99);
  const met = sprites(N, { aA: { a: mA, n: 3 }, aB: { a: mB, n: 3 }, aT: { a: mT, n: 3 } }, /* glsl */`uniform float uTime,uPx; attribute vec3 aA,aB,aT; varying vec2 vU; varying float vK,vB;
    void main(){ float k=(uTime-aT.x)/aT.y; vK=k; vB=aT.z; vU=position.xy*.5+.5; if(k<0.||k>1.35){ gl_Position=vec4(2.,2.,2.,1.); return; }
      float h=min(1.,k*1.15),l=max(0.,k*1.05-.42); vec4 H=projectionMatrix*vec4(mat3(viewMatrix)*mix(aA,aB,h),1.),L=projectionMatrix*vec4(mat3(viewMatrix)*mix(aA,aB,l),1.);
      if(H.w<.01||L.w<.01){ gl_Position=vec4(2.,2.,2.,1.); return; } vec2 as=vec2(projectionMatrix[1][1]/projectionMatrix[0][0],1.); vec2 a=H.xy/H.w,b=L.xy/L.w,dr=normalize((a-b)*as+1e-5),nn=vec2(-dr.y,dr.x);
      float w=.003+.0045*aT.z; vec2 p=mix(b,a,vU.x)+(nn*position.y*w*3.+dr*(vU.x>.5?w*3.:0.))/as; gl_Position=vec4(p,.9998,1.); }`,
  /* glsl */`varying vec2 vU; varying float vK,vB; void main(){ float y=abs(vU.y-.5)*2.; float core=exp(-y*y*26.)+.22*exp(-y*y*4.); float tail=pow(vU.x,2.4); float hd=exp(-pow((1.-vU.x)*14.,2.))*exp(-y*y*5.); float f=smoothstep(0.,.12,vK)*smoothstep(1.3,.75,vK);
      vec3 c=mix(vec3(.35,.95,.7),vec3(.95,.97,1.),smoothstep(.45,.95,vU.x))*core*tail+vec3(1.,.95,.85)*hd*1.4; gl_FragColor=vec4(c*f*(.45+vB),1.); }`, {}, { add: true, order: -4, depthTest: false });
  sc.add(met);
  // все метеоры летят из одной точки — радианта
  const UP = V(0, 1, 0), radiant = V(.35, .62, -.7).normalize().applyAxisAngle(UP, TURN), side = V(); let idx = 0, next = 0, flash = 0, count = 0; const tmp = V(), ax = V(); let clock = 0;
  function shoot(dir, bright) {
    const i = idx++ % N; const away = dir.clone().sub(radiant.clone().multiplyScalar(dir.dot(radiant))); if (away.length() < .05) away.set(R() - .5, -.4, 0); away.normalize();
    const len = .24 + R() * .34 + bright * .3, e = dir.clone().addScaledVector(away, len).normalize();
    mA.set([dir.x, dir.y, dir.z], i * 3); mB.set([e.x, e.y, e.z], i * 3); mT.set([clock, .5 + R() * .45 + bright * .5, bright], i * 3);
    for (const k of ['aA', 'aB', 'aT']) met.geometry.attributes[k].needsUpdate = true; if (bright > .7) flash = 1; count++;
  }
  const go = route([[-12.3,4.2,13.2],[-13.2,3.95,15],[-14.2,3.75,17],[-15.3,3.55,18.9],[-16.4,3.36,20.4]], [[-22,3.1,25],[-22,3.5,25.6],[-22.2,4.2,26.4],[-22.5,5.2,27],[-22.8,6.5,27]]);
  return {
    scene: sc, camera: cam, height: p => mix(100000, 1760, smooth(0, .4, p)), count: () => count,
    tap(ndc) { tmp.set(ndc.x, ndc.y, .5).unproject(cam).sub(cam.position).normalize(); if (tmp.y > .02) { shoot(tmp.clone(), .8 + R() * .3); return true; } return false; },
    update(t, p, ptr, asp) {
      clock = t; met.material.uniforms.uTime.value = t; sh.uTime.value = t; const su = sk.material.uniforms; su.uTime.value = t;
      // небо поворачивается вместе с прокруткой
      su.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationX(1.32).multiply(new T.Matrix4().makeRotationAxis(ax.set(0, .766, -.643), -.2 + p * .8 + t * .003)).multiply(new T.Matrix4().makeRotationY(1.35 - TURN)));
      if (t > next) { next = t + mix(.9, .16, smooth(.1, .7, p)) * (.4 + R() * 1.2); const c = V(); cam.getWorldDirection(c); side.crossVectors(c, UP).normalize(); c.addScaledVector(side, (R() - .5) * 1.7); c.y += (R() - .25) * 1.0; c.normalize(); if (c.y > .05) shoot(c, R() < .07 ? .95 : R() * .5); }
      flash *= .93; sh.uFlash.value = flash * .16;
      go(cam, p); cam.fov = asp < .85 ? 68 : 50;
    }
  };
}

/* ------------------------------------------------------------------ точный рельеф для гор
   Высоты Copernicus GLO-30 и снимок Sentinel-2 заранее досчитаны до шага 5 м: кулуары, снежные языки, тени.
   Сетка густая там, где пролетает камера, и редкая там, где её не видно. */
const REL = {
  mtn: { cx: 0.3, cz: 4.2, km: 20, min: 1890.2838490410309 },
  mid: { cx: -0.5, cz: 2.5, km: 72, min: 603.0817243416235 },
  far: { cx: 0, cz: 0, km: 150, min: 0 },
  ter: { cx: 1, cz: -3, km: 12, min: -6.35, drop: -1 },
  terf: { cx: 0, cz: -1, km: 44, min: -6.13, drop: -1 },
  bai: { cx: -14, cz: -12, km: 48, min: 436.37, drop: 450 },
  altn: { cx: -15, cz: 18.2, km: 6, min: 2729.75 },
  alt: { cx: -24, cz: 26, km: 32, min: 2445.85 },
  altf: { cx: -20, cz: 16, km: 110, min: 1412.94 },
  gey: { cx: -0.6, cz: 0.6, km: 8, min: 201.34 },
  geym: { cx: 1, cz: -3, km: 26, min: -1.52 },
  geyf2: { cx: 0, cz: -4, km: 90, min: -2.77, q: 0.5 }
};
// сетку разбирает отдельный поток (relief.js); если его нет — то же самое здесь
let crew = null, jobs = new Map(), jobN = 0;
function relief(...args) {
  const direct = () => import('./relief.js').then(m => m.relief(...args));
  if (crew === null) try {
    crew = new Worker(new URL('./relief.js', import.meta.url), { type: 'module' });
    crew.onmessage = e => { const j = jobs.get(e.data.id); jobs.delete(e.data.id); if (j) e.data.err ? j.rej(new Error(e.data.err)) : j.res(e.data.r); };
    crew.onerror = () => { crew = false; jobs.forEach(j => j.again()); jobs.clear(); };
  } catch (e) { crew = false; }
  if (!crew) return direct();
  return new Promise((res, rej) => { const id = ++jobN; jobs.set(id, { res, rej, again: () => direct().then(res, rej) }); crew.postMessage({ id, args }); });
}
// участок рельефа: общие вершины, отдельная сетка на каждую плитку; плитки вне кадра не рисуются, ближние идут первыми
async function land(file, M, material, { hole, points, cells, order = 0 } = {}) {
  const r = await relief(BASE + file, { cx: M.cx, cz: M.cz, km: M.km, min: M.min, q: M.q, drop: M.drop }, hole, points, cells), g = new T.Group(), at = new T.BufferAttribute(r.pos, 3);
  const one = new T.BufferGeometry(); one.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3)); one.computeBoundingSphere();
  for (const [from, count, x, y, z, rad] of r.tiles) {
    const t = new T.BufferGeometry(); t.setAttribute('position', at); t.setIndex(new T.BufferAttribute(r.ix.subarray(from, from + count), 1));
    t.boundingSphere = one.boundingSphere.clone(); t.boundingSphere.center.set(x, y, z); t.boundingSphere.radius = rad;
    const m = new T.Mesh(t, material); m.renderOrder = order; m.matrixAutoUpdate = false; g.add(m);
  }
  g.material = material; g.ground = r.ground; return g;
}
// земля одного места: карты и сетка; rough — общая фактура камня (и листвы)
async function ground(name, sh, kind, { hr = [-3, 15], near = false, rough = {}, wood, hole, points, order = 0 } = {}) {
  const s = low ? '-s' : '', M = REL[name], v = x => ({ value: x });
  const [c, G] = await Promise.all([tex(name + '-c' + s + '.webp'), pack(['nx', 'nz', 'hor', 'ao'].map(k => name + '-' + k + s + '.webp'), false, wood && { map: name + '-cr' + s + '.webp', km: M.km, ys: wood })]);
  const mat = new T.ShaderMaterial({ defines: Object.assign({ KIND: kind }, near ? { NEAR: 1 } : {}), vertexShader: LAND_VERT, fragmentShader: FRAG + LAND_FRAG, uniforms: Object.assign({}, sh, { tC: v(c), tG: v(G), tD: v(rough.rock || noiseTex), tF: v(rough.leaf || noiseTex), uHR: { value: new T.Vector2(hr[0], hr[1]) }, uMap: v(V(M.cx, M.cz, 1 / M.km)) }) });
  return land(name + '-m.bin', M, mat, { hole, points, order });
}
const plane8 = name => image(name, t => { t.colorSpace = T.NoColorSpace; t.format = T.RedFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; });
// четыре серые карты складываем в одну цветную: в кадре это одно чтение вместо четырёх
async function pack(files, repeat, wood) {
  const u = {}, list = await Promise.all((wood ? [...files, wood.map] : files).map(plane8)); list.forEach((t, i) => u['t' + i] = { value: t });
  const im = list[list.length - 1].image, rt = new T.WebGLRenderTarget(im.width, im.height, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: false, anisotropy: low ? 4 : 8 });
  rt.texture.colorSpace = T.NoColorSpace; if (repeat) rt.texture.wrapS = rt.texture.wrapT = T.RepeatWrapping;
  // кроны деревьев лежат отдельной картой высот: наклоны и тень между ними досчитываются здесь, один раз
  if (wood) { u.uE = { value: new T.Vector3(1 / im.width, im.width / 4096, 7 * wood.ys * .9) }; u.uK = { value: 7 * wood.ys * .9 * im.width / (wood.km * 2000) }; }
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ defines: wood ? { WOOD: 1 } : {}, vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: /* glsl */`precision highp float; varying vec2 v; uniform sampler2D t0,t1,t2,t3,t4; uniform vec3 uE; uniform float uK;
    void main(){ vec4 c=vec4(texture2D(t0,v).r,texture2D(t1,v).r,texture2D(t2,v).r,texture2D(t3,v).r);
      #ifdef WOOD
      #define C(a_,b_) texture2D(t4,v+vec2(a_,b_)*uE.x).r
      vec2 n=c.rg*2.-1.; float ny=sqrt(max(.03,1.-dot(n,n))); vec2 s=-n/ny+vec2(C(1.,0.)-C(-1.,0.),C(0.,-1.)-C(0.,1.))*uK; c.rg=-s/sqrt(dot(s,s)+1.)*.5+.5;
      float m=0.; for(int i=0;i<12;i++){ float a=float(i)*2.1,r=(1.+float(i)*.42)*uE.y; m+=C(cos(a)*r,sin(a)*r); } c.a*=1.-clamp((m/12.-C(0.,0.))*uE.z*.16,-.12,.62);
      #endif
      gl_FragColor=c; }`, uniforms: u, depthTest: false, depthWrite: false })), sc = new T.Scene();
  m.frustumCulled = false; sc.add(m); const was = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(sc, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(was);
  list.forEach(t => t.dispose()); m.geometry.dispose(); m.material.dispose(); rt.texture.userData.rt = rt; return rt.texture;
}

// небо рассвета: тень Земли у горизонта, розовый пояс Венеры над ней, синева выше
const DAWN = /* glsl */`
uniform vec3 uSunD; uniform float uW,uE;
vec3 dawn(vec3 d){
  float e=max(d.y+.02,0.); vec2 a=normalize(d.xz),s=normalize(uSunD.xz); float m=dot(a,s); float an=smoothstep(.45,-.75,m),su=smoothstep(.0,1.,m);
  vec3 zen=mix(vec3(.012,.026,.085),vec3(.045,.125,.33),uW), hor=mix(vec3(.10,.125,.24),vec3(.36,.375,.48),uW);
  hor=mix(hor,mix(vec3(.95,.36,.16),vec3(1.5,.92,.56),uW),su*.85);
  vec3 c=mix(hor,zen,1.-exp(-e*mix(4.2,3.4,uW)));
  float hb=.035-uE*1.1; // край тени Земли опускается, пока солнце поднимается
  float belt=exp(-pow((e-hb-.1)/.11,2.)); c+=mix(vec3(.165,.078,.080),vec3(.26,.125,.10),uW)*belt*(.35+.65*an)*mix(1.,.75,uW);
  c=mix(c,vec3(.085,.115,.21)+uW*vec3(.22,.22,.24),smoothstep(hb+.08,hb-.05,e)*.5*(1.-su)*(1.-uW*.6));
  float g=max(dot(d,uSunD),0.); c+=mix(vec3(1.3,.45,.16),vec3(1.6,.95,.5),uW)*(pow(g,6.)*.28+pow(g,48.)*.7)*smoothstep(-.06,.01,uE);
  return c;
}
`;
const MSKY = /* glsl */`
uniform float uTime,uStars; uniform mat3 uRot; varying vec3 vDir;
${HEAVEN}${DAWN}
void main(){
  vec3 d=normalize(vDir); float px=length(fwidth(d))*.62; vec3 c=dawn(d);
  // перистые облака: высоко, поэтому загораются первыми
  if(d.y>.005){ vec2 p=d.xz/(d.y+.11); p=mat2(.83,.56,-.56,.83)*p; vec2 q=p*vec2(.55,2.1)+vec2(uTime*.0022,0.); float cov=smoothstep(.46,.72,fbm(p*.42+11.)); if(cov>0.){ float w=fbm(q*1.3+3.); float f=fbm(q*vec2(2.1,5.)+w*2.6+7.)*.62+fbm(q*vec2(6.5,17.)+w*4.)*.38; float a=smoothstep(.42,.86,f+cov*.28-.1)*cov*smoothstep(.02,.2,d.y)*.62;
    float g=max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uSunD.x,0.,uSunD.z)))*.5+.5,0.); vec3 k=mix(vec3(.62,.2,.2),vec3(1.18,.66,.5),uW)*(.55+.7*g); k=mix(vec3(.12,.13,.24),k,smoothstep(-.045,.0,uE)); c=mix(c,k,a); } }
  if(uStars>0.) c+=starry(uRot*d,px)*uStars*smoothstep(.02,.5,d.y);
  gl_FragColor=vec4(dith(film(c)),1.);
}`;

const MTN_FRAG = /* glsl */`
uniform sampler2D tC,tG; uniform vec3 uSun,uSunCol,uSky; uniform float uSunEl,uTime,uTop,uNear;
varying vec3 vW; varying vec2 vUv;
${DAWN}
${TRI}
void main(){
  vec3 V=vW-cameraPosition; float d=length(V); V/=d; vec3 dx=dFdx(vW),dy=dFdy(vW);
  vec3 alb=lin(texture2D(tC,vUv).rgb); vec4 g=texture2D(tG,vUv);
  vec3 n=vec3(g.r*2.-1.,0.,g.g*2.-1.); n.y=sqrt(max(.03,1.-n.x*n.x-n.z*n.z)); n=normalize(n); vec3 n0=n;
  float snow=smoothstep(.2,.46,dot(alb,vec3(.3,.5,.2)));
  #ifdef NEAR
  if(d<14.){
    vec3 w=sides(n); float k1=exp(-d*.13),k2=exp(-d*.34),k3=exp(-d*2.2);
    vec3 ga,gb=vec3(0.),gc=vec3(0.); vec2 b=vec2(.5),c3=vec2(.5); float r=1.-snow;
    vec2 a=TRI(tD,5.3,ga); if((r+.12*snow)*k2>.02) b=TRI(tD,19.7,gb); if(r*k3>.03) c3=TRI(tD,83.,gc);
    alb*=max(.2,1.+r*((a.g-.5)*2.1*k1+(b.g-.5)*2.1*k2+(c3.g-.5)*1.4*k3)); alb*=1.+r*(a.r-.5)*.7*k1;
    float wind=nz(vec2(vW.x*9.+vW.z*3.,vW.z*34.-vW.x*11.))+.5*nz(vec2(vW.x*31.,vW.z*95.));
    // наклоны камня (b,a) раскладываем по трём проекциям
    vec3 dn=r*(ga*1.15*k1+gb*1.25*k2+gc*1.*k3)+snow*(ga*.10*k1+gb*.12*k2+vec3(wind-.75,0.,.35*(wind-.75))*.16*k2); dn-=n*dot(dn,n); n=normalize(n-dn); if(dot(n,n0)<.1) n=n0;
  }
  #endif
  float hor=g.b*15.-3., ao=g.a;
  float lit=smoothstep(-.32,.42,uSunEl-hor);
  float dif=dot(n,uSun); dif=mix(max(dif,0.),max(dif*.9+.1,0.),snow);
  // свет: прямое солнце, небо, отражение от освещённых снегов напротив
  vec3 sky=uSky*ao*(.58+.42*n.y); vec3 opp=normalize(vec3(-uSun.x,.25,-uSun.z));
  vec3 bounce=uSunCol*(.012+.05*uW)*ao*(max(dot(n,opp),0.)*.8+.35);
  vec3 c=alb*(uSunCol*dif*lit+sky+bounce);
  c+=snow*uSunCol*lit*pow(max(dot(n,normalize(uSun-V)),0.),18.)*.06;
  // воздух: синева копится с расстоянием, в долинах гуще
  float ym=.5*(cameraPosition.y+vW.y); vec3 tau=d*(vec3(.0075,.0155,.034)*exp(-ym*.125)+vec3(.0085)*exp(-max(ym-1.6,0.)*.85)); vec3 tr=exp(-tau);
  vec3 air=dawn(normalize(vec3(V.x,.015,V.z)));
  // облака в долинах: у самой кромки склон уже в тумане
  float yy=vW.y+(vW.x*vW.x+vW.z*vW.z)*.0000785;
  if(yy<uTop+.3){ float m=soft2(vW.xz*1.6+uTime*.004)*.2+soft(vW.xz*6.)*.05; float k=smoothstep(uTop+.10,uTop-.16,yy-m+.06); vec3 cl=mix(uSky*1.25,uSunCol*.34+uSky,smoothstep(2.4,5.2,uSunEl)*.6); c=mix(c,cl,k*.92); }
  c=c*tr+air*(1.-tr);
  gl_FragColor=vec4(dith(film(c)),1.);
}`;

// море облаков: луч идёт до бугристой поверхности и тает у склонов
const SEA_VERT = /* glsl */`uniform float uTop; varying vec3 vW; void main(){ vec3 p=vec3(position.x+cameraPosition.x,0.,position.z+cameraPosition.z); p.y=uTop+.2-dot(p.xz,p.xz)*.0000785; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SEA_FRAG = /* glsl */`
uniform sampler2D tLo; uniform vec3 uSun,uSunCol,uSky,uLo; uniform float uSunEl,uTime,uTop; varying vec3 vW;
${DAWN}
float ground(vec2 p){ vec2 u=(p-uLo.xy)/uLo.z+.5; return 2.2+1.4*texture2D(tLo,vec2(u.x,1.-u.y)).r; }
float rough(vec2 p){ p+=vec2(uTime*.006,uTime*.0025); return (nz(p*.55)-.5)*.2+(puff(p*1.35)-.55)*.24; }
float top(vec2 p){ vec2 q=p+vec2(uTime*.006,uTime*.0025); return rough(p)+puff(q*10.8+3.1+uTime*.05)*.03; }
void main(){
  vec3 V=vW-cameraPosition; float t=length(V); V/=t; vec3 o=cameraPosition; vec3 p=vW; float h=1.,s=0.; float far=t,mn=9.;
  for(int i=0;i<STEPS;i++){ h=p.y+dot(p.xz,p.xz)*.0000785-uTop-rough(p.xz); if(h<.004)break; if(s>0.) mn=min(mn,p.y+dot(p.xz,p.xz)*.0000785-ground(p.xz)); float st=h/(-V.y+.42)+.0012*far; p+=V*st; s+=st; if(s>9.)break; }
  float y=p.y+dot(p.xz,p.xz)*.0000785, gr=ground(p.xz); float a=smoothstep(.0,.2,uTop+top(p.xz)-gr)*smoothstep(1.,.2,h*3.); float dd=length(p-o);
  a*=smoothstep(.0,.15,mn); if(a<.004) discard;
  float e=.02+dd*.0035; float h0=top(p.xz); vec3 n=normalize(vec3(h0-top(p.xz+vec2(e,0.)),e*1.1,h0-top(p.xz+vec2(0.,e))));
  // собственная тень: соседние бугры в сторону солнца
  vec2 sd=normalize(uSun.xz); float tn=max(uSun.y,.06); float sh=0.; for(int i=1;i<4;i++){ float q=float(i*i)*.09; sh=max(sh,(top(p.xz+sd*q)-h0)/q-tn); } sh=exp(-max(sh,0.)*7.);
  float lit=smoothstep(1.2,5.,uSunEl)*sh; float dif=max(dot(n,uSun)*.75+.25,0.);
  float cv=smoothstep(-.14,.12,h0); vec3 c=uSky*(1.35+.9*cv)*(.75+.25*n.y)+uSunCol*(dif*lit*.5+.035*uW);
  float ym=.5*(o.y+y); vec3 tr=exp(-dd*(vec3(.0075,.0155,.034)*exp(-ym*.125)+vec3(.0085)*exp(-max(ym-1.6,0.)*.85))); vec3 air=dawn(normalize(vec3(V.x,.015,V.z))); c=c*tr+air*(1.-tr);
  a*=smoothstep(60.,30.,dd)*.97; vec3 f=dith(film(c)); gl_FragColor=vec4(f*a,a);
}`;

/* ================================================================== ГОРЫ */
async function mountains() {
  const az = 100 * D2R, f = v => ({ value: v }), s = low ? '-s' : '', TOP = 2.86;
  const sh = { uNoise: f(noiseTex), uTile: f(tileTex), uSun: f(V(0, 1, 0)), uSunD: f(V(0, 1, 0)), uSunCol: f(V(1, 1, 1)), uSky: f(V(.1, .2, .3)), uSunEl: f(0), uTime: f(0), uTop: f(TOP), uW: f(0), uE: f(0), tD: f(null) };
  const hMid = [-8.9, 9.5, -5.0, 13.4], hFar = [-34, 34, -32, 37];
  const part = async (name, order, hole) => {
    const M = REL[name], [c, G] = await Promise.all([tex(name + '-c' + s + '.webp'), pack(['nx', 'nz', 'hor', 'ao'].map(k => name + '-' + k + s + '.webp'))]);
    const mat = new T.ShaderMaterial({ defines: name === 'mtn' ? { NEAR: 1 } : {}, vertexShader: LAND_VERT, fragmentShader: FRAG + MTN_FRAG, uniforms: Object.assign({}, sh, { tC: f(c), tG: f(G), uMap: f(V(M.cx, M.cz, 1 / M.km)) }) });
    return land(name + '-m' + (name === 'mtn' ? s : '') + '.bin', M, mat, { hole, order });
  };
  sh.tD.value = await rockTex();
  const a = await part('mtn', 0), b = await part('mid', 1, hMid), c = await part('far', 2, hFar), [mw, lo] = await Promise.all([heaven(), tex('lo.webp')]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(33, 1, .02, 260);
  const sk = full(MSKY, { ...mw, uStars: f(0), uRot: f(new T.Matrix3()), uTime: sh.uTime, uSunD: sh.uSunD, uW: sh.uW, uE: sh.uE });
  const sea = new T.Mesh(rings(72, 40, .3, 1.155), new T.ShaderMaterial({ defines: { STEPS: low ? 12 : 20 }, vertexShader: SEA_VERT, fragmentShader: FRAG + SEA_FRAG, uniforms: Object.assign({}, sh, { tLo: f(lo), uLo: f(V(REL.mid.cx, REL.mid.cz, REL.mid.km)) }), transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor })); sea.frustumCulled = false; sea.renderOrder = 4;
  sc.add(sk, a, b, c, sea);
  // позёмка у камеры
  const n = low ? 200 : 460;
  const sn = sprites(n, { aS: rnd(n, 4, () => [R(), R(), R(), R()]) }, /* glsl */`uniform float uTime,uK; attribute vec4 aS; varying vec2 vU; varying float vA; void main(){ vU=position.xy; vec3 p=aS.xyz*2.-1.; vec3 b=vec3(.5,.28,.5); vec3 q=p*b+vec3(-uTime*.045*(1.+aS.w),-uTime*.006,uTime*.02+sin(uTime+aS.w*30.)*.005); q=mod(q-cameraPosition+b,b*2.)-b; vec4 m=viewMatrix*vec4(cameraPosition+q,1.); float d=length(q); m.xy+=position.xy*(.00035+.0007*aS.w)*vec2(1.7,1.); vA=smoothstep(.5,.15,d)*smoothstep(.03,.09,d)*uK; gl_Position=projectionMatrix*m; }`,
    /* glsl */`varying vec2 vU; varying float vA; uniform vec3 uC; void main(){ float a=exp(-dot(vU,vU)*3.5)*vA; gl_FragColor=vec4(uC*a,a*.6); }`, { uK: { value: 0 }, uC: { value: V(1, .82, .76) } });
  sc.add(sn);
  const go = route([[5.35,4.98,13.6],[4.95,4.9,12.6],[4.35,4.77,11.1],[3.5,4.6,9.2],[2.95,4.55,8.2],[2.6,4.57,7.2],[2.4,4.62,6.5]], [[-1.1,6.6,-4.6],[-1.15,6.75,-4.6],[-1.2,6.2,-4.6],[-1.2,4.95,-4.6],[-1.15,4.52,-4.6],[-1.1,4.54,-4.6],[-1.1,4.6,-4.6]]);
  return {
    // упрощение на ходу, если устройство не успевает
    lite() { sea.material.defines.STEPS = 8; sea.material.needsUpdate = true; sn.visible = false; },
    scene: sc, camera: cam, height: p => mix(6200, 5642, smooth(0, 1, p)),
    update(t, p, ptr, asp) {
      sh.uTime.value = t;
      // солнце встаёт вместе с прокруткой: свет спускается с вершин в долины
      const e = mix(-1.7, 3.9, Math.pow(clamp(p * 1.04), 1.1)), w = smooth(-1.2, 6, e), el = Math.max(e, 1.6) * D2R;
      sh.uSunEl.value = e; sh.uE.value = e * D2R; sh.uW.value = w; sh.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); sh.uSunD.value.set(Math.sin(az) * Math.cos(e * D2R), Math.sin(e * D2R), -Math.cos(az) * Math.cos(e * D2R));
      sh.uSunCol.value.set(mix(3.1, 2.95, w), mix(.80, 1.36, w), mix(.44, .74, w)); sh.uSky.value.set(mix(.052, .098, w), mix(.085, .158, w), mix(.175, .30, w));
      sk.material.uniforms.uStars.value = .8 * (1 - smooth(-1.6, .6, e));
      sn.material.uniforms.uTime.value = t; sn.material.uniforms.uK.value = smooth(.35, .8, p) * .55;
      go(cam, p); cam.position.x += Math.sin(t * .21) * .004; cam.position.y += Math.sin(t * .33) * .003; cam.fov = asp < .85 ? 52 : (asp < 1.4 ? 38 : 33) + 7 * (1 - smooth(.2, .62, p));
    }
  };
}

/* ================================================================== ГЕЙЗЕРЫ */
async function geysers() {
  const az = 278 * D2R, sun = [Math.sin(az), Math.tan(26 * D2R), -Math.cos(az)];
  const sh = terrainUniforms({ sun, sunCol: [3.3, 2.5, 1.62], sky: [.46, .56, .66], ground: [.09, .08, .04], fog: [.50, .55, .54], fogSun: [1.3, 1.02, .7], sunEl: 26, fogD: .055, fogH: 1.1, fogY: .3, exp: 1.02, mist: .55, mistTop: .34, detail: 1.35, sat: .78 });
    const sc = new T.Scene(), cam = new T.PerspectiveCamera(56, 1, .004, 160);
  const sk = sky({ zen: [.14, .3, .46], hor: [.8, .72, .56], sunC: [1.6, 1.05, .6], sun, fog: [.62, .62, .55], exp: 1.02, glow: 1 }); sc.add(sk);
  // столбы пара: [x, z, высота, ширина, сила]
  const vents = [[-.42, -.28, .30, .050, 1], [-.18, -.42, .22, .04, .8], [.05, -.22, .26, .045, .9], [-.62, -.02, .2, .04, .8], [.28, -.5, .34, .06, .9], [-.05, -.75, .28, .05, .8], [.5, -.95, .3, .06, .7], [-.85, .35, .24, .05, .8], [-1.05, .95, .22, .05, .7], [-1.45, 1.7, .26, .06, .7], [.9, -1.35, .34, .07, .7], [1.3, -1.9, .36, .08, .7], [-1.7, 2.7, .24, .06, .55]];
  const big = [-.3, -.02], rock = await rockTex(), leaf = await pack(['leaf-h.webp', 'leaf-c.webp', 'leaf-x.webp', 'leaf-y.webp'], true), hr = [-3, 38];
  const [a, b, c] = await Promise.all([ground('gey', sh, 2, { hr, near: true, wood: 1.25, rough: { rock, leaf }, points: [big, ...vents] }), ground('geym', sh, 2, { hr, near: true, order: 1, rough: { rock, leaf }, hole: [-4.6, 3.4, -3.4, 4.6, .05, .4] }), ground('geyf2', sh, 2, { hr, order: 2, hole: [-12, 14, -16, 10, .4, 1] })]);
  sc.add(a, b, c);
  const per = low ? 16 : 30, n = vents.length * per;
  const G = i => a.ground[i + 1];
  const STV = /* glsl */`uniform float uTime; uniform vec3 uWind; attribute vec4 aP,aS; attribute vec2 aO; varying vec2 vU; varying float vA,vL,vR,vH; void main(){ float k=fract(uTime*.045*(.8+aS.x*.4)+aS.y); float sz=aP.w*(.35+3.2*pow(k,.75)); vec3 p=aP.xyz+vec3(0.,pow(k,.82)*aO.x,0.)+uWind*k*k*aO.x*1.3; p.x+=(aS.z-.5)*aP.w*(.4+k*2.); p.z+=(aS.w-.5)*aP.w*(.4+k*2.);
      vec4 m=viewMatrix*vec4(p,1.); float d=-m.z; vR=aS.x*20.; float an=aS.z*6.28+(aS.w-.5)*k*1.6; mat2 r=mat2(cos(an),-sin(an),sin(an),cos(an)); vU=position.xy; vec2 q=r*position.xy*sz; m.xy+=q; vH=(p.y-aP.y+q.y)/aP.w; vL=k; vA=smoothstep(0.,.07,k)*pow(1.-k,1.35)*aO.y*smoothstep(sz*.35,sz*1.6,d); gl_Position=projectionMatrix*m; }`;
  const STF = /* glsl */`uniform float uTime; uniform vec3 uLit,uDark; varying vec2 vU; varying float vA,vL,vR,vH; void main(){ float r=length(vU); if(r>1.)discard; float f=soft(vU*3.2+vR+vec2(0.,-uTime*.14)); float a=smoothstep(1.,.15,r+(f-.5)*1.7)*smoothstep(1.,.62,r)*smoothstep(-.1,1.1,vH)*vA*.55; vec3 c=mix(uDark,uLit,clamp(.5+f*.75-.35+vU.y*.12-vU.x*.25,0.,1.)); gl_FragColor=vec4(film(c)*a,a); }`;
  const lit = { uLit: { value: V(1.35, 1.12, .85) }, uDark: { value: V(.42, .47, .5) }, uWind: { value: V(.35, 0, -.12) } };
  const st = sprites(n, { aP: rnd(n, 4, i => { const v = vents[(i / per) | 0]; return [v[0], G((i / per) | 0) - .004, v[1], v[3]]; }), aO: rnd(n, 2, i => { const v = vents[(i / per) | 0]; return [v[2], v[4]]; }), aS: rnd(n, 4, () => [R(), R(), R(), R()]) }, STV, STF, lit);
  sc.add(st);
  // «Великан»: извержение воды и пара
  const by = a.ground[0]; const nb = low ? 900 : 2600, ns = low ? 34 : 70; let erupt = -99, auto = false; const E = { uE: { value: 0 }, uAge: { value: 9 } };
  const wat = sprites(nb, { aS: rnd(nb, 4, () => [R(), R(), R(), R()]) }, /* glsl */`uniform float uTime,uE; uniform vec3 uO; attribute vec4 aS; varying vec2 vU; varying float vA; void main(){ float T=1.15+aS.x*.5,k=fract(uTime/T*.62+aS.y); float s=(.34+.66*aS.z)*uE; float v=.30*s; vec3 p=uO+vec3(0.,v*k*1.9-.30*k*k*1.75*(.6+.4*s),0.); float sp=(.003+.05*k*k)*(.2+aS.w); p.x+=cos(aS.x*44.)*sp*s; p.z+=sin(aS.x*44.)*sp*s; vec4 m=viewMatrix*vec4(p,1.); vU=position.xy; float z=(.0008+.0042*k*k)*(.6+aS.w); m.xy+=position.xy*z*vec2(.7,2.1); vA=smoothstep(0.,.04,k)*smoothstep(1.,.6,k)*uE*step(uO.y-.004,p.y); gl_Position=projectionMatrix*m; }`,
    /* glsl */`varying vec2 vU; varying float vA; void main(){ float a=exp(-dot(vU,vU)*3.)*vA*.38; gl_FragColor=vec4(vec3(1.,.96,.9)*a,a); }`, { uO: { value: V(big[0], by, big[1]) }, uE: E.uE }, { order: 6 });
  const bst = sprites(ns, { aP: rnd(ns, 4, () => [big[0], by, big[1], .075]), aO: rnd(ns, 2, () => [.62, 1]), aS: rnd(ns, 4, () => [R(), R(), R(), R()]) }, STV.replace('*aO.y*', '*aO.y*uE*').replace('uniform float uTime;', 'uniform float uTime,uE;').replace('*.045*', '*.085*'), STF, Object.assign({}, lit, { uE: { value: 0 } }), { order: 5 });
  sc.add(bst, wat);
  const go = route([[-2.5, 1.95, 6.4], [-2.05, 1.18, 4.2], [-1.55, .98, 2.5], [-1.28, .99, 1.5], [-1.12, .99, 1.02], [-1.02, 1.0, .82]], [[-1.2, .7, 1], [-1.0, .7, .2], [-.7, .72, -.4], [-.35, .78, -.6], [-.2, .84, -.5], [-.12, .90, -.5]]);
  let now = 0;
  return {
    scene: sc, camera: cam, height: p => mix(2400, 550, smooth(0, .9, p)),
    tap() { if (now - erupt > 3) { erupt = now; return true; } return false; },
    update(t, p, ptr, asp) {
      now = t; if (p > .58 && !auto) { auto = true; erupt = t; } if (p < .3) auto = false; if (p > .55 && t - erupt > 15) erupt = t;
      const g = t - erupt, e = smooth(0, 1.2, g) * smooth(8.5, 5, g); E.uE.value = e; bst.material.uniforms.uE.value = Math.max(e, smooth(0, 1.5, g) * smooth(13, 7, g)) + .12;
      for (const m of [st, wat, bst]) m.material.uniforms.uTime.value = t; sh.uTime.value = t; sk.material.uniforms.uTime.value = t;
      go(cam, p); cam.fov = asp < .85 ? 70 : 56;
      if (e > 0) { cam.position.x += Math.sin(t * 41) * .0004 * e; cam.position.y += Math.sin(t * 53) * .0004 * e; }
    }
  };
}

/* ================================================================== БАЙКАЛ: лёд и глубина */
function rings(seg, n, r0, k) {
  const pos = [0, 0, 0], ix = []; let r = r0;
  for (let i = 0; i < n; i++, r *= k) for (let j = 0; j < seg; j++) { const a = j / seg * 6.283185307; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
  for (let j = 0; j < seg; j++) { const j1 = (j + 1) % seg; ix.push(0, 1 + j1, 1 + j); for (let i = 0; i < n - 1; i++) { const a = 1 + i * seg + j, b = 1 + i * seg + j1, c = a + seg, d = b + seg; ix.push(a, b, c, b, d, c); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setIndex(new T.BufferAttribute(new Uint16Array(ix), 1)); return g;
}
async function baikal() {
  const az = 262 * D2R, sun = [Math.sin(az), Math.tan(7.5 * D2R), -Math.cos(az)];
  const sh = terrainUniforms({ sun, sunCol: [4.2, 2.5, 1.6], sky: [.3, .4, .66], fog: [.5, .4, .52], fogSun: [1.6, .8, .46], sunEl: 7.5, fogD: .022, fogH: .5, fogY: .45, exp: 1 });
  const [a, ice] = await Promise.all([rockTex().then(rock => ground('bai', sh, 3, { near: true, rough: { rock } })), tex('ice.webp', { repeat: true })]); ice.anisotropy = low ? 4 : 16;
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, .0004, 140), Y = .456;
  const so = { zen: [.035, .11, .34], hor: [.9, .52, .44], sunC: [1.9, .9, .4], sun, fog: [.6, .45, .52], exp: 1, glow: 1.1, disc: 1 };
  const sk = sky(so); sc.add(sk, a);
  const WATER = /* glsl */`vec3 waterC(vec3 d,vec3 w,float dp,float t){ float up=d.y*.5+.5; vec3 c=w*(.18+1.9*pow(up,2.2)); float a=atan(d.z,d.x); float r=fbm(vec2(a*9.,t*.05))*fbm(vec2(a*23.+4.,t*.08)); return c+w*r*1.6*smoothstep(.05,.9,d.y)*(1.-dp); }`;
  const iu = { uNoise: { value: noiseTex }, tIce: { value: ice }, uTime: { value: 0 }, uSun: sh.uSun, uUnder: { value: 0 }, uFogW: { value: V(.05, .3, .36) }, uDepth: { value: 0 } };
  const SK = /* glsl */`vec3 skyC(vec3 d,vec3 s){ float e=max(d.y,0.); vec3 c=mix(vec3(.82,.46,.4),vec3(.03,.1,.3),1.-exp(-e*6.)); float q=max(dot(d,s),0.); return c+vec3(1.7,.95,.5)*(pow(q,6.)*.25+pow(q,70.)*.7+pow(q,1100.)*14.); }`;
  // лёд — кольца вокруг камеры, от 20 см до 150 км: два огромных треугольника видеокарта теряет, когда камера лежит на поверхности
  const plane = new T.Mesh(rings(64, 40, .0002, 1.415), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: iu, vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: FRAG + SK + WATER + /* glsl */`
uniform sampler2D tIce; uniform vec3 uSun,uFogW; uniform float uTime,uDepth; varying vec3 vW;
void main(){ vec3 V=vW-cameraPosition; float d=length(V); V/=d; vec2 p=(vW.xz-vec2(2.2,-9.95))*1000.; vec3 c; float jt=h12(gl_FragCoord.xy+fract(uTime)*13.);
  if(V.y<0.){ // сверху: прозрачный лёд, трещины уходят вглубь
    vec3 r=refract(V,vec3(0.,1.,0.),.763); vec2 sl=r.xz/max(-r.y,.2); float w=0.,bu=0.;
    for(int i=0;i<9;i++){ float f=(float(i)+jt)/9.; vec2 q=p+sl*f*.95; vec4 t=texture2D(tIce,q/11.); float k=t.r; w+=k*k*(1.-f*.85)*.3; float bb=texture2D(tIce,q/3.7+f*.13+.31).g; bu=max(bu,bb*(1.-f*.65)); }
    float big=texture2D(tIce,p/83.+.2).r; w+=big*big*.9; float top=texture2D(tIce,p/11.).r; w+=top*top*.7;
    float m=fbm(p/38.); vec3 deep=mix(vec3(.002,.018,.03),vec3(.012,.1,.13),m*m*1.4);
    c=deep+vec3(.3,.56,.64)*min(w,1.5)+vec3(.7,.88,.95)*bu*.55*smoothstep(.4,.62,fbm(p/6.3+40.));
    float s=fbm(p/95.+7.)*.6+fbm(p/21.)*.28+texture2D(tIce,p/29.).b*.3; float sn=smoothstep(.62,.8,s+smoothstep(.2,14.,d)*.32-smoothstep(.06,0.,d)*.28);
    vec2 sa=vW.xz-vec2(2.2,-9.95),sb=vec2(1.3,-.3); sn*=.12+.88*smoothstep(.04,.34,length(sa-sb*clamp(dot(sa,sb)/dot(sb,sb),-.4,1.)));
    c=mix(c,vec3(.66,.66,.76)*(.75+.4*s)+vec3(.3,.16,.08)*texture2D(tIce,p/7.).b,sn*.88);
    float F=.02+.62*pow(1.-max(-V.y,0.),6.); vec3 n=normalize(vec3((nz(p*1.7)-.5)*.03+(top-.1)*.03,1.,(nz(p*1.7+30.)-.5)*.03)); vec3 R=reflect(V,n); R.y=abs(R.y); c=mix(c,skyC(R,uSun),F*(1.-sn*.8));
    vec3 fog=mix(vec3(.5,.4,.52),vec3(1.6,.8,.46),pow(max(dot(V,uSun),0.),6.)); c=mix(c,fog,1.-exp(-d*.045));
  } else { // снизу: лёд светится, как матовое стекло
    float k=0.; for(int i=0;i<5;i++){ float f=(float(i)+jt)/5.; float q=texture2D(tIce,(p+V.xz/max(V.y,.2)*f*.9)/11.).r; k+=q*q*(1.-f*.6)*.5; } float big=texture2D(tIce,p/83.+.2).r; float s=fbm(p/30.+7.);
    float sun=pow(max(dot(refract(V,vec3(0.,-1.,0.),1.2),uSun),0.),2.); float sn=smoothstep(.5,.75,fbm(p/24.+7.)); c=mix(vec3(.05,.42,.5),vec3(.3,.8,.82),s)*(1.-sn*.45)+vec3(.75,1.,.98)*(k*.75+big*big*.6); c*=smoothstep(.1,.95,V.y)*1.15+.12; c+=vec3(1.,.95,.8)*pow(max(dot(V,normalize(vec3(-.45,1.,.1))),0.),14.)*.55;
    c=mix(c,waterC(V,uFogW,uDepth,uTime),max(1.-exp(-d*1000./mix(60.,170.,clamp(uDepth,0.,1.))),max(smoothstep(.16,.02,V.y),smoothstep(.5,.74,uDepth)))); }
  gl_FragColor=vec4(dith(film(c)),1.); }` }));
  plane.position.y = Y; plane.frustumCulled = false; sc.add(plane);
  // под водой: толща, лучи, пузыри и взвесь
  const wq = full(WATER + /* glsl */`uniform vec3 uFogW; uniform float uDepth,uTime; varying vec3 vDir; void main(){ gl_FragColor=vec4(dith(film(waterC(normalize(vDir),uFogW,uDepth,uTime))),1.); }`, { uFogW: iu.uFogW, uDepth: iu.uDepth, uTime: iu.uTime }, 11);
  sc.add(wq);
  const nb = low ? 160 : 420;
  const bub = sprites(nb, { aS: rnd(nb, 4, () => [R(), R(), R(), R()]) }, /* glsl */`uniform float uTime,uK,uFall; attribute vec4 aS; varying vec2 vU; varying float vA,vB; void main(){ vB=step(.62,aS.w); vec3 b=vec3(.016,.012,.016); vec3 q=(aS.xyz*2.-1.)*b+vec3(sin(uTime*.6+aS.x*40.)*.0004,uTime*mix(.0002,.0022+.002*aS.x,vB)+uFall,0.); q.y=mod(q.y+b.y,b.y*2.)-b.y; vec4 m=viewMatrix*vec4(cameraPosition+q,1.); float d=length(q); m.xy+=position.xy*mix(.00002,.00005+.00017*aS.y*aS.y,vB)*(1.+.12*sin(uTime*5.+aS.x*50.)); vU=position.xy; vA=smoothstep(.016,.005,d)*smoothstep(.0008,.002,d)*uK; gl_Position=projectionMatrix*m; }`,
    /* glsl */`uniform float uDepth; varying vec2 vU; varying float vA,vB; void main(){ float r=length(vU); if(r>1.)discard; float rim=smoothstep(.55,.95,r)*smoothstep(1.,.95,r); float hi=exp(-dot(vU-vec2(-.3,.4),vU-vec2(-.3,.4))*14.); vec3 c=mix(vec3(.5,.8,.8)*exp(-r*r*3.)*.6,vec3(.7,.97,1.)*(rim*.7+hi*1.2+.07),vB); gl_FragColor=vec4(c*vA*mix(1.,.35,uDepth),0.); }`, { uK: { value: 0 }, uFall: { value: 0 }, uDepth: iu.uDepth }, { add: true, order: 8, depthTest: false });
  sc.add(bub);
  // p 0…1 — полёт надо льдом; 1…2 — сквозь лёд и вниз
  const go = route([[9, 1.15, -12.6], [5.6, .56, -11.1], [3.3, .4625, -10.2], [2.5, .4584, -9.99], [2.215, .4576, -9.952], [2.204, .4574, -9.95]], [[-6, .3, -13.5], [-6, .25, -12.6], [-4, .40, -11.6], [.5, .4485, -10.4], [2.08, .4545, -9.975], [2.2005, .4530, -9.9505]]);
  return {
    veil: p => smooth(1.03, 1.095, p) * (1 - smooth(1.105, 1.17, p)), veilColor: [.62, .9, .92], // вспышка в момент, когда проходим сквозь лёд
    scene: sc, camera: cam, height: p => p <= 1 ? mix(620, 456, smooth(0, .6, p)) : -1642 * Math.pow(clamp(p - 1.1) / .9, 1.5),
    update(t, p, ptr, asp) {
      iu.uTime.value = t; sh.uTime.value = t; sk.material.uniforms.uTime.value = t; const under = p > 1.1, q = clamp((p - 1.1) / .9);
      go(cam, Math.min(p, 1)); cam.fov = asp < .85 ? 74 : 60;
      { const d = cam.position.y - Y - .0013; cam.position.y = Y + .0013 + (d + Math.sqrt(d * d + 4e-7)) / 2; } // не даём камере нырнуть под лёд раньше времени
      if (p > 1) { const k = smooth(1, 1.1, p); const y0 = cam.position.y; cam.position.y = mix(y0, Y + .00016, k); }
      const nr = p > .98 && !under ? .00004 : .0004; if (cam.near !== nr) { cam.near = nr; cam.updateProjectionMatrix(); }
      if (under) { cam.position.set(2.204, Y - .0016 - Math.pow(q, .8) * .16, -9.95); cam.userData.look.set(2.204 - Math.cos(q * 2.2) * .25, cam.position.y + mix(.5, .02, smooth(.2, .95, q)), -9.95 + Math.sin(q * 2.2) * .25); }
      plane.position.x = cam.position.x; plane.position.z = cam.position.z;
      sk.visible = a.visible = !under; wq.visible = bub.visible = under; plane.visible = !under || q < .75;
      iu.uDepth.value = q; const e = Math.pow(1 - q, 1.6); iu.uFogW.value.set(.004 + .05 * e, .02 + .34 * e, .05 + .36 * e);
      bub.material.uniforms.uTime.value = t; bub.material.uniforms.uK.value = smooth(1.1, 1.14, p); bub.material.uniforms.uFall.value = q * .12;
    }
  };
}

/* ================================================================== управление */
const MAKE = { space, aurora, stars, mountains, geysers, baikal };
const ORDER = ['space', 'aurora', 'stars', 'mountains', 'geysers', 'baikal'];
const slot = {}; let cur = null, want = null, pSm = 0, veil, ptr = { x: 0, y: 0, tx: 0, ty: 0 }, running = false, paused = false, lite = false, crawl = 0, minRatio = .7, onslow = null, ratio = 1, maxRatio = 1, last = 0, busy = 0, calm = false, W = 1, H = 1, api;

function load(name) {
  if (!slot[name]) {
    const s = slot[name] = { state: 'loading' };
    busy++;
    s.promise = MAKE[name]().then(async o => {
      if (s.dead) return drop(o); o.camera.aspect = W / H; if (lite) ease(o);
      await (renderer.extensions.has('KHR_parallel_shader_compile') ? renderer.compileAsync(o.scene, o.camera) : renderer.compile(o.scene, o.camera)); if (s.dead) return drop(o);
      s.o = o; s.state = 'ready';
    }).catch(e => { s.state = 'failed'; console.warn('Сцена не загрузилась:', name, e); }).then(() => { busy--; });
  }
  return slot[name].promise;
}
function drop(o) { o.scene.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) { for (const k in m.material.uniforms) { const v = m.material.uniforms[k].value; if (v && v.isTexture && v !== noiseTex && v !== tileTex && !v.userData.keep) (v.userData.rt || v).dispose(); } m.material.dispose(); } }); }
function free(name) { const s = slot[name]; if (!s) return; s.dead = true; if (s.o) drop(s.o); delete slot[name]; }

function size() {
  W = renderer.domElement.clientWidth || innerWidth; H = renderer.domElement.clientHeight || innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  for (const k in slot) if (slot[k].o) slot[k].o.camera.aspect = W / H;
}
/* Чёткость подстраивается под устройство. Время кадра меряем окнами по 24 кадра и берём середину: разовые рывки не считаются.
   Тяжело — чуть снижаем разрешение; если это не помогло (упёрлись не в видеокарту) — возвращаем. Стало легко — поднимаем обратно. У каждой сцены свой уровень. */
const fit = {}; let win = [], span = 0, dead = 0;
function pace(raw) {
  if (!win.length) span = 0; if (busy || raw > 1.5) { win.length = 0; if (!busy && ++dead > 5) crawl = 99; return; }
  dead = 0; win.push(raw); span += raw; if (win.length < 24 && !(span > 2.5 && win.length > 5)) return;
  const m = win.sort((a, b) => a - b)[win.length >> 1], bad = m > .0215, f = fit[cur] || (fit[cur] = { r: ratio, cap: maxRatio, step: 0, from: ratio, before: 0, tries: 0, good: 0, rest: 0, stuck: 0, wait: 40 }); win = [];
  if (f.rest > 0) f.rest--;
  if (lite && f.r <= minRatio && m > .08) crawl += span; else crawl = 0;
  if (f.step > 0 && bad) { f.cap = f.r = f.from; f.step = 0; f.good = 0; f.rest = 4; f.wait = Math.min(400, f.wait * 2); return; } // подняли зря: в следующий раз — нескоро
  if (f.step < 0) { if (m < f.before * .95) { f.tries = 0; f.from = f.r; } else if (++f.tries > 2) { f.r = f.from; f.step = f.tries = 0; f.rest = 40; if (m > .03 && (f.stuck += 5) > 8) simplify(); return; } } // снижение не помогает
  if (bad) {
    f.good = 0; if (f.rest) return;
    if (f.r > minRatio) { if (f.step >= 0) { f.from = f.r; f.tries = 0; } f.before = m; f.step = -1; f.r = Math.max(minRatio, f.r * (m > .06 ? .62 : .86)); }
    else if (m > .03 && (f.stuck += m > .06 ? 5 : 1) > 8) simplify();
  } else {
    f.step = f.stuck = 0; if (m < .0182 && ++f.good > f.wait) f.cap = Math.min(maxRatio, f.cap * 1.15);
    if (f.good > 5 && f.r < f.cap) { f.good = 0; f.from = f.r; f.step = 1; f.r = Math.min(f.cap, f.r * 1.12); }
  }
}
// совсем тяжело: убираем мелкую фактуру вблизи
function simplify() { if (lite) return; lite = true; minRatio = .5; for (const k in slot) if (slot[k].o) ease(slot[k].o); }
function ease(o) { if (o.lite) o.lite(); o.scene.traverse(m => { const d = m.material && m.material.defines; if (d && d.NEAR && d.KIND !== 0) { delete d.NEAR; m.material.needsUpdate = true; } }); }
function frame(now) {
  if (!running) return; requestAnimationFrame(frame);
  const raw = (now - last) / 1000; if (calm && raw < .0098) return; // экраны 120–165 Гц на планшетах: через кадр, ровнее и без перегрева
  last = now; if (paused || !want) { win.length = 0; return; }
  // разрешение меняем перед отрисовкой, чтобы не мелькнул пустой кадр
  const f = fit[want.name]; if (f && f.r !== ratio && slot[want.name]?.o) { ratio = f.r; size(); }
  draw(now / 1000, Math.min(.1, raw));
  if (cur && slot[cur]?.o) pace(raw);
  if (crawl > 8 && onslow) { const f = onslow; onslow = null; running = false; f(); }
}
function draw(t, dt) {
  const s = slot[want.name]; if (!s || s.state !== 'ready') { if (!s) load(want.name); api.onstate && api.onstate(false); return; }
  if (cur !== want.name) { cur = want.name; pSm = want.p; win.length = 0; }
  if (Math.abs(want.p - pSm) > .6) pSm = want.p; else pSm += (want.p - pSm) * (1 - Math.exp(-dt * 9));
  ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 3)); ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 3));
  const o = s.o, c = o.camera; o.update(t, pSm, ptr, W / H);
  if (c.userData.look) { c.lookAt(c.userData.look); c.rotateY(-ptr.x * .05); c.rotateX(-ptr.y * .03); c.updateProjectionMatrix(); }
  const own = o.veil ? o.veil(pSm) : 0, va = own || want.veil || 0, vc = own ? o.veilColor : want.veilColor; if (vc) veil.material.uniforms.uC.value.set(vc[0], vc[1], vc[2], va);
  renderer.render(o.scene, c); if (va > .001) { renderer.autoClear = false; renderer.render(veil.userData.sc, c); renderer.autoClear = true; }
  api.height = o.height ? o.height(pSm) : null; api.onstate && api.onstate(true);
}

export function create(canvas, opt = {}) {
  low = !!opt.low; calm = !!opt.calm; onslow = opt.onslow || null;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: opt.smooth !== undefined ? opt.smooth : !low, powerPreference: 'high-performance', alpha: false }); } catch (e) { return null; }
  if (!renderer.capabilities.isWebGL2 && renderer.capabilities.isWebGL2 !== undefined) return null;
  if (typeof DecompressionStream === 'undefined') return null;
  renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setClearColor(0x04070d, 1);
  noiseTex = makeNoise(); tileTex = makeTile(); maxRatio = Math.min(devicePixelRatio || 1, 1.6); ratio = Math.min(maxRatio, opt.start || 1.6);
  veil = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform vec4 uC; void main(){gl_FragColor=vec4(uC.rgb,uC.a);}', uniforms: { uC: { value: new T.Vector4(0, 0, 0, 0) } }, transparent: true, depthTest: false, depthWrite: false }));
  veil.frustumCulled = false; veil.userData.sc = new T.Scene(); veil.userData.sc.add(veil);
  size(); addEventListener('resize', () => { if (canvas.clientWidth !== W || canvas.clientHeight !== H) size(); });
  addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { ptr.tx = e.clientX / W * 2 - 1; ptr.ty = e.clientY / H * 2 - 1; } }, { passive: true });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; opt.onlost && opt.onlost(); });
  api = {
    height: null, load,
    set(name, p, v, vc) { want = { name, p, veil: v || 0, veilColor: vc }; },
    pause(v) { paused = v; },
    start() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } },
    stop() { running = false; },
    ready: n => slot[n]?.state === 'ready',
    // на слабых устройствах держим в памяти только соседние сцены
    keep(name) { const i = ORDER.indexOf(name); for (const k of ORDER) if (Math.abs(ORDER.indexOf(k) - i) > 1 && !(name === 'baikal' && k === 'space')) free(k); },
    tap(x, y) { const o = slot[cur]?.o; return o && o.tap ? o.tap({ x: x / W * 2 - 1, y: 1 - y / H * 2 }) : false; },
    shot(name, p, t = 12) { want = { name, p, veil: 0 }; cur = name; pSm = p; for (let i = 0; i < 6; i++) draw(t - 1 + i * .2, .2); },
    info: () => ({ ratio, W, H, cur, mem: renderer.info.memory, calls: renderer.info.render })
  };
  return api;
}
