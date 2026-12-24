/**
 * Отразена светлина (global illumination) за целия дом, без видеокарта и без зависимости от Three.js.
 *
 *  1. Домът се нарязва на малки кубчета (стени, подове, тавани, едри мебели).
 *  2. От точка на всеки 25 cm се пускат лъчи: или излизат през прозорец и виждат небето, или удрят повърхност.
 *  3. Ударените повърхности светят с цвета си толкова, колкото светлина са получили. Повтаря се няколко отскока.
 *  4. Резултатът е 3D мрежа: за всяка точка светлината от шестте посоки. Материалите я четат в шейдъра.
 *  5. Второ, ситно минаване (gather/finish): точка на всеки 10 cm вътре, лъчите стигат до истинската форма на
 *     мебелите. Оттам идват меките сенки под масата, зад дивана и в ъглите. Смята се на резени, в няколко процеса.
 */
export interface GiBox {
  c: [number, number, number]; // център, метри
  h: [number, number, number]; // половин размери
  rot?: number; // радиани около y
  alb: [number, number, number];
}
/** прозорец: център, половин оси по ширина и височина, нормала */
export interface GiPortal { c: number[]; u: number[]; v: number[]; n: number[] }
/** down: свети надолу, колкото по-голямо, толкова по-тесен сноп (1 = разсеяно, 8 = луничка) */
export interface GiLamp { p: [number, number, number]; I: [number, number, number]; down?: number }
/** Мебелите по истинската им форма: номера на клетки и цвят за всяка. */
export interface GiVox { cells: Uint32Array; mat: Uint16Array; alb: [number, number, number][] }
export interface GiFloor { poly: [number, number][]; y0: number; y1: number; alb: [number, number, number] }
export interface GiInput {
  min: [number, number, number];
  max: [number, number, number];
  boxes: GiBox[];
  slabs: GiFloor[];
  portals: GiPortal[];
  lamps: GiLamp[];
  rooms: [number, number][][];
  /** небе 64×32 RGB, ред 0 = зенит, същата проекция като equirect в Three.js */
  sky: Float32Array;
  sunDir: [number, number, number];
  sunE: [number, number, number];
  rays: number;
  bounces: number;
  vox?: GiVox;
}
export interface GiResult {
  n: [number, number, number];
  origin: [number, number, number];
  step: number;
  /** half float RGBA, шестте посоки (+x −x +y −y +z −z) една след друга по z */
  data: Uint16Array;
  /** средна яркост откъм стените по точки, за нагаждане на експозицията */
  lum: Float32Array;
  outdoor: Float32Array;
  ms: number;
}

const SW = 64, SH = 32;

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
function half(v: number) {
  f32[0] = v < 0 ? 0 : v > 60000 ? 60000 : v;
  const x = u32[0], e = ((x >> 23) & 255) - 112, m = (x >> 13) & 1023;
  return e <= 0 ? 0 : (e << 10) | m;
}

