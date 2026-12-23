import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Pt, Site as SiteT, Surface } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { getMaterial, getMaterialDef } from '../materials/library';
import { averageColor } from '../materials/library';
import { PANO } from './worlds';
import type { WorldName } from '../types/plan';

const DEFAULT_SURFACE_MATERIAL: Record<string, string> = {
  terrace: 'stone_paving',
  path: 'gravel',
  driveway: 'porcelain_anthracite',
  flowerbed: 'gravel',
};

const toShapePts = (poly: Pt[]) => poly.map(([x, y]) => new THREE.Vector2(M(x), -M(y)));

interface Props {
  site: SiteT;
  center: [number, number];
  showGrass: boolean;
  selectedSurface: string | null;
  onSelectSurface: (id: string) => void;
  world: WorldName;
  /** докъде стига нашата трева, метри; по-нататък е снимката */
  reach: number;
  blades: number;
}


/** Терен (с изрязани басейни), тераси/алеи/паркоместа, басейни и трева с instancing. */
let fade: THREE.Texture | null = null;
/** Нашата трева прелива в тревата от снимката: цветът се изравнява, краят избледнява. */
function lawnMaterial(id: string, world: WorldName, center: [number, number], GROUND_R: number) {
  const m = (getMaterial(id) as THREE.MeshStandardMaterial).clone();
  if (!fade) {
    const c = document.createElement('canvas'), g = (c.width = c.height = 256, c.getContext('2d')!), r = g.createRadialGradient(128, 128, 58, 128, 128, 126);
    r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#999'); r.addColorStop(1, '#000');
    g.fillStyle = r; g.fillRect(0, 0, 256, 256);
    fade = new THREE.CanvasTexture(c);
  }
  const a = fade.clone();
  a.needsUpdate = true;
  a.repeat.setScalar(1 / (2 * GROUND_R));
  a.offset.set(0.5 - center[0] / (2 * GROUND_R), 0.5 + center[1] / (2 * GROUND_R));
  m.alphaMap = a; m.transparent = true; m.depthWrite = false;
  m.color.copy(lawnTint(world, averageColor(id)));
  return m;
}
function lawnTint(world: WorldName, base: number[]) {
  const g = PANO[world].ground;
  return new THREE.Color(...(g.map((v, i) => Math.min(3, (v * 0.72) / base[i])) as [number, number, number]));
}

