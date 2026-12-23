import type { Item, Level, Plan, Pt, Room } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { pointInPolygon } from './geometry';

/**
 * Предлага холограми за стая според вида ѝ: опира ги до стените, не запушва врати,
 * не слага високи шкафове пред прозорци и не застъпва вече сложеното.
 */
interface Want {
  cat: string;
  size?: [number, number, number];
  at?: 'wall' | 'center';
  /** предмет върху/над предишния */
  on?: { elevation: number };
}

const SETS: Record<string, Want[]> = {
  kitchen: [{ cat: 'fridge' }, { cat: 'stove' }, { cat: 'kitchen_sink' }, { cat: 'dishwasher' }, { cat: 'kitchen_counter' }],
  living: [{ cat: 'own_sofa_3' }, { cat: 'ph_modern_wooden_cabinet' }, { cat: 'tv', on: { elevation: 88 } }, { cat: 'ph_modern_coffee_table_01', at: 'center' }, { cat: 'ph_potted_plant_01' }, { cat: 'floor_lamp' }],
  dining: [{ cat: 'ph_dining_table', at: 'center' }],
  bedroom: [{ cat: 'own_bed_double' }, { cat: 'wardrobe' }, { cat: 'nightstand' }, { cat: 'ph_potted_plant_01' }],
  bathroom: [{ cat: 'shower' }, { cat: 'toilet' }, { cat: 'vanity' }, { cat: 'washer' }],
  wc: [{ cat: 'toilet' }, { cat: 'sink_pedestal' }],
  hall: [{ cat: 'wardrobe', size: [100, 45, 220] }],
  storage: [{ cat: 'ph_steel_frame_shelves_01' }],
  laundry: [{ cat: 'washer' }, { cat: 'dryer' }],
  office: [{ cat: 'desk' }, { cat: 'ph_steel_frame_shelves_01' }, { cat: 'own_sofa_2' }],
  garage: [{ cat: 'car_coupe' }, { cat: 'ph_steel_frame_shelves_03' }],
  other: [{ cat: 'ph_round_wooden_table_02', at: 'center' }],
};

type Rect = [number, number, number, number]; // x0, y0, x1, y1
const hit = (a: Rect, b: Rect) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
const rectOf = (c: Pt, w: number, d: number, rot: number): Rect => {
  const a = (rot * Math.PI) / 180, cw = Math.abs(Math.cos(a)), sw = Math.abs(Math.sin(a));
  const hw = (w * cw + d * sw) / 2, hd = (w * sw + d * cw) / 2;
  return [c[0] - hw, c[1] - hd, c[0] + hw, c[1] + hd];
};
const inside = (r: Rect, poly: Pt[]) =>
  ([[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]] as Pt[]).every((p) => pointInPolygon(p, poly));

/** Зони, които трябва да останат свободни: 80 cm от двете страни на вратите; пред прозорците само за високи мебели. */
function openingZones(level: Level) {
  const doors: Rect[] = [], windows: Rect[] = [];
  for (const w of level.walls) {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1;
    const u: Pt = [(w.end[0] - w.start[0]) / L, (w.end[1] - w.start[1]) / L];
    for (const o of w.openings ?? []) {
      const p = (t: number): Pt => [w.start[0] + u[0] * t, w.start[1] + u[1] * t];
      const a = p(o.offset), b = p(o.offset + o.width);
      const reach = o.type === 'window' ? 45 : 80;
      const r: Rect = [
        Math.min(a[0], b[0]) - Math.abs(u[1]) * reach, Math.min(a[1], b[1]) - Math.abs(u[0]) * reach,
        Math.max(a[0], b[0]) + Math.abs(u[1]) * reach, Math.max(a[1], b[1]) + Math.abs(u[0]) * reach,
      ];
      (o.type === 'window' ? windows : doors).push(r);
    }
  }
  return { doors, windows };
}

