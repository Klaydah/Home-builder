import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan } from '../types/plan';
import { M } from '../lib/geometry';
import { getMaterial } from '../materials/library';
import { useCurrentRoom } from '../state/live';
import { isNight, sunAt } from './worlds';
import { facadeTexture } from './World';

/**
 * Околност „City Park“: „Варна Сити Парк Юг“ по публичните описания на комплекса.
 * Четири 12-етажни сгради в елипса около парк с минерален басейн, меки ъгли, бели хоризонтални линии,
 * разместени на всеки етаж, и потъмнени навътре стени. Точното място на всяка сграда е прието.
 */
const FLOORS = 12, STEP = 3;
type P2 = [number, number];
/** Паркът спрямо апартамента: лоджията (долу вдясно на плана) гледа към него. */
const PARK = { x: -4, z: 47, a: 33, b: 31 };
const POOL = { x: 6, z: 38, a: 8.5, b: 4.6 };

/** Правоъгълник с меки ъгли, леко извит към парка. */
function footprint(L: number, D: number, bend: number, grow = 0, wave = 0, phase = 0): P2[] {
  const a = L / 2, b = D / 2, r = 5.5, out: P2[] = [];
  const line = (x0: number, z0: number, x1: number, z1: number, n: number) => { for (let i = 0; i < n; i++) out.push([x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n]); };
  const arc = (cx: number, cz: number, from: number) => { for (let i = 0; i < 10; i++) { const t = from + (i / 10) * (Math.PI / 2); out.push([cx + Math.cos(t) * r, cz + Math.sin(t) * r]); } };
  arc(a - r, b - r, 0); line(a - r, b, -a + r, b, 26);
  arc(-a + r, b - r, Math.PI / 2); line(-a, b - r, -a, -b + r, 5);
  arc(-a + r, -b + r, Math.PI); line(-a + r, -b, a - r, -b, 26);
  arc(a - r, -b + r, -Math.PI / 2); line(a, -b + r, a, b - r, 5);
  return out.map(([x, z], i) => {
    const [px, pz] = out[(i + out.length - 1) % out.length], [qx, qz] = out[(i + 1) % out.length], l = Math.hypot(qx - px, qz - pz) || 1;
    const g = grow + wave * Math.sin(x * 0.17 + z * 0.2 + phase);
    return [x + ((qz - pz) / l) * g, z - ((qx - px) / l) * g + bend * (x / a) ** 2];
  });
}

/** Стена по контур; u е в метри по дължината, v по височина. */
function ribbon(pts: P2[], y0: number, y1: number, tile: P2, closed = true, shift = 0) {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [];
  let s = 0;
  for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-4) continue;
    const n = [(bz - az) / l, 0, -(bx - ax) / l], u0 = (s + shift) / tile[0], u1 = (s + l + shift) / tile[0], v1 = (y1 - y0) / tile[1];
    pos.push(ax, y0, az, ax, y1, az, bx, y1, bz, ax, y0, az, bx, y1, bz, bx, y0, bz);
    uv.push(u0, 0, u0, v1, u1, v1, u0, 0, u1, v1, u1, 0);
    for (let k = 0; k < 6; k++) nor.push(...n);
    s += l;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function cap(pts: P2[], y: number, up = true) {
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))).toNonIndexed();
  g.rotateX(-Math.PI / 2);
  if (!up) { const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute; for (let i = 0; i < p.count; i += 3) { const [x, z] = [p.getX(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, x, 0, z); } for (let i = 0; i < n.count; i++) n.setY(i, -1); }
  g.translate(0, y, 0);
  return g;
}
const place = (g: THREE.BufferGeometry, x: number, z: number, rot: number) => g.rotateY(rot).translate(x, 0, z);
const ellipse = (cx: number, cz: number, a: number, b: number, n = 72): P2[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * Math.PI * 2) * a, cz + Math.sin((i / n) * Math.PI * 2) * b]);
function rand(seed: number) { let s = seed; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); }

