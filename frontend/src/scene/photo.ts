import * as THREE from 'three';
import { PhysicalSpotLight, WebGLPathTracer } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import type { Plan, WorldName } from '../types/plan';
import { worldOf } from '../lib/project';
import { M, pointInPolygon } from '../lib/geometry';
import { copyScene, getHandle } from './exportGlb';

/**
 * Режим „Фото“: истинско трасиране на лъчи върху видеокартата, в самия браузър.
 * Светлината се отразява от стените, както в Blender Cycles; картината се изчиства с всяка проба.
 * Работи върху копие на сцената, за да не пипа живите материали.
 */
/** Истинска снимка на небето и околността (CC0) според света. */
const SKY: Record<WorldName, () => Promise<{ default: string }>> = {
  city: () => import('@pmndrs/assets/hdri/city.exr'),
  forest: () => import('@pmndrs/assets/hdri/forest.exr'),
  mountain: () => import('@pmndrs/assets/hdri/forest.exr'),
  beach: () => import('@pmndrs/assets/hdri/sky.exr'),
  field: () => import('@pmndrs/assets/hdri/park.exr'),
  suburb: () => import('@pmndrs/assets/hdri/park.exr'),
};

/**
 * Светлинни портали: мек прожектор пред всеки прозорец, насочен навътре.
 * Лъчите намират прозореца веднага, вместо случайно, и стаята се изчиства десетки пъти по-бързо.
 */
function portals(plan: Plan): THREE.Object3D[] {
  const out: THREE.Object3D[] = [], l = plan.levels[0], fy = M(l.elevation ?? 0);
  for (const w of l.walls) {
    if (w.type !== 'exterior') continue;
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, ux = (w.end[0] - w.start[0]) / L, uz = (w.end[1] - w.start[1]) / L;
    for (const o of w.openings ?? []) {
      if (o.type === 'door' || o.type === 'entrance') continue;
      const m = o.offset + o.width / 2, cx = w.start[0] + ux * m, cz = w.start[1] + uz * m;
      const s = l.rooms.some((r) => pointInPolygon([cx - uz * 40, cz + ux * 40], r.polygon)) ? 1 : -1;
      const n = [-uz * s, ux * s], y = fy + M((o.sill ?? 0) + o.height / 2), W = M(o.width), H = M(o.height);
      const p = new PhysicalSpotLight('#e4eefb', W * H * 5, 0, Math.PI * 0.42, 1, 2);
      p.radius = Math.min(W, H) * 0.45;
      p.position.set(M(cx) - n[0] * 0.35, y + 0.15, M(cz) - n[1] * 0.35);
      p.target.position.set(M(cx) + n[0] * 2, y - 0.55, M(cz) + n[1] * 2);
      out.push(p, p.target);
    }
  }
  return out;
}

export interface PhotoOptions {
  plan: Plan;
  width: number;
  height: number;
  /** горна граница на текстурите: 1024 за 6 GB видеопамет, 512 за телефон */
  textures: number;
  bounces: number;
  exposure: number;
  onReady?: () => void;
}

