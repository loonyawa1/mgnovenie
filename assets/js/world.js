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
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=nz(p)*a;p=p*2.03+17.1;a*=.5;}return s/.9375;}
vec3 lin(vec3 c){return pow(c,vec3(2.2));}
vec3 film(vec3 x){x=max(x,0.);x=(x*(2.51*x+.03))/(x*(2.43*x+.59)+.14);return pow(clamp(x,0.,1.),vec3(1./2.2));}
`;
const FRAG = GLSL + `vec3 dith(vec3 c){return c+(h12(gl_FragCoord.xy)-.5)/170.;}\n`;
const FULL_VERT = /* glsl */`
uniform mat4 uInvP; varying vec3 vDir;
void main(){ vec4 v=uInvP*vec4(position.xy,1.,1.); vDir=mat3(cameraWorldForFull)*v.xyz/v.w; gl_Position=vec4(position.xy,.99999,1.); }`
  .replace('uniform mat4 uInvP;', 'uniform mat4 uInvP; uniform mat4 uCamW;').replace('cameraWorldForFull', 'uCamW');

/* ------------------------------------------------------------------ загрузка */
let renderer, low = false, noiseTex, done = 0;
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
    const t = new T.Texture(b); t.flipY = false; t.needsUpdate = true; setup(t); renderer.initTexture(t); return t;
  } catch (e) { /* ниже обычный путь */ }
  return new Promise((res, rej) => texLoader.load(BASE + name, t => { setup(t); renderer.initTexture(t); res(t); }, undefined, rej));
}
function tex(name, { repeat = false } = {}) {
  return image(name, t => {
    t.colorSpace = T.NoColorSpace; t.anisotropy = low ? 2 : 8;
    if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
    t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
  }).then(t => { done++; api && api.onload && api.onload(done); return t; });
}
const sized = n => low ? n.replace('.webp', '-s.webp') : n;

// высоты лежат сжатыми: предсказатель «слева + сверху − угол», байты раздельно, gzip
async function heights(name, n) {
  const r = await fetch(BASE + name + '-h.bin');
  if (!r.ok) throw new Error(name + ' ' + r.status);
  const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const N = n * n, Q = new Uint16Array(N);
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const z = (b[o] << 8) | b[N + o], d = (z >>> 1) ^ -(z & 1);
    const p = i && j ? Q[o - 1] + Q[o - n] - Q[o - n - 1] : i ? Q[o - 1] : j ? Q[o - n] : 0;
    Q[o] = (p + d) & 65535;
  }
  return Q;
}

function makeNoise() {
  const n = 64, d = new Uint8Array(n * n * 4);
  let s = 1234567; const R = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < d.length; i++) d[i] = R() * 255;
  const t = new T.DataTexture(d, n, n, T.RGBAFormat);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/* ------------------------------------------------------------------ строительные детали */
function full(frag, uniforms, order = -10) {
  const u = Object.assign({ uNoise: { value: noiseTex }, uInvP: { value: new T.Matrix4() }, uCamW: { value: new T.Matrix4() } }, uniforms);
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: FULL_VERT, fragmentShader: FRAG + frag, uniforms: u, depthTest: false, depthWrite: false }));
  m.frustumCulled = false; m.renderOrder = order;
  m.onBeforeRender = (r, sc, cam) => { u.uInvP.value.copy(cam.projectionMatrixInverse); u.uCamW.value.copy(cam.matrixWorld); };
  return m;
}

const TERRAIN_VERT = /* glsl */`varying vec3 vW; varying vec2 vUv; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
const TERRAIN_FRAG = /* glsl */`
uniform sampler2D tC,tA; uniform vec3 uSun,uSunCol,uSky,uGround,uFog,uFogSun; uniform float uSunEl,uFogD,uFogH,uFogY,uExp,uTime,uMist,uMistTop,uDetail,uWinter,uFlash,uSat,uAur,uHole;
varying vec3 vW; varying vec2 vUv;
float atl(vec2 c){vec2 q=clamp(vUv,.002,.998);return texture2D(tA,vec2((q.x+c.x)*.5,1.-((1.-q.y)+c.y)*.5)).r;}
void main(){
  vec3 V=vW-cameraPosition; float d=length(V); V/=d;
  if(uHole>.5&&vW.y<.0035) discard;
  vec3 alb=lin(texture2D(tC,vUv).rgb);
  float nx=atl(vec2(0.,0.))*2.-1., nzz=atl(vec2(1.,0.))*2.-1., hor=atl(vec2(0.,1.))*27.-3., ao=atl(vec2(1.,1.));
  vec3 n=normalize(vec3(nx,sqrt(max(.02,1.-nx*nx-nzz*nzz)),nzz));
  float g=dot(alb,vec3(.3,.6,.1));
  alb=mix(vec3(g),alb,uSat);
  // мелкая фактура вблизи, чтобы спутниковый снимок не мылился
  if(d<14.&&uDetail>0.){ vec3 k=vec3(exp(-d*.22),exp(-d*.75),exp(-d*2.6))*uDetail; vec2 q=vW.xz+vW.y*vec2(.31,.17);
    float f=fbm(q*16.)-.5,f2=fbm(q*57.+9.)-.5,f3=fbm(q*210.+31.)-.5; float veg=smoothstep(.0,.03,alb.g-alb.r*1.08);
    alb*=max(.15,1.+k.x*f*1.0+k.y*f2*1.5+k.z*f3*1.6-veg*(k.y*smoothstep(-.05,.2,f2)*.5+k.z*smoothstep(0.,.2,f3)*.4));
    n=normalize(n+vec3(k.y*f2+k.z*f3,0.,k.x*f*.6+k.y*(fbm(q*57.+77.)-.5)+k.z*(fbm(q*210.+5.)-.5))*(.55+veg*.5)); }
  float snow=smoothstep(.42,.8,g); alb=min(alb,vec3(.86));
  if(uWinter>0.){ float w=uWinter*smoothstep(.35,.85,n.y+(fbm(vW.xz*5.)-.5)*.5); alb=mix(alb*.8,vec3(.8,.86,.92),w); }
  float lit=smoothstep(-.5,.9,uSunEl-hor);
  float dif=max(dot(n,uSun),0.);
  vec3 c=alb*(uSunCol*dif*lit+uSky*ao*(.55+.45*n.y)+uGround*(1.-n.y)*.5);
  c+=snow*uSunCol*lit*pow(max(dot(n,normalize(uSun-V)),0.),24.)*.12;
  c+=alb*uFlash*vec3(.75,.85,1.)*max(dot(n,normalize(vec3(.3,.8,-.5))),0.);
  if(uAur>0.){ float p=.6+.4*sin(uTime*.4+vW.x*.12)+(fbm(vW.xz*.15+uTime*.06)-.5); c+=alb*ao*uAur*p*(.25+1.6*max(dot(n,normalize(vec3(.1,.45,-.9))),0.))*mix(vec3(.12,.9,.45),vec3(.4,.35,.9),.18+.2*sin(uTime*.23)); }
  // туман: гуще внизу и вдали
  float hh=max(uFogY,min(cameraPosition.y,vW.y));
  float f=1.-exp(-d*uFogD*exp(-max(hh-uFogY,0.)*uFogH));
  float sg=pow(max(dot(V,uSun),0.),6.);
  vec3 fog=mix(uFog,uFogSun,sg);
  if(uMist>0.){ float m=fbm(vW.xz*.55+vec2(uTime*.02,0.))*.5+fbm(vW.xz*1.9-vec2(0.,uTime*.03))*.2; float k=smoothstep(uMistTop+.28,uMistTop-.3,vW.y-m*.6)*uMist; float sh=fbm(vW.xz*1.1+uTime*.015)*.6+fbm(vW.xz*4.3-uTime*.02)*.4; c=mix(c,fog*(.72+.75*sh)+uSunCol*.05*lit*sh,k*smoothstep(.4,4.,d)); }
  c=mix(c,fog,f);
  gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`;

