/**
 * „Минава ли?“: истинско търсене на път за правоъгълен предмет от входа до стаята.
 * Състояние = място (5 cm) + завъртане (5°). Стените и касите са плътни, домът се смята за празен,
 * вътрешните врати за отворени. Чиста сметка без зависимости: върви в помощен процес.
 */
export interface MoveWall { a: [number, number]; b: [number, number]; t: number }
/** проход: център, посока по стената, нормала, чист отвор (cm) */
export interface MoveDoor { id: string; c: [number, number]; u: [number, number]; n: [number, number]; w: number; h: number; t: number; entry: boolean; name: string }
export interface MoveInput {
  walls: MoveWall[];
  doors: MoveDoor[];
  rooms: { id: string; poly: [number, number][] }[];
  target: string;
  size: [number, number, number]; // ширина, дълбочина, височина (cm)
  ceiling: number;
}
export interface MoveResult {
  ok: boolean;
  /** през кой вход */
  via?: string;
  viaName?: string;
  /** изправен = както си стои; легнал = обърнат на една страна */
  tilted?: boolean;
  /** най-малкият луфт по пътя, cm (само когато минава) */
  spare?: number;
  /** ако не минава: door = никоя страна не влиза през вратите; turn = вратите стигат, но не завива */
  why?: 'door' | 'turn';
  door?: string;
  /** колко не достига, cm */
  short?: number;
}

const inside = (x: number, y: number, p: [number, number][]) => {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
};

const C = 2.5; // клетка на стените
const S = 5; // стъпка на движение
const A = 36; // ъгли по 5° до 180°
const SLACK = 3; // допуск за закръгляването; точната врата се проверява отделно