/** Етажът отвътре: витрини с тъмна дограма и панели като дърво. Втората картина са светещите нощем прозорци. */
let faces: [THREE.Texture, THREE.Texture] | null = null;
function facade() {
  if (faces) return faces;
  const W = 2048, H = 1024, mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return [c, c.getContext('2d')!] as const; };
  const [c, g] = mk(), [e, q] = mk(), r = rand(11), cell = 256;
  q.fillStyle = '#000'; q.fillRect(0, 0, W, H);
  // 8 полета по 3 m, 4 етажа по 3 m: повтарянето не се вижда
  for (let fy = 0; fy < 4; fy++) for (let i = 0; i < 8; i++) {
    const x = i * cell, y = fy * cell, wood = (i * 3 + fy * 5) % 4 === 0;
    g.fillStyle = '#34363a'; g.fillRect(x, y, cell, cell);
    if (wood) {
      for (let k = 0; k < 16; k++) { g.fillStyle = `hsl(${25 + r() * 6} ${34 + r() * 8}% ${31 + r() * 9}%)`; g.fillRect(x + k * 16, y, 15, cell); }
      continue;
    }
    for (const [wx, ww] of [[14, 110], [132, 110]]) {
      const sky = g.createLinearGradient(0, y + 34, 0, y + 236);
      sky.addColorStop(0, '#8fa8ba'); sky.addColorStop(0.45, '#4d5d69'); sky.addColorStop(1, '#22282d');
      g.fillStyle = '#17181a'; g.fillRect(x + wx - 5, y + 28, ww + 10, 212);
      g.fillStyle = sky; g.fillRect(x + wx, y + 34, ww, 202);
      const k = r();
      if (k < 0.45) { g.fillStyle = `rgba(232,226,214,${0.35 + r() * 0.4})`; const cw = ww * (0.2 + r() * 0.35); g.fillRect(r() < 0.5 ? x + wx : x + wx + ww - cw, y + 34, cw, 202); }
      if (r() < 0.36) { const l = q.createLinearGradient(0, y + 34, 0, y + 236); const col = r() < 0.7 ? '255,205,140' : '235,240,255'; l.addColorStop(0, `rgba(${col},1)`); l.addColorStop(1, `rgba(${col},.45)`); q.fillStyle = l; q.fillRect(x + wx, y + 34, ww, 202); }
    }
  }
  const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  return (faces = [tex(c), tex(e)]);
}

interface Parts { white: THREE.BufferGeometry[]; wall: THREE.BufferGeometry[]; rail: THREE.BufferGeometry[]; roof: THREE.BufferGeometry[] }
function neighbour(out: Parts, L: number, D: number, bend: number, x: number, z: number, rot: number, seed: number) {
  const put = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry) => list.push(place(g, x, z, rot));
  const core = footprint(L, D, bend, -1.5);
  put(out.wall, ribbon(core, 0, FLOORS * STEP, [24, 12], true, seed * 6));
  for (let f = 1; f <= FLOORS; f++) {
    const edge = footprint(L, D, bend, 0.1, 0.55, f * 1.15 + seed), y = f * STEP;
    put(out.white, ribbon(edge, y - 0.32, y + 0.3, [3, 3]));
    put(out.white, cap(edge, y - 0.32, false));
    put(out.white, cap(edge, y + 0.3));
    if (f < FLOORS) put(out.rail, ribbon(edge, y + 0.3, y + 1.05, [3, 3]));
  }
  put(out.roof, ribbon(footprint(L * 0.45, D * 0.5, 0), FLOORS * STEP, FLOORS * STEP + 2.4, [3, 3]));
  put(out.roof, cap(footprint(L * 0.45, D * 0.5, 0), FLOORS * STEP + 2.4));
}

