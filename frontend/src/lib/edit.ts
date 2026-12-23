import type { Coat, Item, Level, Opening, Plan, Pt, Room, Surface } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import { catalog, getCatalogItem } from '../data/sources';
import { itemSize } from './collision';
import { centroid, pointInPolygon } from './geometry';

/** Чисти функции за промени в плана: всяка връща нов план, затова undo/redo е просто списък от планове. */
function mapItems(plan: Plan, fn: (items: Item[] | undefined) => Item[] | undefined): Plan {
  return { ...plan, levels: plan.levels.map((l) => ({ ...l, items: fn(l.items) })), site: plan.site ? { ...plan.site, items: fn(plan.site.items) } : plan.site };
}
export const updateItem = (plan: Plan, id: string, patch: Partial<Item>) => mapItems(plan, (items) => items?.map((it) => (it.id === id ? { ...it, ...patch } : it)));
export const removeItem = (plan: Plan, id: string) => mapItems(plan, (items) => items?.filter((it) => it.id !== id));
export const updateRoom = (plan: Plan, id: string, patch: Partial<Room>): Plan => ({ ...plan, levels: plan.levels.map((l) => ({ ...l, rooms: l.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) })) });
export const updateOpening = (plan: Plan, id: string, patch: Partial<Opening>): Plan => ({
  ...plan,
  levels: plan.levels.map((l) => ({ ...l, walls: l.walls.map((w) => (w.openings?.some((o) => o.id === id) ? { ...w, openings: w.openings.map((o) => (o.id === id ? { ...o, ...patch } : o)) } : w)) })),
});
/** Размери на отвор: расте от средата, но не излиза от стената и не застъпва съседния. */
export function resizeOpening(plan: Plan, id: string, patch: { width?: number; height?: number; sill?: number }): Plan {
  const l = plan.levels.find((x) => x.walls.some((w) => w.openings?.some((o) => o.id === id))), w = l?.walls.find((x) => x.openings?.some((o) => o.id === id)), o = w?.openings?.find((x) => x.id === id);
  if (!l || !w || !o) return plan;
  const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]), H = w.height ?? l.ceiling_height, rest = w.openings!.filter((x) => x.id !== id), mid = o.offset + o.width / 2;
  const lo = Math.max(10, ...rest.filter((x) => x.offset < mid).map((x) => x.offset + x.width + 5)), hi = Math.min(L - 10, ...rest.filter((x) => x.offset > mid).map((x) => x.offset - 5));
  const width = Math.min(Math.max(40, patch.width ?? o.width), hi - lo), sill = Math.min(Math.max(0, patch.sill ?? o.sill ?? 0), H - 40), height = Math.min(Math.max(40, patch.height ?? o.height), H - sill - 5);
  return updateOpening(plan, id, { width, height, ...(o.sill !== undefined || sill ? { sill } : {}), offset: Math.round(Math.min(Math.max(lo, mid - width / 2), hi - width)), estimated: undefined });
}
/** Боя или облицовка: на една стена или на цялата стая. */
export function coatRoom(plan: Plan, room: Room, coat: Coat, wall?: string): Plan {
  if (wall) return updateRoom(plan, room.id, { walls: { ...room.walls, [wall]: coat } });
  return updateRoom(plan, room.id, { walls: undefined, wall_color: coat.color, wall_material: coat.material ?? 'none' });
}
export const updateLevel = (plan: Plan, id: string, patch: Partial<Level>): Plan => ({ ...plan, levels: plan.levels.map((l) => (l.id === id ? { ...l, ...patch } : l)) });

/** Маса, плот или шкаф, върху който може да се сложи нещо. */
const TOPS = new Set(['table', 'coffee_table', 'counter', 'desk', 'tv_unit', 'nightstand', 'side_table', 'washer', 'dishwasher', 'setting']);
export function topAt(plan: Plan, p: Pt, skip?: string): number {
  let top = 0;
  for (const i of plan.levels[0].items ?? []) {
    const fam = getCatalogItem(i.catalog_id)?.family;
    if (i.id === skip || i.placeholder || !fam || !TOPS.has(fam) || fam === 'setting') continue;
    const [w, d, z] = itemSize(i), h = getCatalogItem(i.catalog_id)?.top ?? z, a = ((i.rotation ?? 0) * Math.PI) / 180, x = p[0] - i.position[0], y = p[1] - i.position[1];
    if (Math.abs(x * Math.cos(a) - y * Math.sin(a)) <= w / 2 && Math.abs(x * Math.sin(a) + y * Math.cos(a)) <= d / 2) top = Math.max(top, (i.elevation ?? 0) + h);
  }
  return top;
}
/** Свободно място върху мебел в стаята за дребен предмет: първо маса, после плот. */
function spotOnTop(plan: Plan, room: string | undefined, w: number, d: number): { p: Pt; h: number } | null {
  const all = plan.levels[0].items ?? [], order = ['table', 'counter', 'desk', 'coffee_table', 'tv_unit', 'nightstand', 'side_table'];
  const bases = all.filter((i) => i.room === room && !i.placeholder && i.catalog_id !== 'kitchen_sink' && order.includes(getCatalogItem(i.catalog_id)?.family ?? '')).sort((a, b) => order.indexOf(getCatalogItem(a.catalog_id)!.family!) - order.indexOf(getCatalogItem(b.catalog_id)!.family!));
  for (const b of bases) {
    const [W, D, H] = itemSize(b), a = ((b.rotation ?? 0) * Math.PI) / 180, h = (b.elevation ?? 0) + (getCatalogItem(b.catalog_id)?.top ?? H);
    if (W < w || D < d) continue;
    const taken = all.filter((i) => i.id !== b.id && Math.abs((i.elevation ?? 0) - h) < 12);
    for (let ring = 0; ring < 8; ring++) for (const [sx, sy] of [[0, 0], [1, 0], [-1, 0], [1, 1], [-1, -1], [1, -1], [-1, 1], [0, 1], [0, -1]]) {
      const x = (sx * ring * W) / 16, y = (sy * ring * D) / 16;
      if (Math.abs(x) + w / 2 > W / 2 || Math.abs(y) + d / 2 > D / 2) continue;
      const p: Pt = [b.position[0] + x * Math.cos(a) + y * Math.sin(a), b.position[1] - x * Math.sin(a) + y * Math.cos(a)];
      if (!taken.some((t) => { const s = itemSize(t); return Math.hypot(t.position[0] - p[0], t.position[1] - p[1]) < (Math.max(s[0], s[1]) + Math.max(w, d)) / 2; })) return { p, h };
    }
  }
  return null;
}

