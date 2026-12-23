import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** Плавно въртене около панта. Името „hinge“ се ползва и от Unreal импорта. */
export function Hinge({ open, axis = 'y', angle, position, children }: {
  open: boolean; axis?: 'x' | 'y'; angle: number; position?: [number, number, number]; children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (g) g.rotation[axis] = THREE.MathUtils.damp(g.rotation[axis], open ? angle : 0, 6, Math.min(dt, 0.1));
  });
  return <group ref={ref} position={position} name="hinge" userData={{ motion: 'hinge', axis, angle }}>{children}</group>;
}

/** Плавно плъзгане: чекмеджета и плъзгащи врати. */
export function Slide({ open, by, position = [0, 0, 0], children }: {
  open: boolean; by: [number, number, number]; position?: [number, number, number]; children: ReactNode;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = Math.min(dt, 0.1);
    g.position.set(
      THREE.MathUtils.damp(g.position.x, position[0] + (open ? by[0] : 0), 6, t),
      THREE.MathUtils.damp(g.position.y, position[1] + (open ? by[1] : 0), 6, t),
      THREE.MathUtils.damp(g.position.z, position[2] + (open ? by[2] : 0), 6, t),
    );
  });
  return <group ref={ref} name="slide" userData={{ motion: 'slide', by, rest: position }}>{children}</group>;
}