export function canMove(q: MoveInput): MoveResult {
  const xs = q.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = q.walls.flatMap((w) => [w.a[1], w.b[1]]);
  const M = Math.max(...q.size) + 60, x0 = Math.min(...xs) - M, y0 = Math.min(...ys) - M;
  const W = Math.ceil((Math.max(...xs) + M - x0) / C), H = Math.ceil((Math.max(...ys) + M - y0) / C);
  const room = q.rooms.find((r) => r.id === q.target);
  if (!room) return { ok: false, why: 'turn' };
  const [w, d, h] = q.size;
  // трите начина да се носи: коя страна е нагоре
  const holds = [{ a: w, b: d, up: h, tilted: false }, { a: w, b: h, up: d, tilted: true }, { a: d, b: h, up: w, tilted: true }]
    .map((k) => ({ ...k, len: Math.max(k.a, k.b), wid: Math.min(k.a, k.b) })).filter((k) => k.up <= q.ceiling - 3);

  const entries = q.doors.filter((x) => x.entry), inner = q.doors.filter((x) => !x.entry);
  const nW = W * H, cx = (i: number) => x0 + ((i % W) + 0.5) * C, cy = (i: number) => y0 + (Math.floor(i / W) + 0.5) * C;
  const goal = new Uint8Array(nW), indoor = new Uint8Array(nW);
  for (let i = 0; i < nW; i++) { goal[i] = +inside(cx(i), cy(i), room.poly); indoor[i] = goal[i] || +q.rooms.some((r) => inside(cx(i), cy(i), r.poly)); }
  let worst: MoveResult = { ok: false, why: 'door', short: Infinity };
  const lack = (door: string, short: number) => { if (worst.why === 'door' && short < (worst.short ?? Infinity)) worst = { ok: false, why: 'door', door, short: Math.round(short * 10) / 10 }; };

  for (const e of entries) {
    for (const k of holds) {
      // входът винаги е по пътя: точна проверка
      const miss = Math.max(k.wid - e.w, k.up - e.h);
      if (miss > 0) { lack(e.id, miss); continue; }

      // стените с изрязани отвори; ниските врати и останалите външни са затворени
      const grid = new Uint8Array(nW);
      const band = (px: number, py: number, ux: number, uy: number, hl: number, ht: number, v: number) => {
        const rx = Math.abs(ux) * hl + Math.abs(uy) * ht, ry = Math.abs(uy) * hl + Math.abs(ux) * ht;
        for (let y = Math.max(0, Math.floor((py - ry - y0) / C)); y <= Math.min(H - 1, (py + ry - y0) / C); y++)
          for (let x = Math.max(0, Math.floor((px - rx - x0) / C)); x <= Math.min(W - 1, (px + rx - x0) / C); x++) {
            const dx = x0 + (x + 0.5) * C - px, dy = y0 + (y + 0.5) * C - py;
            if (Math.abs(dx * ux + dy * uy) <= hl && Math.abs(-dx * uy + dy * ux) <= ht) grid[y * W + x] = v;
          }
      };
      for (const w2 of q.walls) {
        const L = Math.hypot(w2.b[0] - w2.a[0], w2.b[1] - w2.a[1]) || 1;
        band((w2.a[0] + w2.b[0]) / 2, (w2.a[1] + w2.b[1]) / 2, (w2.b[0] - w2.a[0]) / L, (w2.b[1] - w2.a[1]) / L, L / 2 + w2.t / 2, w2.t / 2, 1);
      }
      for (const o of [e, ...inner]) if (k.up <= o.h) band(o.c[0], o.c[1], o.u[0], o.u[1], o.w / 2, o.t / 2 + 4, 0);
      // навън стига малко място пред входа
      const reach = k.len * 1.1 + 60;
      for (let i = 0; i < nW; i++) if (!indoor[i] && !grid[i] && Math.hypot(cx(i) - e.c[0], cy(i) - e.c[1]) > reach) grid[i] = 1;

      // разстояние до най-близката стена (два прохода)
      const D = new Float32Array(nW).fill(1e6), R2 = C * Math.SQRT2;
      for (let i = 0; i < nW; i++) if (grid[i]) D[i] = 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = D[i]; if (x) v = Math.min(v, D[i - 1] + C); if (y) { v = Math.min(v, D[i - W] + C); if (x) v = Math.min(v, D[i - W - 1] + R2); if (x < W - 1) v = Math.min(v, D[i - W + 1] + R2); } D[i] = v; }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = D[i]; if (x < W - 1) v = Math.min(v, D[i + 1] + C); if (y < H - 1) { v = Math.min(v, D[i + W] + C); if (x < W - 1) v = Math.min(v, D[i + W + 1] + R2); if (x) v = Math.min(v, D[i + W - 1] + R2); } D[i] = v; }

      const out = q.rooms.some((r) => inside(e.c[0] + e.n[0] * 40, e.c[1] + e.n[1] * 40, r.poly)) ? -1 : 1;
      const from = k.len / 2 + e.t / 2 + 12, start: [number, number] = [e.c[0] + e.n[0] * out * from, e.c[1] + e.n[1] * out * from];

      // най-широкият възможен път: показва кое е тясното място, преди скъпото търсене
      const B = 160, best = new Int16Array(nW).fill(-1), prev = new Int32Array(nW).fill(-1), buckets: number[][] = Array.from({ length: B }, () => []);
      const lv = (i: number) => Math.min(B - 1, Math.floor(D[i] / 1.25));
      const s0 = Math.floor((start[1] - y0) / C) * W + Math.floor((start[0] - x0) / C);
      best[s0] = lv(s0); buckets[best[s0]].push(s0);
      let end = -1;
      for (let b = B - 1; b >= 0 && end < 0; b--)
        for (const list = buckets[b]; list.length && end < 0; ) {
          const i = list.pop()!;
          if (best[i] !== b) continue;
          if (goal[i] && D[i] > k.wid / 4) { end = i; break; }
          for (const j of [i + 1, i - 1, i + W, i - W]) { if (j < 0 || j >= nW || grid[j]) continue; const v = Math.min(b, lv(j)); if (v > best[j]) { best[j] = v; prev[j] = i; buckets[v].push(j); } }
        }
      if (end < 0) { const low = inner.filter((x) => k.up > x.h); if (low.length) lack(low[0].id, Math.min(...low.map((x) => k.up - x.h))); continue; }
      const passed = new Set<MoveDoor>([e]);
      for (let i = end; i >= 0; i = prev[i]) for (const o of inner) if (Math.abs((cx(i) - o.c[0]) * o.n[0] + (cy(i) - o.c[1]) * o.n[1]) < C && Math.abs((cx(i) - o.c[0]) * o.u[0] + (cy(i) - o.c[1]) * o.u[1]) < o.w / 2) passed.add(o);
      const tight = [...passed].sort((m, o) => m.w - o.w)[0];
      if (tight.w < k.wid) { lack(tight.id, k.wid - tight.w); continue; }

      const hl = k.len / 2 - SLACK, hw = Math.max(1, k.wid / 2 - SLACK), diag = Math.hypot(hl, hw);
      const edge: number[] = [];
      for (let t = -hl; t <= hl; t += C * 1.6) edge.push(t, hw, t, -hw);
      for (let t = -hw; t <= hw; t += C * 1.6) edge.push(hl, t, -hl, t);
      edge.push(hl, hw, hl, -hw, -hl, hw, -hl, -hw);
      const cos = Array.from({ length: A }, (_, i) => Math.cos((i * Math.PI) / A)), sin = Array.from({ length: A }, (_, i) => Math.sin((i * Math.PI) / A));
      const free = (x: number, y: number, a: number) => {
        const dd = D[Math.floor((y - y0) / C) * W + Math.floor((x - x0) / C)];
        if (dd > diag * 1.08 + 5) return true;
        if (dd < hw * 0.94 - 4) return false;
        for (let i = 0; i < edge.length; i += 2) {
          const px = Math.floor((x + edge[i] * cos[a] - edge[i + 1] * sin[a] - x0) / C), py = Math.floor((y + edge[i] * sin[a] + edge[i + 1] * cos[a] - y0) / C);
          if (px < 0 || py < 0 || px >= W || py >= H || grid[py * W + px]) return false;
        }
        return true;
      };
      // разстояние по пода до стаята: търсенето тръгва първо в правилната посока
      const nx = Math.floor((W * C) / S), ny = Math.floor((H * C) / S), ox = e.c[0] - Math.round((e.c[0] - x0) / S) * S, oy = e.c[1] - Math.round((e.c[1] - y0) / S) * S;
      const cell = (ix: number, iy: number) => Math.floor((oy + iy * S - y0) / C) * W + Math.floor((ox + ix * S - x0) / C);
      const way = new Int32Array(nx * ny).fill(-1), w0: number[] = [];
      const can = (c: number) => { const i = cell(c % nx, Math.floor(c / nx)); return i >= 0 && i < nW && D[i] >= hw * 0.94 - 4; };
      for (let c = 0; c < nx * ny; c++) { const i = cell(c % nx, Math.floor(c / nx)); if (i >= 0 && i < nW && goal[i] && can(c)) { way[c] = 0; w0.push(c); } }
      for (let h0 = 0; h0 < w0.length; h0++) { const c = w0[h0]; for (const j of [c + 1, c - 1, c + nx, c - nx]) if (j >= 0 && j < nx * ny && way[j] < 0 && can(j)) { way[j] = way[c] + 1; w0.push(j); } }

      const seen = new Uint8Array(nx * ny * A), q2: number[][] = [];
      let lo = 1e9, won = false;
      const push = (ix: number, iy: number, a: number) => {
        if (ix < 1 || iy < 1 || ix >= nx - 1 || iy >= ny - 1) return;
        const c = iy * nx + ix, st = c * A + a, d1 = way[c];
        if (d1 < 0 || seen[st]) return;
        seen[st] = 1;
        if (!free(ox + ix * S, oy + iy * S, a)) return;
        (q2[d1] ??= []).push(st);
        if (d1 < lo) lo = d1;
      };
      const sx = Math.round((start[0] - ox) / S), sy = Math.round((start[1] - oy) / S);
      for (let a = 0; a < A; a++) push(sx, sy, a);
      for (; lo < q2.length && !won; ) {
        const list = q2[lo];
        if (!list?.length) { lo++; continue; }
        const st = list.pop()!, a = st % A, c = (st - a) / A, ix = c % nx, iy = (c - ix) / nx, x = ox + ix * S, y = oy + iy * S;
        if (goal[cell(ix, iy)] && [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw]].every(([l, m]) => inside(x + l * cos[a] - m * sin[a], y + l * sin[a] + m * cos[a], room.poly))) { won = true; break; }
        push(ix, iy, (a + 1) % A); push(ix, iy, (a + A - 1) % A);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) push(ix + dx, iy + dy, a);
      }
      if (won) return { ok: true, via: e.id, viaName: e.name, tilted: k.tilted, door: tight.id, spare: Math.max(0, Math.round(tight.w - k.wid)) };
      worst = { ok: false, why: 'turn', door: tight.id };
    }
  }
  return worst.short === Infinity ? { ok: false, why: 'door' } : worst;
}
