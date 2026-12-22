import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan, Pt, WorldName } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { isApartment } from '../lib/project';
import { getMaterial } from '../materials/library';

/**
 * Светът около имота. Генерира се от вида на имота и винаги е еднакъв за един и същ план (семе от id-то).
 * Всичко далечно е слято или instanced: цял квартал е няколко draw call-а.
 */
export const FLOOR_H = 3;
export const FOG: Record<WorldName, [number, number]> = { city: [70, 330], suburb: [55, 190], beach: [70, 330], mountain: [80, 360], forest: [22, 95], field: [60, 260] };

const sandMat = new THREE.MeshStandardMaterial({ color: '#dcc596', roughness: 1 });
const pavingMat = new THREE.MeshStandardMaterial({ color: '#a9a7a1', roughness: 1 });

function rng(text: string) {
  let s = 2166136261;
  for (const ch of text) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  return () => { s = Math.imul(s ^ (s >>> 15), 2246822507) ^ 0x9e3779b9; return (s >>> 0) / 4294967296; };
}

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
const gable = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) => {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false });
  g.translate(x, y, z - d / 2);
  return paint(g, color);
};

let facade: THREE.Texture | null = null;
function facadeTexture() {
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

interface Tree { x: number; z: number; s: number }

function Trees({ trees, conifer }: { trees: Tree[]; conifer: boolean }) {
  const trunk = useRef<THREE.InstancedMesh>(null), crown = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => {
    if (conifer) return mergeGeometries([0, 1, 2].map((i) => new THREE.ConeGeometry(1.5 - i * 0.38, 2.4, 9).translate(0, 2.3 + i * 1.25, 0).toNonIndexed()))!;
    const blobs: [number, number, number, number][] = [[0, 3.6, 0, 1.5], [0.9, 3, 0.4, 1], [-0.8, 3.1, 0.5, 1.05], [0.1, 3, -0.9, 1], [0.2, 4.6, 0.1, 0.95]];
    return mergeGeometries(blobs.map(([x, y, z, r]) => new THREE.IcosahedronGeometry(r, 1).translate(x, y, z)))!;
  }, [conifer]);
  useLayoutEffect(() => {
    const o = new THREE.Object3D(), c = new THREE.Color();
    trees.forEach((t, i) => {
      o.position.set(t.x, 0, t.z);
      o.rotation.y = t.x * 7 + t.z;
      o.scale.setScalar(t.s);
      o.updateMatrix();
      trunk.current?.setMatrixAt(i, o.matrix);
      crown.current?.setMatrixAt(i, o.matrix);
      const k = Math.abs(Math.sin(t.x * 12.9 + t.z * 4.1));
      crown.current?.setColorAt(i, conifer ? c.setHSL(0.38, 0.32, 0.17 + k * 0.08) : c.setHSL(0.24 + k * 0.06, 0.42, 0.24 + k * 0.1));
    });
    for (const m of [trunk.current, crown.current]) if (m) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere(); }
  }, [trees, conifer]);
  if (!trees.length) return null;
  return (
    <group>
      <instancedMesh ref={trunk} args={[undefined, undefined, trees.length]} key={'t' + trees.length} raycast={() => null}>
        <cylinderGeometry args={[0.12, 0.2, 3.4, 7]} />
        <meshStandardMaterial color="#5d4632" roughness={1} />
      </instancedMesh>
      <instancedMesh ref={crown} args={[geo, undefined, trees.length]} key={'c' + trees.length} castShadow raycast={() => null}>
        <meshStandardMaterial color="#ffffff" roughness={1} flatShading />
      </instancedMesh>
    </group>
  );
}

