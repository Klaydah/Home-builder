/**
 * Процедурни PBR текстури (цвят + normal map), генерирани в браузъра.
 * Дават релеф (фуги, фладер, камъчета) без външни файлове.
 * Когато материал от catalog/materials.json получи истински текстури (maps), те имат предимство.
 */

export interface PatternParams {
  [k: string]: unknown;
}

const S = 512; // резолюция на текстурата

/* ---------- шум (повтарящ се без шевове) ---------- */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function makeNoise(seed: number, period: number) {
  const r = rng(seed);
  const g = new Float32Array(period * period).map(() => r());
  const at = (x: number, y: number) => g[(((y % period) + period) % period) * period + (((x % period) + period) % period)];
  const fade = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = fade(x - xi), yf = fade(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

/** fbm в [0,1]; u,v в [0,1); base = брой клетки на първата октава (повтаря се на 1). */
function makeFbm(seed: number, base = 4, octaves = 4) {
  const layers = Array.from({ length: octaves }, (_, i) => ({ n: makeNoise(seed + i * 101, base << i), f: base << i, a: 0.5 ** i }));
  const norm = layers.reduce((s, l) => s + l.a, 0);
  return (u: number, v: number) => layers.reduce((s, l) => s + l.n(u * l.f, v * l.f) * l.a, 0) / norm;
}

const hex = (h: string): [number, number, number] => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/* ---------- шаблони: всеки пише цвят (rgb) и височина (h) за пиксел ---------- */
type Writer = (u: number, v: number, out: { rgb: number[]; h: number }) => void;

function planks(p: PatternParams, tileM: number): Writer {
  const colors = (p.colors as string[]).map(hex);
  const grain = hex(p.grain as string);
  const rows = Math.max(1, Math.round(tileM / (p.plank_w as number)));
  const perRow = Math.max(1, Math.round(tileM / (p.plank_l as number)));
  const gap = ((p.gap as number) ?? 0.0015) / tileM;
  const r = rng(7);
  const offsets = Array.from({ length: rows }, () => r());
  const pick = Array.from({ length: rows * perRow * 2 }, () => Math.floor(r() * colors.length));
  const fGrain = makeFbm(11, 2, 3);
  const fWave = makeFbm(23, 4, 2);
  return (u, v, o) => {
    const row = Math.floor(v * rows);
    const rv = v * rows - row;
    const pu = (u + offsets[row]) * perRow;
    const col = Math.floor(pu) % perRow;
    const ru = pu - Math.floor(pu);
    const base = colors[pick[row * perRow + col]];
    // фладер: опънат шум по дължината на дъската
    const g = fGrain(u * 0.5, v * rows * 0.5 + fWave(u, v) * 0.15);
    const lines = Math.abs(Math.sin((v * rows * 9 + g * 14) * Math.PI));
    let c = mix(base, grain, 0.18 * (1 - lines) + 0.12 * g);
    const edge = Math.min(rv, 1 - rv) * (p.plank_w as number) < gap * tileM * 1.5 || Math.min(ru, 1 - ru) * (p.plank_l as number) < gap * tileM * 1.5;
    if (edge) c = mix(c, [40, 28, 18], 0.55);
    o.rgb = c;
    o.h = edge ? 0 : 0.6 + 0.08 * g - 0.04 * (1 - lines);
  };
}

/** Фурнир за мебели: един лист, без фуги; пори и дълги вълни по дължината (u). */
function veneer(p: PatternParams): Writer {
  const base = hex(p.base as string), grain = hex(p.grain as string);
  const wide = makeFbm(211, 2, 3), warp = makeFbm(223, 3, 3), pore = makeNoise(227, 256), tone = makeFbm(229, 2, 2);
  return (u, v, o) => {
    const k = v * 5 + warp(u, v) * 1.1;
    const ring = Math.pow(0.5 + 0.5 * Math.sin(k * Math.PI * 2 + wide(u, v) * 7), 2.2);
    const line = pore(u * 10, v * 256), fine = pore(u * 26, v * 128 + 9);
    const pores = clamp01((line - 0.72) * 3.4);
    const c = mix(mix(base, grain, 0.08 + ring * 0.2 + (fine - 0.5) * 0.12), grain, pores * 0.45);
    const t = 0.93 + tone(u, v) * 0.14;
    o.rgb = c.map((x) => x * t);
    o.h = 0.7 - pores * 0.5 - ring * 0.05;
  };
}

function tileGrid(p: PatternParams, tileM: number, inner: (u: number, v: number, tileIdx: number) => { rgb: number[]; h: number }): Writer {
  const cols = p.cols as number, rows = p.rows as number;
  const gw = (p.grout_w as number) / tileM;
  const grout = hex(p.grout as string);
  return (u, v, o) => {
    const cu = u * cols, cv = v * rows;
    const ci = Math.floor(cu), ri = Math.floor(cv);
    const du = Math.min(cu - ci, 1 - (cu - ci)) / cols, dv = Math.min(cv - ri, 1 - (cv - ri)) / rows;
    const d = Math.min(du, dv);
    if (d < gw / 2) {
      o.rgb = grout;
      o.h = 0;
      return;
    }
    const bevel = clamp01((d - gw / 2) / (gw * 1.2));
    const t = inner(u, v, ri * cols + ci);
    o.rgb = t.rgb;
    o.h = 0.4 + 0.6 * bevel * t.h;
  };
}

function tiles(p: PatternParams, tileM: number): Writer {
  const colors = (p.colors as string[]).map(hex);
  const r = rng(5);
  const pick = Array.from({ length: 64 }, () => Math.floor(r() * colors.length));
  const f = makeFbm(3, 8, 4);
  const sp = (p.speckle as number) ?? 0.1;
  return tileGrid(p, tileM, (u, v, i) => {
    const n = f(u, v);
    return { rgb: mix(colors[pick[i % 64]], [0, 0, 0], sp * (n - 0.5) * 0.6).map((x) => x + sp * 40 * (n - 0.5)), h: 1 - 0.05 * n };
  });
}

function marbleWriter(p: PatternParams): (u: number, v: number) => { rgb: number[]; h: number } {
  const base = hex(p.base as string), vein = hex(p.vein as string);
  const f = makeFbm(17, 3, 5);
  const f2 = makeFbm(29, 6, 4);
  return (u, v) => {
    const t = (u + v * 0.6) * 3 + f(u, v) * 4;
    const main = Math.pow(1 - Math.abs(Math.sin(t * Math.PI)), 14);
    const fine = Math.pow(1 - Math.abs(Math.sin((u * 2 - v + f2(u, v) * 3) * Math.PI * 2)), 30) * 0.5;
    const cloud = f2(u, v) * 0.12;
    return { rgb: mix(mix(base, vein, cloud), vein, clamp01(main * 0.8 + fine)), h: 1 };
  };
}

function marble(p: PatternParams): Writer {
  const m = marbleWriter(p);
  return (u, v, o) => Object.assign(o, m(u, v));
}

function marbleTiles(p: PatternParams, tileM: number): Writer {
  const m = marbleWriter(p);
  return tileGrid(p, tileM, (u, v, i) => m(u + i * 0.37, v + i * 0.21));
}

function concrete(p: PatternParams): Writer {
  const base = hex(p.base as string), dark = hex(p.dark as string), light = hex(p.light as string);
  const f = makeFbm(41, 3, 5), g = makeFbm(43, 32, 2);
  return (u, v, o) => {
    const n = f(u, v), s = g(u, v);
    o.rgb = mix(mix(dark, light, n), base, 0.4).map((x) => x + (s - 0.5) * 18);
    o.h = 0.5 + (s - 0.5) * 0.15;
  };
}

function granite(p: PatternParams): Writer {
  const base = hex(p.base as string);
  const flecks = (p.flecks as string[]).map(hex);
  const fs = flecks.map((_, i) => makeNoise(60 + i, 96));
  const f = makeFbm(61, 6, 3);
  return (u, v, o) => {
    let c = mix(base, [128, 128, 128], (f(u, v) - 0.5) * 0.1);
    fs.forEach((n, i) => {
      const x = n(u * 96, v * 96);
      if (x > 0.78) c = mix(c, flecks[i], clamp01((x - 0.78) * 8));
    });
    o.rgb = c;
    o.h = 1;
  };
}

function gravel(p: PatternParams): Writer {
  const base = hex(p.base as string);
  const stones = (p.stones as string[]).map(hex);
  // разпръснати камъчета в мрежа 24×24 с отместване (повтаря се без шев)
  const N = 24, r = rng(77);
  const cells = Array.from({ length: N * N }, () => ({ ox: r(), oy: r(), rad: 0.28 + r() * 0.22, c: stones[Math.floor(r() * stones.length)], sx: 0.7 + r() * 0.6 }));
  return (u, v, o) => {
    const x = u * N, y = v * N;
    let best = 9, bc = base, bh = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const cx = Math.floor(x) + dx, cy = Math.floor(y) + dy;
        const cell = cells[(((cy % N) + N) % N) * N + (((cx % N) + N) % N)];
        const px = cx + cell.ox, py = cy + cell.oy;
        const d = Math.hypot((x - px) * cell.sx, y - py) / cell.rad;
        if (d < 1 && d < best) {
          best = d;
          bc = cell.c;
          bh = Math.sqrt(1 - d * d);
        }
      }
    o.rgb = best < 1 ? mix(bc, [255, 255, 255], bh * 0.12) : mix(base, [20, 20, 20], 0.3);
    o.h = bh;
  };
}

function plaster(p: PatternParams): Writer {
  const base = hex(p.base as string);
  const f = makeFbm(91, 16, 4);
  return (u, v, o) => {
    const n = f(u, v);
    o.rgb = base.map((x) => x + (n - 0.5) * 10);
    o.h = n;
  };
}

const PATTERNS: Record<string, (p: PatternParams, tileM: number) => Writer> = {
  veneer, planks, tiles, marble, marble_tiles: marbleTiles, concrete, granite, gravel, plaster,
};

/** Връща canvas-и за цвят и normal map. normalStrength: колко „дълбок“ е релефът. */
export function generate(pattern: string, params: PatternParams, tileM: number, normalStrength = 2.5) {
  const writer = (PATTERNS[pattern] ?? plaster)(params, tileM);
  const color = document.createElement('canvas');
  color.width = color.height = S;
  const cctx = color.getContext('2d')!;
  const img = cctx.createImageData(S, S);
  const h = new Float32Array(S * S);
  const o = { rgb: [0, 0, 0], h: 0 };
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      writer((x + 0.5) / S, (y + 0.5) / S, o);
      const i = y * S + x;
      img.data[i * 4] = o.rgb[0];
      img.data[i * 4 + 1] = o.rgb[1];
      img.data[i * 4 + 2] = o.rgb[2];
      img.data[i * 4 + 3] = 255;
      h[i] = o.h;
    }
  cctx.putImageData(img, 0, 0);

  const normal = document.createElement('canvas');
  normal.width = normal.height = S;
  const nctx = normal.getContext('2d')!;
  const nimg = nctx.createImageData(S, S);
  const H = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * normalStrength;
      const dy = (H(x, y + 1) - H(x, y - 1)) * normalStrength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * S + x) * 4;
      nimg.data[i] = ((-dx / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
      nimg.data[i + 2] = (1 / len) * 0.5 * 255 + 127.5;
      nimg.data[i + 3] = 255;
    }
  nctx.putImageData(nimg, 0, 0);
  return { color, normal };
}