function within(px: number, pz: number, poly: [number, number][]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if (zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** ситна мрежа за лъчите: 5 cm, а за големи къщи по-едра, за да не надхвърли паметта */
export function gridOf({ min, max }: Pick<GiInput, 'min' | 'max'>) {
  const ext = [0, 1, 2].map((i) => max[i] - min[i]), cell = Math.max(0.05, Math.cbrt((ext[0] * ext[1] * ext[2]) / 9e6));
  return { ext, cell, dim: ext.map((e) => Math.ceil(e / cell)) };
}

/** Каквото трябва на второто минаване, готово за пращане между процесите. */
export interface GiState { inp: GiInput; grid: Uint16Array; alb: number[]; E: Float32Array; n: [number, number, number]; step: number; outdoor: Float32Array }

function voxelise(inp: GiInput) {
  const { min } = inp, { cell, dim: [X, Y, Z] } = gridOf(inp);
  const grid = new Uint16Array(X * Y * Z); // 0 = въздух, иначе номер на материал + 1
  const alb: number[] = [];
  const mat = (a: number[]) => { alb.push(...a); return alb.length / 3; };
  const at = (x: number, y: number, z: number) => (z * Y + y) * X + x;

  for (const b of inp.boxes) {
    const id = mat(b.alb), c = Math.cos(b.rot ?? 0), s = Math.sin(b.rot ?? 0);
    const h = b.h.map((v) => Math.max(v, cell * 0.51));
    const rx = Math.abs(c) * h[0] + Math.abs(s) * h[2], rz = Math.abs(s) * h[0] + Math.abs(c) * h[2];
    const lo = [b.c[0] - rx, b.c[1] - h[1], b.c[2] - rz].map((v, i) => Math.max(0, Math.floor((v - min[i]) / cell)));
    const hi = [b.c[0] + rx, b.c[1] + h[1], b.c[2] + rz].map((v, i) => Math.min([X, Y, Z][i] - 1, Math.floor((v - min[i]) / cell)));
    for (let z = lo[2]; z <= hi[2]; z++)
      for (let x = lo[0]; x <= hi[0]; x++) {
        const dx = min[0] + (x + 0.5) * cell - b.c[0], dz = min[2] + (z + 0.5) * cell - b.c[2];
        if (Math.abs(c * dx - s * dz) > h[0] || Math.abs(s * dx + c * dz) > h[2]) continue;
        for (let y = lo[1]; y <= hi[1]; y++) if (Math.abs(min[1] + (y + 0.5) * cell - b.c[1]) <= h[1]) grid[at(x, y, z)] = id;
      }
  }
  for (const f of inp.slabs) {
    const id = mat(f.alb), y0 = Math.max(0, Math.floor((f.y0 - min[1]) / cell)), y1 = Math.min(Y - 1, Math.max(y0, Math.ceil((f.y1 - min[1]) / cell) - 1));
    for (let z = 0; z < Z; z++)
      for (let x = 0; x < X; x++) {
        const px = min[0] + (x + 0.5) * cell, pz = min[2] + (z + 0.5) * cell;
        if (within(px, pz, f.poly)) for (let y = y0; y <= y1; y++) if (!grid[at(x, y, z)]) grid[at(x, y, z)] = id;
      }
  }

  if (inp.vox) {
    const id = inp.vox.alb.map(mat);
    inp.vox.cells.forEach((c, i) => { if (!grid[c]) grid[c] = id[inp.vox!.mat[i]]; });
  }
  return { grid, alb };
}

/** Лъчи, небе и пряка светлина: общото за двете минавания. */
function tracer(inp: GiInput, grid: Uint16Array) {
  const { min } = inp, { cell, dim: [X, Y, Z] } = gridOf(inp), N = inp.rays;

  /** Върви от клетка на клетка. Връща клетка*6+лице или -1, ако лъчът е излязъл навън. */
  const cast = (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number => {
    let x = (ox - min[0]) / cell, y = (oy - min[1]) / cell, z = (oz - min[2]) / cell;
    let ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
    const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const ax = Math.abs(1 / dx), ay = Math.abs(1 / dy), az = Math.abs(1 / dz);
    x = (dx > 0 ? ix + 1 - x : x - ix) * ax; y = (dy > 0 ? iy + 1 - y : y - iy) * ay; z = (dz > 0 ? iz + 1 - z : z - iz) * az;
    for (;;) {
      let face: number;
      if (x < y && x < z) { ix += sx; if (ix < 0 || ix >= X) return -1; x += ax; face = sx > 0 ? 1 : 0; }
      else if (y < z) { iy += sy; if (iy < 0 || iy >= Y) return -1; y += ay; face = sy > 0 ? 3 : 2; }
      else { iz += sz; if (iz < 0 || iz >= Z) return -1; z += az; face = sz > 0 ? 5 : 4; }
      const c = (iz * Y + iy) * X + ix;
      if (grid[c]) return c * 6 + face;
    }
  };

  const sky = inp.sky;
  const skyAt = (dx: number, dy: number, dz: number) => {
    const u = Math.min(SW - 1, Math.floor((Math.atan2(dz, dx) / (2 * Math.PI) + 0.5) * SW));
    const v = Math.min(SH - 1, Math.floor((0.5 - Math.asin(Math.max(-1, Math.min(1, dy))) / Math.PI) * SH));
    return (v * SW + u) * 3;
  };

  const D = new Float32Array(N * 3), S = new Float32Array(N * 3);
  const W = (4 * Math.PI) / N;
  for (let i = 0; i < N; i++) {
    const y = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963229728653 + 0.31;
    D.set([Math.cos(a) * r + 1e-6, y + 1e-6, Math.sin(a) * r + 1e-6], i * 3);
    const s = skyAt(D[i * 3], D[i * 3 + 1], D[i * 3 + 2]);
    S.set([sky[s], sky[s + 1], sky[s + 2]], i * 3);
  }
  const add = (T: Float32Array, o: number, i: number, r: number, g: number, b: number) => {
    for (let a = 0; a < 3; a++) {
      const d = D[i * 3 + a], w = Math.abs(d) * W, k = o + (a * 2 + (d > 0 ? 0 : 1)) * 3;
      T[k] += r * w; T[k + 1] += g * w; T[k + 2] += b * w;
    }
  };

  /** една насочена светлина към точка: d = единична посока, w = тежест */
  const addDir = (T: Float32Array, o: number, d: number[], r: number, g: number, b: number) => {
    for (let a = 0; a < 3; a++) {
      const w = Math.abs(d[a]), k = o + (a * 2 + (d[a] > 0 ? 0 : 1)) * 3;
      T[k] += r * w; T[k + 1] += g * w; T[k + 2] += b * w;
    }
  };
  /** Вижда ли се точка q от p */
  const sees = (p: number[], q: number[]) => {
    const d = q.map((v, a) => v - p[a]), L = Math.hypot(...d), h = cast(p[0], p[1], p[2], d[0] / L + 1e-6, d[1] / L + 1e-6, d[2] / L + 1e-6);
    if (h < 0) return true;
    const c = Math.floor(h / 6), e = [c % X, Math.floor(c / X) % Y, Math.floor(c / (X * Y))].map((v, a) => min[a] + (v + 0.5) * cell - p[a]);
    return Math.hypot(...e) > L - cell;
  };
  const PS = 5; // проби по страна на прозорец
  /** в стая: небето идва само през прозорците, затова се търси направо там */
  const direct = (T: Float32Array, o: number, p: number[], indoor: boolean) => {
    if (indoor)
      for (const w of inp.portals) {
        const area = (4 * Math.hypot(...w.u) * 2 * Math.hypot(...w.v) * 0.5) / (PS * PS);
        for (let i = 0; i < PS * PS; i++) {
          const a = (((i % PS) + 0.5) / PS) * 2 - 1, b = ((Math.floor(i / PS) + 0.5) / PS) * 2 - 1;
          const d = [0, 1, 2].map((k) => w.c[k] + w.u[k] * a + w.v[k] * b - p[k]), L2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], L1 = Math.sqrt(L2) || 1e-3;
          const u = d.map((k) => k / L1 + 1e-6), om = Math.min(1.2 / (PS * PS), (area * Math.abs(u[0] * w.n[0] + u[1] * w.n[1] + u[2] * w.n[2])) / Math.max(L2, 0.02));
          if (om < 1e-5 || cast(p[0], p[1], p[2], u[0], u[1], u[2]) >= 0) continue;
          const s = skyAt(u[0], u[1], u[2]);
          addDir(T, o, u, sky[s] * om * 0.9, sky[s + 1] * om * 0.9, sky[s + 2] * om * 0.9); // 0.9 = стъклото
        }
      }
    for (const l of inp.lamps) {
      const d = l.p.map((q, a) => q - p[a]), L2 = Math.max(0.15, d[0] * d[0] + d[1] * d[1] + d[2] * d[2]), L1 = Math.hypot(...d) || 1;
      if (L2 > 60 || (l.down && d[1] <= 0.02)) continue;
      const k = (l.down ? Math.pow(d[1] / L1, l.down) : 1) / L2;
      if (k * l.I[1] > 1e-3 && sees(p, l.p)) addDir(T, o, d.map((q) => q / L1), l.I[0] * k, l.I[1] * k, l.I[2] * k);
    }
  };
  return { X, Y, cell, cast, sees, add, direct, D, S };
}

const NN = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** Мрежа от точки: къде са и кои са в стая. */
function points(inp: GiInput, n: number[], step: number, cell: number) {
  const { min, max } = inp;
  const pos = (v: number, a: number) => min[a] + (a === 0 ? v % n[0] : a === 1 ? Math.floor(v / n[0]) % n[1] : Math.floor(v / (n[0] * n[1]))) * step;
  const at = (v: number) => [0, 1, 2].map((a) => Math.min(max[a] - cell * 0.5, Math.max(min[a] + cell * 0.5, pos(v, a))));
  const indoor = (p: number[]) => p[1] < max[1] - 0.3 && p[1] >= min[1] + 0.0999 && inp.rooms.some((r) => within(p[0], p[2], r));
  return { pos, at, indoor };
}
/** трилинейно четене на мрежата: светлината към лице f в точка p */
function reader(E: Float32Array, n: number[], step: number, min: number[]) {
  return (px: number, py: number, pz: number, f: number, out: number[]) => {
    const g = [px, py, pz].map((v, a) => Math.min(n[a] - 1.001, Math.max(0, (v - min[a]) / step))), i0 = g.map(Math.floor);
    out[0] = out[1] = out[2] = 0;
    for (let c = 0; c < 8; c++) {
      const w = (c & 1 ? g[0] - i0[0] : 1 - g[0] + i0[0]) * (c & 2 ? g[1] - i0[1] : 1 - g[1] + i0[1]) * (c & 4 ? g[2] - i0[2] : 1 - g[2] + i0[2]);
      const o = ((((i0[2] + (c >> 2)) * n[1] + i0[1] + ((c >> 1) & 1)) * n[0] + i0[0] + (c & 1)) * 6 + f) * 3;
      out[0] += E[o] * w; out[1] += E[o + 1] * w; out[2] += E[o + 2] * w;
    }
  };
}

/** Запълва точките в стените и изглажда шума: общото след двете минавания. */
function repair(n: number[], valid: Uint8Array, near: (v: number, a: number) => boolean) {
  const V = valid.length;
  /**
   * Точките вътре в стени и мебели взимат светлината от страната, към която гледа съответната посока.
   * В ъглите се избира по-тъмният съсед: иначе слънцето отвън „тече“ по ръба на тавана.
   */
  const str = [1, n[0], n[0] * n[1]], OFF = Array.from({ length: 27 }, (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]);
  const from = new Int32Array(V * 6).fill(-1);
  const plan: [number, number, number[]][] = []; // точка, посока, кандидати
  for (let v = 0; v < V; v++) {
    if (valid[v]) continue;
    const ix = [v % n[0], Math.floor(v / n[0]) % n[1], Math.floor(v / (n[0] * n[1]))];
    for (let f = 0; f < 6; f++) {
      const a = f >> 1, d = f % 2 ? -1 : 1, next = ix[a] + d;
      if (next >= 0 && next < n[a] && valid[v + d * str[a]]) { from[v * 6 + f] = v + d * str[a]; continue; }
      const c: number[] = [];
      for (const o of OFF) {
        const q = ix.map((k, i) => k + o[i]);
        if (o[a] === -d || q.some((k, i) => k < 0 || k >= n[i])) continue;
        const w = (q[2] * n[1] + q[1]) * n[0] + q[0];
        if (valid[w]) c.push(w);
      }
      if (!c.length) for (let j = 2, k = ix[a] + 2 * d; j < 9 && k >= 0 && k < n[a]; j++, k += d) if (valid[v + j * d * str[a]]) { c.push(v + j * d * str[a]); break; }
      plan.push([v, f, c]);
    }
  }
  const lumAt = (T: Float32Array, o: number) => T[o] * 0.3 + T[o + 1] * 0.6 + T[o + 2] * 0.1;
  const fill = (T: Float32Array) => {
    for (let i = 0; i < from.length; i++) if (from[i] >= 0) { const o = i * 3, q = (from[i] * 6 + (i % 6)) * 3; T[o] = T[q]; T[o + 1] = T[q + 1]; T[o + 2] = T[q + 2]; }
    for (const [v, f, c] of plan) {
      let best = -1, l = Infinity;
      for (const w of c) { const k = lumAt(T, (w * 6 + f) * 3); if (k < l) { l = k; best = w; } }
      const o = (v * 6 + f) * 3, q = (best * 6 + f) * 3;
      for (let k = 0; k < 3; k++) T[o + k] = best < 0 ? 0 : T[q + k];
    }
  };
  /** Изглажда шума между съседни точки, които се виждат (през стена не минава). */
  const links: number[][] = Array.from({ length: V }, () => []);
  for (let v = 0; v < V; v++) if (valid[v]) for (let a = 0; a < 3; a++) {
    const q = v + str[a];
    if ((a === 0 ? v % n[0] : a === 1 ? Math.floor(v / n[0]) % n[1] : Math.floor(v / (n[0] * n[1]))) === n[a] - 1 || !valid[q]) continue;
    if (near(v, a)) { links[v].push(q); links[q].push(v); }
  }
  const smooth = (T: Float32Array) => {
    const O = T.slice();
    for (let v = 0; v < V; v++) {
      const l = links[v];
      if (!l.length) continue;
      const w = 0.55 / l.length;
      for (let k = 0; k < 18; k++) { let s = 0; for (const q of l) s += O[q * 18 + k]; T[v * 18 + k] = O[v * 18 + k] * 0.45 + s * w; }
    }
  };
  return { fill, smooth };
}
/** съседите v и v + 1 по оста a виждат ли се */
const linker = (inp: GiInput, at: (v: number) => number[], sees: (p: number[], q: number[]) => boolean, step: number, cell: number) => (v: number, a: number) => {
  const p = at(v), r = p.slice();
  r[a] = Math.min(inp.max[a] - cell * 0.5, r[a] + step);
  return sees(p, r);
};
/** „допълваща светлина“ вътре: снимачният трик, с който и стаята, и гледката през прозореца излизат добре */
const FILL = 2.3;
function encode(E: Float32Array, V: number) {
  const data = new Uint16Array(V * 6 * 4), lum = new Float32Array(V);
  for (let v = 0; v < V; v++)
    for (let f = 0; f < 6; f++) {
      const o = (v * 6 + f) * 3, q = (f * V + v) * 4;
      data[q] = half(E[o]); data[q + 1] = half(E[o + 1]); data[q + 2] = half(E[o + 2]); data[q + 3] = 15360;
      if (f >> 1 !== 1) lum[v] += (E[o] * 0.3 + E[o + 1] * 0.6 + E[o + 2] * 0.1) / 4;
    }
  return { data, lum };
}

export function solve(inp: GiInput): { out: GiResult; state: GiState } {
  const t0 = performance.now(), { min } = inp, { ext } = gridOf(inp), { grid, alb } = voxelise(inp);
  const { X, Y, cell, cast, sees, add, direct, D, S } = tracer(inp, grid), N = inp.rays;
  // груба мрежа с резултата
  const step = Math.max(0.25, Math.cbrt((ext[0] * ext[1] * ext[2]) / 60000));
  const n = ext.map((e) => Math.max(2, Math.round(e / step) + 1)) as [number, number, number], V = n[0] * n[1] * n[2];
  const E = new Float32Array(V * 18), base = new Float32Array(V * 18), valid = new Uint8Array(V), inRoom = new Uint8Array(V), outdoor = new Float32Array(18);
  const hits = new Int32Array(V * N).fill(-1), surf = new Map<number, number>(), keys: number[] = [], { at, indoor } = points(inp, n, step, cell);
  for (let i = 0; i < N; i++) add(outdoor, 0, i, S[i * 3], S[i * 3 + 1], S[i * 3 + 2]);
  for (let v = 0; v < V; v++) {
    const p = at(v), [cx, cy, cz] = p.map((q, a) => Math.floor((q - min[a]) / cell));
    if (grid[(cz * Y + cy) * X + cx]) continue;
    valid[v] = 1;
    const room = indoor(p);
    if (room) inRoom[v] = 1;
    direct(base, v * 18, p, room);
    for (let i = 0; i < N; i++) {
      const h = cast(p[0], p[1], p[2], D[i * 3], D[i * 3 + 1], D[i * 3 + 2]);
      if (h < 0) { if (!room) add(base, v * 18, i, S[i * 3], S[i * 3 + 1], S[i * 3 + 2]); }
      else {
        let k = surf.get(h);
        if (k === undefined) { surf.set(h, (k = keys.length)); keys.push(h); }
        hits[v * N + i] = k;
      }
    }
  }
  const { fill, smooth } = repair(n, valid, linker(inp, at, sees, step, cell));
  smooth(base);
  E.set(base);
  fill(E);
  const K = keys.length, L = new Float32Array(K * 3), shine = radiance({ inp, grid, alb }, cast), read = reader(E, n, step, min);
  for (let b = 0; b < inp.bounces; b++) {
    for (let k = 0; k < K; k++) shine(keys[k], read, L, k * 3);
    E.set(base);
    for (let v = 0; v < V; v++) if (valid[v]) for (let i = 0; i < N; i++) { const k = hits[v * N + i]; if (k >= 0) add(E, v * 18, i, L[k * 3], L[k * 3 + 1], L[k * 3 + 2]); }
    if (b === inp.bounces - 1) { smooth(E); smooth(E); }
    fill(E);
  }
  const lit = E.slice();
  for (let v = 0; v < V; v++) if (inRoom[v]) for (let k = 0; k < 18; k++) lit[v * 18 + k] *= FILL;
  fill(lit);
  return { out: { n, origin: min, step, ...encode(lit, V), outdoor, ms: performance.now() - t0 }, state: { inp: { ...inp, boxes: [], slabs: [], vox: undefined }, grid, alb, E, n, step, outdoor } };
}

/** Колко свети ударената повърхност: цветът ѝ по светлината, която получава, заедно със слънчевите петна. */
function radiance({ inp, grid, alb }: Pick<GiState, 'inp' | 'grid' | 'alb'>, cast: (...v: number[]) => number) {
  const { min, sunDir: s, sunE } = inp, { cell, dim: [X, Y] } = gridOf(inp), sun = new Map<number, number>(), e = [0, 0, 0];
  return (key: number, read: ReturnType<typeof reader>, out: Float32Array, o: number) => {
    const c = Math.floor(key / 6), f = key % 6, nn = NN[f], m = (grid[c] - 1) * 3;
    const q = [c % X, Math.floor(c / X) % Y, Math.floor(c / (X * Y))].map((v, a) => min[a] + (v + 0.5 + nn[a] * 0.56) * cell);
    let k = sun.get(key);
    if (k === undefined) {
      const cos = nn[0] * s[0] + nn[1] * s[1] + nn[2] * s[2];
      sun.set(key, (k = cos > 0 && s[1] > 0 && cast(q[0], q[1], q[2], s[0] + 1e-6, s[1] + 1e-6, s[2] + 1e-6) < 0 ? cos : 0));
    }
    read(q[0] + nn[0] * 0.1, q[1] + nn[1] * 0.1, q[2] + nn[2] * 0.1, f, e);
    for (let a = 0; a < 3; a++) out[o + a] = (alb[m + a] / Math.PI) * (e[a] + sunE[a] * k);
  };
}

/** Ситната мрежа: 10 cm; за големи къщи по-едра, за да се побере в паметта на видеокартата. */
export function fineGrid(inp: Pick<GiInput, 'min' | 'max'>) {
  const { ext } = gridOf(inp), step = Math.max(0.1, Math.cbrt((ext[0] * ext[1] * ext[2]) / 420000));
  return { step, n: ext.map((e) => Math.round(e / step) + 1) as [number, number, number] };
}
export interface GiSlice { z: number; E: Float32Array; kind: Uint8Array }
/** Второто минаване за един хоризонтален резен (z): всяка точка в стаите събира светлината от истинските форми. */
export function gatherer(st: GiState) {
  const { inp, grid } = st, { X, Y, cell, cast, add, direct, D } = tracer(inp, grid), { min } = inp, { step, n } = fineGrid(inp), N = inp.rays;
  const { at, indoor } = points(inp, n, step, cell), shine = radiance(st, cast), read = reader(st.E, st.n, st.step, min), P = n[0] * n[1], e = [0, 0, 0];
  const slot = new Int32Array(grid.length); // клетка → място в cache
  let used = 0, cache = new Float32Array(18 * 60000).fill(-1);
  return (z: number): GiSlice => {
    const E = new Float32Array(P * 18), kind = new Uint8Array(P); // 0 = в стена, 1 = проследена, 2 = навън, от грубата мрежа
    for (let j = 0; j < P; j++) {
      const p = at(z * P + j), [cx, cy, cz] = p.map((q, a) => Math.floor((q - min[a]) / cell)), o = j * 18;
      if (grid[(cz * Y + cy) * X + cx]) continue;
      if (!indoor(p)) {
        kind[j] = 2;
        for (let f = 0; f < 6; f++) { read(p[0], p[1], p[2], f, e); E.set(e, o + f * 3); }
        continue;
      }
      kind[j] = 1;
      direct(E, o, p, true);
      for (let i = 0; i < N; i++) {
        const h = cast(p[0], p[1], p[2], D[i * 3], D[i * 3 + 1], D[i * 3 + 2]);
        if (h < 0) continue;
        const c = Math.floor(h / 6);
        if (!slot[c]) { slot[c] = ++used; if (used * 18 + 18 > cache.length) { const big = new Float32Array(cache.length * 2).fill(-1); big.set(cache); cache = big; } }
        const q = slot[c] * 18 + (h - c * 6) * 3;
        if (cache[q] < 0) shine(h, read, cache, q);
        add(E, o, i, cache[q], cache[q + 1], cache[q + 2]);
      }
    }
    return { z, E, kind };
  };
}
/** Вътрешността на затворен гардероб не е стая: точките в нея се броят за стена, иначе тъмното „прозира“ през тънката преграда отзад. */
function shutCavities(inp: GiInput, n: number[], valid: Uint8Array, at: (v: number) => number[], link: (v: number, a: number) => boolean) {
  const str = [1, n[0], n[0] * n[1]], part = new Int32Array(valid.length), counts: Int32Array[] = [], most = new Int32Array(inp.rooms.length);
  for (let start = 0; start < valid.length; start++) {
    if (valid[start] !== 1 || part[start]) continue;
    const inside = new Int32Array(inp.rooms.length), todo = [start], id = counts.push(inside);
    part[start] = id;
    while (todo.length) {
      const v = todo.pop()!, p = at(v), r = inp.rooms.findIndex((q) => within(p[0], p[2], q));
      if (r >= 0) inside[r]++;
      for (let a = 0; a < 3; a++) for (const d of [-1, 1]) {
        const k = a === 0 ? v % n[0] : a === 1 ? Math.floor(v / n[0]) % n[1] : Math.floor(v / str[2]), q = v + d * str[a];
        if (k + d < 0 || k + d >= n[a] || valid[q] !== 1 || part[q] || !link(d > 0 ? v : q, a)) continue;
        part[q] = id;
        todo.push(q);
      }
    }
    inside.forEach((c, r) => { most[r] = Math.max(most[r], c); });
  }
  const shut = counts.map((c) => c.every((k, r) => k < most[r] * 0.35));
  for (let v = 0; v < valid.length; v++) if (part[v] && shut[part[v] - 1]) valid[v] = 0;
}
export function finish(st: GiState, slices: GiSlice[]): GiResult {
  const t0 = performance.now(), { inp, grid } = st, { step, n } = fineGrid(inp), P = n[0] * n[1], V = P * n[2], { cell, sees } = tracer(inp, grid);
  const E = new Float32Array(V * 18), valid = new Uint8Array(V);
  for (const s of slices) { E.set(s.E, s.z * P * 18); valid.set(s.kind, s.z * P); }
  const { at } = points(inp, n, step, cell), link = linker(inp, at, sees, step, cell), str = [1, n[0], P];
  shutCavities(inp, n, valid, at, link);
  const { fill, smooth } = repair(n, valid, (v, a) => valid[v] === valid[v + str[a]] && link(v, a));
  smooth(E);
  for (let v = 0; v < V; v++) if (valid[v] === 1) for (let k = 0; k < 18; k++) E[v * 18 + k] *= FILL;
  fill(E);
  return { n, origin: inp.min, step, ...encode(E, V), outdoor: st.outdoor, ms: performance.now() - t0 };
}
