import * as THREE from 'three';
import { getCatalogItem } from '../data/sources';
import { gridOf, type GiInput, type GiVox } from './core';

/** Лампите не пречат на собствената си светлина, а листата биха станали плътен куб. */
const SKIP = new Set(['pendant', 'table_lamp', 'floor_lamp', 'plant', 'bush', 'tree', 'led_strip', 'rug']);
const tones = new WeakMap<object, [number, number, number]>();
/** Среден (линеен) цвят на снимката върху материала. */
function toneOf(m: THREE.MeshStandardMaterial): [number, number, number] {
  const img = m.map?.image as (CanvasImageSource & object) | undefined, c = m.color ?? new THREE.Color(0.5, 0.5, 0.5);
  if (!img) return [c.r, c.g, c.b];
  let t = tones.get(img);
  if (!t) {
    const v = document.createElement('canvas');
    v.width = v.height = 8;
    const g = v.getContext('2d', { willReadFrequently: true })!, s: [number, number, number] = [0, 0, 0], one = new THREE.Color();
    try {
      g.drawImage(img, 0, 0, 8, 8);
      const d = g.getImageData(0, 0, 8, 8).data;
      for (let i = 0; i < d.length; i += 4) { one.setRGB(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255, THREE.SRGBColorSpace); s[0] += one.r / 64; s[1] += one.g / 64; s[2] += one.b / 64; }
      t = s;
    } catch { t = [0.5, 0.5, 0.5]; } // картина, която не може да се прочете
    tones.set(img, t);
  }
  return [c.r * t[0], c.g * t[1], c.b * t[2]];
}
const solid = (m: THREE.Material | undefined) => {
  const p = m as THREE.MeshPhysicalMaterial | undefined;
  return !!p?.isMeshStandardMaterial && p.visible && !(p.transmission > 0) && !(p.transparent && p.opacity < 0.9) && !(p.emissiveIntensity > 0.4 && p.emissive.r + p.emissive.g + p.emissive.b > 0.6 && !p.emissiveMap);
};

/** Обхожда мебелите в сцената и отбелязва кубчетата, през които минават повърхностите им. */
export function shapes(scene: THREE.Object3D, inp: Pick<GiInput, 'min' | 'max'>): GiVox {
  const { cell, dim: [X, Y, Z] } = gridOf(inp), { min } = inp, step = cell * 0.7, seen = new Map<number, number>(), alb: [number, number, number][] = [], ids = new Map<string, number>();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const mark = (x: number, y: number, z: number, id: number) => {
    const i = Math.floor((x - min[0]) / cell), j = Math.floor((y - min[1]) / cell), k = Math.floor((z - min[2]) / cell);
    if (i < 0 || j < 0 || k < 0 || i >= X || j >= Y || k >= Z) return;
    const q = (k * Y + j) * X + i;
    if (!seen.has(q)) seen.set(q, id);
  };
  const mesh = (m: THREE.Mesh) => {
    const mats = ([] as THREE.Material[]).concat(m.material), pos = m.geometry.attributes.position, index = m.geometry.index;
    if (!pos || !mats.some(solid)) return;
    const col = toneOf(mats.find(solid) as THREE.MeshStandardMaterial), l = col[0] * 0.3 + col[1] * 0.6 + col[2] * 0.1, key = col.map((v) => v.toFixed(2)).join();
    let id = ids.get(key);
    if (id === undefined) { ids.set(key, (id = alb.length)); alb.push([(col[0] + l) / 2, (col[1] + l) / 2, (col[2] + l) / 2]); }
    const n = index ? index.count : pos.count, v = (i: number, o: THREE.Vector3) => o.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let i = 0; i + 2 < n; i += 3) {
      v(i, a); v(i + 1, b); v(i + 2, c);
      const L = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      if (L > 8) continue;
      const s = Math.max(1, Math.ceil(L / step));
      for (let p = 0; p <= s; p++) for (let q = 0; q <= s - p; q++) { const u = p / s, w = q / s, r = 1 - u - w; mark(a.x * r + b.x * u + c.x * w, a.y * r + b.y * u + c.y * w, a.z * r + b.z * u + c.z * w, id); }
    }
  };
  const walk = (o: THREE.Object3D) => {
    if (o.userData.noExport || !o.visible) return;
    if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) mesh(o as THREE.Mesh);
    o.children.forEach(walk);
  };
  scene.updateMatrixWorld();
  scene.traverse((o) => { if (o.name.startsWith('item:') && !SKIP.has(getCatalogItem(o.name.split(':')[1])?.family ?? '')) walk(o); });
  return { cells: Uint32Array.from(seen.keys()), mat: Uint16Array.from(seen.values()), alb };
}