/** Нашата сграда: апартаментът е в ъгъла ѝ към парка. При разрез остава само частта под жилището. */
function home(out: Parts, plan: Plan, floor: number, cut: boolean) {
  const l = plan.levels[0], pts = l.walls.flatMap((w) => [w.start, w.end]), t = 0.12;
  const [x0, x1] = [M(Math.min(...pts.map((p) => p[0]))) - t, M(Math.max(...pts.map((p) => p[0]))) + t], [z0, z1] = [M(Math.min(...pts.map((p) => p[1]))) - t, M(Math.max(...pts.map((p) => p[1]))) + t];
  const open = l.rooms.find((r) => r.type === 'balcony'), west = cut ? x0 : x0 - 33, north = cut ? z0 : z0 - 9.5;
  // контурът с балкона; без балкон ъгълът е прав
  let corner: P2[] = [[x1, z1]], inner: P2[] = [[x1, z1]];
  if (open) {
    const q = open.polygon.map(([x, y]) => [M(x), M(y)] as P2), east = q.filter((p) => p[0] > x1 - 0.4 || p[1] > z1 - 0.4 || (p[0] > Math.min(...q.map((s) => s[0])) + 0.3 && p[1] > Math.min(...q.map((s) => s[1])) + 0.3));
    corner = east.sort((a, b) => Math.atan2(a[1] - q[0][1], a[0] - q[0][0]) - Math.atan2(b[1] - q[0][1], b[0] - q[0][0])).map(([x, z]) => [x + 0.08, z + 0.08]);
    inner = [[x1, q[0][1] + t], [q[0][0] + t, q[0][1] + t], [q[0][0] + t, z1]];
  }
  const outer: P2[] = [[x1, north], ...corner, [west, z1], [west, north]], core: P2[] = [[x1, north], ...inner, [west, z1], [west, north]];
  const top = M(l.ceiling_height);
  const slab = (y0: number, y1: number) => { out.white.push(ribbon(outer, y0, y1, [3, 3]), cap(outer, y0, false), cap(outer, y1)); };
  out.wall.push(ribbon(core, -floor * STEP - 0.3, -0.36, [24, 12]));
  for (let f = 0; f < floor; f++) { const y = -f * STEP; slab(y - 0.36, y - 0.02); if (f) out.rail.push(ribbon(outer, y, y + 0.95, [3, 3])); }
  if (cut) return;
  // съседите на етажа и етажите отгоре
  const rest: P2[] = [[x0, z1], [west, z1], [west, north], [x1, north], [x1, M(Math.min(...l.walls.filter((w) => M(Math.max(w.start[0], w.end[0])) > x1 - 0.5).flatMap((w) => [w.start[1], w.end[1]]))) - t]];
  out.wall.push(ribbon(rest, -0.02, top + 0.1, [24, 12], false));
  slab(top + 0.06, top + 0.4);
  const up = Math.max(0, FLOORS - 1 - floor);
  if (up) out.wall.push(ribbon(core, top + 0.4, top + 0.4 + up * STEP, [24, 12]));
  for (let f = 1; f <= up; f++) { const y = top + 0.4 + f * STEP; slab(y - 0.34, y); if (f < up) out.rail.push(ribbon(outer, y, y + 0.95, [3, 3])); }
}