export function suggestForRoom(level: Level, room: Room, existing: Item[] = []): Item[] {
  const hasKitchen = level.rooms.some((r) => r.type === 'kitchen');
  const wants = [...(room.type === 'living' && !hasKitchen ? SETS.kitchen : []), ...(SETS[room.type] ?? SETS.other)];
  const { doors, windows } = openingZones(level);
  const taken: Rect[] = existing.flatMap((i) => {
    const s = i.size ?? getCatalogItem(i.catalog_id)?.size;
    return s ? [rectOf(i.position, s[0], s[1], i.rotation ?? 0)] : [];
  });
  const poly = room.polygon;
  const area = poly.reduce((s, [x, y], i) => { const [a, b] = poly[(i + 1) % poly.length]; return s + x * b - a * y; }, 0);
  const edges = poly
    .map((a, i) => {
      const b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      const n: Pt = area > 0 ? [-u[1], u[0]] : [u[1], -u[0]]; // навътре в стаята
      return { a, u, n, len };
    })
    .sort((p, q) => q.len - p.len);
  const out: Item[] = [];
  const GAP = 14; // половината от дебелината на външна стена + луфт

  for (const want of wants) {
    const cat = getCatalogItem(want.cat);
    if (!cat) continue;
    const [w, d, h] = want.size ?? cat.size;
    const base = { catalog_id: cat.id, variant: cat.variants[0]?.id, ...(want.size ? { size: want.size as number[] } : {}), room: room.id, placeholder: true };
    const id = `${room.id}-${cat.id}`;
    if (existing.some((i) => i.id === id)) continue;

    if (want.on) {
      const under = out[out.length - 1];
      if (under) out.push({ id, ...base, position: under.position, rotation: under.rotation, elevation: want.on.elevation });
      continue;
    }
    const free = (r: Rect) => inside(r, poly) && !taken.some((t) => hit(r, t)) && !doors.some((z) => hit(r, z)) && !(h > 95 && windows.some((z) => hit(r, z)));
    let best: { p: Pt; rot: number; r: Rect } | null = null;

    if (want.at === 'center') {
      const c = room.label_at ?? [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
      for (let ring = 0; ring <= 12 && !best; ring++)
        for (let k = 0; k < 8 && !best; k++) {
          const p: Pt = [Math.round(c[0] + Math.cos((k * Math.PI) / 4) * ring * 15), Math.round(c[1] + Math.sin((k * Math.PI) / 4) * ring * 15)];
          const r = rectOf(p, w + 40, d + 40, 0);
          if (free(r)) best = { p, rot: 0, r: rectOf(p, w, d, 0) };
        }
    } else {
      // диванът и телевизорът търсят срещуположни стени
      const sofa = out.find((i) => getCatalogItem(i.catalog_id)?.family === 'sofa');
      const list = cat.family === 'tv_unit' && sofa
        ? [...edges].sort((p, q) => facing(p.n, sofa) - facing(q.n, sofa))
        : edges;
      for (const e of list) {
        const rot = (Math.round((Math.atan2(e.n[0], e.n[1]) * 180) / Math.PI) + 360) % 360;
        const mid = ['bed', 'sofa', 'tv_unit'].includes(cat.family ?? '');
        const steps: number[] = [];
        for (let t = GAP + w / 2; t <= e.len - GAP - w / 2 + 0.1; t += 5) steps.push(t);
        if (mid) steps.sort((x, y) => Math.abs(x - e.len / 2) - Math.abs(y - e.len / 2));
        for (const t of steps) {
          const off = GAP + d / 2;
          const p: Pt = [Math.round(e.a[0] + e.u[0] * t + e.n[0] * off), Math.round(e.a[1] + e.u[1] * t + e.n[1] * off)];
          const r = rectOf(p, w, d, rot);
          if (free(r)) { best = { p, rot, r }; break; }
        }
        if (best) break;
      }
    }
    if (!best) continue;
    taken.push(best.r);
    out.push({ id, ...base, position: best.p, rotation: best.rot });
  }
  return out;
}

function facing(n: Pt, sofa: Item) {
  const a = ((sofa.rotation ?? 0) * Math.PI) / 180;
  return n[0] * Math.sin(a) + n[1] * Math.cos(a);
}

/** Холограми за всички празни стаи. */
export function furnishEmptyRooms(plan: Plan): Plan {
  return {
    ...plan,
    levels: plan.levels.map((l) => {
      const items = [...(l.items ?? [])];
      for (const r of l.rooms) if (!items.some((i) => i.room === r.id)) items.push(...suggestForRoom(l, r, items));
      return { ...l, items };
    }),
  };
}
