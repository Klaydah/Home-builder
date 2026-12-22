import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Pt, Site as SiteT, Surface } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { getMaterial, getMaterialDef } from '../materials/library';
import { groundMaterial } from './materials';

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
  /** зони без трева извън парцела (улица, тротоар) */
  bare?: Surface[];
  blades: number;
}

/** Терен (с изрязани басейни), тераси/алеи/паркоместа, басейни и трева с instancing. */
export function Site({ site, center, showGrass, selectedSurface, onSelectSurface, bare = [], blades }: Props) {
  const ground = site.ground ?? 'lawn';
  const surfaces = site.surfaces ?? [];
  const pools = surfaces.filter((s) => s.type === 'pool');
  const flat = surfaces.filter((s) => s.type !== 'pool' && s.type !== 'lawn');

  const groundGeo = useMemo(() => {
    const R = 90;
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
  }, [center, pools]);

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
      {ground !== 'none' && (
        <mesh name="ground" userData={{ noExport: true }} geometry={groundGeo} position-y={-0.005} receiveShadow material={ground === 'lawn' ? getMaterial('lawn', [1 / 3, 1 / 3]) : groundMaterial(ground)} />
      )}
      {flatMeshes.map(({ s, geo, mat }) => (
        <mesh key={s.id} geometry={geo} material={mat} receiveShadow onClick={click(s.id)}>
          {selectedSurface === s.id && <Outline poly={s.polygon} y={M(s.height ?? 0) + 0.01} />}
        </mesh>
      ))}
      {pools.map((p) => (
        <Pool key={p.id} surface={p} selected={selectedSurface === p.id} onClick={click(p.id)} />
      ))}
      {ground === 'lawn' && showGrass && <Grass surfaces={[...surfaces, ...bare]} center={center} count={blades} />}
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
      <mesh geometry={parts.floor} position-y={-0.1}>
        <meshPhysicalMaterial color="#3fa9c4" roughness={0.04} metalness={0} transmission={0.55} thickness={1} ior={1.33} transparent opacity={0.78} />
      </mesh>
      <mesh geometry={parts.copingGeo} material={getMaterial('stone_paving')} receiveShadow castShadow />
      {selected && <Outline poly={surface.polygon} y={0.06} />}
    </group>
  );
}

/** Трева: хиляди тънки стръкчета с едно копие на геометрията (instancing). */
function Grass({ surfaces, center, count: N }: { surfaces: Surface[]; center: [number, number]; count: number }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const blade = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.035, 1, 1, 3);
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
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 22;
      const x = center[0] + Math.cos(a) * r, z = center[1] + Math.sin(a) * r;
      if (polys.some((p) => pointInPolygon([x * 100, z * 100], p))) continue;
      d.position.set(x, 0, z);
      d.rotation.set(0, rnd() * Math.PI * 2, 0);
      d.scale.set(1, 0.06 + rnd() * 0.1, 1);
      d.updateMatrix();
      mesh.setMatrixAt(n, d.matrix);
      mesh.setColorAt(n, col.setHSL(0.22 + rnd() * 0.07, 0.5, 0.25 + rnd() * 0.15));
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(surfaces.map((s) => s.polygon)), center, N]);

  return (
    <instancedMesh key={N} ref={ref} args={[blade, undefined, N]} userData={{ noExport: true }} receiveShadow raycast={() => null}>
      <meshStandardMaterial color="#ffffff" roughness={0.9} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}
