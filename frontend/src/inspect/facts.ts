import type { Item, Level, Opening, Plan, Pt, Wall } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { itemSize, partsOf } from '../lib/collision';
import { findItem } from '../lib/edit';
import { pointInPolygon } from '../lib/geometry';
import { CASING, frameOf, isLeaf, leavesOf, modeOf, panes, sideOf } from '../lib/openings';
import type { MoveDoor, MoveInput } from './move';

/** Всичко тук е в сантиметри, в координатите на плана. */
const LEAF = 4.5; // дебелина на крилото: при 95° остава в отвора
export type Level3 = 'ok' | 'warn' | 'bad';
export interface Row { label: string; value: string; state?: Level3 }
export interface Issue { state: 'warn' | 'bad'; text: string }
export interface Facts { title: string; rows: Row[]; issues: Issue[]; note?: string; move?: MoveInput; flat?: boolean; /** свободното място отпред, за рисуване по пода */ zone?: { w: number; d: number; state: Level3 } }

export const OPENING_NAMES: Record<Opening['type'], string> = { door: 'Врата', entrance: 'Входна врата', window: 'Прозорец', balcony_door: 'Балконска врата', sliding_door: 'Плъзгаща витрина', opening: 'Отвор' };
const cm = (v: number) => `${Math.round(v)} cm`;
const swings = (o: Opening) => (isLeaf(o) || o.type === 'balcony_door') && ['turn', 'double'].includes(modeOf(o));

export interface Geo { wall: Wall; o: Opening; u: Pt; n: Pt; mid: Pt; side: 1 | -1 }
export function openingGeo(l: Level, id: string): Geo | null {
  for (const wall of l.walls) for (const o of wall.openings ?? []) {
    if (o.id !== id) continue;
    return { wall, o, ...frameOf(wall, o), side: sideOf(l, wall, o) };
  }
  return null;
}

/** Реално свободният отвор, когато е отворено. */
export function clearOf(o: Opening): [number, number] {
  if (o.type === 'opening') return [o.width, o.height];
  const mode = modeOf(o);
  if (isLeaf(o)) return [o.width - 2 * CASING - (mode === 'slide' ? 6 : mode === 'double' ? 2 * LEAF : LEAF), o.height - CASING - 1];
  if (mode === 'fixed' || mode === 'tilt') return [0, 0];
  const w = o.width / panes(o);
  if (mode === 'slide') return [w * 0.95 - 5, o.height - 10];
  return [(mode === 'double' ? 2 * w : w) - 5 - 6, o.height - 10];
}
export const leafOf = (g: Geo) => leavesOf(g.o, g.side)[0]?.len ?? 0;

interface Rect { item: Item; name: string; c: Pt; w: number; d: number; cos: number; sin: number; y0: number; y1: number; family?: string }
const GHOSTS = new Set(['rug', 'curtain', 'painting', 'pendant', 'vase', 'bush']);
export function rectOf(item: Item): Rect | null {
  const cat = getCatalogItem(item.catalog_id);
  if (!cat || cat.model.builder === 'hose') return null;
  const k = item.scale ?? 1, [w, d, h] = itemSize(item).map((v) => v * k), a = ((item.rotation ?? 0) * Math.PI) / 180, y0 = item.elevation ?? 0;
  return { item, name: cat.name, c: item.position, w, d, cos: Math.cos(a), sin: Math.sin(a), y0, y1: y0 + h, family: cat.family };
}
const solids = (l: Level) => (l.items ?? []).flatMap(partsOf).map(rectOf).filter((r): r is Rect => !!r && !GHOSTS.has(r.family ?? '') && r.y1 - r.y0 > 8 && r.item.catalog_id !== 'rug');
/** точка в правоъгълник; front на предмета е локалното +y (план) */
const local = (r: Rect, p: Pt): Pt => { const x = p[0] - r.c[0], y = p[1] - r.c[1]; return [x * r.cos - y * r.sin, x * r.sin + y * r.cos]; };
const world = (r: Rect, x: number, y: number): Pt => [r.c[0] + x * r.cos + y * r.sin, r.c[1] - x * r.sin + y * r.cos];
const hits = (r: Rect, p: Pt, pad = 0) => { const [x, y] = local(r, p); return Math.abs(x) < r.w / 2 - pad && Math.abs(y) < r.d / 2 - pad; };
function inWall(l: Level, p: Pt) {
  for (const w of l.walls) {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, u = [(w.end[0] - w.start[0]) / L, (w.end[1] - w.start[1]) / L];
    const t = (p[0] - w.start[0]) * u[0] + (p[1] - w.start[1]) * u[1], s = Math.abs(-(p[0] - w.start[0]) * u[1] + (p[1] - w.start[1]) * u[0]);
    if (t > -w.thickness / 2 && t < L + w.thickness / 2 && s < w.thickness / 2) return true;
  }
  return false;
}

