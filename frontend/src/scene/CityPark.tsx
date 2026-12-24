import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import site from '../data/citypark.json';
import outside from '../data/citypark_outside.json';
import cardsJson from '../../public/catalog/worlds/citypark_trees.json';
import { useCurrentRoom } from '../state/live';
import { lightOf, type Light } from './worlds';
import { SMALL } from '../materials/library';

/**
 * Околност „City Park“: „Варна Сити Парк Юг“ по истински данни (OpenStreetMap, Overture, Sentinel-2, релеф).
 * Гледката от апартамента е проследена лъч по лъч в Blender Cycles от tools/citypark и е разложена на пластове:
 * земя и град, съседни сгради, близки дървета. Всеки пласт лежи на истинското си разстояние, затова се мести правилно, докато се разхождаш.
 * Отдалеч (Макет, Отвън, Дрон) същите сгради са триизмерни, а светлината им е записана по точки.
 */
type P2 = [number, number];
const DIR = '/catalog/worlds/';
/** Откъде са снимани пластовете (метри по плана, очи на 1,6 m) и докъде нагоре стигат. */
const EYE = new THREE.Vector3(8.6, 1.6, 6.9), UP = 32, FLOORS = 12, STEP = 3, FAR = 160;
/** Пласт само за гледане от апартамента; по-далеч от това се сменя с триизмерните сгради. */
const NEAR = 8.5;

const cache = new Map<string, THREE.Texture>();
function layer(name: string, onReady: () => void) {
  let t = cache.get(name);
  if (t) { onReady(); return t; }
  t = new THREE.TextureLoader().load(`${DIR}${name}.webp`, (x) => {
    const i = x.image as HTMLImageElement, max = SMALL ? 3072 : 8192;
    if (i.width > max) { // телефон: половин размер
      const c = document.createElement('canvas');
      c.width = max; c.height = Math.round((i.height * max) / i.width);
      c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
      x.image = c;
      x.needsUpdate = true;
    }
    onReady();
  });
  t.colorSpace = THREE.NoColorSpace;
  t.premultiplyAlpha = false;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  cache.set(name, t);
  return t;
}

/** Пластовете са непрозрачни за three.js (виждат се и през стъклата), но се смесват по прозрачността си. */
const blended = { transparent: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const WORLD = 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }';
const LOOK = `
  uniform sampler2D map; uniform vec3 eye; uniform vec3 tint;
  vec3 light(vec3 e) { e = clamp(e + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0, 0.0, 0.992); e *= e; return e / (1.0 - e) * tint; }
  vec4 look(vec3 p) {
    vec3 d = normalize(p - eye); float u = 0.5 + atan(d.x, -d.z) * 0.15915494, v = (degrees(asin(clamp(d.y, -1.0, 1.0))) + 90.0) / ${(90 + UP).toFixed(1)};
    vec2 q = vec2(u, v), dx = dFdx(q), dy = dFdy(q);
    if (abs(dx.x) > 0.5) dx.x -= sign(dx.x); if (abs(dy.x) > 0.5) dy.x -= sign(dy.x); // шевът зад гърба
    return v > 0.998 ? vec4(0.0) : textureGrad(map, q, dx, dy);
  }`;
const END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
const uniforms = (extra: Record<string, THREE.IUniform> = {}) => ({ map: { value: null as THREE.Texture | null }, eye: { value: EYE }, tint: { value: new THREE.Color() }, ...extra });

