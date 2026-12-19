import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Site as SiteT } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { floorMaterial, groundMaterial } from './materials';

/** Терен, тераси/алеи (екструдирани многоъгълници) и трева с instancing. */
export function Site({ site, center, showGrass }: { site: SiteT; center: [number, number]; showGrass: boolean }) {
  const ground = site.ground ?? 'lawn';
  const surfaces = useMemo(
    () =>
      (site.surfaces ?? []).map((s) => {
        const shape = new THREE.Shape(s.polygon.map(([x, y]) => new THREE.Vector2(M(x), -M(y))));
        const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(M(s.height ?? 0), 0.01), bevelEnabled: false });
        geo.rotateX(-Math.PI / 2); // shape (x,-y) + дълбочина → (x, височина, y)
        return { id: s.id, geo, mat: floorMaterial(s.material === 'wood' ? 'wood' : 'terrace') };
      }),
    [site.surfaces],
  );

  return (
    <group>
      {ground !== 'none' && (
        <mesh rotation-x={-Math.PI / 2} position={[center[0], -0.01, center[1]]} receiveShadow material={groundMaterial(ground)}>
          <planeGeometry args={[80, 80]} />
        </mesh>
      )}
      {surfaces.map((s) => (
        <mesh key={s.id} geometry={s.geo} material={s.mat} receiveShadow castShadow={false} />
      ))}
      {ground === 'lawn' && showGrass && <Grass site={site} center={center} />}
    </group>
  );
}

function Grass({ site, center }: { site: SiteT; center: [number, number] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const N = 2600;
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const polys = (site.surfaces ?? []).map((s) => s.polygon);
    const d = new THREE.Object3D();
    const col = new THREE.Color();
    let n = 0;
    // фиксирано семе, за да не „мърда“ тревата при всяко рендериране
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let guard = 0; n < N && guard < 30000; guard++) {
      const x = center[0] + (rnd() - 0.5) * 36, z = center[1] + (rnd() - 0.5) * 34;
      if (polys.some((p) => pointInPolygon([x * 100, z * 100], p))) continue;
      d.position.set(x, 0.12, z);
      d.rotation.set((rnd() - 0.5) * 0.4, rnd() * 3, (rnd() - 0.5) * 0.4);
      d.scale.setScalar(0.7 + rnd() * 0.8);
      d.updateMatrix();
      mesh.setMatrixAt(n, d.matrix);
      mesh.setColorAt(n, col.setHSL(0.24 + rnd() * 0.06, 0.45, 0.32 + rnd() * 0.12));
      n++;
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [site, center]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, N]}>
      <coneGeometry args={[0.05, 0.3, 4]} />
      <meshStandardMaterial color="#ffffff" />
    </instancedMesh>
  );
}
