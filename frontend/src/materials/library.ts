import * as THREE from 'three';
import materialsJson from '../../../catalog/materials.json';
import { generate, type PatternParams } from './procedural';

export interface MaterialDef {
  id: string;
  name: string;
  kinds: string[];
  pattern: string;
  tile_m: number;
  roughness: number;
  params: PatternParams;
  /** Сканирани PBR текстури: имат предимство пред pattern. */
  maps?: { color: string; normal: string; roughness?: string };
  /** среден цвят на снимката */
  avg?: string;
}

interface MaterialsFile {
  kinds: { id: string; name: string }[];
  aliases: Record<string, string>;
  materials: MaterialDef[];
}

const data = materialsJson as unknown as MaterialsFile;
const byId = new Map(data.materials.map((m) => [m.id, m]));

export const materialKinds = data.kinds;
export const resolveMaterialId = (id?: string, fallback = 'oak_natural') => {
  const real = id ? (data.aliases[id] ?? id) : fallback;
  return byId.has(real) ? real : fallback;
};
export const getMaterialDef = (id?: string) => byId.get(resolveMaterialId(id));
export const materialsOfKind = (kind: string) => data.materials.filter((m) => m.kinds.includes(kind));

const textures = new Map<string, { color: THREE.Texture; normal: THREE.Texture; rough?: THREE.Texture }>();
const materials = new Map<string, THREE.Material>();

/** Телефоните имат малко видеопамет: текстурите се смаляват преди качване. */
export const SMALL = typeof matchMedia !== 'undefined' && (matchMedia('(pointer: coarse)').matches || !!(import.meta.env.DEV && (window as { __photo?: number }).__photo));
export function shrink(t: THREE.Texture, max: number) {
  const i = t.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!SMALL || !i || Math.max(i.width, i.height) <= max || t.userData.small) return;
  const k = max / Math.max(i.width, i.height), c = document.createElement('canvas');
  c.width = Math.round(i.width * k);
  c.height = Math.round(i.height * k);
  c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
  t.userData.small = true;
  t.image = c;
  t.needsUpdate = true;
}

/** Зарежда картинка; копията ѝ (с друго повторение) се събуждат заедно с нея. */
const loader = new THREE.TextureLoader();
const copies = new Map<THREE.Texture, THREE.Texture[]>();
export function photo(url: string, srgb: boolean) {
  const list: THREE.Texture[] = [];
  const t = loader.load(url, () => (shrink(t, 1024), list.forEach((x) => (x.needsUpdate = true))));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  copies.set(t, list);
  return t;
}
export function copyOf(t: THREE.Texture) {
  const c = t.clone();
  c.version = 0; // докато картинката се зарежда, няма какво да се качва
  if (copies.has(t) && !t.image) copies.get(t)!.push(c);
  else c.needsUpdate = true;
  return c;
}

function baseTextures(def: MaterialDef) {
  let t = textures.get(def.id);
  if (!t && def.maps) {
    t = { color: photo(def.maps.color, true), normal: photo(def.maps.normal, false), rough: def.maps.roughness ? photo(def.maps.roughness, false) : undefined };
    textures.set(def.id, t);
  }
  if (!t) {
    const { color, normal } = generate(def.pattern, def.params, def.tile_m);
    const c = new THREE.CanvasTexture(color);
    c.colorSpace = THREE.SRGBColorSpace;
    const n = new THREE.CanvasTexture(normal);
    for (const x of [c, n]) {
      x.wrapS = x.wrapT = THREE.RepeatWrapping;
      x.anisotropy = 8;
    }
    t = { color: c, normal: n };
    textures.set(def.id, t);
  }
  return t;
}

/**
 * Материал по id от каталога.
 * repeat = колко пъти се повтаря текстурата по u и v.
 *   - подове и тераси (UV в метри): по подразбиране 1 / tile_m;
 *   - кутии (UV 0..1 на стена): подай размера в метри / tile_m.
 */
export function getMaterial(id: string | undefined, repeat?: [number, number]): THREE.Material {
  const def = getMaterialDef(id)!;
  const rep: [number, number] = repeat ?? [1 / def.tile_m, 1 / def.tile_m];
  const key = `${def.id}:${rep[0].toFixed(3)}:${rep[1].toFixed(3)}`;
  let m = materials.get(key);
  if (!m) {
    const base = baseTextures(def);
    const color = copyOf(base.color), normal = copyOf(base.normal), rough = base.rough && copyOf(base.rough);
    for (const x of [color, normal, rough]) x?.repeat.set(rep[0], rep[1]);
    const glossy = def.roughness < 0.25;
    m = glossy
      ? new THREE.MeshPhysicalMaterial({ map: color, normalMap: normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: def.roughness, clearcoat: 0.6, clearcoatRoughness: 0.1 })
      : new THREE.MeshStandardMaterial({ map: color, normalMap: normal, normalScale: new THREE.Vector2(1, 1), roughness: def.roughness, roughnessMap: rough ?? null });
    materials.set(key, m);
  }
  return m;
}

