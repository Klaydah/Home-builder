import { Suspense, useMemo } from 'react';
import * as THREE from 'three';
import type { Plan, Pt } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { isApartment, worldOf } from '../lib/project';
import { CityPark } from './CityPark';

/** Блокът около апартамента. Самата околност е истинска панорама (Backdrop.tsx). */
export const FLOOR_H = 3;
/** City Park е сниман от 3-ти етаж, като партерът е първи: подът е на 6 m над двора. */
export const dropOf = (plan: Plan) => (!isApartment(plan) ? 0 : worldOf(plan.property) === 'citypark' ? 2 * FLOOR_H : (plan.property?.floor ?? 4) * FLOOR_H + 0.3);

export interface Lot { x0: number; z0: number; x1: number; z1: number; street: 'n' | 's' | 'e' | 'w'; gate: number }

/** Парцелът: рамка около къщата, настилките и дворните предмети + 3 m. Улицата е откъм входната врата. */
export function lotOf(plan: Plan): Lot {
  const l = plan.levels[0];
  const pts: Pt[] = [...l.walls.flatMap((w) => [w.start, w.end]), ...(plan.site?.surfaces ?? []).flatMap((s) => s.polygon), ...(plan.site?.items ?? []).map((i) => i.position)];
  const xs = pts.map((p) => M(p[0])), zs = pts.map((p) => M(p[1]));
  let street: Lot['street'] = 'n', gx = (Math.min(...xs) + Math.max(...xs)) / 2, gz = (Math.min(...zs) + Math.max(...zs)) / 2;
  for (const w of l.walls)
    for (const o of w.openings ?? []) {
      if (o.type !== 'entrance') continue;
      const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]);
      const ux = (w.end[0] - w.start[0]) / L, uz = (w.end[1] - w.start[1]) / L, m = o.offset + o.width / 2;
      const c: Pt = [w.start[0] + ux * m, w.start[1] + uz * m];
      const s = l.rooms.some((r) => pointInPolygon([c[0] - uz * 50, c[1] + ux * 50], r.polygon)) ? -1 : 1;
      const n = [-uz * s, ux * s];
      street = Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] > 0 ? 'e' : 'w') : n[1] > 0 ? 's' : 'n';
      gx = M(c[0]); gz = M(c[1]);
    }
  return { x0: Math.min(...xs) - 3, x1: Math.max(...xs) + 3, z0: Math.min(...zs) - 3, z1: Math.max(...zs) + 3, street, gate: street === 'n' || street === 's' ? gx : gz };
}

const paint = (g: THREE.BufferGeometry, color: THREE.ColorRepresentation) => {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: THREE.ColorRepresentation, uv = 0) => {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv) {
    // UV в брой прозорци: лице от 3 m = едно копие на фасадата; покривът гледа към плътната част
    const u = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) {
      const f = Math.floor(i / 4);
      if (f === 2 || f === 3) u.setXY(i, 0.02, 0.02);
      else u.setXY(i, u.getX(i) * Math.max(1, Math.round((f < 2 ? d : w) / uv)), u.getY(i) * Math.max(1, Math.round(h / uv)));
    }
  }
  g.translate(x, y + h / 2, z);
  return paint(g, color).toNonIndexed();
};
let facade: THREE.Texture | null = null;
export function facadeTexture() {
  if (facade) return facade;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#cfd2d6'; g.fillRect(0, 118, 128, 10);
  g.fillStyle = '#5b6b7c'; g.fillRect(28, 26, 72, 70);
  g.fillStyle = '#8fa9c0'; g.fillRect(32, 30, 30, 62); g.fillRect(66, 30, 30, 62);
  g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(32, 60); g.lineTo(62, 30); g.lineTo(32, 30); g.fill();
  facade = new THREE.CanvasTexture(c);
  facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
  facade.colorSpace = THREE.SRGBColorSpace;
  facade.anisotropy = 8;
  return facade;
}

export function World({ plan, cutaway, hour }: { plan: Plan; cutaway: boolean; hour: number }) {
  const drop = dropOf(plan);
  const b = plan.levels[0].walls.flatMap((x) => [x.start, x.end]);
  const [bx0, bx1] = [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0]))].map(M);
  const [bz0, bz1] = [Math.min(...b.map((p) => p[1])), Math.max(...b.map((p) => p[1]))].map(M);
  const tower = useMemo(() => {
    if (!drop) return null;
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, W = bx1 - bx0 + 0.24, D = bz1 - bz0 + 0.24;
    const top = M(plan.levels[0].ceiling_height) + 0.1;
    return { below: box(cx, -drop, cz, W, drop - 0.02, D, '#ded8cc', 3), above: box(cx, top, cz, W, 9, D, '#ded8cc', 3) };
  }, [bx0, bx1, bz0, bz1, drop, plan.levels]);

  if (!tower) return null;
  if (worldOf(plan.property) === 'citypark')
    return (
      <>
        <Suspense fallback={null}><CityPark hour={hour} drop={drop} cutaway={cutaway} /></Suspense>
        <group userData={{ noExport: true }}><Landing plan={plan} /></group>
      </>
    );
  return (
    <group userData={{ noExport: true }}>
      <mesh geometry={tower.below} raycast={() => null}><meshStandardMaterial vertexColors map={facadeTexture()} roughness={0.8} /></mesh>
      {!cutaway && <mesh geometry={tower.above} raycast={() => null}><meshStandardMaterial vertexColors map={facadeTexture()} roughness={0.8} /></mesh>}
      <Landing plan={plan} />
    </group>
  );
}

/** Стълбищна площадка зад входната врата на апартамента, за да не се отваря към нищото. */
function Landing({ plan }: { plan: Plan }) {
  const l = plan.levels[0];
  const lot = lotOf(plan);
  const wall = l.walls.find((w) => w.openings?.some((o) => o.type === 'entrance'));
  if (!wall) return null;
  const hor = lot.street === 'n' || lot.street === 's', s = lot.street === 'n' || lot.street === 'w' ? -1 : 1;
  const line = M(hor ? wall.start[1] : wall.start[0]) + s * M(wall.thickness / 2);
  const H = M(l.ceiling_height), D = 2.2, W = 3.2;
  const P = (a: number, b: number, y: number): [number, number, number] => (hor ? [lot.gate + a, y, line + s * b] : [line + s * b, y, lot.gate + a]);
  const S = (a: number, y: number, b: number): [number, number, number] => (hor ? [a, y, b] : [b, y, a]);
  const parts: [[number, number, number], [number, number, number], string][] = [
    [P(0, D / 2, -0.05), S(W, 0.1, D), '#a8a49c'],
    [P(0, D / 2, H + 0.05), S(W, 0.1, D), '#f0eee9'],
    [P(0, D, H / 2), S(W, H, 0.1), '#e4ddd0'],
    [P(-W / 2, D / 2, H / 2), S(0.1, H, D), '#e4ddd0'],
    [P(W / 2, D / 2, H / 2), S(0.1, H, D), '#e4ddd0'],
    [P(0, D - 0.07, 1.02), S(0.9, 2.04, 0.06), '#5b3d28'],
  ];
  return <group>{parts.map(([p, q, c], i) => <mesh key={i} position={p} receiveShadow raycast={() => null}><boxGeometry args={q} /><meshStandardMaterial color={c} roughness={0.9} /></mesh>)}</group>;
}
