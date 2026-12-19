import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level } from '../types/plan';
import { M } from '../lib/geometry';
import { floorMaterial } from './materials';

/** Подовете на стаите като плоски многоъгълници с текстура според floor_material. */
export function Floors({ level }: { level: Level }) {
  const floors = useMemo(
    () =>
      level.rooms.map((r) => {
        const shape = new THREE.Shape(r.polygon.map(([x, y]) => new THREE.Vector2(M(x), -M(y))));
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2); // (x, -y) → (x, 0, y)
        return { id: r.id, geo, mat: floorMaterial(r.floor_material ?? 'wood') };
      }),
    [level],
  );
  const y = M(level.elevation ?? 0) + 0.004;
  return (
    <group position-y={y}>
      {floors.map((f) => (
        <mesh key={f.id} geometry={f.geo} material={f.mat} receiveShadow />
      ))}
    </group>
  );
}