/** Първото, което крилото удря при отваряне, и на кой ъгъл (градуси). */
export function swingHit(l: Level, g: Geo): { name: string; id: string; deg: number } | null {
  if (!swings(g.o)) return null;
  const k = g.side * (g.wall.thickness / 2 - 3);
  const leaves = leavesOf(g.o, g.side).map((f) => ({ ...f, p: [g.mid[0] + g.u[0] * (f.x - g.o.width / 2) + g.n[0] * k, g.mid[1] + g.u[1] * (f.x - g.o.width / 2) + g.n[1] * k] as Pt }));
  const all = solids(l).filter((r) => r.y0 < g.o.height && r.y1 > 4);
  for (let deg = 4; deg <= 90; deg += 2) {
    const a = (deg * Math.PI) / 180;
    for (const f of leaves) for (let q = 12; q <= f.len; q += 4) {
      const c = Math.cos(a) * f.dir, s = Math.sin(a) * g.side, p: Pt = [f.p[0] + (g.u[0] * c + g.n[0] * s) * q, f.p[1] + (g.u[1] * c + g.n[1] * s) * q];
      const r = all.find((x) => hits(x, p, 1));
      if (r) return { name: r.name, id: r.item.id, deg };
    }
  }
  return null;
}

/** Колко е свободно пред дадена страна: най-близкото препятствие по цялата ѝ дължина. */
function gap(l: Level, r: Rect, side: 'front' | 'left' | 'right', others: Rect[]): { d: number; by: string } {
  const n = 7, half = (side === 'front' ? r.w : r.d) / 2 - 4;
  let best = 300, by = '';
  for (let i = 0; i < n; i++) {
    const t = -half + (2 * half * i) / (n - 1);
    for (let q = 1; q < best; q += 1) {
      const p = side === 'front' ? world(r, t, r.d / 2 + q) : world(r, (side === 'left' ? -1 : 1) * (r.w / 2 + q), t);
      const o = others.find((x) => hits(x, p));
      if (o || inWall(l, p)) { best = q; by = o?.name ?? 'стената'; break; }
    }
  }
  return { d: best, by };
}

/** Колко място иска отпред, за да се ползва удобно (практически ориентири, не норматив). */
const FRONT: Record<string, [number, string]> = { fridge: [90, 'за отваряне'], stove: [90, 'за фурната'], dishwasher: [90, 'за вратата'], washer: [80, 'за пране'], counter: [90, 'за готвене'], wardrobe: [70, 'за вратите'], toilet: [60, 'за сядане'], sink: [60, 'за миене'], desk: [70, 'за стола'], tv_unit: [60, 'за минаване'], shower: [60, 'за влизане'] };
/** Идва на части или се разглобява: кашонът минава навсякъде. */
const FLAT = new Set(['bed', 'wardrobe', 'counter', 'upper_cabinet', 'table', 'desk', 'tv_unit', 'nightstand', 'shower', 'sink', 'side_table', 'coffee_table', 'curtain', 'pendant', 'painting', 'hood']);

