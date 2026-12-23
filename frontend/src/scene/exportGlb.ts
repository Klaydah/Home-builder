import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Plan, Room } from '../types/plan';
import { M, centroid, polygonAreaM2 } from '../lib/geometry';
import { PAINTS } from '../lib/openings';
import { spawnPoint } from '../lib/collision';
import { lampItems } from '../gi/input';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

/**
 * Износ за Unreal, Blender и Twinmotion: целият дом като един .glb.
 * Имената се пазят (item:fridge:k5, opening:door:o14, hinge), за да ги разпознае скриптът в unreal/.
 * Квартала, тревата, холограмите и рамките на избора не се изнасят (userData.noExport).
 */
let handle: { scene: THREE.Scene; camera: THREE.Camera; gl: THREE.WebGLRenderer } | null = null;
export const registerScene = (h: typeof handle) => {
  handle = h;
  return () => void (handle = null);
};

export const getHandle = () => handle;

/** Стената или подът точно пред погледа. */
export function wallAhead(): { kind: 'room'; id: string; wall?: string } | null {
  const group = handle?.scene.getObjectByName('walls');
  if (!handle || !group) return null;
  const r = new THREE.Raycaster(undefined, undefined, 0, 7);
  r.setFromCamera(new THREE.Vector2(0, 0), handle.camera);
  const h = r.intersectObject(group, true).find((x) => x.object.userData.wall);
  if (!h) return null;
  const pick = group.userData.roomAt as (h: THREE.Intersection) => string | null, id = pick(h);
  return id ? { kind: 'room', id, wall: h.object.userData.wall as string } : null;
}

function toFloat(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  // олекотените модели са с квантувани върхове; Unreal чете сигурно само float
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < attr.itemSize; k++) out[i * attr.itemSize + k] = attr.getComponent(i, k);
  return new THREE.BufferAttribute(out, attr.itemSize);
}
function plain(src: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'uv', 'color', 'tangent']) if (src.attributes[n]) g.setAttribute(n, toFloat(src.attributes[n] as THREE.BufferAttribute));
  if (src.index) g.setIndex(Array.from(src.index.array));
  return g;
}

/** Еднаквите модели (6 дървета, 8 саксии) споделят една геометрия във файла. */
const shared = new Map<string, THREE.BufferGeometry>();
function once(src: THREE.BufferGeometry) {
  let g = shared.get(src.uuid);
  if (!g) shared.set(src.uuid, (g = plain(src)));
  return g;
}

/**
 * Материал за износ. Без metalnessMap exporter-ът рисува нова текстура за всеки материал (минути чакане),
 * затова подаваме същата снимка: металността е 0 и каналът ѝ не влияе. Плътните снимки излизат като JPEG.
 */
const outMats = new Map<THREE.Material, THREE.Material>();
/** Unreal слива едноименни материали: името остава разпознаваемо (body_12), но е единствено. */
const nameOut = (n: string) => `${(n || 'mat').replace(/[^A-Za-z0-9]+/g, '_')}_${outMats.size}`;
function forExport(m: THREE.Material): THREE.Material {
  const src = m as THREE.MeshStandardMaterial;
  if (!src.isMeshStandardMaterial) return m;
  let out = outMats.get(m) as THREE.MeshStandardMaterial | undefined;
  if (!out) {
    out = src.clone();
    if (out.roughnessMap && !out.metalnessMap) out.metalnessMap = out.roughnessMap;
    const alpha = out.transparent || out.alphaTest > 0;
    for (const t of [out.map, out.normalMap, out.roughnessMap, out.metalnessMap, out.aoMap, out.emissiveMap]) if (t) t.userData.mimeType = alpha && t === out.map ? 'image/png' : 'image/jpeg';
    out.name = nameOut(m.name);
    outMats.set(m, out);
  }
  return out;
}

/**
 * Описът за Unreal: кое се движи, кое свети и какви цветове има. Пътува в самия .glb: extras.stroygen на корена.
 * Имената на частите са само от букви, цифри и _, за да стигнат непроменени до Unreal.
 */
interface Part { motion: string; axis?: string; angle?: number; by?: number[]; group: string; p: number[] }
interface Manifest {
  version: 1; home: string; y0: number; ceiling: number; spawn: { x: number; z: number; yaw: number };
  parts: Record<string, Part>; targets: Record<string, { kind: string; id: string; colors?: Record<string, string>[] }>; walls: Record<string, [string, string]>;
  rooms: { id: string; name: string; x: number; z: number; area: number }[]; lamps: { id: string; p: number[]; k: number; room?: string }[]; paints: string[];
}
let man: Manifest | null = null, group = '', serial = 0;
const label = (n: string) => `${n.replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '')}_${++serial}`;

