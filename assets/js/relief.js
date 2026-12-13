/* Распаковка рельефа. Работает в отдельном потоке, чтобы прокрутка не замирала; если потоки недоступны — вызывается напрямую.
   Файл: дерево делений треугольников (бит «делить или нет») и поправки высот в серединах сторон, gzip. */
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
export async function relief(url, M, hole, points, cells) {
  const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status);
  const b = new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const dv = new DataView(b.buffer, b.byteOffset), nh = dv.getUint32(4, true), nt = dv.getUint32(8, true), S = dv.getUint32(12, true), nb = Math.ceil(dv.getUint32(0, true) / 8), hi = 16 + nb, lo = hi + nh, n = S - 1;
  const pos = new Float32Array(nh * 3), q = new Int32Array(nh), ix = new Uint32Array(nt * 3), under = new Uint8Array(nh), seen = new Map(), step = M.q || .25, floor = M.drop === undefined ? -1 : (M.drop - M.min) / step; let vc = 0, bc = 0, tc = 0;
  const vert = (x, y, p) => {
    const k = y * S + x, o = seen.get(k); if (o !== undefined) return o;
    const z = (b[hi + vc] << 8) | b[lo + vc], v = p + ((z >>> 1) ^ -(z & 1)), i = vc++; seen.set(k, i); q[i] = v;
    const X = M.cx + (x / n - .5) * M.km, Z = M.cz + (y / n - .5) * M.km; let Y = (M.min + v * step) / 1000 - (X * X + Z * Z) * .0000785;
    // под ближним участком дальний уходит вниз, чтобы не просвечивать
    if (hole) { const e = Math.max(hole[0] - X, X - hole[1], hole[2] - Z, Z - hole[3]); if (e < -.08) under[i] = 1; if (e < 0) Y -= (hole[4] || 4) * smooth(0, hole[5] || 1.4, -e) + .04 * (hole[4] || 4) / 4; }
    pos[i * 3] = X; pos[i * 3 + 1] = Y; pos[i * 3 + 2] = Z; return i;
  };
  const rec = (ax, ay, a, bx, by, d, cx, cy, c) => {
    if (Math.abs(ax - cx) + Math.abs(ay - cy) > 1) {
      const s = (b[16 + (bc >> 3)] >> (bc & 7)) & 1; bc++;
      if (s) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1, m = vert(mx, my, (q[a] + q[d]) >> 1); rec(cx, cy, c, ax, ay, a, mx, my, m); rec(bx, by, d, cx, cy, c, mx, my, m); return; }
    }
    // море и озеро рисует сама сцена — дно не нужно; то, что целиком под ближним участком, тоже
    if (under[a] && under[d] && under[c]) return;
    if (q[a] < floor && q[d] < floor && q[c] < floor) return;
    ix[tc++] = a; ix[tc++] = d; ix[tc++] = c;
  };
  const a = vert(0, 0, 0), c = vert(n, 0, 0), d = vert(0, n, 0), e = vert(n, n, 0);
  rec(0, 0, a, n, n, e, n, 0, c); rec(n, n, e, 0, 0, a, 0, n, d);
  // плитки: то, что не попало в кадр, видеокарта не трогает
  const mt = tc / 3, N = cells || 8, cnt = new Uint32Array(N * N + 1), cell = new Uint16Array(nt);
  for (let t = 0; t < mt; t++) {
    const i = ix[t * 3] * 3, j = ix[t * 3 + 1] * 3, k = ix[t * 3 + 2] * 3;
    const u = Math.min(N - 1, Math.max(0, (((pos[i] + pos[j] + pos[k]) / 3 - M.cx) / M.km + .5) * N | 0)), v = Math.min(N - 1, Math.max(0, (((pos[i + 2] + pos[j + 2] + pos[k + 2]) / 3 - M.cz) / M.km + .5) * N | 0));
    cnt[(cell[t] = v * N + u) + 1]++;
  }
  for (let i = 0; i < N * N; i++) cnt[i + 1] += cnt[i];
  const at = cnt.slice(), out = new Uint32Array(mt * 3);
  for (let t = 0; t < mt; t++) { const o = at[cell[t]]++ * 3; out[o] = ix[t * 3]; out[o + 1] = ix[t * 3 + 1]; out[o + 2] = ix[t * 3 + 2]; }
  const tiles = [];
  for (let i = 0; i < N * N; i++) {
    const s = cnt[i] * 3, f = cnt[i + 1] * 3; if (f === s) continue; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
    for (let t = s; t < f; t++) { const p = out[t] * 3, x = pos[p], y = pos[p + 1], z = pos[p + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    tiles.push([s, f - s, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2]);
  }
  // высота земли под заданными точками [x, z]
  const ground = (points || []).map(([x, z]) => {
    for (let t = 0; t < mt; t++) {
      const i = out[t * 3] * 3, j = out[t * 3 + 1] * 3, k = out[t * 3 + 2] * 3, ax = pos[i], az = pos[i + 2], bx = pos[j] - ax, bz = pos[j + 2] - az, cx = pos[k] - ax, cz = pos[k + 2] - az, D = bx * cz - cx * bz; if (!D) continue;
      const u = ((x - ax) * cz - cx * (z - az)) / D, v = (bx * (z - az) - (x - ax) * bz) / D; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) return pos[i + 1] * (1 - u - v) + pos[j + 1] * u + pos[k + 1] * v;
    }
    return 0;
  });
  return { pos, ix: out, tiles, ground };
}
if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) self.onmessage = async e => {
  const { id, args } = e.data;
  try { const r = await relief(...args); self.postMessage({ id, r }, [r.pos.buffer, r.ix.buffer]); } catch (x) { self.postMessage({ id, err: String(x && x.message || x) }); }
};
