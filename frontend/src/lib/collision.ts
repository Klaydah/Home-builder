import type { Item, Plan, Pt } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { M, pointInPolygon } from './geometry';
import { isBalcony, railsOf } from './balcony';

/** Сблъсъци в план (x, z) в метри: героят е кръг, стените са отсечки с дебелина, мебелите са завъртени правоъгълници. */
export const BODY_R = 0.22;

export interface Span {
  a: [number, number];
  b: [number, number];
  r: number;
  /** проход, който е свободен само когато вратата е отворена */
  opening?: string;
}
export interface Box {
  id: string;
  x: number;
  z: number;
  cos: number;
  sin: number;
  hw: number;
  hd: number;
}
export interface Colliders {
  spans: Span[];
  boxes: Box[];
}

const WALKABLE = new Set(['door', 'entrance', 'balcony_door', 'sliding_door']);

export function itemSize(item: Item): [number, number, number] {
  const cat = getCatalogItem(item.catalog_id);
  const v = cat?.variants.find((x) => x.id === item.variant) ?? cat?.variants[0];
  const s = item.size ?? v?.size ?? cat?.size ?? [50, 50, 50];
  return [s[0], s[1], s[2] ?? cat?.size[2] ?? 50];
}

/** Ъгловите мебели се делят на правоъгълници, за да не пречи празният им ъгъл. */
export function partsOf(item: Item): Item[] {
  const parts = getCatalogItem(item.catalog_id)?.parts;
  if (!parts) return [item];
  const h = itemSize(item)[2], a = ((item.rotation ?? 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return parts.map(([x, y, w, d]) => ({ ...item, position: [item.position[0] + x * cos + y * sin, item.position[1] - x * sin + y * cos], size: [w, d, h] }));
}

function itemBox(item: Item, floorY: number): Box | null {
  const cat = getCatalogItem(item.catalog_id);
  if (!cat || cat.model.builder === 'hose') return null;
  const k = item.scale ?? 1;
  const [w, d, h] = itemSize(item);
  const y0 = M(item.elevation ?? 0) + (item.base === 'ground' ? 0 : floorY);
  // килими, камъчета, висящи лампи и храсти не спират героя
  if (M(h) * k < 0.25 || y0 > floorY + 1.6 || cat.family === 'bush' || cat.family === 'rug' || cat.family === 'curtain') return null;
  const trunk = cat.family === 'tree';
  const a = ((item.rotation ?? 0) * Math.PI) / 180;
  return { id: item.id, x: M(item.position[0]), z: M(item.position[1]), cos: Math.cos(a), sin: Math.sin(a), hw: trunk ? 0.2 : (M(w) * k) / 2, hd: trunk ? 0.2 : (M(d) * k) / 2 };
}

export function buildColliders(plan: Plan, outdoor: boolean): Colliders {
  const lvl = plan.levels[0];
  const spans: Span[] = [];
  for (const w of lvl.walls) {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
    if (L < 1) continue;
    const at = (t: number): [number, number] => [M(w.start[0] + ((w.end[0] - w.start[0]) * t) / L), M(w.start[1] + ((w.end[1] - w.start[1]) * t) / L)];
    const r = M(w.thickness) / 2;
    let cur = 0;
    for (const o of [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset)) {
      if (o.type === 'window') continue;
      if (o.offset > cur + 1) spans.push({ a: at(cur), b: at(o.offset), r });
      if (WALKABLE.has(o.type)) spans.push({ a: at(o.offset), b: at(o.offset + o.width), r: 0.04, opening: o.id });
      cur = o.offset + o.width;
    }
    if (L > cur + 1) spans.push({ a: at(cur), b: at(L), r });
  }
  for (const r of lvl.rooms) if (isBalcony(r)) for (const l of railsOf(lvl, r)) for (let i = 1; i < l.length; i++) spans.push({ a: [M(l[i - 1][0]), M(l[i - 1][1])], b: [M(l[i][0]), M(l[i][1])], r: 0.04 });
  const fy = M(lvl.elevation ?? 0);
  const items = [...(lvl.items ?? []), ...(outdoor ? (plan.site?.items ?? []) : [])];
  return { spans, boxes: items.flatMap(partsOf).map((i) => itemBox(i, fy)).filter((b): b is Box => !!b) };
}

/** Избутва кръга извън всичко твърдо. */
export function resolve(p: { x: number; z: number }, c: Colliders, isOpen: (id: string) => boolean) {
  for (let pass = 0; pass < 3; pass++) {
    for (const s of c.spans) {
      if (s.opening && isOpen(s.opening)) continue;
      const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1];
      const t = Math.min(1, Math.max(0, ((p.x - s.a[0]) * dx + (p.z - s.a[1]) * dz) / (dx * dx + dz * dz)));
      const nx = p.x - (s.a[0] + dx * t), nz = p.z - (s.a[1] + dz * t);
      const d = Math.hypot(nx, nz), min = s.r + BODY_R;
      if (d < min && d > 1e-6) {
        p.x += (nx / d) * (min - d);
        p.z += (nz / d) * (min - d);
      }
    }
    for (const b of c.boxes) {
      const [lx, lz] = toLocal(b, p.x, p.z);
      const qx = Math.min(b.hw, Math.max(-b.hw, lx)), qz = Math.min(b.hd, Math.max(-b.hd, lz));
      let nx = lx - qx, nz = lz - qz;
      const d = Math.hypot(nx, nz);
      if (d >= BODY_R) continue;
      let push: number;
      if (d > 1e-6) {
        nx /= d;
        nz /= d;
        push = BODY_R - d;
      } else {
        // центърът е вътре: излиза през най-близката страна
        const ex = b.hw - Math.abs(lx), ez = b.hd - Math.abs(lz);
        if (ex < ez) [nx, nz, push] = [Math.sign(lx) || 1, 0, ex + BODY_R];
        else [nx, nz, push] = [0, Math.sign(lz) || 1, ez + BODY_R];
      }
      p.x += (nx * b.cos + nz * b.sin) * push;
      p.z += (-nx * b.sin + nz * b.cos) * push;
    }
  }
}

/** Свят → локални координати на предмета (обратното на rotation-y). */
export function toLocal(b: Box, x: number, z: number): [number, number] {
  const dx = x - b.x, dz = z - b.z;
  return [dx * b.cos - dz * b.sin, dx * b.sin + dz * b.cos];
}

/** Пресича ли погледът плътна стена между двете точки. */
export function blocked(ax: number, az: number, bx: number, bz: number, c: Colliders, isOpen: (id: string) => boolean, ignore?: string) {
  const cross = (px: number, pz: number, qx: number, qz: number) => px * qz - pz * qx;
  const rx = bx - ax, rz = bz - az;
  return c.spans.some((s) => {
    if (s.opening && (s.opening === ignore || isOpen(s.opening))) return false;
    const sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1];
    const den = cross(rx, rz, sx, sz);
    if (Math.abs(den) < 1e-9) return false;
    const t = cross(s.a[0] - ax, s.a[1] - az, sx, sz) / den;
    const u = cross(s.a[0] - ax, s.a[1] - az, rx, rz) / den;
    return t > 0 && t < 0.97 && u > 0 && u < 1;
  });
}