/** Далечният град: ниски блокове и къщи с червени покриви. Към морето е отворено. */
function town(drop: number) {
  const r = rand(77), walls: THREE.BufferGeometry[] = [], roofs: THREE.BufferGeometry[] = [], tint = new THREE.Color();
  const color = (g: THREE.BufferGeometry, c: string, k: number) => { tint.set(c).multiplyScalar(k); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) tint.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  for (let i = 0; i < 620; i++) {
    const a = r() * Math.PI * 2, d = 128 + 320 * Math.sqrt(r()), x = PARK.x + Math.cos(a) * d, z = PARK.z + Math.sin(a) * d;
    const sea = a > 0.05 && a < 1.75, big = !sea && r() < 0.4, w = big ? 18 + r() * 34 : 9 + r() * 8, dd = big ? 12 : 9 + r() * 5, h = big ? 15 + Math.floor(r() * 6) * 3 : 6 + Math.floor(r() * (sea ? 2 : 4)) * 3, rot = Math.round(r() * 4) * 0.4 + 0.2;
    const box: P2[] = [[w / 2, -dd / 2], [w / 2, dd / 2], [-w / 2, dd / 2], [-w / 2, -dd / 2]];
    walls.push(color(place(ribbon(box, 0, h, [3, 3]), x, z, rot), ['#efe6d6', '#e3d2b8', '#d9d9d4', '#e8c9a8', '#cfd6d8'][i % 5], 1.25));
    if (big) roofs.push(color(place(cap(box, h), x, z, rot), '#8b8882', 1));
    else { const g = new THREE.ConeGeometry(0.72, 2.6, 4, 1, true).toNonIndexed(); g.rotateY(Math.PI / 4).scale(w, 1, dd).translate(0, h + 1.3, 0); roofs.push(color(place(g, x, z, rot), ['#a9553a', '#9a4a33', '#b86a4a'][i % 3], 0.85 + r() * 0.3)); }
  }
  // дърветата между блоковете: отдалеч са само заоблени корони
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2, d = 100 + 350 * Math.sqrt(r()), s = 2.6 + r() * 3.4, ico = new THREE.IcosahedronGeometry(1, 2);
    ico.deleteAttribute('normal'); ico.deleteAttribute('uv');
    const round = mergeVertices(ico), p = round.attributes.position as THREE.BufferAttribute; // общи върхове: гладки корони
    for (let k = 0; k < p.count; k++) { const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)], n = 0.86 + 0.24 * Math.sin(x * 5 + i) * Math.cos(z * 6 + y * 4 + i); p.setXYZ(k, x * n, y * n, z * n); }
    round.scale(s, s * 0.85, s).translate(PARK.x + Math.cos(a) * d, s * 0.8, PARK.z + Math.sin(a) * d).computeVertexNormals();
    const g = round.toNonIndexed();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (Math.abs(PARK.z + Math.sin(a) * d + 37) > 14) roofs.push(color(g, ['#4c6236', '#5c7040', '#435a34'][i % 3], 0.75 + r() * 0.4));
  }
  return { walls: mergeGeometries(walls)!.translate(0, -drop, 0), roofs: mergeGeometries(roofs)!.translate(0, -drop, 0) };
}

const TREE = '/catalog/models/tree_far.glb';
function Trees({ y, count, mats }: { y: number; count: number; mats: (m: THREE.Material) => THREE.Material }) {
  const { scene } = useGLTF(TREE);
  const spots = useMemo(() => {
    const r = rand(5), out: THREE.Matrix4[] = [], o = new THREE.Object3D();
    for (let i = 0; out.length < count && i < 2000; i++) {
      const a = r() * Math.PI * 2, k = Math.sqrt(r()) * 1.12, x = PARK.x + Math.cos(a) * PARK.a * k, z = PARK.z + Math.sin(a) * PARK.b * k;
      const e = Math.hypot((x - PARK.x) / PARK.a, (z - PARK.z) / PARK.b);
      if (Math.abs(e - 0.8) < 0.09 || Math.hypot((x - POOL.x) / (POOL.a + 5), (z - POOL.z) / (POOL.b + 5)) < 1 || z < 12) continue;
      if (Math.hypot(x + 20, z - 50) < 8 || out.some((m) => Math.hypot(m.elements[12] - x, m.elements[14] - z) < 4)) continue;
      o.position.set(x, y, z); o.rotation.y = r() * 6.3; o.scale.setScalar(1.3 + r() * 0.8); o.updateMatrix();
      out.push(o.matrix.clone());
    }
    return out;
  }, [count, y]);
  const list = useMemo(() => {
    scene.updateMatrixWorld(true);
    const out: { g: THREE.BufferGeometry; m: THREE.Material; at: THREE.Matrix4 }[] = [];
    scene.traverse((o) => {
      const s = o as THREE.Mesh;
      if (!s.isMesh) return;
      const m = (s.material as THREE.MeshStandardMaterial).clone();
      if (m.transparent) { m.transparent = false; m.alphaTest = 0.4; m.depthWrite = true; m.color.setScalar(1.7); }
      out.push({ g: s.geometry, m: mats(m), at: s.matrixWorld.clone() });
    });
    return out;
  }, [scene, mats]);
  return <>{list.map((p, i) => <Copies key={i} {...p} spots={spots} />)}</>;
}
function Copies({ g, m, at, spots }: { g: THREE.BufferGeometry; m: THREE.Material; at: THREE.Matrix4; spots: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null), t = useMemo(() => new THREE.Matrix4(), []);
  useEffect(() => { spots.forEach((s, i) => ref.current!.setMatrixAt(i, t.multiplyMatrices(s, at))); ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere(); }, [spots, at, t]);
  return <instancedMesh key={spots.length} ref={ref} args={[g, m, spots.length]} raycast={() => null} />;
}

