import * as THREE from 'three';
import { PhysicalSpotLight, WebGLPathTracer } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Plan } from '../types/plan';
import { worldOf } from '../lib/project';
import { M, pointInPolygon } from '../lib/geometry';
import { loadSky } from './worlds';
import { copyScene, getHandle } from './exportGlb';

/**
 * Режим „Фото“: истинско трасиране на лъчи върху видеокартата, в самия браузър.
 * Светлината се отразява от стените, както в Blender Cycles; картината се изчиства с всяка проба.
 * Работи върху копие на сцената, за да не пипа живите материали.
 */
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

/** City Park не е в копието на сцената: снима се от мястото на камерата и става фон. Стаите не пречат, скриват се за миг. */
function viewFrom(h: NonNullable<ReturnType<typeof getHandle>>, W = 3072): THREE.DataTexture | null {
  const park = h.scene.getObjectByName('citypark'), sky = h.scene.getObjectByName('backdrop'), gl = h.gl;
  if (!park || !sky) return null;
  const keep = new Set<THREE.Object3D>([park, sky]), hidden: THREE.Object3D[] = [], dim: [THREE.IUniform, unknown][] = [];
  for (const x of [park, sky]) x.traverseAncestors((a) => void keep.add(a));
  const hide = (x: THREE.Object3D) => { for (const c of x.children) if (c === park || c === sky) continue; else if (keep.has(c)) hide(c); else if (c.visible) { c.visible = false; hidden.push(c); } };
  hide(h.scene);
  for (const x of [park, sky])
    x.traverse((o) => {
      const u = ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
      if (u?.k) { dim.push([u.k, u.k.value]); u.k.value = 1; }
      if (u?.tint && u.eye) { dim.push([u.tint, (u.tint.value as THREE.Color).clone()]); u.tint.value = new THREE.Color(1, 1, 1); }
    });
  const cube = new THREE.WebGLCubeRenderTarget(1536, { type: THREE.HalfFloatType }), cam = new THREE.CubeCamera(0.05, 900, cube), auto = gl.autoClear;
  h.camera.getWorldPosition(cam.position);
  gl.autoClear = true;
  cam.update(gl, h.scene);
  gl.autoClear = auto;
  hidden.forEach((x) => (x.visible = true));
  dim.forEach(([u, v]) => (u.value = v));
  const flat = new THREE.WebGLRenderTarget(W, W / 2, { type: THREE.HalfFloatType }), quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { map: { value: cube.texture } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 q; void main() { q = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform samplerCube map; varying vec2 q; void main() { float a = (q.x - 0.5) * 6.2831853, e = (q.y - 0.5) * 3.14159265; gl_FragColor = vec4(min(textureCube(map, vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e))).rgb, vec3(60.0)), 1.0); }',
  })), was = gl.getRenderTarget(), data = new Uint16Array(W * W * 2);
  gl.setRenderTarget(flat);
  quad.render(gl);
  gl.readRenderTargetPixels(flat, 0, 0, W, W / 2, data);
  gl.setRenderTarget(was);
  (quad.material as THREE.Material).dispose();
  quad.dispose(); flat.dispose(); cube.dispose();
  const t = new THREE.DataTexture(data, W, W / 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** прозирното перде е плат, не матирано стъкло: през дупките му се вижда гледката */
const isGlass = (m: THREE.MeshPhysicalMaterial) => !(m.defines && 'GI_SHEER' in m.defines) && (m.transmission > 0 || (m.transparent && m.opacity < 0.7));

/**
 * Библиотеката брои по един материал на мрежа. Мрежа с няколко материала измества всички след нея
 * (сивата хавлия става оранжева), затова тя се разделя на мрежи с по един.
 */
function split(mesh: THREE.Mesh) {
  const all = mesh.material as THREE.Material[], g = mesh.geometry, n = g.index?.count ?? g.attributes.position.count;
  const parts = all.map((material, k) => {
    const index: number[] = [];
    for (const r of g.groups) if (r.materialIndex === k) for (let i = r.start; i < Math.min(n, r.start + r.count); i++) index.push(g.index ? g.index.getX(i) : i);
    const p = new THREE.BufferGeometry();
    for (const name in g.attributes) p.setAttribute(name, g.attributes[name]);
    p.setIndex(index);
    return { p, material, size: index.length };
  }).filter((x) => x.size);
  const [first, ...rest] = parts.length ? parts : [{ p: g, material: all[0] }];
  mesh.geometry = first.p;
  mesh.material = first.material;
  for (const { p, material } of rest) { const m = new THREE.Mesh(p, material); m.userData.slice = true; mesh.add(m); }
}

export async function startPhoto(canvas: HTMLCanvasElement, o: PhotoOptions) {
  const h = getHandle();
  if (!h) throw new Error('Няма отворена 3D сцена');
  const scene = new THREE.Scene();
  const copy = copyScene({ pose: true });
  // снимка отвътре: дърветата са милиони триъгълници, а през прозореца се вижда панорамата
  const eye = h.camera.position, indoors = o.plan.levels[0].rooms.some((r) => pointInPolygon([eye.x * 100, eye.z * 100], r.polygon));
  if (indoors) {
    const far: THREE.Object3D[] = [];
    copy.traverse((x) => { if (/^item:(tree|shrub|fern|dandelion|boulder|rock)/.test(x.name)) far.push(x); });
    far.forEach((x) => x.removeFromParent());
  }
  scene.add(copy);
  const { env } = await loadSky(worldOf(o.plan.property));
  const sky = env.clone();
  sky.needsUpdate = true;
  scene.environment = scene.background = sky;
  scene.environmentIntensity = 1.3;
  scene.backgroundIntensity = 0.75;
  const view = worldOf(o.plan.property) === 'citypark' ? viewFrom(h) : null;
  if (view) { scene.background = view; scene.backgroundIntensity = Math.min(1, 3.4 / o.exposure); }
  portals(o.plan).forEach((p) => scene.add(p));

  // материалите се клонират: стъклото пуска слънцето, помощното светене на тавана се маха
  const seen = new Map<THREE.Material, THREE.Material>();
  const adapt = (src: THREE.Material) => {
    const hit = seen.get(src);
    if (hit) return hit;
    const m = src.clone() as THREE.MeshPhysicalMaterial & { castShadow?: boolean };
    if (isGlass(m)) {
      if (m.blending === THREE.CustomBlending) { m.color.set('#f4faf9'); m.blending = THREE.NormalBlending; } // прозрачното стъкло в сайта е само отблясък
      m.transmission = 1;
      m.thickness = 0;
      m.opacity = 1;
      m.transparent = false;
      m.roughness = Math.min(m.roughness, 0.5);
      m.castShadow = false;
      m.side = THREE.DoubleSide;
    }
    m.aoMap = null; // сенките в ъглите ги смятат самите лъчи; спестява текстури
    if (m.emissiveIntensity && m.emissiveIntensity < 0.4) m.emissiveIntensity = 0;
    seen.set(src, m);
    return m;
  };
  const meshes: THREE.Mesh[] = [];
  scene.traverse((x) => void ((x as THREE.Mesh).isMesh && meshes.push(x as THREE.Mesh)));
  for (const mesh of meshes) {
    if (Array.isArray(mesh.material)) split(mesh);
    mesh.material = adapt(mesh.material as THREE.Material);
    for (const c of mesh.children) if (c.userData.slice) (c as THREE.Mesh).material = adapt((c as THREE.Mesh).material as THREE.Material);
  }

  // слънцето и включените лампи
  h.scene.updateMatrixWorld(true);
  h.scene.traverse((x) => {
    if (x.name === 'lamp-disc') {
      const c = new THREE.PointLight('#ffe3bd', 4, 0, 2);
      x.getWorldPosition(c.position);
      c.position.y -= 0.15;
      scene.add(c);
      return;
    }
    const l = x as THREE.Light;
    if (!l.isLight || l.name === 'helper') return;
    if ((l as THREE.DirectionalLight).isDirectionalLight) {
      const d = l as THREE.DirectionalLight, c = new THREE.DirectionalLight(d.color, d.intensity * 1.6);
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
    /** Колко светла е картината: средата от осреднени квадратчета, за да не я заблуди нито шумът, нито лампата. */
    level: () => {
      const t = (pt as unknown as { target: THREE.WebGLRenderTarget }).target, cols = 24, rows = 14, bw = Math.floor(t.width / cols), bh = Math.min(6, Math.floor(t.height / rows)), row = new Float32Array(bw * cols * bh * 4), all: number[] = [];
      for (let r = 0; r < rows; r++) {
        gl.readRenderTargetPixels(t, 0, Math.floor(((r + 0.5) * t.height) / rows - bh / 2), bw * cols, bh, row);
        for (let c = 0; c < cols; c++) {
          let sum = 0;
          for (let y = 0; y < bh; y++) for (let x = c * bw; x < (c + 1) * bw; x++) { const k = (y * bw * cols + x) * 4; sum += Math.min(4, row[k] * 0.3 + row[k + 1] * 0.6 + row[k + 2] * 0.1); }
          all.push(sum / (bw * bh));
        }
      }
      return all.sort((a, b) => a - b)[all.length >> 1];
    },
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
      view?.dispose();
      seen.forEach((m) => m.dispose());
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
