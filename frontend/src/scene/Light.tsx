import { useEffect, useMemo, useRef, useState } from 'react';
import { useProgress } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Plan, Room, WorldName } from '../types/plan';
import { M, centroid, pointInPolygon } from '../lib/geometry';
import { useActiveOf, useCurrentRoom } from '../state/live';
import type { GiResult } from '../gi/core';
import { giInput, lampItems } from '../gi/input';
import { averageColor } from '../materials/library';
import { isBalcony } from '../lib/balcony';
import { cancelGi, runGi } from '../gi/run';
import { shapes } from '../gi/shapes';
import { applyGi, reflectRoom } from '../gi/shader';
import { restMirrors } from './Mirror';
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

const EXPOSURE = 1.6;
/** Колко светла е стаята като боя: тъмните плочки искат по-дълга експозиция от светлите стени. */
function shade(r: Room) {
  const w = r.wall_material ? averageColor(r.wall_material) : new THREE.Color(r.wall_color ?? '#efece5').toArray();
  return w[0] * 0.3 + w[1] * 0.6 + w[2] * 0.1;
}

/**
 * Отразената светлина: при промяна на дома, часа или света помощни процеси я преизчисляват, без да спират картината.
 * Първо по груби кутии (1–5 s), а когато моделите се заредят, по истинските форми на всеки 10 cm (още 5–20 s).
 * После стаята се снима веднъж за отраженията по пода и стъклата.
 */
export function Light({ plan, world, hour, quality, inside }: { plan: Plan; world: WorldName; hour: number; quality: 'high' | 'fast'; inside: boolean }) {
  const { scene, gl } = useThree();
  const [sky, setSky] = useState<Sky | null>(null);
  const [res, setRes] = useState<GiResult | null>(null);
  const lampIds = useMemo(() => lampItems(plan).map((l) => l.id), [plan]), lit = useActiveOf(lampIds);
  const room = useCurrentRoom(), sun = sunAt(hour, world), exposure = useRef(1), gi = useRef(false), shot = useRef<THREE.WebGLRenderTarget | null>(null);

  useEffect(() => { let live = true; void loadSky(world).then((s) => live && setSky(s)); return () => void (live = false); }, [world]);

  useEffect(() => {
    if (!sky) return;
    scene.environmentIntensity = sun.day;
    let t = 0, calm = 0;
    const run = (real: boolean) => {
      const low = neutral(sky.low, sun.day), e = sun.color.clone().multiplyScalar(sun.power), input = giInput(plan, low, sun.dir, e, quality, isNight(hour), lit.split('|'), real);
      if (real) input.vox = shapes(scene, input);
      runGi(input, (out, fine) => {
        applyGi(out);
        setRes(out);
        if (import.meta.env.DEV) Object.assign(window, { __gi: out, __fine: fine });
      });
    };
    /** чака моделите: две проверки подред без нищо за сваляне */
    const wait = () => { calm = useProgress.getState().active ? 0 : calm + 1; if (calm > 1) run(true); else t = window.setTimeout(wait, 350); };
    t = window.setTimeout(() => {
      if (quality === 'high' && !useProgress.getState().active && gi.current) return run(true);
      run(false);
      gi.current = true;
      if (quality === 'high') wait();
    }, 250);
    return () => { clearTimeout(t); cancelGi(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, sky, hour, quality, lit]);

  /** средната светлина във всяка стая на височината на очите */
  const rooms = useMemo(() => {
    if (!res) return null;
    const out = new Map<string, number>(), fy = M(plan.levels[0].elevation ?? 0), ks = [0.7, 1.4, 2.1].map((h) => Math.round((fy + h - res.origin[1]) / res.step));
    for (const r of plan.levels[0].rooms) {
      let s = 0, c = 0; // средно по логаритъм, както мери истински фотоапарат: едно ярко петно не затъмнява стаята
      for (let z = 0; z < res.n[2]; z++) for (let x = 0; x < res.n[0]; x++) {
        if (!pointInPolygon([(res.origin[0] + x * res.step) * 100, (res.origin[2] + z * res.step) * 100], r.polygon)) continue;
        for (const k of ks) { const v = res.lum[(z * res.n[1] + k) * res.n[0] + x]; if (v > 0) { s += Math.log(v); c++; } }
      }
      if (c) out.set(r.id, Math.exp(s / c));
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res]);

  // отражения: навън = небето, в стая = снимка на самата стая
  useEffect(() => {
    if (!sky) return;
    const lvl = plan.levels[0], r = inside ? lvl.rooms.find((x) => x.id === room) : undefined;
    if (!r || isBalcony(r) || !res) { reflectRoom(null); scene.environment = sky.env; scene.environmentIntensity = sun.day; return; }
    const c = r.label_at ?? centroid(r.polygon), fy = M(lvl.elevation ?? 0), xs = r.polygon.map((p) => M(p[0])), zs = r.polygon.map((p) => M(p[1]));
    const shoot = () => {
      const cube = new THREE.WebGLCubeRenderTarget(quality === 'high' ? 512 : 128, { type: THREE.HalfFloatType });
      const cam = new THREE.CubeCamera(0.05, 700, cube);
      cam.position.set(M(c[0]), M(lvl.elevation ?? 0) + 1.35, M(c[1]));
      const auto = gl.autoClear;
      showGlass(false); // пречупването би рисувало сцената още 6 пъти
      restMirrors(true);
      reflectRoom(null);
      gl.autoClear = true;
      cam.update(gl, scene);
      showGlass(true);
      restMirrors(false);
      gl.autoClear = auto;
      const pm = new THREE.PMREMGenerator(gl), next = pm.fromCubemap(cube.texture);
      pm.dispose();
      cube.dispose();
      scene.environment = next.texture;
      scene.environmentIntensity = 1;
      shot.current?.dispose();
      shot.current = next;
      reflectRoom({ min: [Math.min(...xs), fy, Math.min(...zs)], max: [Math.max(...xs), fy + M(lvl.ceiling_height), Math.max(...zs)], eye: cam.position.toArray(), mean: rooms?.get(r.id) ?? 0 });
    };
    const t = [setTimeout(shoot, 80), setTimeout(shoot, 2500)]; // второ, когато всички модели са заредени
    return () => t.forEach(clearTimeout); // старата снимка остава, докато новата е готова: без син проблясък на прага
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, res, room, inside, quality]);

  if (import.meta.env.DEV) Object.assign(window, { __room: room });
  // окото свиква с тъмното: експозицията следва светлината около камерата
  useFrame((_, dt) => {
    const e = rooms && room ? rooms.get(room) : undefined, here = e ? plan.levels[0].rooms.find((x) => x.id === room) : undefined;
    const to = e && here && inside ? THREE.MathUtils.clamp(EXPOSURE / Math.pow(Math.max(e, 0.02) * (0.05 + shade(here)), 0.55), 1.2, 16) : Math.min(1.55 / Math.pow(sun.day, 0.6), 8 - 3 * sun.night);
    if (import.meta.env.DEV) Object.assign(window, { __exp: [to, e] });
    exposure.current += (to - exposure.current) * Math.min(1, dt * 2.2);
    gl.toneMappingExposure = exposure.current;
  });
  return null;
}