export function CityPark({ plan, hour, floor, drop, cutaway, lite }: { plan: Plan; hour: number; floor: number; drop: number; cutaway: boolean; lite: boolean }) {
  const room = useCurrentRoom(), night = isNight(hour);
  /** всички материали отвън: отвътре се притъмняват заедно с небето, като на снимка с правилна експозиция за стаята */
  const reg = useMemo(() => new Map<THREE.MeshStandardMaterial, THREE.Color>(), []);
  const track = useMemo(() => <T extends THREE.Material>(m: T): T => { const s = m as unknown as THREE.MeshStandardMaterial; reg.set(s, s.color.clone()); return m; }, [reg]);
  const mats = useMemo(() => {
    const [map, glow] = facade(), far = glow.clone(), std = (p: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(p));
    const from = (id: string, k: number, rep: number) => { const m = (getMaterial(id, [rep, rep]) as THREE.MeshStandardMaterial).clone(); m.color.setScalar(k); return track(m); };
    far.repeat.set(1 / 8, 1 / 4); // прозорец на далечен блок = едно поле от картината
    return {
      white: std({ color: '#f1efea', roughness: 0.65 }), wall: std({ map, emissiveMap: glow, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.55 }),
      rail: std({ color: '#b9ccd2', roughness: 0.12, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }), roof: std({ color: '#8d8f90', roughness: 0.9, side: THREE.DoubleSide }),
      town: std({ map: facadeTexture(), emissiveMap: far, emissive: '#ffffff', emissiveIntensity: 0, vertexColors: true, roughness: 0.85 }), tiles: std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }),
      land: from('lawn', 0.8, 0.06), lawn: from('lawn', 0.95, 0.35), path: from('stone_paving', 1, 0.4), deck: from('deck_wood', 1.1, 0.5), road: std({ color: '#55575a', roughness: 0.95 }), line: std({ color: '#e8e8e2', roughness: 0.9 }),
      water: std({ color: '#2fa6bd', roughness: 0.06, metalness: 0.1 }), play: std({ color: '#c8743f', roughness: 1 }), shade: std({ color: '#f4f1e8', roughness: 0.9, side: THREE.DoubleSide }),
    };
  }, [track]);

  const blocks = useMemo(() => {
    const p: Parts = { white: [], wall: [], rail: [], roof: [] };
    neighbour(p, 46, 16, 3.2, 43, 47, Math.PI / 2, 1);
    neighbour(p, 48, 16, -3.2, -6, 97, 0, 2);
    neighbour(p, 46, 16, -3.2, -52, 48, Math.PI / 2, 3);
    return Object.fromEntries(Object.entries(p).map(([k, l]) => [k, mergeGeometries(l)!.translate(0, -drop, 0)])) as Record<keyof Parts, THREE.BufferGeometry>;
  }, [drop]);
  const ours = useMemo(() => {
    const p: Parts = { white: [], wall: [], rail: [], roof: [] };
    home(p, plan, floor, cutaway);
    return { white: mergeGeometries(p.white), wall: mergeGeometries(p.wall), rail: p.rail.length ? mergeGeometries(p.rail) : null };
  }, [plan, floor, cutaway]);
  const ground = useMemo(() => {
    const strip = (pts: P2[], hole?: P2[]) => { const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))); if (hole) s.holes = [new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, -z)))]; return new THREE.ShapeGeometry(s, 48).rotateX(-Math.PI / 2); };
    const e = (k: number) => ellipse(PARK.x, PARK.z, PARK.a * k, PARK.b * k), r = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    return {
      land: new THREE.CircleGeometry(468, 96).rotateX(-Math.PI / 2).translate(PARK.x, 0, PARK.z), yard: strip(ellipse(PARK.x, PARK.z, 78, 78)), lawn: strip(e(1.2)), ring: strip(e(0.86), e(0.76)), cross: strip(r(PARK.x - 1.1, 17, PARK.x + 1.1, 75)),
      deck: strip(ellipse(POOL.x, POOL.z, POOL.a + 3.2, POOL.b + 3.2)), rim: strip(ellipse(POOL.x, POOL.z, POOL.a + 0.4, POOL.b + 0.4)), pool: strip(ellipse(POOL.x, POOL.z, POOL.a, POOL.b)), play: strip(ellipse(-20, 50, 6, 5)),
      road: strip(r(-460, -46, 460, -28)), lines: mergeGeometries(Array.from({ length: 90 }, (_, i) => strip(r(-450 + i * 10, -37.15, -446 + i * 10, -36.85))))!,
    };
  }, []);
  const city = useMemo(() => town(drop), [drop]);
  const { day } = sunAt(hour), dim = useRef(1);
  useFrame(({ gl }, dt) => {
    dim.current += ((room ? Math.min(1, 3.4 / gl.toneMappingExposure) : 1) - dim.current) * Math.min(1, dt * 3);
    for (const [m, c] of reg) m.color.copy(c).multiplyScalar(dim.current);
    mats.wall.emissiveIntensity = mats.town.emissiveIntensity = (night ? 0.75 : day < 0.35 ? 0.2 : 0) * dim.current;
  });
  const flat = (g: THREE.BufferGeometry, m: THREE.Material, y: number) => <mesh geometry={g} material={m} position-y={-drop + y} raycast={() => null} />;
  const solid = (g: THREE.BufferGeometry | null, m: THREE.Material, order = 0) => g && <mesh geometry={g} material={m} renderOrder={order} raycast={() => null} />;
  return (
    <group name="citypark" userData={{ noExport: true, view: true }}>
      {flat(ground.land, mats.land, -0.3)}{flat(ground.yard, mats.path, -0.15)}{flat(ground.lawn, mats.lawn, 0)}{flat(ground.ring, mats.path, 0.06)}{flat(ground.cross, mats.path, 0.05)}
      {flat(ground.deck, mats.deck, 0.12)}{flat(ground.rim, mats.white, 0.18)}{flat(ground.pool, mats.water, 0.22)}{flat(ground.play, mats.play, 0.1)}
      {flat(ground.road, mats.road, -0.1)}{flat(ground.lines, mats.line, -0.02)}
      {[[-6, 7], [-1, 8.6], [5, 8.4], [11, 6.4]].map(([x, z], i) => (
        <group key={i} position={[POOL.x + x, -drop + 0.12, POOL.z + (i % 2 ? -z : z)]}>
          <mesh position-y={2.5} material={mats.shade} raycast={() => null}><coneGeometry args={[1.6, 0.55, 8, 1, true]} /></mesh>
          <mesh position-y={1.2} material={mats.line} raycast={() => null}><cylinderGeometry args={[0.04, 0.04, 2.4, 8]} /></mesh>
        </group>
      ))}
      {solid(blocks.wall, mats.wall)}{solid(blocks.white, mats.white)}{solid(blocks.roof, mats.roof)}{solid(blocks.rail, mats.rail, 2)}
      {solid(ours.wall, mats.wall)}{solid(ours.white, mats.white)}{solid(ours.rail, mats.rail, 2)}
      {solid(city.walls, mats.town)}{solid(city.roofs, mats.tiles)}
      <Trees y={-drop} count={lite ? 22 : 58} mats={track} />
    </group>
  );
}
