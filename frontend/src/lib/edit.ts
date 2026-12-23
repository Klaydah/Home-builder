import type { Item, Opening, Plan, Pt, Room, Surface } from '../types/plan';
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
export const updateSurface = (plan: Plan, id: string, patch: Partial<Surface>): Plan =>
  plan.site ? { ...plan, site: { ...plan.site, surfaces: plan.site.surfaces?.map((s) => (s.id === id ? { ...s, ...patch } : s)) } } : plan;

export const findItem = (plan: Plan, id: string) => [...plan.levels.flatMap((l) => l.items ?? []), ...(plan.site?.items ?? [])].find((i) => i.id === id);
export const findOpening = (plan: Plan, id: string) => plan.levels.flatMap((l) => l.walls.flatMap((w) => w.openings ?? [])).find((o) => o.id === id);

/** Местене: сменя и стаята, в която се води предметът. */
export function moveItem(plan: Plan, id: string, position: Pt): Plan {
  const room = plan.levels[0].rooms.find((r) => pointInPolygon(position, r.polygon));
  const inHouse = plan.levels.some((l) => l.items?.some((i) => i.id === id));
  return updateItem(plan, id, { position, ...(inHouse ? { room: room?.id } : {}) });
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
  const elevation = cat.placement === 'wall' ? 130 : cat.placement === 'ceiling' ? lvl.ceiling_height - cat.size[2] : cat.placement === 'surface' ? 76 : 0;
  const item: Item = {
    id, catalog_id: cat.id, variant: cat.variants[0]?.id, position: [Math.round(p[0]), Math.round(p[1])], rotation: 0,
    ...(elevation ? { elevation } : {}), ...(outdoor ? { base: 'ground' as const } : { room: room?.id }),
  };
  if (outdoor) return { id, plan: { ...plan, site: { ...plan.site, items: [...(plan.site?.items ?? []), item] } } };
  return { id, plan: { ...plan, levels: plan.levels.map((l, i) => (i === 0 ? { ...l, items: [...(l.items ?? []), item] } : l)) } };
}