/** Маха единичните ярки точки и изглажда шума, като спира на ръбовете. strength 0 = суровата картина. */
const cleaner = () =>
  new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { map: { value: null }, px: { value: new THREE.Vector2() }, strength: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      uniform sampler2D map; uniform vec2 px; uniform float strength; varying vec2 vUv;
      float lum(vec3 c) { return dot(c, vec3(0.3, 0.6, 0.1)); }
      vec3 enc(vec3 c) { return pow(c / (1.0 + c), vec3(0.45)); }
      vec3 at(vec2 o) { return max(texture2D(map, vUv + o * px).rgb, 0.0); }
      void main() {
        vec3 c = at(vec2(0.0)), sum = vec3(0.0); float a = 0.0, b = 0.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          if (x == 0 && y == 0) continue;
          vec3 s = at(vec2(x, y)); float l = lum(s); sum += s;
          if (l > a) { b = a; a = l; } else if (l > b) b = l;
        }
        // точка, по-ярка от почти всичките си съседи: взима средното (без най-яркия съсед)
        vec3 mean = min(sum / 8.0, vec3(b));
        if (lum(c) > b * 1.15 + 0.01) c = mix(c, mean, min(1.0, strength * 2.0));
        vec3 e = enc(mix(c, mean, 0.5 * strength)), acc = c; float w = 1.0, range = 0.02 + 0.11 * strength;
        for (int y = -4; y <= 4; y++) for (int x = -4; x <= 4; x++) {
          vec3 s = min(at(vec2(x, y)), vec3(b * 1.4 + 0.02)); vec3 d = enc(s) - e;
          float k = exp(-float(x * x + y * y) / 12.0 - dot(d, d) / (range * range)) * strength;
          acc += s * k; w += k;
        }
        gl_FragColor = vec4(acc / w, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

const isGlass = (m: THREE.MeshPhysicalMaterial) => m.transmission > 0 || (m.transparent && m.opacity < 0.7);

export async function startPhoto(canvas: HTMLCanvasElement, o: PhotoOptions) {
  const h = getHandle();
  if (!h) throw new Error('Няма отворена 3D сцена');
  const scene = new THREE.Scene();
  scene.add(copyScene({ pose: true }));
  const sky = await new EXRLoader().setDataType(THREE.FloatType).loadAsync((await SKY[worldOf(o.plan.property)]()).default);
  // слънцето е отделна светлина; без таван на яркостта няколко пиксела от снимката стават бели точки по стените
  const px = sky.image.data as unknown as Float32Array;
  for (let i = 0; i < px.length; i += 4) {
    const k = Math.max(px[i], px[i + 1], px[i + 2]);
    if (k > 3) for (let c = 0; c < 3; c++) px[i + c] *= 3 / k;
  }
  sky.needsUpdate = true;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = scene.background = sky;
  scene.environmentIntensity = 1.3;
  scene.backgroundIntensity = 0.75;
  portals(o.plan).forEach((p) => scene.add(p));

  // материалите се клонират: стъклото пуска слънцето, помощното светене на тавана се маха
  const seen = new Map<THREE.Material, THREE.Material>();
  const adapt = (src: THREE.Material) => {
    const hit = seen.get(src);
    if (hit) return hit;
    const m = src.clone() as THREE.MeshPhysicalMaterial & { castShadow?: boolean };
    if (isGlass(m)) {
      m.transmission = 1;
      m.thickness = 0;
      m.opacity = 1;
      m.transparent = false;
      m.roughness = Math.min(m.roughness, 0.5);
      m.castShadow = false;
      m.side = THREE.DoubleSide;
    }
    if (m.emissiveIntensity && m.emissiveIntensity < 0.4) m.emissiveIntensity = 0;
    seen.set(src, m);
    return m;
  };
  scene.traverse((x) => {
    const mesh = x as THREE.Mesh;
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(adapt) : adapt(mesh.material);
  });

  // слънцето и включените лампи
  h.scene.updateMatrixWorld(true);
  h.scene.traverse((x) => {
    const l = x as THREE.Light;
    if (!l.isLight || l.name === 'helper') return;
    if ((l as THREE.DirectionalLight).isDirectionalLight) {
      const d = l as THREE.DirectionalLight, c = new THREE.DirectionalLight(d.color, d.intensity * 3);
      d.getWorldPosition(c.position);
      d.target.getWorldPosition(c.target.position);
      scene.add(c, c.target);
    } else if ((l as THREE.PointLight).isPointLight) {
      const p = l as THREE.PointLight, c = new THREE.PointLight(p.color, p.intensity, 0, 2);
      p.getWorldPosition(c.position);
      scene.add(c);
    }
  });

  const cam = (h.camera as THREE.PerspectiveCamera).clone();
  cam.aspect = o.width / o.height;
  cam.updateProjectionMatrix();
  const gl = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  gl.setPixelRatio(1);
  gl.setSize(o.width, o.height, false);
  gl.toneMapping = THREE.AgXToneMapping;
  gl.toneMappingExposure = o.exposure;
  const pt = new WebGLPathTracer(gl);
  pt.bounces = o.bounces;
  pt.transmissiveBounces = 6;
  pt.filterGlossyFactor = 1;
  pt.textureSize.set(o.textures, o.textures);
  pt.tiles.set(3, 3); // на парчета, за да не „замръзне“ лаптопът
  pt.rasterizeScene = false;
  pt.minSamples = 1;
  pt.renderDelay = 0;
  pt.fadeDuration = 0;
  // изглаждане, което отслабва с пробите: накрая остава само трасираната картина
  const clean = cleaner();
  const quad = new FullScreenQuad(clean);
  pt.renderToCanvasCallback = (target, renderer) => {
    const auto = renderer.autoClear;
    clean.uniforms.map.value = target.texture;
    clean.uniforms.px.value.set(1 / target.width, 1 / target.height);
    clean.uniforms.strength.value = Math.min(1, 9 / Math.sqrt(Math.max(1, pt.samples)));
    renderer.autoClear = false;
    quad.render(renderer);
    renderer.autoClear = auto;
  };
  pt.setScene(scene, cam);
  o.onReady?.();

  return {
    step: () => pt.renderSample(),
    samples: () => Math.floor(pt.samples),
    exposure: (v: number) => void (gl.toneMappingExposure = v),
    stop: () => {
      // dispose() в тази версия на библиотеката хвърля грешка; картата се освобождава от forceContextLoss по-долу
      try {
        pt.dispose();
      } catch {
        /* известен дефект на 0.0.23 */
      }
      quad.dispose();
      clean.dispose();
      sky.dispose();
      seen.forEach((m) => m.dispose());
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
