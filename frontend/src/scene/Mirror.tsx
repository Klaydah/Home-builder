import { useEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/**
 * Огледало, което наистина отразява стаята. Сцената се рисува още веднъж откъм другата страна,
 * затова работи само отблизо и никога едно в друго. Зад него стои обикновен огледален метал:
 * той се вижда отдалеч, в режим „Фото“ и в изнесения .glb.
 */
const NEAR = 6;
let busy = false;
/** снимката за отраженията минава през всички огледала: тогава те почиват */
export const restMirrors = (v: boolean) => { busy = v; };

const shader = {
  name: 'Mirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, on: { value: 0 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 q; void main() { q = textureMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform float on; uniform vec3 color; uniform sampler2D tDiffuse; varying vec4 q; void main() { if (on < 0.5) discard; gl_FragColor = vec4(texture2DProj(tDiffuse, q).rgb * color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`,
};
export const mirrorMetal = new THREE.MeshStandardMaterial({ color: '#cfd6d9', metalness: 1, roughness: 0.02 });

export function Mirror({ w, h, geometry }: { w: number; h: number; geometry?: THREE.BufferGeometry }) {
  const gl = useThree((s) => s.gl);
  const plane = useMemo(() => geometry ?? new THREE.PlaneGeometry(w, h), [geometry, w, h]);
  const glass = useMemo(() => {
    const px = gl.getDrawingBufferSize(new THREE.Vector2()).multiplyScalar(0.75).min(new THREE.Vector2(1600, 1600));
    const r = new Reflector(plane, { textureWidth: Math.max(256, px.x | 0), textureHeight: Math.max(256, px.y | 0), clipBias: 0.001, multisample: 4, color: '#eef3f3', shader });
    const draw = r.onBeforeRender as (...a: unknown[]) => void, at = new THREE.Vector3(), eye = new THREE.Vector3();
    r.position.z = 0.0012;
    r.raycast = () => {};
    r.userData.noExport = true;
    const own = r.material as THREE.ShaderMaterial, u = own.uniforms;
    r.onBeforeRender = (...a) => {
      u.on.value = 0; own.uniformsNeedUpdate = true; // без прясно отражение се вижда металът отзад
      if (busy || (a[2] as THREE.OrthographicCamera).isOrthographicCamera) return;
      if (r.getWorldPosition(at).distanceTo(eye.setFromMatrixPosition(a[2].matrixWorld)) > NEAR) return;
      busy = true;
      try { draw(...a); u.on.value = 1; } finally { busy = false; }
    };
    return r;
  }, [gl, plane]);
  useEffect(() => () => glass.dispose(), [glass]);
  return <><mesh geometry={plane} material={mirrorMetal} receiveShadow /><primitive object={glass} /></>;
}
