import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level, Pt } from '../types/plan';
import { M, centroid } from '../lib/geometry';

const ceilingMat = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.95, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
const tinted = new Map<string, THREE.Material>();
const ceiling = (c: string) => { let m = tinted.get(c); if (!m) { const n = ceilingMat.clone(); n.color.set(c); tinted.set(c, (m = n)); } return m; };
const lampMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffe2b8', emissiveIntensity: 1.6 });
const roofMat = new THREE.MeshStandardMaterial({ color: '#54575c', roughness: 0.9, shadowSide: THREE.DoubleSide });
const eaveMat = new THREE.MeshStandardMaterial({ color: '#ece8e0', roughness: 0.8 });

/** Външният контур: свързва външните стени край до край. null, ако не се затваря. */
export function outline(level: Level): Pt[] | null {
  const left = level.walls.filter((w) => w.type === 'exterior').map((w) => [w.start, w.end] as [Pt, Pt]);
  if (left.length < 3) return null;
  const near = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 5;
  const first = left.shift()!;
  const pts: Pt[] = [first[0]];
  let end = first[1];
  while (left.length) {
    const i = left.findIndex(([a, b]) => near(a, end) || near(b, end));
    if (i < 0) return null;
    pts.push(end);
    const [a, b] = left.splice(i, 1)[0];
    end = near(a, end) ? b : a;
  }
  return near(end, pts[0]) ? pts : null;
}

/** Разширява контура навън с d (cm). */
function grow(poly: Pt[], d: number): Pt[] {
  const area = poly.reduce((s, [x, y], i) => { const [a, b] = poly[(i + 1) % poly.length]; return s + x * b - a * y; }, 0);
  const k = area > 0 ? 1 : -1;
  const n = poly.length;
  return poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const e1 = norm([p[0] - a[0], p[1] - a[1]]), e2 = norm([b[0] - p[0], b[1] - p[1]]);
    const n1: Pt = [e1[1] * k, -e1[0] * k], n2: Pt = [e2[1] * k, -e2[0] * k];
    const dot = 1 + n1[0] * n2[0] + n1[1] * n2[1];
    return [p[0] + ((n1[0] + n2[0]) * d) / Math.max(dot, 0.4), p[1] + ((n1[1] + n2[1]) * d) / Math.max(dot, 0.4)];
  });
}
const norm = ([x, y]: Pt): Pt => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

const slab = (poly: Pt[], depth: number) => {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(([x, y]) => new THREE.Vector2(M(x), -M(y)))), { depth, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  return g;
};

/** Таван и плосък покрив със стреха. Скатните покриви са следваща стъпка. */
export function Roof({ level, flat, lamps }: { level: Level; flat: boolean; lamps: Set<string> }) {
  const y = M((level.elevation ?? 0) + level.ceiling_height);
  const g = useMemo(() => {
    const o = outline(level);
    return {
      ceilings: level.rooms.map((r) => slab(r.polygon, 0.04)),
      eave: o && flat ? slab(grow(o, 45), 0.16) : null,
      roof: o && flat ? slab(grow(o, 38), 0.12) : null,
    };
  }, [level, flat]);
  return (
    <group position-y={y} name="roof">
      {g.ceilings.map((c, i) => <mesh key={i} geometry={c} material={level.rooms[i].ceiling_color ? ceiling(level.rooms[i].ceiling_color!) : ceilingMat} position-y={-0.006} castShadow receiveShadow />)}
      {level.rooms.filter((r) => lamps.has(r.id)).map((r) => {
        const c = r.label_at ?? centroid(r.polygon);
        return (
          <mesh key={r.id} position={[M(c[0]), -0.03, M(c[1])]} material={lampMat} name="lamp-disc">
            <cylinderGeometry args={[0.17, 0.17, 0.055, 40]} />
          </mesh>
        );
      })}
      {g.eave && <mesh geometry={g.eave} material={eaveMat} position-y={0.04} castShadow receiveShadow />}
      {g.roof && <mesh geometry={g.roof} material={roofMat} position-y={0.2} castShadow receiveShadow />}
    </group>
  );
}