export const updateSurface = (plan: Plan, id: string, patch: Partial<Surface>): Plan =>
  plan.site ? { ...plan, site: { ...plan.site, surfaces: plan.site.surfaces?.map((s) => (s.id === id ? { ...s, ...patch } : s)) } } : plan;

export const findItem = (plan: Plan, id: string) => [...plan.levels.flatMap((l) => l.items ?? []), ...(plan.site?.items ?? [])].find((i) => i.id === id);
export const findOpening = (plan: Plan, id: string) => plan.levels.flatMap((l) => l.walls.flatMap((w) => w.openings ?? [])).find((o) => o.id === id);

/** Местене: сменя и стаята, в която се води предметът. */
export function moveItem(plan: Plan, id: string, position: Pt): Plan {
  const room = plan.levels[0].rooms.find((r) => pointInPolygon(position, r.polygon));
  const inHouse = plan.levels.some((l) => l.items?.some((i) => i.id === id));
  const small = getCatalogItem(findItem(plan, id)?.catalog_id ?? '')?.placement === 'surface';
  return updateItem(plan, id, { position, ...(inHouse ? { room: room?.id } : {}), ...(inHouse && small ? { elevation: topAt(plan, position, id) } : {}) });
}

/** Подобни артикули: същото семейство, иначе същата категория. */
export const similar = (cat: CatalogItem) => catalog.items.filter((c) => (!c.hidden || c.id === cat.id) && (cat.family ? c.family === cat.family : c.category === cat.category));

const AGAINST_WALL = new Set(['appliances', 'kitchen', 'storage', 'bathroom', 'living', 'bedroom']);

/** Сменя модела и пази гърба на предмета до стената. Избраният модел вече не е холограма. */
export function swapItem(plan: Plan, item: Item, to: CatalogItem, variant?: string): Plan {
  const next: Item = { ...item, catalog_id: to.id, variant: variant ?? to.variants[0]?.id, placeholder: undefined };
  if (to.id !== item.catalog_id) {
    // шкафовете пазят ширината, на която са били поставени
    next.size = to.resizable && getCatalogItem(item.catalog_id)?.resizable ? item.size : undefined;
    next.materials = undefined;
    if (AGAINST_WALL.has(to.category)) {
      const k = (itemSize(next)[1] - itemSize(item)[1]) / 2, a = ((item.rotation ?? 0) * Math.PI) / 180;
      next.position = [Math.round(item.position[0] + Math.sin(a) * k), Math.round(item.position[1] + Math.cos(a) * k)];
    }
  }
  return updateItem(plan, item.id, next);
}

/** Нов предмет: в избраната или текущата стая, иначе в първата; дворните отиват на двора. */
export function addItem(plan: Plan, cat: CatalogItem, roomId?: string | null): { plan: Plan; id: string } {
  const id = `${cat.id}-${Date.now().toString(36)}`;
  const lvl = plan.levels[0];
  const outdoor = !!plan.site && (cat.placement === 'ground' || cat.category === 'outdoor' || cat.category === 'vehicle');
  const room = lvl.rooms.find((r) => r.id === roomId) ?? lvl.rooms[0];
  let p: Pt = room ? (room.label_at ?? centroid(room.polygon)) : [0, 0];
  if (outdoor) {
    const pts = lvl.walls.flatMap((w) => [w.start, w.end]);
    p = [(Math.min(...pts.map((q) => q[0])) + Math.max(...pts.map((q) => q[0]))) / 2, Math.max(...pts.map((q) => q[1])) + 250];
  }
  const spot = !outdoor && cat.placement === 'surface' ? spotOnTop(plan, room?.id, cat.size[0], cat.size[1]) : null;
  if (spot) p = spot.p;
  const elevation = cat.placement === 'wall' ? 130 : cat.placement === 'ceiling' ? lvl.ceiling_height - cat.size[2] : cat.placement === 'surface' && !outdoor ? (spot?.h ?? topAt(plan, p)) : 0;
  const item: Item = {
    id, catalog_id: cat.id, variant: cat.variants[0]?.id, position: [Math.round(p[0]), Math.round(p[1])], rotation: 0,
    ...(elevation ? { elevation } : {}), ...(outdoor ? { base: 'ground' as const } : { room: room?.id }),
  };
  if (outdoor) return { id, plan: { ...plan, site: { ...plan.site, items: [...(plan.site?.items ?? []), item] } } };
  return { id, plan: { ...plan, levels: plan.levels.map((l, i) => (i === 0 ? { ...l, items: [...(l.items ?? []), item] } : l)) } };
}