export const roomAt = (plan: Plan, x: number, z: number) => plan.levels[0].rooms.find((r) => pointInPolygon([x * 100, z * 100], r.polygon));

/** Начална точка: на крачка навътре от входната врата, с лице към дома. */
export function spawnPoint(plan: Plan): { x: number; z: number; yaw: number } {
  const lvl = plan.levels[0];
  for (const w of lvl.walls)
    for (const o of w.openings ?? []) {
      if (o.type !== 'entrance') continue;
      const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
      const ux = (w.end[0] - w.start[0]) / L, uy = (w.end[1] - w.start[1]) / L;
      const mid = o.offset + o.width / 2;
      const c: Pt = [w.start[0] + ux * mid, w.start[1] + uy * mid];
      for (const s of [1, -1]) {
        const n: Pt = [-uy * s, ux * s];
        const p: Pt = [c[0] + n[0] * 85, c[1] + n[1] * 85];
        if (lvl.rooms.some((r) => pointInPolygon(p, r.polygon))) return { x: M(p[0]), z: M(p[1]), yaw: Math.atan2(-n[0], -n[1]) };
      }
    }
  const r = lvl.rooms[0];
  const c = r?.label_at ?? r?.polygon[0] ?? [0, 0];
  return { x: M(c[0]), z: M(c[1]), yaw: 0 };
}

/** Накъде има най-много открито пространство; near ограничава търсенето до предната половина. */
export function openYaw(c: Colliders, x: number, z: number, near?: number): number {
  let best = near ?? 0, far = -1;
  for (let i = 0; i < 24; i++) {
    const yaw = (i / 24) * Math.PI * 2;
    if (near !== undefined && Math.cos(yaw - near) < -0.05) continue;
    let d = 0.4;
    for (; d < 9; d += 0.25) {
      const p = { x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d }, q = { ...p };
      resolve(q, c, () => false);
      if (Math.hypot(q.x - p.x, q.z - p.z) > 0.02) break;
    }
    if (d > far) { far = d; best = yaw; }
  }
  return best;
}
