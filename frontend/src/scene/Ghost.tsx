import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/** Холограма: светещ контур по ръбовете и бягащи линии. Един материал за всички, анимира се от <GhostClock />. */
export const ghostMaterial = new THREE.ShaderMaterial({
  transparent: true,
  depthWrite: false,
  side: THREE.DoubleSide,
  uniforms: { t: { value: 0 }, color: { value: new THREE.Color('#2fc4ff') } },
  vertexShader: `
    varying vec3 vN; varying vec3 vV; varying float vY;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vY = w.y;
      vN = normalize(mat3(modelMatrix) * normal);
      vV = normalize(cameraPosition - w.xyz);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: `
    uniform float t; uniform vec3 color;
    varying vec3 vN; varying vec3 vV; varying float vY;
    void main() {
      float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
      float line = 0.5 + 0.5 * sin(vY * 110.0 - t * 5.0);
      float sweep = smoothstep(0.92, 1.0, sin(vY * 2.2 - t * 1.6));
      float a = 0.16 + rim * 0.55 + line * 0.07 + sweep * 0.3;
      gl_FragColor = vec4(color * (0.75 + rim * 0.7 + sweep * 0.6), a);
    }`,
});

export function GhostClock() {
  useFrame((_, dt) => void (ghostMaterial.uniforms.t.value += Math.min(dt, 0.1)));
  return null;
}

/** Показва децата си като холограма, без да пипа техните материали извън това копие. */
export function Ghost({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    ref.current?.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = ghostMaterial;
      m.castShadow = m.receiveShadow = false;
    });
  });
  return <group ref={ref} userData={{ noExport: true }}>{children}</group>;
}