export function itemFacts(plan: Plan, item: Item): Facts | null {
  const r = rectOf(item), cat = getCatalogItem(item.catalog_id), l = plan.levels[0];
  if (!r || !cat) return null;
  const indoor = l.items?.some((i) => i.id === item.id), fam = cat.family ?? '';
  const rows: Row[] = [{ label: 'Ш × Д × В', value: `${Math.round(r.w)} × ${Math.round(r.d)} × ${Math.round(r.y1 - r.y0)} cm` }], issues: Issue[] = [];
  if (r.y0 > 30) rows.push({ label: 'Височина от пода', value: cm(r.y0) });
  if (!indoor || GHOSTS.has(fam) || r.y0 > 30 || r.y1 - r.y0 <= 8) return { title: cat.name, rows, issues };

  const others = solids(l).filter((x) => x.item.id !== item.id && x.y0 < r.y1 && x.y1 > r.y0 && x.y0 < 30);
  let zone: Facts['zone'];
  /** плитките неща по стената (куки, смесители) и малките по пода (кош, саксия) не пречат да се застане отпред */
  const flat = (x: Rect) => (getCatalogItem(x.item.catalog_id)?.placement === 'wall' && x.d <= 15) || (x.w <= 32 && x.d <= 32 && x.y1 < 60);
  const loose = (f?: string) => f === 'chair' || f === 'armchair';
  if (fam === 'bed') {
    const hard = others.filter((x) => !['nightstand', 'side_table'].includes(x.family ?? '')), L = gap(l, r, 'left', hard), R = gap(l, r, 'right', hard), F = gap(l, r, 'front', hard);
    const best = Math.max(L.d, R.d);
    rows.push({ label: 'Отстрани', value: `${far(L.d)} / ${far(R.d)}`, state: best < 50 ? 'bad' : r.w > 130 && Math.min(L.d, R.d) < 50 ? 'warn' : 'ok' }, { label: 'До краката', value: far(F.d), state: F.d < 50 ? 'warn' : 'ok' });
    zone = { w: r.w, d: Math.min(F.d, 60), state: F.d < 50 ? 'warn' : 'ok' };
    if (best < 50) issues.push({ state: 'bad', text: `Трудно се ляга: най-много ${cm(best)} отстрани` });
    else if (r.w > 130 && Math.min(L.d, R.d) < 50) issues.push({ state: 'warn', text: 'Единият ще прескача другия: от едната страна е тясно' });
    if (F.d < 50) issues.push({ state: 'warn', text: `Само ${cm(F.d)} до ${F.by} при краката` });
  } else if (FRONT[fam]) {
    const F = gap(l, r, 'front', others.filter((x) => !flat(x) && !(loose(x.family) && (fam === 'desk' || fam === 'tv_unit')) && !(fam === 'counter' && ['counter', 'stove', 'fridge', 'dishwasher'].includes(x.family ?? '')))), [need, why] = FRONT[fam];
    const s: Level3 = F.d >= need ? 'ok' : F.d >= need * 0.7 ? 'warn' : 'bad';
    rows.push({ label: `Отпред (удобно ${need})`, value: far(F.d), state: s });
    zone = { w: r.w, d: Math.min(F.d, need), state: s };
    if (s !== 'ok') issues.push({ state: s, text: `Отпред има ${cm(F.d)} до ${F.by}, ${why} е добре да са ${need}` });
  } else if (fam === 'sofa' || fam === 'armchair') {
    // ъгловият диван се мери по части, не по празния му ъгъл
    const F = partsOf(item).map(rectOf).filter((x): x is Rect => !!x).map((x) => gap(l, x, 'front', others)).reduce((a, b) => (b.d < a.d ? b : a));
    rows.push({ label: 'За краката', value: far(F.d), state: F.d < 30 ? 'warn' : 'ok' });
    if (F.d < 30) issues.push({ state: 'warn', text: `Тясно за краката: ${cm(F.d)} до ${F.by}` });
  }

  // застъпване: проба по ръба и вътрешността
  const own = partsOf(item).map(rectOf).filter((x): x is Rect => !!x);
  if (!loose(fam) && fam !== 'plant')
    for (const o of others) {
      if (loose(o.family) || o.family === 'plant' || o.family === 'floor_lamp' || (fam === 'cabinet_frame' && o.family === 'fridge') || (fam === 'fridge' && o.family === 'cabinet_frame')) continue; // рамката е около хладилника
      let deep = 0;
      for (const x of own) for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) if (hits(o, world(x, (i / 12 - 0.5) * (x.w - 6), (j / 12 - 0.5) * (x.d - 6)), 3)) deep++;
      if (deep) issues.push({ state: 'bad', text: `Застъпва се с „${o.name}“` });
    }
  for (const w of l.walls) for (const o of w.openings ?? []) {
    const g = swings(o) && openingGeo(l, o.id), h = g && swingHit(l, g);
    if (h && h.id === item.id) issues.push({ state: h.deg < 60 ? 'bad' : 'warn', text: `${OPENING_NAMES[o.type]} го удря на ${h.deg}°` });
  }
  const room = l.rooms.find((x) => pointInPolygon(item.position, x.polygon));
  const big = !FLAT.has(fam) && Math.max(r.w, r.d) >= 60 && r.w * r.d * (r.y1 - r.y0) > 150000 && !['plant', 'car', 'tree'].includes(fam);
  return { title: cat.name, rows, issues, zone, flat: FLAT.has(fam), move: big && room ? moveInput(plan, room.id, [r.w, r.d, r.y1 - r.y0]) : undefined };
}
const far = (d: number) => (d >= 300 ? 'над 3 m' : cm(d));

