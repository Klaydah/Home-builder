import { useMemo } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Level } from '../types/plan';
import { M } from '../lib/geometry';
import { floorMaterial } from './materials';

/** Подовете на стаите: многоъгълници с материал от библиотеката. Клик избира стаята. */
export function Floors({ level, selectedRoom, onSelectRoom }: { level: Level; selectedRoom: string | null; onSelectRoom: (id: string) => void }) {
  const floors = useMemo(
    () =>
      level.rooms.map((r) => {
        const shape = new THREE.Shape(r.polygon.map(([x, y]) => new THREE.Vector2(M(x), -M(y))));
        const geo = new THREE.ShapeGeometry(shape);
        geo.rotateX(-Math.PI / 2); // (x, -y) → (x, 0, y)
        const outline = new THREE.BufferGeometry().setFromPoints([...r.polygon, r.polygon[0]].map(([x, y]) => new THREE.Vector3(M(x), 0.01, M(y))));
        return { id: r.id, geo, outline, mat: floorMaterial(r.floor_material ?? 'wood') };
      }),
    [level],
  );
  const y = M(level.elevation ?? 0) + 0.004;
  return (
    <group position-y={y}>
      {floors.map((f) => (
        <group key={f.id}>
          <mesh
            geometry={f.geo}
            material={f.mat}
            receiveShadow
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelectRoom(f.id);
            }}
          />
          {selectedRoom === f.id && (
            <lineLoop geometry={f.outline} raycast={() => null}>
              <lineBasicMaterial color="#ffc933" />
            </lineLoop>
          )}
        </group>
      ))}
    </group>
  );
}
