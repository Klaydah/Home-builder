import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Plan, WorldName } from '../types/plan';
import { M, centroid, pointInPolygon } from '../lib/geometry';
import { useActiveOf, useCurrentRoom } from '../state/live';
import type { GiResult } from '../gi/core';
import { giInput, lampItems } from '../gi/input';
import { isBalcony } from '../lib/balcony';
import { applyGi } from '../gi/shader';
import { showGlass } from './materials';
import { isNight, loadSky, sunAt, type Sky } from './worlds';

/** Слънцето: единствената светлина със сенки. Всичко останало идва от отразената светлина. */
export function Sun({ hour, world, center, big }: { hour: number; world: WorldName; center: THREE.Vector3; big: boolean }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const { dir, color, power } = sunAt(hour, world), [cx, cz] = [center.x, center.z];
  useEffect(() => {
    const l = light.current!;
    l.position.set(cx, 0, cz).addScaledVector(dir, 45);
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
  });
  const R = 17;
  return (
    <directionalLight key={String(big)} ref={light} castShadow color={color} intensity={power} shadow-mapSize={big ? [4096, 4096] : [2048, 2048]} shadow-bias={-0.0003} shadow-normalBias={0.02} shadow-radius={big ? 3 : 2}
      shadow-camera-left={-R} shadow-camera-right={R} shadow-camera-top={R} shadow-camera-bottom={-R} shadow-camera-far={110} />
  );
}

/** Баланс на бялото: сянката под синьо небе не бива да е тюркоазена. */
function neutral(low: Float32Array, k: number) {
  const out = new Float32Array(low.length);
  for (let i = 0; i < low.length; i += 3) { const l = low[i] * 0.3 + low[i + 1] * 0.6 + low[i + 2] * 0.1; for (let c = 0; c < 3; c++) out[i + c] = (low[i + c] * 0.55 + l * 0.45) * k; }
  return out;
}

const EXPOSURE = 2.75;
let worker: Worker | null = null, job = 0;

/**
 * Отразената светлина: при промяна на дома, часа или света помощният процес я преизчислява (1–5 s),
 * без да спира картината. После стаята се снима веднъж за отраженията по пода и стъклата.
 */
export function Light({ plan, world, hour, quality, inside }: { plan: Plan; world: WorldName; hour: number; quality: 'high' | 'fast'; inside: boolean }) {
  const { scene, gl } = useThree();
  const [sky, setSky] = useState<Sky | null>(null);
  const [res, setRes] = useState<GiResult | null>(null);
  const lampIds = useMemo(() => lampItems(plan).map((l) => l.id), [plan]), lit = useActiveOf(lampIds);
  const room = useCurrentRoom(), sun = sunAt(hour, world), exposure = useRef(1);

  useEffect(() => { let live = true; void loadSky(world).then((s) => live && setSky(s)); return () => void (live = false); }, [world]);

  useEffect(() => {
    if (!sky) return;
    scene.environmentIntensity = sun.day;
    const t = setTimeout(() => {
      worker ??= new Worker(new URL('../gi/worker.ts', import.meta.url), { type: 'module' });
      const id = ++job, low = neutral(sky.low, sun.day), e = sun.color.clone().multiplyScalar(sun.power);
      worker.onmessage = (m: MessageEvent<{ id: number; out: GiResult }>) => {
        if (m.data.id !== job) return;
        applyGi(m.data.out);
        setRes(m.data.out);
        if (import.meta.env.DEV) Object.assign(window, { __gi: m.data.out });
      };
      worker.postMessage({ id, input: giInput(plan, low, sun.dir, e, quality, isNight(hour), lit.split('|')) });
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, sky, hour, quality, lit]);

  // отражения: навън = небето, в стая = снимка на самата стая
  useEffect(() => {
    if (!sky) return;
    scene.environment = sky.env;
    const lvl = plan.levels[0], r = inside ? lvl.rooms.find((x) => x.id === room) : undefined;
    if (!r || isBalcony(r) || !res) return;
    const c = r.label_at ?? centroid(r.polygon);
    let out: THREE.WebGLRenderTarget | null = null;
    const shoot = () => {
      const cube = new THREE.WebGLCubeRenderTarget(quality === 'high' ? 256 : 128, { type: THREE.HalfFloatType });
      const cam = new THREE.CubeCamera(0.05, 700, cube);
      cam.position.set(M(c[0]), M(lvl.elevation ?? 0) + 1.35, M(c[1]));
      const auto = gl.autoClear;
      showGlass(false); // пречупването би рисувало сцената още 6 пъти
      gl.autoClear = true;
      cam.update(gl, scene);
      showGlass(true);
      gl.autoClear = auto;
      const pm = new THREE.PMREMGenerator(gl), next = pm.fromCubemap(cube.texture);
      pm.dispose();
      cube.dispose();
      scene.environment = next.texture;
      scene.environmentIntensity = 1;
      out?.dispose();
      out = next;
    };
    const t = [setTimeout(shoot, 80), setTimeout(shoot, 2500)]; // второ, когато всички модели са заредени
    return () => { t.forEach(clearTimeout); scene.environment = sky.env; scene.environmentIntensity = sun.day; out?.dispose(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, res, room, inside, quality]);

  /** средната светлина във всяка стая на височината на очите */
  const rooms = useMemo(() => {
    if (!res) return null;
    const out = new Map<string, number>(), k = Math.round((M(plan.levels[0].elevation ?? 0) + 1.4 - res.origin[1]) / res.step);
    for (const r of plan.levels[0].rooms) {
      let s = 0, c = 0;
      for (let z = 0; z < res.n[2]; z++) for (let x = 0; x < res.n[0]; x++) {
        const v = res.lum[(z * res.n[1] + k) * res.n[0] + x];
        if (v > 0 && pointInPolygon([(res.origin[0] + x * res.step) * 100, (res.origin[2] + z * res.step) * 100], r.polygon)) { s += Math.min(v, 1.5); c++; }
      }
      if (c) out.set(r.id, s / c);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res]);

  // окото свиква с тъмното: експозицията следва светлината около камерата
  useFrame((_, dt) => {
    const e = rooms && room ? rooms.get(room) : undefined;
    const to = e && inside ? THREE.MathUtils.clamp(EXPOSURE / Math.pow(Math.max(e, 0.02), 0.85), 1.2, 16) : Math.min(1.55 / Math.pow(sun.day, 0.6), 8 - 3 * sun.night);
    if (import.meta.env.DEV) Object.assign(window, { __exp: [to, e] });
    exposure.current += (to - exposure.current) * Math.min(1, dt * 2.2);
    gl.toneMappingExposure = exposure.current;
  });
  return null;
}