export function Site({ site, center, showGrass, selectedSurface, onSelectSurface, world, blades, reach }: Props) {
  const ground = site.ground ?? 'lawn';
  const surfaces = site.surfaces ?? [];
  const pools = surfaces.filter((s) => s.type === 'pool');
  const flat = surfaces.filter((s) => s.type !== 'pool' && s.type !== 'lawn');

  const groundGeo = useMemo(() => {
    const R = reach;
    const shape = new THREE.Shape([
      new THREE.Vector2(center[0] - R, -(center[1] - R)),
      new THREE.Vector2(center[0] + R, -(center[1] - R)),
      new THREE.Vector2(center[0] + R, -(center[1] + R)),
      new THREE.Vector2(center[0] - R, -(center[1] + R)),
    ]);
    shape.holes = pools.map((p) => new THREE.Path(toShapePts(p.polygon)));
    const g = new THREE.ShapeGeometry(shape);
    g.rotateX(-Math.PI / 2);
    return g;
  }, [center, pools, reach]);

  const lawn = useMemo(() => lawnMaterial(ground === 'sand' ? 'sand' : ground === 'lawn' ? 'lawn' : 'gravel', world, center, reach), [ground, world, center, reach]);
  const flatMeshes = useMemo(
    () =>
      flat.map((s) => {
        const geo = new THREE.ExtrudeGeometry(new THREE.Shape(toShapePts(s.polygon)), { depth: Math.max(M(s.height ?? 0), 0.01), bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        return { s, geo, mat: getMaterial(s.material && getMaterialDef(s.material) ? s.material : DEFAULT_SURFACE_MATERIAL[s.type] ?? 'stone_paving') };
      }),
    [flat],
  );

  const click = (id: string) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelectSurface(id);
  };

  return (
    <group>
      {ground !== 'none' && <mesh name="ground" userData={{ noExport: true, solid: getMaterial(ground === 'sand' ? 'sand' : ground === 'lawn' ? 'lawn' : 'gravel') }} geometry={groundGeo} position-y={-0.005} renderOrder={-5} receiveShadow material={lawn} />}
      {flatMeshes.map(({ s, geo, mat }) => (
        <mesh key={s.id} geometry={geo} material={mat} receiveShadow onClick={click(s.id)}>
          {selectedSurface === s.id && <Outline poly={s.polygon} y={M(s.height ?? 0) + 0.01} />}
        </mesh>
      ))}
      {pools.map((p) => (
        <Pool key={p.id} surface={p} selected={selectedSurface === p.id} onClick={click(p.id)} />
      ))}
      {ground === 'lawn' && showGrass && <Grass surfaces={surfaces} world={world} center={center} count={blades} />}
    </group>
  );
}

function Outline({ poly, y }: { poly: Pt[]; y: number }) {
  const geo = useMemo(() => new THREE.BufferGeometry().setFromPoints([...poly, poly[0]].map(([x, z]) => new THREE.Vector3(M(x), y, M(z)))), [poly, y]);
  return (
    <lineLoop geometry={geo} raycast={() => null}>
      <lineBasicMaterial color="#1240e0" />
    </lineLoop>
  );
}

/** Вода с леки вълнички: нормалите са сума от няколко синуса, затова се повтарят без шев. */
let waterMat: THREE.MeshPhysicalMaterial | null = null;
function water() {
  if (waterMat) return waterMat;
  const N = 256, px = new Uint8Array(N * N * 4), K = [[1, 2, 0.3], [3, -1, 1.7], [-2, 4, 4.1], [5, 3, 2.2], [-6, 5, 0.9], [7, -8, 5.3], [11, 6, 3.1]];
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let a = 0, b = 0;
      for (const [u, v, f] of K) { const c = Math.cos(((u * x + v * y) / N) * Math.PI * 2 + f) / Math.hypot(u, v); a += c * u * 0.06; b += c * v * 0.06; }
      px.set([127 + a * 127, 127 + b * 127, 250, 255], (y * N + x) * 4);
    }
  const t = new THREE.DataTexture(px, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.repeat.setScalar(0.35);
  t.needsUpdate = true;
  return (waterMat = new THREE.MeshPhysicalMaterial({ color: '#2f9fbd', roughness: 0.03, normalMap: t, normalScale: new THREE.Vector2(0.35, 0.35), ior: 1.33, transparent: true, opacity: 0.5, depthWrite: false }));
}

/** Басейн: облицован с мозайка, вода и каменен борд. Полигонът е вътрешният ръб. */
function Pool({ surface, selected, onClick }: { surface: Surface; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const depth = M(surface.depth ?? 150);
  const parts = useMemo(() => {
    const pts = surface.polygon.map(([x, y]) => [M(x), M(y)] as [number, number]);
    const tile = getMaterialDef(surface.material ?? 'mosaic_blue')!;
    const walls = pts.map(([x1, z1], i) => {
      const [x2, z2] = pts[(i + 1) % pts.length];
      const len = Math.hypot(x2 - x1, z2 - z1);
      return {
        pos: [(x1 + x2) / 2, -depth / 2, (z1 + z2) / 2] as [number, number, number],
        rotY: -Math.atan2(z2 - z1, x2 - x1),
        len,
        mat: getMaterial(tile.id, [len / tile.tile_m, depth / tile.tile_m]),
      };
    });
    const floor = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))));
    floor.rotateX(-Math.PI / 2);
    // борд: 30 cm около рамката на басейна
    const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs) - 0.3, Math.max(...xs) + 0.3, Math.min(...zs) - 0.3, Math.max(...zs) + 0.3];
    const coping = new THREE.Shape([new THREE.Vector2(x0, -z0), new THREE.Vector2(x1, -z0), new THREE.Vector2(x1, -z1), new THREE.Vector2(x0, -z1)]);
    coping.holes = [new THREE.Path(pts.map(([x, z]) => new THREE.Vector2(x, -z)))];
    const copingGeo = new THREE.ExtrudeGeometry(coping, { depth: 0.04, bevelEnabled: false });
    copingGeo.rotateX(-Math.PI / 2);
    return { walls, floor, copingGeo };
  }, [surface, depth]);

  return (
    <group onClick={onClick}>
      {parts.walls.map((w, i) => (
        <mesh key={i} position={w.pos} rotation-y={w.rotY} material={w.mat} receiveShadow>
          <planeGeometry args={[w.len, depth]} />
        </mesh>
      ))}
      {parts.walls.map((w, i) => (
        <mesh key={'b' + i} position={w.pos} rotation-y={w.rotY + Math.PI} material={w.mat} receiveShadow>
          <planeGeometry args={[w.len, depth]} />
        </mesh>
      ))}
      <mesh geometry={parts.floor} position-y={-depth} material={getMaterial(surface.material ?? 'mosaic_blue')} receiveShadow />
      <mesh geometry={parts.floor} position-y={-0.1} material={water()} />
      <mesh geometry={parts.copingGeo} material={getMaterial('stone_paving')} receiveShadow castShadow />
      {selected && <Outline poly={surface.polygon} y={0.06} />}
    </group>
  );
}

/** Трева: хиляди тънки стръкчета с едно копие на геометрията (instancing). */
function Grass({ surfaces, world, center, count: N }: { surfaces: Surface[]; world: WorldName; center: [number, number]; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const blade = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.009, 1, 1, 3);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const t = p.getY(i);
      p.setX(i, p.getX(i) * (1 - t));
      p.setZ(i, t * t * 0.15); // леко извиване
    }
    g.computeVertexNormals();
    return g;
  }, []);

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const polys = surfaces.map((s) => s.polygon);
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    let n = 0;
    let seed = 42;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let guard = 0; n < N && guard < N * 3; guard++) {
      const a = rnd() * Math.PI * 2, r = Math.pow(rnd(), 0.62) * 17;
      const x = center[0] + Math.cos(a) * r, z = center[1] + Math.sin(a) * r;
      if (polys.some((p) => pointInPolygon([x * 100, z * 100], p))) continue;
      d.position.set(x, 0, z);
      d.rotation.set(0, rnd() * Math.PI * 2, 0);
      d.scale.set(1, 0.025 + rnd() * 0.055 * (1 - r / 30), 1);
      d.updateMatrix();
      mesh.setMatrixAt(n, d.matrix);
      const g = PANO[world].ground, k = 0.55 + rnd() * 0.7;
      mesh.setColorAt(n, col.setRGB(g[0] * k * (0.8 + rnd() * 0.5), g[1] * k, g[2] * k));
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(surfaces.map((s) => s.polygon)), center, N, world]);

  return (
    <instancedMesh key={N} ref={ref} args={[blade, undefined, N]} userData={{ noExport: true }} receiveShadow raycast={() => null}>
      <meshStandardMaterial color="#ffffff" roughness={0.9} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}
