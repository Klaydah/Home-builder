import type { Coat, Level, OpenMode, Opening, Pt, Room, Wall } from '../types/plan';
import { pointInPolygon } from './geometry';

/** Едно място за това как се отваря врата или прозорец: ползват го сцената, проверките, размерите и износът. */
export const CASING = 6; // каса от всяка страна, cm

export const isLeaf = (o: Opening) => o.type === 'door' || o.type === 'entrance';
export const panes = (o: Opening) => o.panes ?? (o.type === 'sliding_door' || modeOf(o) === 'slide' ? Math.max(2, Math.round(o.width / 120)) : Math.max(1, Math.round(o.width / 90)));
export const modesFor = (o: Opening): OpenMode[] =>
  o.type === 'door' ? (o.width >= 110 ? ['turn', 'double', 'slide'] : ['turn', 'slide']) : o.type === 'entrance' ? (o.width >= 130 ? ['turn', 'double'] : ['turn']) : o.type === 'opening' ? [] : o.type === 'sliding_door' ? ['slide', 'fixed'] : o.width >= 110 ? ['turn', 'double', 'tilt', 'slide', 'fixed'] : ['turn', 'tilt', 'fixed'];
export function modeOf(o: Opening): OpenMode {
  const all = modesFor(o), first: OpenMode = o.type === 'sliding_door' ? 'slide' : 'turn';
  return o.mode && all.includes(o.mode) ? o.mode : first;
}

/** Средата на отвора и посоките: u по стената, n = (-uy, ux) напречно. */
export function frameOf(w: Wall, o: Opening) {
  const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1;
  const u: Pt = [(w.end[0] - w.start[0]) / L, (w.end[1] - w.start[1]) / L], n: Pt = [-u[1], u[0]], m = o.offset + o.width / 2;
  return { u, n, mid: [w.start[0] + u[0] * m, w.start[1] + u[1] * m] as Pt };
}
export function roomBeside(l: Level, w: Wall, o: Opening, s: number): Room | undefined {
  const { n, mid } = frameOf(w, o), k = s * (w.thickness / 2 + 30);
  return l.rooms.find((r) => pointInPolygon([mid[0] + n[0] * k, mid[1] + n[1] * k], r.polygon));
}
/** Към коя страна (по n) се отваря. */
export const homeSide = (l: Level, w: Wall, o: Opening): 1 | -1 => (roomBeside(l, w, o, 1) ? 1 : -1);
export const sideOf = (l: Level, w: Wall, o: Opening): 1 | -1 => (homeSide(l, w, o) * (o.swing === 'out' ? -1 : 1)) as 1 | -1;

/** Крило на панта: x е пантата в cm от началото на отвора, dir накъде расте крилото. */
export interface Leaf { x: number; dir: 1 | -1; len: number }
export function leavesOf(o: Opening, side: 1 | -1): Leaf[] {
  const mode = modeOf(o), start = o.hinge ? (o.hinge === 'left') === (side === 1) : true;
  if (mode !== 'turn' && mode !== 'double') return [];
  const e = isLeaf(o) ? CASING : 0, len = isLeaf(o) ? (o.width - 2 * e) / (mode === 'double' ? 2 : 1) - 0.6 : o.width / panes(o);
  const a: Leaf = { x: e, dir: 1, len }, b: Leaf = { x: o.width - e, dir: -1, len };
  return mode === 'double' ? [a, b] : [start ? a : b];
}

/** Покритието на стена откъм стаята: първо отделната стена, после цялата стая. */
export function coatOf(r: Room, wall: string): Coat {
  const one = r.walls?.[wall];
  if (one?.color || one?.material) return one;
  const wet = r.type === 'bathroom' || r.type === 'wc';
  if (r.wall_material && r.wall_material !== 'none') return { material: r.wall_material };
  if (r.wall_color) return { color: r.wall_color };
  return wet && r.wall_material !== 'none' ? { material: 'wall_tile_long' } : {};
}

export const PAINTS: [string, string][] = [
  ['#f0ede7', 'Бяло'], ['#e9e0cf', 'Слонова кост'], ['#d9cbb4', 'Лен'], ['#c9b79c', 'Пясък'], ['#cfcac2', 'Топло сиво'], ['#a9aaa8', 'Гълъбово сиво'], ['#5b5e60', 'Графит'], ['#2b2d2f', 'Въглен'],
  ['#c5cdbb', 'Светла мента'], ['#8f9c83', 'Градински чай'], ['#4d5c4b', 'Горско зелено'], ['#c3d1d8', 'Утринно синьо'], ['#7f98a8', 'Прашно синьо'], ['#2f4256', 'Тъмносиньо'],
  ['#ecd3c8', 'Пудра'], ['#c98d74', 'Теракота'], ['#8c4a3c', 'Керемида'], ['#e3c36a', 'Горчица'],
];