const META = {
  ter: { km: 24, min: 0, s: .401314, n: 384 }, terf: { km: 90, min: 0, s: .401809, n: 256 },
  alt: { km: 60, min: 1533.3, s: .40084, n: 384 }, altf: { km: 200, min: 708.4, s: .374093, n: 256 },
  gey: { km: 12, min: 123.8, s: .393211, n: 512 }, geyf: { km: 90, min: 0, s: .413887, n: 256 },
  bai: { km: 70, min: 455, s: .408338, n: 512 }
};

async function patch(name, shared, { inner = 0, scaleY = 1 } = {}) {
  const M = META[name];
  const [Q, tC, tA] = await Promise.all([heights(name, M.n), tex(M.n >= 384 && name !== 'ter' ? sized(name + '-c.webp') : name + '-c.webp'), tex(name + '-a.webp')]);
  const step = low && M.n > 256 ? 2 : 1, n = Math.floor((M.n - 1) / step) + 1;
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), idx = new Uint32Array((n - 1) * (n - 1) * 6);
  const at = (i, j) => (M.min + Q[Math.min(M.n - 1, j) * M.n + Math.min(M.n - 1, i)] * M.s) / 1000;
  for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) {
    const u = Math.min(1, i * step / (M.n - 1)), v = Math.min(1, j * step / (M.n - 1));
    const x = (u - .5) * M.km, z = (v - .5) * M.km; let y = at(i * step, j * step) * scaleY;
    // дальний рельеф под ближним чуть опускаем, чтобы они не мерцали друг сквозь друга
    if (inner) { const e = Math.max(Math.abs(x), Math.abs(z)), h = inner / 2; if (e < h) y -= .35 * smooth(h, h - M.km / n * 2.2, e) + .05; }
    // кривизна Земли
    y -= (x * x + z * z) * .0000785;
    pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z; uv[o * 2] = u; uv[o * 2 + 1] = 1 - v;
  }
  for (let j = 0, o = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1; idx[o++] = a; idx[o++] = c; idx[o++] = b; idx[o++] = b; idx[o++] = c; idx[o++] = d;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(new T.BufferAttribute(idx, 1));
  const mesh = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: TERRAIN_VERT, fragmentShader: FRAG + TERRAIN_FRAG, uniforms: Object.assign({}, shared, { tC: { value: tC }, tA: { value: tA } }) }));
  mesh.frustumCulled = false;
  mesh.ground = (x, z) => {
    const u = clamp(x / M.km + .5) * (M.n - 1), v = clamp(z / M.km + .5) * (M.n - 1), i = u | 0, j = v | 0, a = u - i, b = v - j;
    return ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b) * scaleY;
  };
  return mesh;
}

function terrainUniforms(o) {
  const c = a => ({ value: V(...a) }), f = v => ({ value: v });
  const d = Object.assign({ sun: [0, 1, 0], sunCol: [1, 1, 1], sky: [.3, .4, .6], ground: [0, 0, 0], fog: [.5, .6, .7], fogSun: [1, .8, .6], sunEl: 90, fogD: .01, fogH: .3, fogY: 0, exp: 1, mist: 0, mistTop: 0, detail: 1, winter: 0, sat: 1, aur: 0, hole: 0 }, o);
  return { uNoise: f(noiseTex), uSun: { value: V(...d.sun).normalize() }, uSunCol: c(d.sunCol), uSky: c(d.sky), uGround: c(d.ground), uFog: c(d.fog), uFogSun: c(d.fogSun), uSunEl: f(d.sunEl), uFogD: f(d.fogD), uFogH: f(d.fogH), uFogY: f(d.fogY), uExp: f(d.exp), uTime: f(0), uMist: f(d.mist), uMistTop: f(d.mistTop), uDetail: f(d.detail), uWinter: f(d.winter), uFlash: f(0), uSat: f(d.sat), uAur: f(d.aur), uHole: f(d.hole) };
}

// небо: градиент + солнце + (если нужно) настоящая панорама Млечного Пути
const SKY_FRAG = /* glsl */`
uniform sampler2D tSky; uniform vec3 uZen,uHor,uSunC,uSun,uFogC; uniform float uStars,uExp,uTime,uGlow,uDisc,uMirror; uniform mat3 uRot; varying vec3 vDir;
vec3 pano(vec3 d){ d=uRot*d; vec2 p=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5);
  vec3 c=lin(textureGrad(tSky,p,vec2(.0019,0.),vec2(0.,.0036)).rgb); return c; }
float spark(vec3 d,float s,float th){ vec3 p=uRot*d*s; vec3 i=floor(p),f=fract(p)-.5; float r=h12(i.xy+i.z*37.7); if(r<th) return 0.; vec3 o=vec3(h12(i.yz+3.1),h12(i.zx+7.7),h12(i.xy+i.z+1.3))-.5; float q=length(f-o*.7); float tw=.7+.3*sin(uTime*(1.5+r*4.)+r*99.); return smoothstep(.1,.0,q)*tw*(.25+.75*(r-th)/(1.-th)); }
void main(){
  vec3 d=normalize(vDir); float m=1.; if(uMirror>.5&&d.y<0.){ d.y=-d.y; d.x+=(nz(gl_FragCoord.xy*vec2(.02,.11)+uTime*.7)-.5)*.02; d=normalize(d); m=.62; }
  float e=max(d.y,0.); vec3 c=mix(uHor,uZen,1.-exp(-e*5.));
  float s=max(dot(d,uSun),0.); c+=uSunC*(pow(s,5.)*.22+pow(s,40.)*.5)*uGlow*exp(-e*2.2); c+=uSunC*uDisc*(smoothstep(.9995,.99988,s)*9.+pow(s,700.)*1.6+pow(s,160.)*.35);
  if(uStars>0.){ vec3 st=pano(d)*2.7; st=pow(st,vec3(1.35))*1.9; float mw=smoothstep(.03,.4,st.g); st+=vec3(.88,.94,1.)*(spark(d,80.,.9-mw*.05)*2.6+spark(d,150.,.88-mw*.1)*1.5+spark(d,230.,.88-mw*.16)*1.)+vec3(1.,.85,.7)*spark(d,48.,.98)*6.; c+=st*uStars*smoothstep(-.01,.22,d.y)*m; }
  if(uMirror<.5) c=mix(c,uFogC,smoothstep(.015,-.02,vDir.y/length(vDir)));
  gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`;