export function openingFacts(plan: Plan, id: string): Facts | null {
  const l = plan.levels[0], g = openingGeo(l, id);
  if (!g) return null;
  const { o, wall } = g, [cw, ch] = clearOf(o), issues: Issue[] = [], rows: Row[] = [];
  rows.push({ label: 'Отвор в стената', value: `${o.width} × ${o.height} cm` });
  if (o.type === 'door' || o.type === 'entrance') {
    rows.push({ label: 'Каса', value: `${CASING} cm, дълбока ${Math.round(wall.thickness + 3)} cm` }, { label: 'Крило', value: modeOf(o) === 'slide' ? 'плъзга се по стената' : `${modeOf(o) === 'double' ? '2 × ' : ''}${Math.round(leafOf(g))} × ${Math.round(o.height - CASING - 1)} cm` });
    rows.push({ label: 'Чист отвор', value: `≈ ${Math.round(cw)} × ${Math.round(ch)} cm`, state: cw >= 70 ? 'ok' : cw >= 60 ? 'warn' : 'bad' });
  } else if (o.type === 'window') {
    rows.push({ label: 'Перваз', value: `${cm(o.sill ?? 0)} от пода` }, { label: 'Под него влиза', value: `мебел до ${cm((o.sill ?? 0) - 2)}` }, { label: 'Дебелина на стената', value: cm(wall.thickness) });
  } else if (cw) rows.push({ label: 'Чист отвор', value: `≈ ${Math.round(cw)} × ${Math.round(ch)} cm`, state: cw >= 70 ? 'ok' : 'warn' });
  if (o.type !== 'window' && cw) rows.push({ label: 'Минава предмет', value: `широк до ${cm(cw)}` });
  if (swings(o)) {
    const h = swingHit(l, g);
    rows.push({ label: 'Отваря се', value: h ? `до ${h.deg}°` : 'докрай', state: h ? (h.deg < 60 ? 'bad' : 'warn') : 'ok' });
    if (h) issues.push({ state: h.deg < 60 ? 'bad' : 'warn', text: `Удря „${h.name}“ на ${h.deg}°` });
  }
  return { title: OPENING_NAMES[o.type], rows, issues, note: o.estimated ? 'Размерът е приет, не е прочетен от чертежа. Премери го.' : o.type === 'door' || o.type === 'entrance' ? 'Касата е приета 6 cm. Премери твоята преди покупка.' : undefined };
}