function copy(o: THREE.Object3D, pose = false): THREE.Object3D | null {
  if (o.userData.solid && !pose) {
    // тревата край къщата: в сайта прелива в панорамата, в Unreal трябва да е плътна и с дупка за басейна
    const g = new THREE.Mesh(plain((o as THREE.Mesh).geometry), forExport(o.userData.solid as THREE.Material));
    g.name = 'ground';
    g.position.copy(o.position);
    return g;
  }
  // гледката навън не се изнася, но във „Фото“ трябва да се вижда през прозореца
  if ((o.userData.noExport && !(pose && o.userData.view)) || !o.visible) return null;
  const mesh = o as THREE.InstancedMesh;
  let out: THREE.Object3D;
  if (mesh.isInstancedMesh) {
    // копията се сливат в една мрежа
    const parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < mesh.count; i++) {
      const g = plain(mesh.geometry);
      mesh.getMatrixAt(i, m);
      g.applyMatrix4(m);
      if (mesh.instanceColor) {
        mesh.getColorAt(i, c);
        const n = g.attributes.position.count, a = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) c.toArray(a, k * 3);
        g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      }
      parts.push(g);
    }
    const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
    mat.vertexColors = !!mesh.instanceColor;
    out = new THREE.Mesh(mergeGeometries(parts), mat);
  } else if (mesh.isMesh) {
    const mat = mesh.material as THREE.Material;
    if ((mat as THREE.ShaderMaterial).isShaderMaterial) return null; // небе и холограми
    out = new THREE.Mesh(once(mesh.geometry), pose ? mat : Array.isArray(mat) ? (mat as THREE.Material[]).map(forExport) : forExport(mat));
  } else if ((o as THREE.Light).isLight || (o as THREE.Line).isLine) return null;
  else out = new THREE.Group();
  out.name = o.name;
  const was = group;
  if (man && !pose) {
    const t = o.userData.target as { kind: string; id: string; colors?: Record<string, string>[] } | undefined;
    if (t) { out.name = label(o.name); man.targets[out.name] = t; group = t.id; }
    else if (o.userData.wall) { out.name = label(o.name); man.walls[out.name] = [o.userData.wall, o.userData.room ?? '']; }
  }
  out.position.copy(o.position);
  out.quaternion.copy(o.quaternion);
  out.scale.copy(o.scale);
  const { motion, axis, angle, by } = o.userData;
  if (motion && !pose) {
    out.userData = { motion, axis, angle, by };
    if (man) { out.name = label(motion); man.parts[out.name] = { motion, axis, angle, by, group, p: o.getWorldPosition(new THREE.Vector3()).toArray() }; }
    if (o.userData.rest) out.position.fromArray(o.userData.rest as number[]);
    else out.quaternion.identity(); // вратите се изнасят затворени
  }
  for (const ch of o.children) {
    const x = copy(ch, pose);
    if (x) out.add(x);
  }
  group = was;
  return (out as THREE.Mesh).isMesh || out.children.length ? out : null;
}

/** Копие на дома без квартала, тревата и холограмите. pose: вратите остават както са в момента. */
export function copyScene({ pose }: { pose: boolean }): THREE.Group {
  if (!handle) throw new Error('Отвори 3D изглед и опитай пак');
  shared.clear();
  const root = new THREE.Group();
  root.name = 'StroyGen';
  for (const c of handle.scene.children) {
    const x = copy(c, pose);
    if (x) root.add(x);
  }
  shared.clear();
  return root;
}

export async function exportHome(plan: Plan): Promise<Blob> {
  const l = plan.levels[0], s = spawnPoint(plan), at = (r: Room) => r.label_at ?? centroid(r.polygon);
  serial = 0;
  man = {
    version: 1, home: plan.id, y0: M(l.elevation ?? 0), ceiling: M(l.ceiling_height), spawn: s, parts: {}, targets: {}, walls: {}, paints: PAINTS.map(([h]) => h),
    rooms: l.rooms.map((r) => ({ id: r.id, name: r.name, x: M(at(r)[0]), z: M(at(r)[1]), area: polygonAreaM2(r.polygon) })), lamps: lampItems(plan).map(({ id, p, k, room }) => ({ id, p, k, room })),
  };
  const root = copyScene({ pose: false });
  root.userData = { stroygen: man };
  man = null;
  const data = (await new GLTFExporter().parseAsync(root, { binary: true, maxTextureSize: 2048 })) as ArrayBuffer;
  outMats.clear();
  return new Blob([data], { type: 'model/gltf-binary' });
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
