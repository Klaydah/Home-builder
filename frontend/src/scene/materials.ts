import * as THREE from 'three';
import type { FrameKind, GlassKind } from '../types/plan';
import { getMaterial, veneerMaterial } from '../materials/library';

/**
 * Материали на сградата. Подовете, терасите и плотовете идват от catalog/materials.json
 * (виж materials/library.ts). Тук са само общите материали на стени, стъкло и врати.
 */

/** UV на ShapeGeometry/ExtrudeGeometry са в метри, затова библиотеката сама слага repeat = 1 / tile_m. */
export const floorMaterial = (id?: string) => getMaterial(id);

/** Боята е цветът, снимката дава само грапавините на мазилката. */
function painted(id: string, color: string): THREE.Material {
  const src = getMaterial(id) as THREE.MeshStandardMaterial;
  return new THREE.MeshStandardMaterial({ color, normalMap: src.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: src.roughnessMap, roughness: src.roughness, shadowSide: THREE.DoubleSide });
}
export const wallMaterials = { exterior: painted('stucco', '#efebe4'), interior: painted('plaster', '#f0ede7') };

const coats = new Map<string, THREE.Material>();
/** Боя по цвят; стените вътре са гладка мазилка, фасадата е с по-едро зърно. */
export function paintMaterial(color: string, outside = false) {
  const key = color + outside;
  let m = coats.get(key);
  if (!m) { m = painted(outside ? 'stucco' : 'plaster', color); m.name = 'paint'; coats.set(key, m); }
  return m;
}

const pane = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ metalness: 0, roughness: 0.03, transmission: 0.92, thickness: 0.01, ior: 1.5, transparent: true, opacity: 0.55, depthWrite: false, ...p });
/** Вертикални вълни за рифеловано стъкло. */
function ribs() {
  const n = 64, d = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const a = Math.cos((i / n) * Math.PI * 2) * 0.75, l = Math.hypot(a, 1); d.set([(a / l) * 127 + 128, 128, (1 / l) * 127 + 128, 255], i * 4); }
  const t = new THREE.DataTexture(d, n, 1);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.repeat.set(26, 1); t.needsUpdate = true;
  return t;
}
/** Прозрачното не избелява и не потъмнява това зад него: само добавя отблясъка си. Матовите са без пречупване: иначе камерата рисува сцената още веднъж за всяко. */
export const GLASS: Record<GlassKind, { name: string; swatch: string; m: THREE.MeshPhysicalMaterial }> = {
  clear: { name: 'Прозрачно', swatch: '#dfeef7', m: pane({ color: '#060808', transmission: 0, opacity: 0.06, roughness: 0.02, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }) },
  frosted: { name: 'Матово', swatch: '#eef3f3', m: pane({ color: '#f1f6f6', roughness: 0.75, transmission: 0, opacity: 0.86 }) },
  ribbed: { name: 'Рифеловано', swatch: 'repeating-linear-gradient(90deg,#eef5f6 0 3px,#b9cbd0 3px 6px)', m: pane({ color: '#e6f0f2', roughness: 0.16, transmission: 0, opacity: 0.62, normalMap: ribs() }) },
  bronze: { name: 'Бронз', swatch: '#8d6a48', m: pane({ color: '#7a583a', transmission: 0, opacity: 0.55 }) },
  grey: { name: 'Опушено', swatch: '#5c6468', m: pane({ color: '#30373b', transmission: 0, opacity: 0.6 }) },
  mirror: { name: 'Огледално', swatch: '#aebfca', m: pane({ color: '#a9bac4', metalness: 1, roughness: 0.04, transmission: 0, opacity: 0.88 }) },
};
export const glassMaterial = GLASS.clear.m;
const panesAll = new Set<THREE.Material>(Object.values(GLASS).map((g) => g.m));
export const isGlass = (m: THREE.Material) => panesAll.has(m);
export const showGlass = (v: boolean) => panesAll.forEach((m) => (m.visible = v));

const skirtings = new Map<string, THREE.Material>();
export function skirtingMaterial(color = '#f4f2ed'): THREE.Material {
  let m = skirtings.get(color);
  if (!m) skirtings.set(color, (m = new THREE.MeshPhysicalMaterial({ color, roughness: 0.45, clearcoat: 0.2 })));
  return m;
}

const alu = (color: string, metalness = 0.5) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness });
export const FRAMES: Record<FrameKind, { name: string; color: string; m: THREE.Material }> = {
  anthracite: { name: 'Антрацит', color: '#3b3f45', m: alu('#3b3f45') },
  white: { name: 'Бяла', color: '#f2f1ed', m: alu('#f2f1ed', 0) },
  black: { name: 'Черна', color: '#141517', m: alu('#141517', 0.3) },
  oak: { name: 'Дъб', color: '#b78a5c', m: veneerMaterial('#b78a5c', 0.3, 1.4, 'y') },
  walnut: { name: 'Орех', color: '#6b4830', m: veneerMaterial('#6b4830', 0.3, 1.4, 'y') },
};