function sky(o, tSky) {
  const c = a => ({ value: V(...a) });
  return full(SKY_FRAG, { tSky: { value: tSky || noiseTex }, uZen: c(o.zen), uHor: c(o.hor), uSunC: c(o.sunC || [0, 0, 0]), uSun: { value: V(...(o.sun || [0, 1, 0])).normalize() }, uFogC: c(o.fog || o.hor), uStars: { value: o.stars || 0 }, uExp: { value: o.exp || 1 }, uTime: { value: 0 }, uGlow: { value: o.glow ?? 1 }, uDisc: { value: o.disc || 0 }, uMirror: { value: o.mirror || 0 }, uRot: { value: new T.Matrix3() } });
}

// облако плоских частиц, повёрнутых к камере
function sprites(count, attrs, vert, frag, uniforms, { add = false, order = 5, depthTest = true } = {}) {
  const g = new T.InstancedBufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  for (const k in attrs) g.setAttribute(k, new T.InstancedBufferAttribute(attrs[k].a, attrs[k].n));
  g.instanceCount = count;
  const m = new T.Mesh(g, new T.ShaderMaterial({ vertexShader: GLSL + vert, fragmentShader: FRAG + frag, uniforms: Object.assign({ uNoise: { value: noiseTex }, uTime: { value: 0 } }, uniforms), transparent: true, depthWrite: false, depthTest, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: add ? T.OneFactor : T.OneMinusSrcAlphaFactor }));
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
  const [day, night, nightR, mw] = await Promise.all([tex(sized('e-day.webp'), { repeat: true }), tex('e-night.webp', { repeat: true }), tex(sized('e-nightr.webp')), tex(sized('sky.webp'), { repeat: true })]);
  day.wrapT = night.wrapT = mw.wrapT = T.ClampToEdgeWrapping;
  const quad = full(/* glsl */`
uniform sampler2D tDay,tNight,tNightR,tSky; uniform vec3 uCam,uSun,uMag,uRay; uniform float uTime,uExp,uAur,uStars,uSteps; uniform mat3 uRot; varying vec3 vDir;
vec2 sph(vec3 o,vec3 d,float r){float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c;if(h<0.)return vec2(1e9,-1e9);h=sqrt(h);return vec2(-b-h,-b+h);}
float spark(vec3 d,float s,float th){ vec3 p=d*s; vec3 i=floor(p),f=fract(p)-.5; float r=h12(i.xy+i.z*37.7); if(r<th) return 0.; vec3 o=vec3(h12(i.yz+3.1),h12(i.zx+7.7),h12(i.xy+i.z+1.3))-.5; return smoothstep(.085,.0,length(f-o*.7))*(.75+.25*sin(uTime*(1.+r*3.)+r*90.))*(r-th)/(1.-th); }
void main(){
  vec3 d=normalize(vDir),o=uCam; vec2 g=sph(o,d,1.); bool hit=g.x>0.&&g.x<1e8; float b=dot(o,d); vec3 cp=o-b*d; float hgt=length(cp)-1.; vec3 c=vec3(0.);
  // край планеты мягко уходит в дымку за пару пикселей — без «лесенки»
  float rim=hit?smoothstep(-2.6*fwidth(hgt),0.,hgt):1.;
  if(!hit){ vec3 q=uRot*d; vec2 p=vec2(atan(q.z,q.x)/6.2831853+.5,asin(clamp(q.y,-1.,1.))/3.1415927+.5);
    c=pow(lin(textureGrad(tSky,p,vec2(.0011,0.),vec2(0.,.0022)).rgb)*2.2,vec3(1.25))*.95; float mw=smoothstep(.02,.3,c.g); c+=vec3(.88,.94,1.)*(spark(q,95.,.9-mw*.05)*2.6+spark(q,170.,.88-mw*.08)*1.5+spark(q,260.,.9-mw*.14)*1.)+vec3(1.,.86,.7)*spark(q,55.,.98)*6.; c*=uStars; }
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
    for(float i=0.;i<48.;i++){ if(i>=uSteps)break; vec3 p=o+d*(t0+(i+j)*st); float r=length(p),h=(r-1.013)/.047; if(h<0.||h>1.)continue; p/=r; float ca=dot(p,uMag); if(ca<.72)continue; float co=acos(ca); if(co<.24)continue; float an=atan(dot(p,my),dot(p,mx));
      float w=(nz(vec2(an*5.,uTime*.05))-.5)*.07+(nz(vec2(an*17.+9.,uTime*.09))-.5)*.026; float q=(co-.385-w),q2=(co-.335+w*.7);
      float ray=.35+.95*pow(nz(vec2(an*190.,uTime*.25)),2.)+.4*nz(vec2(an*47.,uTime*.12)); float br=.35+1.*nz(vec2(an*2.6+4.,uTime*.03));
      float k=(exp(-q*q/.00010)+.55*exp(-q2*q2/.00022))*ray*br; vec3 cc=mix(vec3(.12,1.,.42),vec3(.5,.22,.95),smoothstep(.16,.62,h)); cc=mix(cc,vec3(1.,.16,.3),smoothstep(.55,1.,h)*.7); A+=cc*k*(smoothstep(0.,.05,h)*exp(-h*3.2)); }
    c+=A*st*uAur*(1.-smoothstep(-.1,.25,dot(normalize(o+d*max(t0,-b)),uSun))*.9); } }
  gl_FragColor=vec4(dith(film(c*uExp)),1.);
}`, { tDay: { value: day }, tNight: { value: night }, tNightR: { value: nightR }, tSky: { value: mw }, uCam: { value: V() }, uSun: { value: V() }, uMag: { value: V() }, uRay: { value: V(0, 1, 0) }, uTime: { value: 0 }, uExp: { value: 1 }, uAur: { value: 60 }, uStars: { value: 1 }, uSteps: { value: low ? 26 : 44 }, uRot: { value: new T.Matrix3() } });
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
      cam.updateProjectionMatrix(); cam.projectionMatrix.elements[8] = tall ? 0 : -k[6]; cam.projectionMatrix.elements[9] = k[7] + (tall && k[6] ? -.42 * Math.min(1, Math.abs(k[6]) * 3) : 0); cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      u.uSun.value.copy(geo(k[8], k[9])); u.uRay.value.crossVectors(u.uSun.value, east.crossVectors(dir, up)).normalize();  u.uTime.value = t; u.uExp.value = k[10];
    }
  };
}

