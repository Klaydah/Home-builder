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
  /** По-късно: истински PBR текстури (url-и), с предимство пред pattern. */
  maps?: { color?: string; normal?: string; roughness?: string };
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

const textures = new Map<string, { color: THREE.Texture; normal: THREE.Texture }>();
const materials = new Map<string, THREE.Material>();

function baseTextures(def: MaterialDef) {
  let t = textures.get(def.id);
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
    const color = base.color.clone();
    const normal = base.normal.clone();
    for (const x of [color, normal]) {
      x.repeat.set(rep[0], rep[1]);
      x.needsUpdate = true;
    }
    const glossy = def.roughness < 0.25;
    m = glossy
      ? new THREE.MeshPhysicalMaterial({ map: color, normalMap: normal, normalScale: new THREE.Vector2(0.6, 0.6), roughness: def.roughness, clearcoat: 0.6, clearcoatRoughness: 0.1 })
      : new THREE.MeshStandardMaterial({ map: color, normalMap: normal, normalScale: new THREE.Vector2(1, 1), roughness: def.roughness });
    materials.set(key, m);
  }
  return m;
}

/** Малък преглед (за бутоните в панела): средният цвят на шаблона. */
export function swatch(id: string): string {
  const def = byId.get(id);
  if (!def) return '#ccc';
  const p = def.params as Record<string, unknown>;
  return (p.base as string) ?? (p.colors as string[] | undefined)?.[0] ?? '#ccc';
}

/* ---------- фурнир по цвят: всяка дървесна боя от каталога става истинска текстура ---------- */
const WOODS = new Set(['#9c6b43', '#b78a5c', '#8a5a36', '#6b4830', '#b8895a', '#5c3a24', '#6e4a2c', '#5b3d28']);
export const isWood = (color?: string) => !!color && WOODS.has(color);
const veneers = new Map<string, { color: THREE.Texture; normal: THREE.Texture }>();
const veneerMats = new Map<string, THREE.Material>();
/** w×h: размер на най-голямата страна в метри; along = накъде върви шарката. */
export function veneerMaterial(color: string, w: number, h: number, along: 'x' | 'y') {
  const r = [Math.max(0.05, Math.round((w / 1.2) * 20) / 20), Math.max(0.05, Math.round((h / 1.2) * 20) / 20)];
  const key = [color, ...r, along].join();
  let m = veneerMats.get(key);
  if (m) return m;
  let t = veneers.get(color);
  if (!t) {
    const dark = '#' + new THREE.Color(color).multiplyScalar(0.42).getHexString();
    const c = generate('veneer', { base: color, grain: dark }, 1.2, 1.1);
    const a = new THREE.CanvasTexture(c.color), b = new THREE.CanvasTexture(c.normal);
    a.colorSpace = THREE.SRGBColorSpace;
    for (const x of [a, b]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = 8; }
    veneers.set(color, (t = { color: a, normal: b }));
  }
  const [map, normalMap] = [t.color.clone(), t.normal.clone()];
  for (const x of [map, normalMap]) {
    if (along === 'y') { x.rotation = Math.PI / 2; x.repeat.set(r[1], r[0]); } else x.repeat.set(r[0], r[1]);
    x.offset.set((veneerMats.size * 0.37) % 1, (veneerMats.size * 0.61) % 1); // съседните врати не са копия
    x.needsUpdate = true;
  }
  m = new THREE.MeshPhysicalMaterial({ map, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.48, clearcoat: 0.12, clearcoatRoughness: 0.4 });
  veneerMats.set(key, m);
  return m;
}