/** Малък преглед (за бутоните в панела): средният цвят на шаблона. */
export function swatch(id: string): string {
  const def = byId.get(id);
  if (!def) return '#ccc';
  if (def.avg) return def.avg;
  const p = def.params as Record<string, unknown>;
  return (p.base as string) ?? (p.colors as string[] | undefined)?.[0] ?? '#ccc';
}

const casts = new WeakMap<object, THREE.Color>();
/** Бял баланс: бежовата снимка на плат не бива да пожълтява бялото и сивото. Връща цвета, поправен спрямо средния тон на картината. */
export function neutralTint(hex: string, map?: THREE.Texture | null): THREE.Color {
  const c = new THREE.Color(hex), img = map?.image as (CanvasImageSource & object) | undefined;
  if (!img || Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) > 0.09) return c; // другите цветове остават, каквито са
  let k = casts.get(img);
  if (!k) {
    const v = document.createElement('canvas');
    v.width = v.height = 8;
    const g = v.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data, sum = [0, 0, 0], one = new THREE.Color();
    for (let i = 0; i < d.length; i += 4) { one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace); sum[0] += one.r; sum[1] += one.g; sum[2] += one.b; }
    const top = Math.max(...sum, 1e-4);
    k = new THREE.Color(...(sum.map((s) => Math.min(2.6, top / Math.max(s, 1e-4))) as [number, number, number]));
    casts.set(img, k);
  }
  return c.multiply(k);
}

/* ---------- фурнир по цвят: всяка дървесна боя от каталога става истинска текстура ---------- */
const WOODS = new Set(['#9c6b43', '#b78a5c', '#8a5a36', '#6b4830', '#b8895a', '#5c3a24', '#6e4a2c', '#5b3d28', '#a8a49d']);
export const isWood = (color?: string) => !!color && WOODS.has(color);
const VENEER: Record<string, 'veneer_oak' | 'veneer_oak_grey' | 'veneer_walnut' | 'veneer_teak'> = {
  '#b78a5c': 'veneer_oak', '#b8895a': 'veneer_oak', '#9c6b43': 'veneer_teak', '#8a5a36': 'veneer_walnut', '#6b4830': 'veneer_walnut', '#5c3a24': 'veneer_walnut', '#6e4a2c': 'veneer_walnut', '#5b3d28': 'veneer_walnut', '#a8a49d': 'veneer_oak_grey', '#99694a': 'veneer_walnut',
};
const DARKER = new Set(['#5c3a24', '#5b3d28', '#6b4830']);
/** светлият орех е същата снимка, но по-светла и по-червеникава */
const LIGHTER: Record<string, THREE.Color> = { '#99694a': new THREE.Color().setRGB(1.3, 1.27, 1.28) };
const veneerMats = new Map<string, THREE.Material>();
/** w×h: размер на най-голямата страна в метри; along = накъде върви шарката. Снимките са с вертикална шарка (без teak). */
export function veneerMaterial(color: string, w: number, h: number, along: 'x' | 'y') {
  const id = VENEER[color] ?? 'veneer_oak', def = getMaterialDef(id)!, base = baseTextures(def);
  const r = [Math.max(0.05, Math.round((w / def.tile_m) * 20) / 20), Math.max(0.05, Math.round((h / def.tile_m) * 20) / 20)];
  const key = [color, ...r, along].join();
  let m = veneerMats.get(key);
  if (m) return m;
  const map = copyOf(base.color), normalMap = copyOf(base.normal), roughnessMap = copyOf(base.rough!);
  const turn = (id === 'veneer_teak') === (along === 'y');
  for (const x of [map, normalMap, roughnessMap]) {
    if (turn) { x.rotation = Math.PI / 2; x.repeat.set(r[1], r[0]); } else x.repeat.set(r[0], r[1]);
    x.offset.set((veneerMats.size * 0.37) % 1, (veneerMats.size * 0.61) % 1); // съседните врати не са копия
  }
  m = new THREE.MeshPhysicalMaterial({ map, normalMap, roughnessMap, color: LIGHTER[color] ?? (DARKER.has(color) ? '#b9a79b' : '#ffffff'), normalScale: new THREE.Vector2(0.6, 0.6), roughness: def.roughness, clearcoat: 0.08, clearcoatRoughness: 0.45 });
  veneerMats.set(key, m);
  return m;
}

/** Среден цвят (линеен) за отразената светлина. */
export function averageColor(id?: string): [number, number, number] {
  const c = new THREE.Color(swatch(resolveMaterialId(id)));
  return [c.r, c.g, c.b];
}