/* ================================================================== СИЯНИЕ */
async function aurora() {
  const sh = terrainUniforms({ sun: [.3, .6, -.4], sunCol: [.035, .05, .08], sky: [.012, .02, .034], fog: [.004, .016, .024], fogSun: [.004, .016, .024], fogD: .02, fogH: .25, exp: 1.9, aur: .1, detail: 1, winter: .6, hole: 1 });
  const [a, b, mw] = await Promise.all([patch('ter', sh, { scaleY: 1.5 }), patch('terf', sh, { inner: 24, scaleY: 1.5 }), tex(sized('sky.webp'), { repeat: true })]);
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
  const go = route([[-9, 17, 14], [-5, 14.5, 4], [-2.5, 10.5, -1], [-1, 5, 2.5], [.2, 1.3, 4.4], [.8, .34, -.4], [.3, .075, -4.9]], [[2, 13, -12], [2, 13.5, -16], [1, 12, -18], [.5, 9, -20], [.8, 4.4, -18], [1.2, 1.9, -16], [1, 1.45, -19]]);
  return {
    scene: sc, camera: cam, height: p => mix(112000, 200, smooth(.02, .85, p)),
    update(t, p, ptr, asp) {
      sh.uTime.value = t; sk.material.uniforms.uTime.value = t; rib.forEach(m => { m.material.uniforms.uTime.value = t; });
      sh.uAur.value = .075 + .025 * Math.sin(t * .5) + .012 * Math.sin(t * 1.7);
      go(cam, p); cam.fov = asp < .85 ? 74 : 60;
    }
  };
}

