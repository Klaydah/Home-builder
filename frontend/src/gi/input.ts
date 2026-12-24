import * as THREE from 'three';
import type { Item, Plan } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { M, pointInPolygon } from '../lib/geometry';
import { partsOf } from '../lib/collision';
import { coatOf } from '../lib/openings';
import { DOOR_FINISHES } from '../scene/Openings';
import { averageColor } from '../materials/library';
import type { GiBox, GiInput, GiPortal } from './core';

const lin = (hex: string): [number, number, number] => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** Цветът се приглушава наполовина: камерите правят същото с баланса на бялото, иначе стаята става кафява. */
const soft = ([r, g, b]: number[]): [number, number, number] => { const l = r * 0.3 + g * 0.6 + b * 0.1; return [(r + l) / 2, (g + l) / 2, (b + l) / 2]; };
const WALL = lin('#efece5'), CEIL = lin('#f6f4ef'), DOOR = lin('#a88a68');

/** Мебели, под които минава светлина: участва само плотът. */
const THIN = new Set(['table', 'coffee_table', 'desk', 'chair', 'side_table']);
const SKIP = new Set(['plant', 'lamp', 'floor_lamp', 'pendant', 'vase', 'painting', 'curtain', 'shower', 'bush', 'tree']);

function boxOf(i: Item, floorY: number): GiBox | null {
  const cat = getCatalogItem(i.catalog_id);
  if (!cat || i.placeholder || SKIP.has(cat.family ?? '') || cat.placement === 'ceiling') return null;
  const v = cat.variants.find((x) => x.id === i.variant) ?? cat.variants[0];
  const [w, d, h] = (i.size ?? v?.size ?? cat.size).map((n) => M(n) * (i.scale ?? 1));
  if (h < 0.03 || Math.max(w, d) < 0.35) return null;
  const y = floorY + M(i.elevation ?? 0), thin = THIN.has(cat.family ?? ''), hh = thin ? 0.05 : h * (cat.family === 'sofa' || cat.family === 'armchair' ? 0.75 : 1);
  const colour = Object.values(v?.colors ?? {})[0] ?? cat.tint ?? '#8b8279';
  return { c: [M(i.position[0]), thin ? y + (cat.family === 'chair' ? 0.45 : h - 0.03) : y + hh / 2, M(i.position[1])], h: [w / 2, hh / 2, d / 2], rot: ((i.rotation ?? 0) * Math.PI) / 180, alb: soft(lin(colour)) };
}

/** Цветът на светлината: топла по подразбиране; LED лентите светят с избраната температура. */
function toneOf(led?: string): [number, number, number] {
  if (!led) return [1.7, 1.4, 1.05];
  const c = lin(led).map((x) => 0.5 + x / 2), k = 1.45 / (c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1);
  return [c[0] * k, c[1] * k, c[2] * k];
}

/** Лампите от каталога: къде точно е крушката. */
export function lampItems(plan: Plan) {
  const l = plan.levels[0], out: { id: string; name: string; p: [number, number, number]; k: number; tone: [number, number, number]; room?: string }[] = [];
  for (const [items, y0] of [[l.items ?? [], M(l.elevation ?? 0)], [plan.site?.items ?? [], 0]] as const)
    for (const i of items) {
      const cat = getCatalogItem(i.catalog_id);
      if (!cat?.light || i.placeholder) continue;
      const [x, y, z, k] = cat.light, a = ((i.rotation ?? 0) * Math.PI) / 180;
      out.push({ id: i.id, name: cat.name, k, tone: toneOf((cat.variants.find((q) => q.id === i.variant) ?? cat.variants[0])?.colors?.led), room: l.rooms.find((r) => pointInPolygon(i.position, r.polygon))?.id, p: [M(i.position[0]) + x * Math.cos(a) + z * Math.sin(a), (i.base === 'ground' ? 0 : y0) + M(i.elevation ?? 0) + y, M(i.position[1]) - x * Math.sin(a) + z * Math.cos(a)] });
    }
  return out;
}

/** Стаи без прозорец получават таванно осветление, както в истински дом. Нощем всички, освен ако в стаята свети лампа. */
export function lampRooms(plan: Plan, night = false, lit: ReadonlySet<string> = new Set()) {
  const l = plan.levels[0];
  return l.rooms.filter((r) => {
    if (night) return !lit.has(r.id);
    for (const w of l.walls) {
      const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, ux = (w.end[0] - w.start[0]) / L, uy = (w.end[1] - w.start[1]) / L;
      for (const o of w.openings ?? []) {
        if (o.type === 'door' || o.type === 'entrance' || o.width * o.height < 6000) continue;
        const m = o.offset + o.width / 2, c = [w.start[0] + ux * m, w.start[1] + uy * m];
        if ([40, -40].some((s) => pointInPolygon([c[0] - uy * s, c[1] + ux * s], r.polygon))) return false;
      }
    }
    return true;
  }).map((r) => ({ id: r.id, at: lampSpot(r.polygon, r.label_at) }));
}
const lampSpot = (p: [number, number][], label?: [number, number]): [number, number] => label ?? [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length];