const strip = (pts: P2[], y0: number, y1: number) => {
  const pos: number[] = [];
  pts.forEach(([ax, az], i) => { const [bx, bz] = pts[(i + 1) % pts.length]; pos.push(ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y0, az, bx, y1, bz, ax, y1, az); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
};

/** Гледката от апартамента. */
function View({ light, drop, far }: { light: Light; drop: number; far: boolean }) {
  const [ready, setReady] = useState(0);
  const mats = useMemo(() => {
    const bg = new THREE.ShaderMaterial({
      ...blended, side: THREE.BackSide, uniforms: uniforms({ ground: { value: 0 } }), vertexShader: WORLD,
      // под хоризонта точката е на земята до FAR метра, нататък е на стена от далечни къщи и хълмове
      fragmentShader: `${LOOK} uniform float ground; varying vec3 w;
        void main() {
          vec3 d = normalize(w - cameraPosition), c = vec3(eye.x, ground, eye.z), o = cameraPosition - c; float t = d.y < 0.0 ? -o.y / d.y : 1e9; vec3 p = o + d * t;
          if (t > 1e8 || length(p.xz) > ${FAR.toFixed(1)}) { vec3 e = cameraPosition - eye; float b = dot(e, d), r = ${FAR.toFixed(1)}; p = cameraPosition + d * (-b + sqrt(max(0.0, b * b - dot(e, e) + r * r))); } else p += c;
          vec4 s = look(p); gl_FragColor = vec4(light(s.rgb), s.a);${END}}`,
    });
    const near = new THREE.ShaderMaterial({ ...blended, side: THREE.DoubleSide, uniforms: uniforms(), vertexShader: WORLD, fragmentShader: `${LOOK} varying vec3 w; void main() { vec4 s = look(w); if (s.a < 0.004) discard; gl_FragColor = vec4(light(s.rgb), s.a);${END}}` });
    const trees = new THREE.ShaderMaterial({
      ...blended, side: THREE.DoubleSide, uniforms: uniforms(), vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `${LOOK} varying vec2 q; void main() { vec4 s = texture2D(map, q); if (s.a < 0.004) discard; gl_FragColor = vec4(light(s.rgb), s.a);${END}}`,
    });
    return { bg, near, trees };
  }, []);
  useEffect(() => {
    let live = true;
    const done = () => live && setReady((n) => n + 1);
    (['bg', 'near', 'trees'] as const).forEach((k) => (mats[k].uniforms.map.value = layer(`citypark_${light}_${k}`, done)));
    return () => void (live = false);
  }, [light, mats]);
  mats.bg.uniforms.ground.value = -drop;
  // далечните първи: по-близката сграда закрива по-далечната
  const walls = useMemo(() => (site.neighbours as P2[][]).map((n) => ({ g: strip(n, -drop - 0.1, FLOORS * STEP - drop + 3.2), d: Math.min(...n.map(([x, z]) => Math.hypot(x - EYE.x, z - EYE.z))) })).sort((a, b) => b.d - a.d), [drop]);
  const cards = useMemo(() => {
    const n = cardsJson.n;
    return cardsJson.cards.map((k, i) => {
      const [c, r, u] = [k.c, k.r, k.u].map((v) => new THREE.Vector3(...v)), h = k.half, a = 0.002, x = i % n, y = Math.floor(i / n), g = new THREE.BufferGeometry(), at = (s: number, t: number) => c.clone().addScaledVector(r, s * h).addScaledVector(u, t * h);
      g.setFromPoints([at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)]);
      g.setAttribute('uv', new THREE.Float32BufferAttribute([x + a, n - 1 - y + a, x + 1 - a, n - 1 - y + a, x + 1 - a, n - y - a, x + a, n - y - a].map((v) => v / n), 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      return { g, d: c.distanceTo(EYE) };
    }).sort((a, b) => b.d - a.d);
  }, []);
  return (
    <group visible={ready > 2}>
      <mesh material={mats.bg} position={[EYE.x, 0, EYE.z]} renderOrder={-9} frustumCulled={false} raycast={() => null}><sphereGeometry args={[580, 48, 24]} /></mesh>
      {!far && walls.map((x, i) => <mesh key={i} geometry={x.g} material={mats.near} renderOrder={-8 + i * 0.01} raycast={() => null} />)}
      {!far && cards.map((x, i) => <mesh key={i} geometry={x.g} material={mats.trees} renderOrder={-7 + i * 0.01} raycast={() => null} />)}
      <Tint mats={Object.values(mats)} light={light} />
    </group>
  );
}

/** Отвътре гледката се притъмнява, както фотографът намалява светлината на прозореца; часът сменя силата ѝ. */
function Tint({ mats, light }: { mats: THREE.ShaderMaterial[]; light: Light }) {
  const room = useCurrentRoom(), k = useRef(1);
  useFrame(({ gl }, dt) => {
    k.current += ((room ? Math.min(1, 3.4 / gl.toneMappingExposure) : 1) - k.current) * Math.min(1, dt * 3);
    for (const m of mats) m.uniforms.tint.value.setScalar(k.current * (light === 'night' ? 2.3 : 1));
  });
  return null;
}

const AROUND = `
  uniform sampler2D sky; uniform sampler2D bg; uniform sampler2D near;
  vec3 lin(vec3 e) { e = min(e, 0.985); e *= e; return e / (1.0 - e); }
  vec3 around(vec3 d) { // в стъклото и лака се оглежда истинската гледка: небето, градът и съседните сгради
    float u = fract(0.5 + atan(d.x, -d.z) * 0.15915494), a = asin(clamp(d.y, -1.0, 1.0)) * 57.29578, v = (max(a, -14.0) + 90.0) / ${(90 + UP).toFixed(1)}; vec3 s = lin(textureLod(sky, vec2(u, clamp(a / 90.0, 0.002, 0.998)), 0.0).rgb);
    if (v < 0.998) { vec4 b = textureLod(bg, vec2(u, v), 1.0), n = textureLod(near, vec2(u, v), 1.0); s = mix(mix(s, lin(b.rgb), b.a), lin(n.rgb), n.a); }
    return mix(vec3(dot(s, vec3(0.3, 0.6, 0.1))), s, 0.55); }`;

const GLB = `${DIR}citypark.glb`;
const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;

/** Сградите, земята и дърветата за гледане отвън. Светлината е изпечена с Cycles, тук само се показва. */
function Block({ light, drop, cutaway }: { light: Light; drop: number; cutaway: boolean }) {
  const { nodes } = useGLTF(GLB), key: Light = light === 'day' ? 'noon' : light, { gl } = useThree();
  const [, setReady] = useState(0);
  const mats = useMemo(() => {
    // на мястото на апартамента сградата е празна (там е истинският модел), а в „Макет“ се маха и всичко над него
    const cut = 'uniform float top; varying vec3 w; void hide() { if (top > 0.5 && w.y > -0.03) discard; }';
    const solid = () => new THREE.ShaderMaterial({
      uniforms: { top: { value: 0 } }, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 _${key}; varying vec4 c; ${WORLD.replace('void main() {', `void main() { c = _${key};`)}`,
      // светлината е в точките, а дребният рисунък (летви, фуги, листа, чакъл) се смята тук и избледнява с разстоянието
      fragmentShader: `varying vec4 c; ${cut} ${NOISE}
        float gap(float x, float size, float wide) { float k = fwidth(x), d = abs(fract(x / size) - 0.5) * size; return mix(smoothstep(size * 0.5 - wide - k, size * 0.5 - wide + k, d), 2.0 * wide / size, clamp(k / size * 2.0 - 0.3, 0.0, 1.0)); }
        void main() {
          hide(); vec3 e = min(c.rgb, 0.992); e *= e; e /= 1.0 - e; float kind = floor(c.a * 5.1 + 0.5), px = length(fwidth(w));
          if (kind == 1.0) { vec3 n = normalize(cross(dFdx(w), dFdy(w))); float s = dot(w.xz, normalize(vec2(-n.z, n.x) + 1e-5)); e *= (1.0 - 0.72 * gap(s, 0.12, 0.012)) * mix(1.0, 0.82 + 0.36 * hash(vec3(floor(s / 0.12 + 0.5), 1.0, 2.0)), clamp(1.4 - px * 14.0, 0.0, 1.0)); }
          else if (kind == 2.0) e *= (1.0 - 0.45 * max(gap(w.x, 0.6, 0.004), gap(w.z, 0.6, 0.004)));
          else if (kind == 3.0) e *= mix(0.95, 0.3 + 1.5 * noise(w * 34.0) * (0.5 + noise(w * 11.0)), clamp(1.6 - px * 14.0, 0.0, 1.0));
          else if (kind == 4.0) e *= 0.88 + 0.24 * noise(w * 9.0);
          else if (kind == 5.0) { vec3 n = normalize(cross(dFdx(w), dFdy(w))); float s = dot(w.xz, normalize(vec2(-n.z, n.x) + 1e-5)); e *= (1.0 - 0.75 * gap(s, 0.62, 0.006)) * mix(1.0, 0.94 + 0.12 * hash(vec3(floor(s / 0.62 + 0.5), floor(w.y / 3.0), 2.0)), clamp(1.4 - px * 6.0, 0.0, 1.0)); }
          gl_FragColor = vec4(e, 1.0);${END}}`,
    });
    const glass = (rail: boolean) => new THREE.ShaderMaterial({
      ...(rail ? { ...blended } : {}), uniforms: { top: { value: 0 }, sky: { value: null }, bg: { value: null }, near: { value: null } }, side: THREE.DoubleSide,
      vertexShader: `attribute vec4 _tone; varying vec3 c; ${WORLD.replace('void main() {', 'void main() { c = _tone.rgb;')}`,
      fragmentShader: `varying vec3 c; ${cut}
        ${AROUND}
        void main() {
          hide(); vec3 v = normalize(w - cameraPosition), m = normalize(cross(dFdx(w), dFdy(w))); if (dot(v, m) > 0.0) m = -m;
          float f = 0.11 + 0.89 * pow(1.0 - abs(dot(v, m)), 5.0); vec3 s = around(reflect(v, m));
          vec3 inside = (0.035 + c.r * 0.32) * ${key === 'night' ? 'vec3(0.02) + c.g * vec3(0.62, 0.43, 0.25) * (0.35 + 0.65 * c.r) * (0.35 + fract(w.y / 3.0))' : key === 'gold' ? 'vec3(0.9, 0.72, 0.52)' : 'vec3(0.8, 0.84, 0.9)'};
          if (c.r > 0.2) { vec2 t = normalize(vec2(-m.z, m.x) + 1e-5); float q = dot(w.xz, t), px = length(fwidth(w)); inside *= (0.78 + 0.22 * fract(w.y / 3.0)) * (1.0 + 0.24 * sin(q * 41.0 + sin(q * 9.0) * 2.0) * clamp(1.3 - px * 16.0, 0.0, 1.0)); } // гънките на пердето
          gl_FragColor = vec4(mix(inside, s, f), ${rail ? 'clamp(0.1 + f, 0.0, 0.85)' : '1.0'});${END}}`,
    });
    const flat = new THREE.ShaderMaterial({
      ...blended, uniforms: { map: { value: null } }, vertexShader: 'varying vec2 q; varying vec3 w; void main() { q = uv; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      // 10 cm на точка е малко за отблизо: тревата и настилката получават ситно зърно
      fragmentShader: `uniform sampler2D map; varying vec2 q; varying vec3 w; ${NOISE}
        void main() { vec4 t = texture2D(map, q); vec3 e = min(t.rgb, 0.992); e *= e; float grass = smoothstep(1.02, 1.12, t.g / max(t.r, 0.01)) * smoothstep(1.05, 1.25, t.g / max(t.b, 0.01)), px = length(fwidth(w)); vec3 g = vec3(w.x, 0.0, w.z);
          float n = mix(noise(g * 5.0) * 0.5 + noise(g * 23.0) * 0.5, noise(g * 40.0), 1.0 - grass); e *= mix(1.0, 1.0 + (n - 0.5) * mix(0.16, 0.8, grass), clamp(1.5 - px * 12.0, 0.0, 1.0)); gl_FragColor = vec4(e / (1.0 - min(e, 0.98)), t.a);${END}}`,
    });
    const tint = (outside.tint as Record<string, number[]>)[key];
    const leaf = new THREE.ShaderMaterial({
      uniforms: { map: { value: null }, ground: { value: null }, tint: { value: new THREE.Vector3(...tint) } }, side: THREE.DoubleSide, alphaToCoverage: true,
      // нощем дървото свети колкото земята под него: до лампата да, в тъмното не
      vertexShader: `attribute vec4 at; attribute float kind; uniform sampler2D ground; varying vec2 q; varying float k; varying float lit;
        float lum(vec2 p, float lod) { vec3 e = min(textureLod(ground, p, lod).rgb, 0.985); e *= e; return dot(e / (1.0 - e), vec3(0.3, 0.6, 0.1)); }
        void main() { vec2 s = vec2(at.x - ${site.ground[0].toFixed(2)}, ${site.ground[1].toFixed(2)} - at.z) / 300.0 + 0.5; lit = ${key === 'night' ? 'max(abs(s.x - 0.5), abs(s.y - 0.5)) > 0.46 ? 0.25 : clamp(lum(s, 6.0) / max(lum(vec2(0.5), 12.0), 1e-4), 0.12, 2.5)' : '1.0'};
          vec3 p = (modelMatrix * vec4(at.xyz, 1.0)).xyz, d = normalize(cameraPosition - p), r = normalize(vec3(d.z, 0.0, -d.x)), u = normalize(mix(vec3(0.0, 1.0, 0.0), cross(d, r), 0.45)); k = position.y;
          p += (r * position.x + u * position.y) * 10.0 * at.w; float n = ${outside.n.toFixed(1)}; q = (vec2(mod(kind, n), n - 1.0 - floor(kind / n)) + vec2(position.x + 0.5, position.y) * 0.996 + 0.002) / n; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 tint; varying vec2 q; varying float k; varying float lit; void main() { vec4 t = texture2D(map, q); float a = clamp((t.a - 0.5) / max(fwidth(t.a), 0.001) + 0.5, 0.0, 1.0); if (a < 0.02) discard; vec3 e = min(t.rgb, 0.992); e *= e; gl_FragColor = vec4(e / (1.0 - e) * tint * lit, a);${END}}`,
    });
    // колите: светлината около всяка е измерена от пет страни, лакът и стъклата отразяват гледката
    const car = new THREE.ShaderMaterial({
      uniforms: { sky: { value: null }, bg: { value: null }, near: { value: null } },
      vertexShader: `attribute vec4 _tone; attribute vec3 paint; attribute vec3 l0; attribute vec3 l1; attribute vec3 l2; attribute vec3 l3; attribute vec3 l4; varying vec4 c; varying vec3 e; varying vec3 n; varying vec3 w;
        vec3 un(vec3 x) { x = min(x, 0.992); x *= x; return x / (1.0 - x); }
        void main() { vec3 q = normal * normal; e = q.x * un(normal.x > 0.0 ? l0 : l1) + q.z * un(normal.z < 0.0 ? l2 : l3) + q.y * (normal.y > 0.0 ? un(l4) : un(l4) * 0.12);
          c = vec4(_tone.a > 0.2 && _tone.a < 0.5 ? paint : _tone.rgb * _tone.rgb, _tone.a); vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0); w = p.xyz; n = mat3(modelMatrix) * mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * p; }`,
      fragmentShader: `varying vec4 c; varying vec3 e; varying vec3 n; varying vec3 w; ${AROUND}
        void main() { vec3 v = normalize(w - cameraPosition), m = normalize(n); if (dot(v, m) > 0.0) m = -m; float k = floor(c.a * 3.0 + 0.5), f = pow(1.0 - abs(dot(v, m)), 5.0);
          f = k == 0.0 ? 0.0 : k == 1.0 ? 0.05 + 0.75 * f : k == 2.0 ? 0.55 + 0.4 * f : 0.09 + 0.85 * f; gl_FragColor = vec4(mix(c.rgb * e, around(reflect(v, m)), f), 1.0);${END}}`,
    });
    // ивиците на нашата сграда са в една равнина със стената на апартамента: излизат на косъм пред нея, иначе ръбът трепти
    const own = Object.assign(solid(), { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -24 });
    return { car, own, solid: solid(), own_win: glass(false), own_rail: glass(true), win: glass(false), rail: glass(true), flat, leaf };
  }, [key]);
  useEffect(() => {
    let live = true;
    const done = () => live && setReady((n) => n + 1);
    mats.flat.uniforms.map.value = layer(`citypark_${key}_ground`, done);
    mats.leaf.uniforms.ground.value = mats.flat.uniforms.map.value;
    mats.leaf.uniforms.map.value = layer('citypark_sprites', done);
    for (const m of [mats.own_win, mats.own_rail, mats.win, mats.rail, mats.car]) for (const k of ['sky', 'bg', 'near'] as const) m.uniforms[k].value = layer(`citypark_${key}_${k}`, done);
    return () => { live = false; Object.values(mats).forEach((m) => m.dispose()); };
  }, [key, mats, gl]);
  for (const m of [mats.own, mats.own_win, mats.own_rail]) m.uniforms.top.value = cutaway ? 1 : 0;
  const parts = useMemo(() => {
    const out: { name: string; g: THREE.BufferGeometry; m: THREE.Matrix4 }[] = [];
    for (const n of ['own', 'solid', 'own_win', 'win', 'own_rail', 'rail']) {
      const o = nodes[n] as THREE.Mesh | undefined;
      if (!o?.geometry) continue;
      o.updateMatrix();
      out.push({ name: n, g: o.geometry, m: o.matrix.clone() });
    }
    return out;
  }, [nodes]);
  /** Близките коли са с пълен детайл, далечните и тези на телефон с около една трета. */
  const cars = useMemo(() => {
    const list = outside.cars as number[][], lit = (outside.carlight as Record<string, number[][]>)[key], near = (c: number[]) => !SMALL && Math.hypot(c[0] - EYE.x, c[1] - EYE.z) < 75;
    return (['car', 'car_lo'] as const).flatMap((n) => {
      const o = nodes[n] as THREE.Mesh | undefined, id = list.map((_, i) => i).filter((i) => near(list[i]) === (n === 'car'));
      if (!o?.geometry || !id.length || !lit) return [];
      o.updateMatrix();
      const g = o.geometry.clone(), m = new THREE.InstancedMesh(g, mats.car, id.length), p = new THREE.Matrix4();
      const put = (name: string, size: number, f: (i: number) => number[]) => g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(id.flatMap(f)), size));
      put('paint', 3, (i) => list[i].slice(7, 10));
      for (let k = 0; k < 5; k++) put(`l${k}`, 3, (i) => lit[i].slice(k * 3, k * 3 + 3).map((v) => v / 255));
      id.forEach((i, k) => { const [x, z, y, a, sx, sy, sz] = list[i]; m.setMatrixAt(k, p.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), new THREE.Vector3(sx, sz, sy)).multiply(o.matrix)); });
      m.frustumCulled = false; m.raycast = () => {};
      return [m];
    });
  }, [nodes, mats, key]);
  useEffect(() => () => cars.forEach((m) => { m.geometry.dispose(); m.dispose(); }), [cars]);
  /** Подът на етажа: в „Макет“ сградата е отрязана на нивото на апартамента; бетонът е на петна, с фуги през 6 m. */
  const deck = useMemo(() => new THREE.ShaderMaterial({
    uniforms: { tone: { value: new THREE.Color(key === 'night' ? '#16181c' : key === 'gold' ? '#a39a90' : '#a9a8a4') } }, side: THREE.DoubleSide, vertexShader: WORLD,
    fragmentShader: `uniform vec3 tone; varying vec3 w; ${NOISE} float line(float x) { float d = abs(fract(x / 6.0) - 0.5) * 6.0, k = fwidth(x); return smoothstep(2.985 - k, 2.985 + k, d); }
      void main() { vec3 g = vec3(w.x, 0.0, w.z); float n = noise(g * 0.35) * 0.5 + noise(g * 1.7) * 0.3 + noise(g * 9.0) * 0.2; gl_FragColor = vec4(tone * (0.8 + 0.4 * n) * (1.0 - 0.35 * max(line(w.x), line(w.z))), 1.0);${END}}`,
  }), [key]);
  useEffect(() => () => deck.dispose(), [deck]);
  const plate = useMemo(() => new THREE.ShapeGeometry(new THREE.Shape((outside.own as P2[]).map(([x, z]) => new THREE.Vector2(x, -z)))), []);
  const trees = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry(), t = outside.trees as number[][];
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(t.flatMap(([x, y, z, , s]) => [x, y, z, s])), 4));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(t.map((q) => q[3])), 1));
    g.instanceCount = t.length;
    return g;
  }, []);
  return (
    <group position={[0, -drop, 0]}>
      <mesh material={mats.flat} position={[site.ground[0], 0, site.ground[1]]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={-6} raycast={() => null}><planeGeometry args={[300, 300]} /></mesh>
      {parts.map((p) => <mesh key={p.name} geometry={p.g} matrix={p.m} matrixAutoUpdate={false} material={mats[p.name as 'own']} renderOrder={p.name.endsWith('rail') ? 1 : 0} raycast={() => null} />)}
      {cutaway && <mesh geometry={plate} position={[0, drop - 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null} material={deck} />}
      {cars.map((m, i) => <primitive key={i} object={m} />)}
      <mesh geometry={trees} material={mats.leaf} frustumCulled={false} raycast={() => null} />
    </group>
  );
}

export function CityPark({ hour, drop, cutaway }: { hour: number; drop: number; cutaway: boolean }) {
  const light = lightOf(hour), { camera } = useThree();
  const outer = () => Math.hypot(camera.position.x - 5.3, camera.position.z - 3.5) > NEAR || Math.abs(camera.position.y - EYE.y) > 3;
  const [far, setFar] = useState(outer);
  useFrame(() => { const f = outer(); if (f !== far) setFar(f); }, -1);
  return (
    <group name="citypark" userData={{ noExport: true, view: true }}>
      <View light={light} drop={drop} far={far} />
      {far && <Suspense fallback={null}><Block light={light} drop={drop} cutaway={cutaway} /></Suspense>}
    </group>
  );
}