/* ================================================================== ЗВЕЗДОПАД */
async function stars() {
  const sh = terrainUniforms({ sun: [-.8, .42, .5], sunCol: [.075, .1, .17], sky: [.012, .019, .04], fog: [.012, .02, .042], fogSun: [.03, .04, .07], sunEl: 24, fogD: .016, fogH: .55, fogY: 1.75, exp: 1.5, detail: .42, sat: .5 });
  const [a, b, mw] = await Promise.all([patch('alt', sh), patch('altf', sh, { inner: 60 }), tex(sized('sky.webp'), { repeat: true })]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(62, 1, .01, 320);
  const sk = sky({ zen: [.002, .004, .013], hor: [.018, .026, .05], stars: 1.5, exp: 1.6 }, mw); sc.add(sk, a, b);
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
  const radiant = V(.35, .62, -.7).normalize(); let idx = 0, next = 0, flash = 0, count = 0; const tmp = V(), ax = V(); let clock = 0;
  function shoot(dir, bright) {
    const i = idx++ % N; const away = dir.clone().sub(radiant.clone().multiplyScalar(dir.dot(radiant))); if (away.length() < .05) away.set(R() - .5, -.4, 0); away.normalize();
    const len = .24 + R() * .34 + bright * .3, e = dir.clone().addScaledVector(away, len).normalize();
    mA.set([dir.x, dir.y, dir.z], i * 3); mB.set([e.x, e.y, e.z], i * 3); mT.set([clock, .5 + R() * .45 + bright * .5, bright], i * 3);
    for (const k of ['aA', 'aB', 'aT']) met.geometry.attributes[k].needsUpdate = true; if (bright > .7) flash = 1; count++;
  }
  const go = route([[-13, 2.9, 4], [-9.5, 2.35, -1], [-7, 2.14, -4.4], [-5.8, 2.06, -6.4], [-5.4, 2.05, -7.2]], [[-14, 4.6, -22], [-12, 5.2, -24], [-8, 6.6, -24], [-5, 9.4, -24], [-3, 13, -22]]);
  return {
    scene: sc, camera: cam, height: p => mix(100000, 1760, smooth(0, .4, p)), count: () => count,
    tap(ndc) { tmp.set(ndc.x, ndc.y, .5).unproject(cam).sub(cam.position).normalize(); if (tmp.y > .02) { shoot(tmp.clone(), .8 + R() * .3); return true; } return false; },
    update(t, p, ptr, asp) {
      clock = t; met.material.uniforms.uTime.value = t; sh.uTime.value = t; const su = sk.material.uniforms; su.uTime.value = t;
      // небо поворачивается вместе с прокруткой
      su.uRot.value.setFromMatrix4(new T.Matrix4().makeRotationX(1.32).multiply(new T.Matrix4().makeRotationAxis(ax.set(0, .766, -.643), -.2 + p * .8 + t * .003)).multiply(new T.Matrix4().makeRotationY(1.35)));
      if (t > next) { next = t + mix(.9, .16, smooth(.1, .7, p)) * (.4 + R() * 1.2); const c = V(); cam.getWorldDirection(c); c.x += (R() - .5) * 1.7; c.y += (R() - .25) * 1.0; c.z += (R() - .5) * .6; c.normalize(); if (c.y > .05) shoot(c, R() < .07 ? .95 : R() * .5); }
      flash *= .93; sh.uFlash.value = flash * .16;
      go(cam, p); cam.fov = asp < .85 ? 78 : 64;
    }
  };
}

/* ------------------------------------------------------------------ точный рельеф для гор
   Высоты Copernicus GLO-30 и снимок Sentinel-2 заранее досчитаны до шага 5 м: кулуары, снежные языки, тени.
   Сетка густая там, где пролетает камера, и редкая там, где её не видно. */
const REL = {
  mtn: { cx: 0.3, cz: 4.2, km: 20, min: 1890.2838490410309 },
  mid: { cx: -0.5, cz: 2.5, km: 72, min: 603.0817243416235 },
  far: { cx: 0, cz: 0, km: 150, min: 0 }
};
async function bin(name) {
  const r = await fetch(BASE + name); if (!r.ok) throw new Error(name + ' ' + r.status);
  return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
// дерево делений треугольников: бит «делить или нет» + поправка высоты в середине стороны
async function reliefGeo(file, M, hole) {
  const b = await bin(file), dv = new DataView(b.buffer, b.byteOffset), nh = dv.getUint32(4, true), nt = dv.getUint32(8, true), S = dv.getUint32(12, true), nb = Math.ceil(dv.getUint32(0, true) / 8), hi = 16 + nb, lo = hi + nh, n = S - 1;
  const pos = new Float32Array(nh * 3), uv = new Float32Array(nh * 2), q = new Int32Array(nh), ix = new Uint32Array(nt * 3), seen = new Map(); let vc = 0, bc = 0, tc = 0;
  const vert = (x, y, p) => {
    const k = y * S + x, o = seen.get(k); if (o !== undefined) return o;
    const z = (b[hi + vc] << 8) | b[lo + vc], v = p + ((z >>> 1) ^ -(z & 1)), i = vc++; seen.set(k, i); q[i] = v;
    const u = x / n, w = y / n, X = M.cx + (u - .5) * M.km, Z = M.cz + (w - .5) * M.km; let Y = (M.min + v * .25) / 1000 - (X * X + Z * Z) * .0000785;
    // под ближним участком дальний уходит вниз, чтобы не просвечивать
    if (hole) { const e = Math.max(hole[0] - X, X - hole[1], hole[2] - Z, Z - hole[3]); if (e < 0) Y -= 4 * smooth(0, 1.4, -e) + .04; }
    pos[i * 3] = X; pos[i * 3 + 1] = Y; pos[i * 3 + 2] = Z; uv[i * 2] = u; uv[i * 2 + 1] = 1 - w; return i;
  };
  const rec = (ax, ay, a, bx, by, d, cx, cy, c) => {
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1) {
      const s = (b[16 + (bc >> 3)] >> (bc & 7)) & 1; bc++;
      if (s) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1, m = vert(mx, my, (q[a] + q[d]) >> 1); rec(cx, cy, c, ax, ay, a, mx, my, m); rec(bx, by, d, cx, cy, c, mx, my, m); return; }
    }
    ix[tc++] = a; ix[tc++] = d; ix[tc++] = c;
  };
  const a = vert(0, 0, 0), c = vert(n, 0, 0), d = vert(0, n, 0), e = vert(n, n, 0);
  rec(0, 0, a, n, n, e, n, 0, c); rec(n, n, e, 0, 0, a, 0, n, d);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(new T.BufferAttribute(ix, 1)); return g;
}
const plane8 = name => image(name, t => { t.colorSpace = T.NoColorSpace; t.format = T.RedFormat; t.generateMipmaps = false; t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; });
// четыре серые карты складываем в одну цветную: в кадре это одно чтение вместо четырёх
async function pack(files, repeat) {
  const u = {}, list = []; for (let i = 0; i < 4; i++) { const t = files[i] ? await plane8(files[i]) : null; list.push(t); u['t' + i] = { value: t || list[0] }; }
  const im = list[0].image, rt = new T.WebGLRenderTarget(im.width, im.height, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: false, anisotropy: low ? 2 : 8 });
  rt.texture.colorSpace = T.NoColorSpace; if (repeat) rt.texture.wrapS = rt.texture.wrapT = T.RepeatWrapping;
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'precision highp float; varying vec2 v; uniform sampler2D t0,t1,t2,t3; void main(){ gl_FragColor=vec4(texture2D(t0,v).r,texture2D(t1,v).r,texture2D(t2,v).r,texture2D(t3,v).r); }', uniforms: u, depthTest: false, depthWrite: false })), sc = new T.Scene();
  m.frustumCulled = false; sc.add(m); const was = renderer.getRenderTarget(); renderer.setRenderTarget(rt); renderer.render(sc, new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)); renderer.setRenderTarget(was);
  list.forEach(t => t && t.dispose()); m.geometry.dispose(); m.material.dispose(); rt.texture.userData.rt = rt; return rt.texture;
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
uniform sampler2D tSky; uniform float uTime,uStars; uniform mat3 uRot; varying vec3 vDir;
${DAWN}
void main(){
  vec3 d=normalize(vDir); vec3 c=dawn(d);
  // перистые облака: высоко, поэтому загораются первыми
  if(d.y>.005){ vec2 p=d.xz/(d.y+.11); p=mat2(.83,.56,-.56,.83)*p; vec2 q=p*vec2(.55,2.1)+vec2(uTime*.0022,0.); float w=fbm(q*1.3+3.); float f=fbm(q*vec2(2.1,5.)+w*2.6+7.)*.62+fbm(q*vec2(6.5,17.)+w*4.)*.38; float cov=smoothstep(.46,.72,fbm(p*.42+11.)); float a=smoothstep(.42,.86,f+cov*.28-.1)*cov*smoothstep(.02,.2,d.y)*.62;
    float g=max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uSunD.x,0.,uSunD.z)))*.5+.5,0.); vec3 k=mix(vec3(.62,.2,.2),vec3(1.18,.66,.5),uW)*(.55+.7*g); k=mix(vec3(.12,.13,.24),k,smoothstep(-.045,.0,uE)); c=mix(c,k,a); }
  if(uStars>0.){ vec3 q=uRot*d; vec2 p=vec2(atan(q.z,q.x)/6.2831853+.5,asin(clamp(q.y,-1.,1.))/3.1415927+.5); vec3 st=pow(lin(textureGrad(tSky,p,vec2(.0019,0.),vec2(0.,.0036)).rgb)*2.7,vec3(1.35));
    vec3 pp=q*110.,i=floor(pp),f=fract(pp)-.5; float r=h12(i.xy+i.z*37.7); vec3 o=vec3(h12(i.yz+3.1),h12(i.zx+7.7),h12(i.xy+i.z+1.3))-.5; st+=step(.9,r)*smoothstep(.09,0.,length(f-o*.7))*(.6+.4*sin(uTime*(1.5+r*4.)+r*99.))*(r-.88)*16.; c+=st*uStars*smoothstep(.02,.5,d.y); }
  gl_FragColor=vec4(dith(film(c)),1.);
}`;

const MTN_FRAG = /* glsl */`
uniform sampler2D tC,tG,tD; uniform vec3 uSun,uSunCol,uSky; uniform float uSunEl,uTime,uTop,uNear;
varying vec3 vW; varying vec2 vUv;
${DAWN}
vec4 tri(vec3 p,vec3 w){ return texture2D(tD,p.zy)*w.x+texture2D(tD,p.xz+.37)*w.y+texture2D(tD,p.xy+.71)*w.z; }
vec3 tn(vec3 p,vec3 w){ vec2 a=texture2D(tD,p.zy).ba*2.-1.,b=texture2D(tD,p.xz+.37).ba*2.-1.,c=texture2D(tD,p.xy+.71).ba*2.-1.; return vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z; }
void main(){
  vec3 V=vW-cameraPosition; float d=length(V); V/=d;
  vec3 alb=lin(texture2D(tC,vUv).rgb); vec4 g=texture2D(tG,vUv);
  vec3 n=vec3(g.r*2.-1.,0.,g.g*2.-1.); n.y=sqrt(max(.03,1.-n.x*n.x-n.z*n.z)); n=normalize(n); vec3 n0=n;
  float snow=smoothstep(.2,.46,dot(alb,vec3(.3,.5,.2)));
  #ifdef NEAR
  if(d<14.){
    vec3 w=n*n; w*=w; w/=w.x+w.y+w.z; float k1=exp(-d*.13),k2=exp(-d*.34),k3=exp(-d*2.2);
    vec4 a=tri(vW*5.3,w),b=tri(vW*19.7,w); vec4 c3=k3>.03?tri(vW*83.,w):vec4(.5);
    float r=1.-snow; alb*=max(.2,1.+r*((a.g-.5)*2.1*k1+(b.g-.5)*2.1*k2+(c3.g-.5)*1.4*k3)); alb*=1.+r*(a.r-.5)*.7*k1;
    float wind=nz(vec2(vW.x*9.+vW.z*3.,vW.z*34.-vW.x*11.))+.5*nz(vec2(vW.x*31.,vW.z*95.));
    // наклоны камня (b,a) раскладываем по трём проекциям
    vec3 ga=tn(vW*5.3,w),gb=tn(vW*19.7,w),gc=k3>.03?tn(vW*83.,w):vec3(0.); vec3 dn=r*(ga*1.15*k1+gb*1.25*k2+gc*1.*k3)+snow*(ga*.10*k1+gb*.12*k2+vec3(wind-.75,0.,.35*(wind-.75))*.16*k2); dn-=n*dot(dn,n); n=normalize(n-dn); if(dot(n,n0)<.1) n=n0;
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
  float m=fbm(vW.xz*1.6+uTime*.004)*.2+fbm(vW.xz*6.)*.05; float k=smoothstep(uTop+.10,uTop-.16,vW.y+(vW.x*vW.x+vW.z*vW.z)*.0000785-m+.06);
  vec3 cl=mix(uSky*1.25,uSunCol*.34+uSky,smoothstep(2.4,5.2,uSunEl)*.6); c=mix(c,cl,k*.92);
  c=c*tr+air*(1.-tr);
  gl_FragColor=vec4(dith(film(c)),1.);
}`;

// море облаков: луч идёт до бугристой поверхности и тает у склонов
const SEA_VERT = /* glsl */`uniform float uTop; varying vec3 vW; void main(){ vec3 p=vec3(position.x+cameraPosition.x,0.,position.z+cameraPosition.z); p.y=uTop+.2-dot(p.xz,p.xz)*.0000785; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const SEA_FRAG = /* glsl */`
uniform sampler2D tLo; uniform vec3 uSun,uSunCol,uSky,uLo; uniform float uSunEl,uTime,uTop; varying vec3 vW;
${DAWN}
float ground(vec2 p){ vec2 u=(p-uLo.xy)/uLo.z+.5; return 2.2+1.4*texture2D(tLo,vec2(u.x,1.-u.y)).r; }
float billow(vec2 p,int n){ float s=0.,a=.5; for(int i=0;i<OCT;i++){ if(i>=n)break; float v=nz(p); s+=a*(1.-abs(v*2.-1.)); p=p*2.07+vec2(13.7,5.1)+uTime*.01; a*=.5; } return s; }
float topN(vec2 p,int n){ p+=vec2(uTime*.006,uTime*.0025); return (nz(p*.55)-.5)*.2+(billow(p*1.35,n)-.55)*.24; }
float top(vec2 p){ return topN(p,OCT); }
void main(){
  vec3 V=vW-cameraPosition; float t=length(V); V/=t; vec3 o=cameraPosition; vec3 p=vW; float h=1.,s=0.; float far=t,mn=9.;
  for(int i=0;i<STEPS;i++){ h=p.y+dot(p.xz,p.xz)*.0000785-uTop-topN(p.xz,3); if(h<.004)break; if(s>0.) mn=min(mn,p.y+dot(p.xz,p.xz)*.0000785-ground(p.xz)); float st=h/(-V.y+.42)+.0012*far; p+=V*st; s+=st; if(s>9.)break; }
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
  const sh = { uNoise: f(noiseTex), uSun: f(V(0, 1, 0)), uSunD: f(V(0, 1, 0)), uSunCol: f(V(1, 1, 1)), uSky: f(V(.1, .2, .3)), uSunEl: f(0), uTime: f(0), uTop: f(TOP), uW: f(0), uE: f(0), tD: f(null) };
  const hMid = [-8.9, 9.5, -5.0, 13.4], hFar = [-34, 34, -32, 37];
  const part = async (name, hole) => {
    const [g, c] = [await reliefGeo(name + '-m' + (name === 'mtn' ? s : '') + '.bin', REL[name], hole), await tex(name + '-c' + s + '.webp')];
    const G = await pack(['nx', 'nz', 'hor', 'ao'].map(k => name + '-' + k + s + '.webp'));
    const m = new T.Mesh(g, new T.ShaderMaterial({ defines: name === 'mtn' ? { NEAR: 1 } : {}, vertexShader: TERRAIN_VERT, fragmentShader: FRAG + MTN_FRAG, uniforms: Object.assign({}, sh, { tC: f(c), tG: f(G) }) })); m.frustumCulled = false; return m;
  };
  sh.tD.value = await pack(['rock-h.webp', 'rock-c.webp', 'rock-x.webp', 'rock-y.webp'], true);
  const a = await part('mtn'), b = await part('mid', hMid), c = await part('far', hFar), [mw, lo] = await Promise.all([tex(sized('sky.webp'), { repeat: true }), tex('lo.webp')]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(33, 1, .02, 260);
  const sk = full(MSKY, { tSky: f(mw), uStars: f(0), uRot: f(new T.Matrix3()), uTime: sh.uTime, uSunD: sh.uSunD, uW: sh.uW, uE: sh.uE });
  const sea = new T.Mesh(rings(72, 40, .3, 1.155), new T.ShaderMaterial({ defines: { STEPS: low ? 12 : 20, OCT: low ? 4 : 5 }, vertexShader: SEA_VERT, fragmentShader: FRAG + SEA_FRAG, uniforms: Object.assign({}, sh, { tLo: f(lo), uLo: f(V(REL.mid.cx, REL.mid.cz, REL.mid.km)) }), transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor })); sea.frustumCulled = false; sea.renderOrder = 4;
  sc.add(sk, a, b, c, sea);
  // позёмка у камеры
  const n = low ? 200 : 460;
  const sn = sprites(n, { aS: rnd(n, 4, () => [R(), R(), R(), R()]) }, /* glsl */`uniform float uTime,uK; attribute vec4 aS; varying vec2 vU; varying float vA; void main(){ vU=position.xy; vec3 p=aS.xyz*2.-1.; vec3 b=vec3(.5,.28,.5); vec3 q=p*b+vec3(-uTime*.045*(1.+aS.w),-uTime*.006,uTime*.02+sin(uTime+aS.w*30.)*.005); q=mod(q-cameraPosition+b,b*2.)-b; vec4 m=viewMatrix*vec4(cameraPosition+q,1.); float d=length(q); m.xy+=position.xy*(.00035+.0007*aS.w)*vec2(1.7,1.); vA=smoothstep(.5,.15,d)*smoothstep(.03,.09,d)*uK; gl_Position=projectionMatrix*m; }`,
    /* glsl */`varying vec2 vU; varying float vA; uniform vec3 uC; void main(){ float a=exp(-dot(vU,vU)*3.5)*vA; gl_FragColor=vec4(uC*a,a*.6); }`, { uK: { value: 0 }, uC: { value: V(1, .82, .76) } });
  sc.add(sn);
  const go = route([[5.35,4.98,13.6],[4.95,4.9,12.6],[4.35,4.77,11.1],[3.5,4.6,9.2],[2.95,4.55,8.2],[2.6,4.57,7.2],[2.4,4.62,6.5]], [[-1.1,6.6,-4.6],[-1.15,6.75,-4.6],[-1.2,6.2,-4.6],[-1.2,4.95,-4.6],[-1.15,4.52,-4.6],[-1.1,4.54,-4.6],[-1.1,4.6,-4.6]]);
  return {
    // упрощение на ходу, если устройство не успевает
    lite() { const d = sea.material.defines; d.STEPS = 8; d.OCT = 3; sea.material.needsUpdate = true; delete a.material.defines.NEAR; a.material.needsUpdate = true; sn.visible = false; },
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
  const az = 285 * D2R, sun = [Math.sin(az), Math.tan(13 * D2R), -Math.cos(az)];
  const sh = terrainUniforms({ sun, sunCol: [3.5, 2.35, 1.35], sky: [.26, .35, .46], ground: [.06, .05, .02], fog: [.46, .5, .48], fogSun: [1.35, 1.0, .62], sunEl: 13, fogD: .055, fogH: 1.1, fogY: .3, exp: 1.02, mist: .55, mistTop: .34, detail: 1.35, sat: .78 });
  const [a, b] = await Promise.all([patch('gey', sh, { scaleY: 1.25 }), patch('geyf', sh, { inner: 12, scaleY: 1.25 })]);
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(56, 1, .004, 160);
  const sk = sky({ zen: [.14, .3, .46], hor: [.8, .72, .56], sunC: [1.6, 1.05, .6], sun, fog: [.62, .62, .55], exp: 1.02, glow: 1 }); sc.add(sk, a, b);
  // столбы пара: [x, z, высота, ширина, сила]
  const vents = [[-.42, -.28, .30, .050, 1], [-.18, -.42, .22, .04, .8], [.05, -.22, .26, .045, .9], [-.62, -.02, .2, .04, .8], [.28, -.5, .34, .06, .9], [-.05, -.75, .28, .05, .8], [.5, -.95, .3, .06, .7], [-.85, .35, .24, .05, .8], [-1.05, .95, .22, .05, .7], [-1.45, 1.7, .26, .06, .7], [.9, -1.35, .34, .07, .7], [1.3, -1.9, .36, .08, .7], [-1.7, 2.7, .24, .06, .55]];
  const per = low ? 16 : 30, n = vents.length * per;
  const G = v => a.ground(v[0], v[1]);
  const STV = /* glsl */`uniform float uTime; uniform vec3 uWind; attribute vec4 aP,aS; attribute vec2 aO; varying vec2 vU; varying float vA,vL,vR; void main(){ float k=fract(uTime*.045*(.8+aS.x*.4)+aS.y); float sz=aP.w*(.35+3.2*pow(k,.75)); vec3 p=aP.xyz+vec3(0.,pow(k,.82)*aO.x,0.)+uWind*k*k*aO.x*1.3; p.x+=(aS.z-.5)*aP.w*(.4+k*2.); p.z+=(aS.w-.5)*aP.w*(.4+k*2.);
      vec4 m=viewMatrix*vec4(p,1.); float d=-m.z; vR=aS.x*20.; float an=aS.z*6.28+(aS.w-.5)*k*1.6; mat2 r=mat2(cos(an),-sin(an),sin(an),cos(an)); vU=position.xy; m.xy+=r*position.xy*sz; vL=k; vA=smoothstep(0.,.07,k)*pow(1.-k,1.35)*aO.y*smoothstep(sz*.35,sz*1.6,d); gl_Position=projectionMatrix*m; }`;
  const STF = /* glsl */`uniform float uTime; uniform vec3 uLit,uDark; varying vec2 vU; varying float vA,vL,vR; void main(){ float r=length(vU); if(r>1.)discard; float f=fbm(vU*3.2+vR+vec2(0.,-uTime*.14)); float a=smoothstep(1.,.15,r+(f-.5)*1.7)*vA*.55; vec3 c=mix(uDark,uLit,clamp(.5+f*.75-.35+vU.y*.12-vU.x*.25,0.,1.)); gl_FragColor=vec4(film(c)*a,a); }`;
  const lit = { uLit: { value: V(1.35, 1.12, .85) }, uDark: { value: V(.42, .47, .5) }, uWind: { value: V(.35, 0, -.12) } };
  const st = sprites(n, { aP: rnd(n, 4, i => { const v = vents[(i / per) | 0]; return [v[0], G(v) - .004, v[1], v[3]]; }), aO: rnd(n, 2, i => { const v = vents[(i / per) | 0]; return [v[2], v[4]]; }), aS: rnd(n, 4, () => [R(), R(), R(), R()]) }, STV, STF, lit);
  sc.add(st);
  // «Великан»: извержение воды и пара
  const big = [-.3, -.02], by = G(big); const nb = low ? 900 : 2600, ns = low ? 34 : 70; let erupt = -99, auto = false; const E = { uE: { value: 0 }, uAge: { value: 9 } };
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
      go(cam, p); cam.position.y = Math.max(cam.position.y, a.ground(cam.position.x, cam.position.z) + .05); cam.fov = asp < .85 ? 70 : 56;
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
  const sh = terrainUniforms({ sun, sunCol: [4.2, 2.5, 1.6], sky: [.3, .4, .66], fog: [.5, .4, .52], fogSun: [1.6, .8, .46], sunEl: 7.5, fogD: .022, fogH: .5, fogY: .45, exp: 1, winter: .92, detail: .8, sat: .7 });
  const [a, ice] = await Promise.all([patch('bai', sh), tex('ice.webp', { repeat: true })]); ice.anisotropy = low ? 4 : 16;
  const sc = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, .0004, 140), Y = .456;
  const so = { zen: [.035, .11, .34], hor: [.9, .52, .44], sunC: [1.9, .9, .4], sun, fog: [.6, .45, .52], exp: 1, glow: 1.1, disc: 1 };
  const sk = sky(so); sc.add(sk, a);
  const iu = { uNoise: { value: noiseTex }, tIce: { value: ice }, uTime: { value: 0 }, uSun: sh.uSun, uUnder: { value: 0 }, uFogW: { value: V(.05, .3, .36) }, uDepth: { value: 0 } };
  const SK = /* glsl */`vec3 skyC(vec3 d,vec3 s){ float e=max(d.y,0.); vec3 c=mix(vec3(.82,.46,.4),vec3(.03,.1,.3),1.-exp(-e*6.)); float q=max(dot(d,s),0.); return c+vec3(1.7,.95,.5)*(pow(q,6.)*.25+pow(q,70.)*.7+pow(q,1100.)*14.); }`;
  // лёд — кольца вокруг камеры, от 20 см до 150 км: два огромных треугольника видеокарта теряет, когда камера лежит на поверхности
  const plane = new T.Mesh(rings(64, 40, .0002, 1.415), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: iu, vertexShader: 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: FRAG + SK + /* glsl */`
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
    c=mix(c,uFogW,1.-exp(-d*1000./mix(60.,170.,clamp(uDepth,0.,1.)))); }
  gl_FragColor=vec4(dith(film(c)),1.); }` }));
  plane.position.y = Y; plane.frustumCulled = false; sc.add(plane);
  // под водой: толща, лучи, пузыри и взвесь
  const wq = full(/* glsl */`uniform vec3 uFogW; uniform float uDepth,uTime; varying vec3 vDir; void main(){ vec3 d=normalize(vDir); float up=d.y*.5+.5; vec3 c=uFogW*(.18+1.9*pow(up,2.2)); float a=atan(d.z,d.x); float r=fbm(vec2(a*9.,uTime*.05))*fbm(vec2(a*23.+4.,uTime*.08)); c+=uFogW*r*1.6*smoothstep(.05,.9,d.y)*(1.-uDepth); gl_FragColor=vec4(dith(film(c)),1.); }`, { uFogW: iu.uFogW, uDepth: iu.uDepth, uTime: iu.uTime }, -11);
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
const slot = {}; let cur = null, want = null, pSm = 0, veil, ptr = { x: 0, y: 0, tx: 0, ty: 0 }, running = false, paused = false, lite = false, crawl = 0, minRatio = .7, onslow = null, ratio = 1, maxRatio = 1, last = 0, slow = 0, fast = 0, W = 1, H = 1, api;

function load(name) {
  if (!slot[name]) {
    const s = slot[name] = { state: 'loading' };
    s.promise = MAKE[name]().then(o => { if (s.dead) return drop(o); s.o = o; o.camera.aspect = W / H; if (lite && o.lite) o.lite(); s.state = 'ready'; renderer.compile(o.scene, o.camera); }).catch(e => { s.state = 'failed'; console.warn('Сцена не загрузилась:', name, e); });
  }
  return slot[name].promise;
}
function drop(o) { o.scene.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) { for (const k in m.material.uniforms) { const v = m.material.uniforms[k].value; if (v && v.isTexture && v !== noiseTex) (v.userData.rt || v).dispose(); } m.material.dispose(); } }); }
function free(name) { const s = slot[name]; if (!s) return; s.dead = true; if (s.o) drop(s.o); delete slot[name]; }

function size() {
  W = renderer.domElement.clientWidth || innerWidth; H = renderer.domElement.clientHeight || innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false);
  for (const k in slot) if (slot[k].o) slot[k].o.camera.aspect = W / H;
}
function frame(now) {
  if (!running) return; requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(.1, raw); last = now;
  if (paused || !want) return;
  draw(now / 1000, dt);
  // подстраиваем чёткость под мощность устройства
  if (dt > .026) { if (raw < 1.5) slow += raw > .25 ? 4 : raw > .1 ? 3 : 1; fast = 0; } else { fast++; if (fast > 40) slow = 0; }
  if (slow > 14 && ratio > minRatio) { ratio = Math.max(minRatio, ratio * .84); slow = 0; size(); }
  // всё ещё тяжело — упрощаем сцены, а если и это не помогло, страница переходит на фотографии
  else if (slow > 70 && !lite) { lite = true; minRatio = .5; slow = 0; for (const k in slot) if (slot[k].o && slot[k].o.lite) slot[k].o.lite(); }
  if (lite && ratio <= minRatio && raw > .08 && raw < 1.5) crawl += raw; else if (raw < .06) crawl = Math.max(0, crawl - raw * 2);
  if (crawl > 8 && onslow) { const f = onslow; onslow = null; running = false; f(); }
}
function draw(t, dt) {
  const s = slot[want.name]; if (!s || s.state !== 'ready') { if (!s) load(want.name); api.onstate && api.onstate(false); return; }
  if (cur !== want.name) { cur = want.name; pSm = want.p; }
  if (Math.abs(want.p - pSm) > .6) pSm = want.p; else pSm += (want.p - pSm) * (1 - Math.exp(-dt * 9));
  ptr.x += (ptr.tx - ptr.x) * (1 - Math.exp(-dt * 3)); ptr.y += (ptr.ty - ptr.y) * (1 - Math.exp(-dt * 3));
  const o = s.o, c = o.camera; o.update(t, pSm, ptr, W / H);
  if (c.userData.look) { c.lookAt(c.userData.look); c.rotateY(-ptr.x * .05); c.rotateX(-ptr.y * .03); c.updateProjectionMatrix(); }
  const own = o.veil ? o.veil(pSm) : 0, va = own || want.veil || 0, vc = own ? o.veilColor : want.veilColor; if (vc) veil.material.uniforms.uC.value.set(vc[0], vc[1], vc[2], va);
  renderer.render(o.scene, c); if (va > .001) { renderer.autoClear = false; renderer.render(veil.userData.sc, c); renderer.autoClear = true; }
  api.height = o.height ? o.height(pSm) : null; api.onstate && api.onstate(true);
}

export function create(canvas, opt = {}) {
  low = !!opt.low; onslow = opt.onslow || null;
  try { renderer = new T.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance', alpha: false }); } catch (e) { return null; }
  if (!renderer.capabilities.isWebGL2 && renderer.capabilities.isWebGL2 !== undefined) return null;
  if (typeof DecompressionStream === 'undefined') return null;
  renderer.outputColorSpace = T.LinearSRGBColorSpace; renderer.setClearColor(0x04070d, 1);
  noiseTex = makeNoise(); maxRatio = ratio = Math.min(devicePixelRatio || 1, low ? 1.25 : 1.6);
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
