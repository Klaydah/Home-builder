import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { WorldName } from '../types/plan';
import { useCurrentRoom } from '../state/live';
import { lightOf, shiftOf, skyOf, sunAt } from './worlds';

/**
 * Околността: истинска 360° снимка. Долната ѝ половина се „разстила“ по земята,
 * затова ливадата и плажът стоят под краката, а хоризонтът е далеч.
 */
/** City Park има собствено небе за всяка светлина: ляв край = надолу по плана, долен край = хоризонтът. */
export function Backdrop({ world, hour, center, ground, height, radius }: { world: WorldName; hour: number; center: [number, number]; ground: number; height: number; radius: number }) {
  const room = useCurrentRoom(), own = world === 'citypark', sky = own ? `citypark_${lightOf(hour)}_sky` : skyOf(world);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: { map: { value: null }, shift: { value: 0 }, c: { value: new THREE.Vector3() }, hr: { value: new THREE.Vector2() }, own: { value: 0 }, tint: { value: new THREE.Color() }, k: { value: 1 } },
        vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
        fragmentShader: `
          uniform sampler2D map; uniform float shift; uniform vec3 c; uniform vec2 hr; uniform vec3 tint; uniform float k; uniform float own; varying vec3 w;
          void main() {
            vec3 d = normalize(w - cameraPosition), o = cameraPosition - c, up = vec3(0.0, hr.x, 0.0), l;
            float t = d.y < 0.0 ? -o.y / d.y : 1e9;
            vec3 q = o + d * t;
            if (o.y > 0.0 && t < 1e8 && length(q.xz) < hr.y) l = q - up;
            else { vec3 e = o - up; float b = dot(e, d), r2 = hr.y * hr.y + hr.x * hr.x; l = e + d * (-b + sqrt(max(0.0, b * b - dot(e, e) + r2))); }
            l = normalize(l);
            vec2 uv = vec2(fract(atan(l.z, l.x) * 0.15915494 + 0.5 - shift), asin(clamp(l.y, -1.0, 1.0)) * 0.31830989 + 0.5);
            if (own > 0.5) uv = vec2(fract(0.5 + atan(d.x, -d.z) * 0.15915494), clamp(asin(clamp(d.y, -1.0, 1.0)) * 0.63661977, 0.002, 0.998));
            vec3 e = clamp(texture2D(map, uv).rgb + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 0.0, 0.985); e *= e; // шумът скрива стъпките в тъмното небе
            gl_FragColor = vec4(e / (1.0 - e) * tint * k, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    [],
  );
  useEffect(() => {
    let live = true;
    const t = new THREE.TextureLoader().load(`/catalog/worlds/${sky}.webp`, () => { if (live) { mat.uniforms.map.value?.dispose?.(); mat.uniforms.map.value = t; mat.uniforms.shift.value = shiftOf(world); mat.uniforms.own.value = own ? 1 : 0; } });
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = THREE.RepeatWrapping;
    return () => void (live = false);
  }, [world, sky, own, mat]);
  const sun = sunAt(hour, world);
  mat.uniforms.c.value.set(center[0], ground, center[1]);
  mat.uniforms.hr.value.set(height, radius);
  if (own) mat.uniforms.tint.value.setScalar(1);
  else mat.uniforms.tint.value.set('#ffffff').lerp(sun.color, Math.max(sun.night * 0.8, 0.35 * (1 - Math.min(1, sun.s * 1.4)))).multiplyScalar(sun.day);
  useFrame(({ gl }, dt) => {
    // отвътре гледката се притъмнява, както фотографът намалява светлината на прозореца
    const u = mat.uniforms.k, to = room ? Math.min(1, 3.4 / gl.toneMappingExposure) : 1;
    u.value += (to - u.value) * Math.min(1, dt * 3);
  });
  return (
    <mesh name="backdrop" material={mat} position={[center[0], 0, center[1]]} renderOrder={-10} frustumCulled={false} raycast={() => null} userData={{ noExport: true }}>
      <sphereGeometry args={[600, 48, 24]} />
    </mesh>
  );
}