function moveInput(plan: Plan, room: string, size: [number, number, number]): MoveInput {
  const l = plan.levels[0], apartment = plan.property?.type === 'apartment', doors: MoveDoor[] = [];
  for (const w of l.walls) for (const o of w.openings ?? []) {
    if (o.type === 'window') continue;
    const ext = w.type === 'exterior', entry = ext && (o.type === 'entrance' || (!apartment && o.type !== 'door'));
    if (ext && !entry) continue; // балконът на етажа не е вход
    const g = openingGeo(l, o.id)!, [cw, ch] = clearOf(o);
    if (!cw) continue; // не се отваря
    doors.push({ id: o.id, c: g.mid, u: g.u, n: g.n, w: cw, h: ch, t: w.thickness, entry, name: OPENING_NAMES[o.type].toLowerCase() });
  }
  doors.sort((a, b) => +(b.name === 'входна врата') - +(a.name === 'входна врата') || b.w - a.w);
  return { walls: l.walls.map((w) => ({ a: w.start, b: w.end, t: w.thickness })), doors, rooms: l.rooms.map((r) => ({ id: r.id, poly: r.polygon })), target: room, size, ceiling: l.ceiling_height };
}

export const factsOf = (plan: Plan, t: { kind: string; id: string }): Facts | null => {
  if (t.kind === 'opening') return openingFacts(plan, t.id);
  const i = t.kind === 'item' ? findItem(plan, t.id) : undefined;
  return i ? itemFacts(plan, i) : null;
};

/** „вратата Коридор – Баня“: да се знае коя точно */
export function doorName(plan: Plan, id?: string) {
  const l = plan.levels[0], g = id ? openingGeo(l, id) : null;
  if (!g) return 'вратите';
  const at = (s: number) => l.rooms.find((r) => pointInPolygon([g.mid[0] + g.n[0] * s, g.mid[1] + g.n[1] * s], r.polygon))?.name;
  const names = [at(40), at(-40)].filter(Boolean);
  return `${OPENING_NAMES[g.o.type].toLowerCase()} ${names.length === 2 ? names.join(' – ') : `(${names[0] ?? 'навън'})`}`;
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
export interface HomeIssue extends Issue { kind: 'item' | 'opening'; id: string; name: string }
/** Всички проблеми в дома, без повторенията (врата–шкаф се показва веднъж, откъм вратата). */
export function homeIssues(plan: Plan): { issues: HomeIssue[]; moves: { id: string; name: string; input: MoveInput }[] } {
  const l = plan.levels[0], issues: HomeIssue[] = [], moves: { id: string; name: string; input: MoveInput }[] = [], pairs = new Set<string>();
  for (const w of l.walls) for (const o of w.openings ?? []) for (const i of openingFacts(plan, o.id)?.issues ?? []) issues.push({ ...i, kind: 'opening', id: o.id, name: cap(doorName(plan, o.id)) });
  for (const it of l.items ?? []) {
    const f = itemFacts(plan, it);
    if (!f) continue;
    if (f.move) moves.push({ id: it.id, name: f.title, input: f.move });
    for (const i of f.issues) {
      if (i.text.includes('го удря')) continue;
      const other = i.text.match(/^Застъпва се с „(.*)“$/)?.[1], key = other && [f.title, other].sort().join('|');
      if (key) { if (pairs.has(key)) continue; pairs.add(key); }
      issues.push({ ...i, kind: 'item', id: it.id, name: f.title });
    }
  }
  return { issues: issues.sort((a, b) => +(a.state === 'warn') - +(b.state === 'warn')), moves };
}