export function giInput(plan: Plan, sky: Float32Array, sunDir: THREE.Vector3, sunE: THREE.Color, quality: 'high' | 'fast', night = false, on: string[] = []): GiInput {
  const l = plan.levels[0], y0 = M(l.elevation ?? 0), H = M(l.ceiling_height);
  const boxes: GiBox[] = [], portals: GiPortal[] = [];
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const w of l.walls) {
    const [ax, az, bx, bz] = [M(w.start[0]), M(w.start[1]), M(w.end[0]), M(w.end[1])], L = Math.hypot(bx - ax, bz - az), t = M(w.thickness);
    x0 = Math.min(x0, ax, bx); x1 = Math.max(x1, ax, bx); z0 = Math.min(z0, az, bz); z1 = Math.max(z1, az, bz);
    if (L < 0.01) continue;
    const add = (s: number, e: number, a: number, b: number, th = t, alb = WALL) => {
      if (e - s < 0.01 || b - a < 0.01) return;
      const m = (s + e) / 2;
      boxes.push({ c: [ax + ((bx - ax) / L) * m, y0 + (a + b) / 2, az + ((bz - az) / L) * m], h: [(e - s) / 2, (b - a) / 2, th / 2], rot: -Math.atan2(bz - az, bx - ax), alb });
    };
    let cur = -t / 2;
    for (const o of [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset)) {
      const s = M(o.offset), e = M(o.offset + o.width), a = M(o.sill ?? 0), b = a + M(o.height);
      add(cur, s, 0, H); add(s, e, 0, a); add(s, e, b, H);
      if (o.type === 'entrance') add(s, e, a, b, 0.05, o.finish ? soft(lin(DOOR_FINISHES[o.finish].color)) : DOOR); // входната е затворена, вътрешните пускат светлина
      if (w.type === 'exterior' && o.type !== 'entrance' && o.type !== 'door') {
        const ux = (bx - ax) / L, uz = (bz - az) / L, m = (s + e) / 2, k = (e - s) / 2 - 0.05, v = (b - a) / 2 - 0.05;
        portals.push({ c: [ax + ux * m, y0 + (a + b) / 2, az + uz * m], u: [ux * k, 0, uz * k], v: [0, v, 0], n: [-uz, 0, ux] });
      }
      cur = e;
    }
    add(cur, L + t / 2, 0, H);
    // боядисаната страна отразява своя цвят: половината дебелина на стената откъм стаята
    const ux = (bx - ax) / L, uz = (bz - az) / L;
    for (const r of l.rooms) {
      const c = coatOf(r, w.id), alb = c.material ? soft(averageColor(c.material)) : c.color ? soft(lin(c.color)) : null;
      if (!alb) continue;
      for (const k of [1, -1]) {
        // частта от стената, до която опира тази стая
        let from = -1, to = -1;
        for (let m = 0.1; m < L; m += 0.2) if (pointInPolygon([(ax + ux * m - uz * k * (t / 2 + 0.1)) * 100, (az + uz * m + ux * k * (t / 2 + 0.1)) * 100], r.polygon)) { if (from < 0) from = m - 0.1; to = m + 0.1; }
        if (from < 0) continue;
        const free = (w.openings ?? []).map((o) => [M(o.offset), M(o.offset + o.width), M(o.sill ?? 0), M((o.sill ?? 0) + o.height)]).sort((p, q) => p[0] - q[0]);
        const skin = (s: number, e: number, a: number, b: number) => { s = Math.max(s, from); e = Math.min(e, to); if (e - s < 0.05 || b - a < 0.05) return; const m = (s + e) / 2; boxes.push({ c: [ax + ux * m - uz * k * (t / 4), y0 + (a + b) / 2, az + uz * m + ux * k * (t / 4)], h: [(e - s) / 2, (b - a) / 2, t / 4], rot: -Math.atan2(uz, ux), alb }); };
        let c0 = 0;
        for (const [s, e, a, b] of free) { skin(c0, s, 0, H); skin(s, e, 0, a); skin(s, e, b, H); c0 = e; }
        skin(c0, L, 0, H);
      }
    }
  }
  for (const i of (l.items ?? []).flatMap(partsOf)) { const b = boxOf(i, y0); if (b) boxes.push(b); }
  const items = lampItems(plan).filter((i) => on.includes(i.id)), lit = new Set(items.map((i) => i.room ?? ''));
  const lamps = [
    ...lampRooms(plan, night, lit).map((r) => ({ p: [M(r.at[0]), y0 + H - 0.2, M(r.at[1])] as [number, number, number], I: [1.5, 1.3, 1.08] as [number, number, number] })),
    ...items.map((i) => ({ p: i.p, I: i.tone.map((t) => t * i.k) as [number, number, number] })),
  ];
  const poly = (p: [number, number][]) => p.map(([x, y]) => [M(x), M(y)] as [number, number]);
  const slabs = l.rooms.flatMap((r) => [
    { poly: poly(r.polygon), y0: y0 - 0.06, y1: y0, alb: soft(averageColor(r.floor_material)) },
    { poly: poly(r.polygon), y0: y0 + H, y1: y0 + H + 0.4, alb: r.ceiling_color ? soft(lin(r.ceiling_color)) : CEIL },
  ]);
  return {
    min: [x0 - 1, y0 - 0.1, z0 - 1], max: [x1 + 1, y0 + H + 0.3, z1 + 1], boxes, slabs, portals, lamps, rooms: l.rooms.map((r) => poly(r.polygon)), sky,
    sunDir: [sunDir.x, sunDir.y, sunDir.z], sunE: [sunE.r, sunE.g, sunE.b],
    rays: quality === 'high' ? 420 : 256, bounces: quality === 'high' ? 6 : 4,
  };
}
