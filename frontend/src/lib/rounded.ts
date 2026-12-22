import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/** Кутия със заоблени ръбове: истинските мебели хващат светлина по ръба. Споделя се по размер. */
const cache = new Map<string, THREE.BufferGeometry>();
export function roundedBox(w: number, h: number, d: number, r = 0.004): THREE.BufferGeometry {
  const min = Math.min(w, h, d), radius = Math.min(r, min * 0.35);
  const key = [w, h, d, radius].map((x) => x.toFixed(4)).join();
  let g = cache.get(key);
  if (!g) cache.set(key, (g = min < 0.008 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, radius)));
  return g;
}