export function World({ plan, world, cutaway }: { plan: Plan; world: WorldName; cutaway: boolean }) {
  const apartment = isApartment(plan);
  const drop = apartment ? (plan.property?.floor ?? 4) * FLOOR_H + 0.3 : 0;
  // светът зависи само от имота, не от всяка преместена мебел
  const key = JSON.stringify([plan.id, plan.property, lotOf(plan)]);

  const w = useMemo(() => {
    const r = rng(plan.id + world), lot = lotOf(plan);
    const cx = (lot.x0 + lot.x1) / 2, cz = (lot.z0 + lot.z1) / 2;
    const horiz = lot.street === 'n' || lot.street === 's';
    const out = lot.street === 'n' || lot.street === 'w' ? -1 : 1;
    const edge = lot.street === 'n' ? lot.z0 : lot.street === 's' ? lot.z1 : lot.street === 'w' ? lot.x0 : lot.x1;
    const ROAD0 = 2, ROAD1 = 8.5; // тротоар 2 m, платно 6.5 m
    // a = по улицата, b = навън от парцела
    const at = (a: number, b: number): [number, number] => (horiz ? [a, edge + out * b] : [edge + out * b, a]);
    const onRoad = (x: number, z: number, pad = 0) => { const b = ((horiz ? z : x) - edge) * out; return b > -pad && b < ROAD1 + 2 + pad; };
    const inLot = (x: number, z: number, pad: number) => x > lot.x0 - pad && x < lot.x1 + pad && z > lot.z0 - pad && z < lot.z1 + pad;
    const solid: THREE.BufferGeometry[] = [], glassy: THREE.BufferGeometry[] = [], trees: Tree[] = [];
    const strip = (a0: number, a1: number, b0: number, b1: number, y: number, h: number, color: string) => {
      const [x, z] = at((a0 + a1) / 2, (b0 + b1) / 2);
      solid.push(box(x, y, z, horiz ? a1 - a0 : b1 - b0, h, horiz ? b1 - b0 : a1 - a0, color));
    };
    const mid = horiz ? cx : cz;

    const road = world === 'city' || world === 'suburb' || world === 'beach';
    if (road) {
      strip(mid - 170, mid + 170, 0, ROAD0, 0, 0.1, '#b9b6b0');
      strip(mid - 170, mid + 170, ROAD0, ROAD1, 0, 0.03, '#4a4c50');
      strip(mid - 170, mid + 170, ROAD1, ROAD1 + ROAD0, 0, 0.1, '#b9b6b0');
      for (let a = -160; a < 160; a += 6) strip(mid + a, mid + a + 2.6, (ROAD0 + ROAD1) / 2 - 0.07, (ROAD0 + ROAD1) / 2 + 0.07, 0.03, 0.012, '#eceae4');
    } else {
      strip(mid - 170, mid + 170, 3, 6.2, 0, 0.02, '#9c8767'); // черен път
    }

    // ограда с отвор за вход
    if (!apartment && world !== 'forest' && world !== 'mountain' && world !== 'city') {
      const post = world === 'field' ? '#7d6245' : '#8a6a4b', H = world === 'field' ? 1.1 : 1.5;
      const run = (x0: number, z0: number, x1: number, z1: number, isStreet: boolean) => {
        const L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 2), alongX = Math.abs(x1 - x0) > 0.01;
        for (let i = 0; i <= n; i++) {
          const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n;
          const gap = (a: number) => isStreet && Math.abs(a - lot.gate) < 2.2;
          if (!gap(alongX ? x : z)) solid.push(box(x, 0, z, 0.1, H + 0.1, 0.1, post));
          if (i === n) break;
          const mx = x + (x1 - x0) / n / 2, mz = z + (z1 - z0) / n / 2;
          if (gap(alongX ? mx : mz)) continue;
          const s = L / n;
          const rails = world === 'field' ? [0.35, 0.75] : Array.from({ length: 9 }, (_, k) => 0.08 + k * 0.155);
          for (const y of rails) solid.push(box(mx, y, mz, alongX ? s : 0.03, 0.12, alongX ? 0.03 : s, post));
        }
      };
      run(lot.x0, lot.z0, lot.x1, lot.z0, lot.street === 'n');
      run(lot.x1, lot.z0, lot.x1, lot.z1, lot.street === 'e');
      run(lot.x1, lot.z1, lot.x0, lot.z1, lot.street === 's');
      run(lot.x0, lot.z1, lot.x0, lot.z0, lot.street === 'w');
    }

    const freeSpot = (x: number, z: number, pad: number) => !inLot(x, z, pad) && !onRoad(x, z, pad);

    if (world === 'city') {
      const cols = ['#d9d2c6', '#c9b8a3', '#b9bec4', '#e3dfd7', '#a98d78', '#c4ccd2', '#d8c3a5'];
      for (let gx = -6; gx <= 6; gx++)
        for (let gz = -6; gz <= 6; gz++) {
          const x = cx + gx * 27 + (r() - 0.5) * 5, z = cz + gz * 27 + (r() - 0.5) * 5;
          const bw = 13 + r() * 7, bd = 13 + r() * 7, far = Math.max(Math.abs(gx), Math.abs(gz));
          if (!freeSpot(x, z, Math.max(bw, bd) / 2 + (apartment ? 9 : 3)) || r() < 0.12) { if (freeSpot(x, z, 3)) trees.push({ x, z, s: 1 + r() * 0.5 }); continue; }
          glassy.push(box(x, 0, z, bw, Math.round(3 + r() * 5 + (far > 3 ? r() * 9 : 0)) * 3, bd, cols[Math.floor(r() * cols.length)], 3));
        }
      for (let a = -120; a <= 120; a += 11) { const [x, z] = at(mid + a, ROAD1 + 1.2); trees.push({ x, z, s: 0.8 + r() * 0.3 }); }
    }
    if (world === 'suburb' || world === 'beach') {
      const walls = ['#efe8da', '#e2d3bd', '#dfe3e4', '#f3efe6', '#d9c1a4'], roofs = ['#9a4f38', '#7d4636', '#4e5258', '#a65f42'];
      const house = (x: number, z: number) => {
        const w0 = 9 + r() * 4, d0 = 8 + r() * 3, h = r() < 0.45 ? 5.6 : 3;
        glassy.push(box(x, 0, z, w0, h, d0, walls[Math.floor(r() * walls.length)], 3));
        solid.push(gable(x, h, z, w0 + 1, 2.4 + r(), d0 + 1, roofs[Math.floor(r() * roofs.length)]));
        for (let i = 0; i < 3; i++) { const tx = x + (r() - 0.5) * 22, tz = z + (r() - 0.5) * 22; if (freeSpot(tx, tz, 2) && Math.hypot(tx - x, tz - z) > 9) trees.push({ x: tx, z: tz, s: 0.8 + r() * 0.6 }); }
      };
      const span = horiz ? lot.x1 - lot.x0 : lot.z1 - lot.z0;
      for (let i = -5; i <= 5; i++) {
        if (i !== 0) { const [x, z] = at(mid + i * 24 + Math.sign(i) * Math.max(0, span / 2 - 8), -11 - r() * 3); house(x, z); }
        const [x2, z2] = at(mid + i * 24 + 6, ROAD1 + 14 + r() * 3); house(x2, z2);
      }
      if (world === 'suburb') for (let i = 0; i < 90; i++) { const x = cx + (r() - 0.5) * 240, z = cz + (r() - 0.5) * 240; if (freeSpot(x, z, 4) && Math.hypot(x - cx, z - cz) > 45) trees.push({ x, z, s: 1 + r() * 0.8 }); }
    }
    if (world === 'forest' || world === 'mountain') {
      const n = world === 'forest' ? 620 : 260, R = world === 'forest' ? 85 : 130;
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = 6 + Math.sqrt(r()) * R, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (freeSpot(x, z, 1.8)) trees.push({ x, z, s: 1.1 + r() * 1.2 });
      }
    }
    if (world === 'field') for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, d = 50 + r() * 110, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (freeSpot(x, z, 3)) trees.push({ x, z, s: 1.1 + r() }); }

    // планински пръстен на хоризонта
    let hills: THREE.BufferGeometry | null = null;
    if (world === 'mountain' || world === 'field' || world === 'forest') {
      const big = world === 'mountain', parts: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + r() * 0.2, d = big ? 190 + r() * 40 : 230, h = big ? 55 + r() * 60 : 14 + r() * 16, rad = big ? 60 + r() * 25 : 70;
        const g = new THREE.ConeGeometry(rad, h, 22, 12, true);
        const p = g.attributes.position as THREE.BufferAttribute, col = new Float32Array(p.count * 3), c = new THREE.Color();
        for (let k = 0; k < p.count; k++) {
          const y = p.getY(k) / h + 0.5, j = 1 + Math.sin(p.getX(k) * 0.21 + i) * 0.12 + Math.sin(p.getZ(k) * 0.33) * 0.1;
          p.setXYZ(k, p.getX(k) * j, p.getY(k) + (1 - y) * Math.sin(k * 3.7) * (big ? 5 : 1), p.getZ(k) * j);
          if (big) c.set(y > 0.72 + Math.sin(k) * 0.06 ? '#eef3f7' : y > 0.4 ? '#7c7f82' : '#4f6147'); else c.set('#6d8a55');
          c.toArray(col, k * 3);
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        g.translate(cx + Math.cos(a) * d, h / 2 - 3, cz + Math.sin(a) * d);
        g.computeVertexNormals();
        parts.push(g);
      }
      hills = mergeGeometries(parts);
    }
    for (const g of [...solid, ...glassy]) for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(n)) g.deleteAttribute(n);
    const [sx, sz] = at(mid, -(horiz ? lot.z1 - lot.z0 : lot.x1 - lot.x0) - 10 - 150);
    return { lot, cx, cz, trees, hills, solid: solid.length ? mergeGeometries(solid.map((g) => (g.index ? g.toNonIndexed() : g))) : null, glassy: glassy.length ? mergeGeometries(glassy) : null, sea: [sx, sz] as [number, number] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, world]);

  const b = plan.levels[0].walls.flatMap((x) => [x.start, x.end]);
  const [bx0, bx1] = [Math.min(...b.map((p) => p[0])), Math.max(...b.map((p) => p[0]))].map(M);
  const [bz0, bz1] = [Math.min(...b.map((p) => p[1])), Math.max(...b.map((p) => p[1]))].map(M);
  const tower = useMemo(() => {
    if (!apartment) return null;
    const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2, W = bx1 - bx0 + 0.24, D = bz1 - bz0 + 0.24;
    const top = M(plan.levels[0].ceiling_height) + 0.1;
    return { below: box(cx, -drop, cz, W, drop - 0.02, D, '#ded8cc', 3), above: box(cx, top, cz, W, 9, D, '#ded8cc', 3) };
  }, [apartment, bx0, bx1, bz0, bz1, drop, plan.levels]);

  // близкият терен е на Site (с изрязани басейни), затова далечният има отвор под него
  const far = useMemo(() => {
    const sq = (r: number) => [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => new THREE.Vector2(x, y));
    const s = new THREE.Shape(sq(380));
    if (!apartment) s.holes = [new THREE.Path(sq(88).reverse())];
    return new THREE.ShapeGeometry(s);
  }, [apartment]);
  const sand = world === 'beach';
  return (
    <group userData={{ noExport: true }}>
      <group position-y={-drop}>
        {(apartment || world !== 'suburb') && (
          <mesh geometry={far} rotation-x={-Math.PI / 2} position={[(bx0 + bx1) / 2, -0.03, (bz0 + bz1) / 2]} receiveShadow raycast={() => null} material={sand ? sandMat : world === 'city' ? pavingMat : getMaterial('lawn')} />
        )}
        {w.solid && <mesh geometry={w.solid} castShadow receiveShadow raycast={() => null}><meshStandardMaterial vertexColors roughness={0.9} /></mesh>}
        {w.glassy && <mesh geometry={w.glassy} receiveShadow raycast={() => null}><meshStandardMaterial vertexColors map={facadeTexture()} roughness={0.75} /></mesh>}
        {w.hills && <mesh geometry={w.hills} raycast={() => null}><meshStandardMaterial vertexColors roughness={1} flatShading /></mesh>}
        <Trees trees={w.trees} conifer={world === 'forest' || world === 'mountain'} />
        {sand && (
          <mesh rotation-x={-Math.PI / 2} position={[w.sea[0], 0.02, w.sea[1]]} raycast={() => null}>
            <planeGeometry args={w.lot.street === 'n' || w.lot.street === 's' ? [760, 300] : [300, 760]} />
            <meshPhysicalMaterial color="#2b86a3" roughness={0.12} clearcoat={0.6} />
          </mesh>
        )}
      </group>
      {tower && (
        <>
          <mesh geometry={tower.below} raycast={() => null}><meshStandardMaterial vertexColors map={facadeTexture()} roughness={0.8} /></mesh>
          {!cutaway && <mesh geometry={tower.above} raycast={() => null}><meshStandardMaterial vertexColors map={facadeTexture()} roughness={0.8} /></mesh>}
          <Landing plan={plan} />
        </>
      )}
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
