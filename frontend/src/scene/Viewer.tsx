import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Plan } from '../types/plan';
import { M, planBounds, polygonAreaM2 } from '../lib/geometry';
import { Walls } from './Walls';
import { Floors } from './Floors';
import { Items } from './Items';
import { Site } from './Site';

export type ViewName = 'cut' | 'full' | 'top' | 'yard';

export interface Layers {
  furniture: boolean;
  labels: boolean;
  yard: boolean;
}

interface Props {
  plan: Plan;
  view: ViewName;
  layers: Layers;
  sunHour: number;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** Височина на рязане на стените (cm) за всеки изглед; null = цели стени. */
const CUT: Record<ViewName, number | null> = { cut: 105, full: null, top: 105, yard: null };

function viewPose(view: ViewName, c: THREE.Vector3, s: number) {
  switch (view) {
    case 'cut': return { p: new THREE.Vector3(c.x - 0.6 * s, 1.1 * s, c.z + 1.0 * s), t: c.clone() };
    case 'full': return { p: new THREE.Vector3(c.x - 1.0 * s, 0.9 * s, c.z + 1.3 * s), t: c.clone().setY(0.8) };
    case 'top': return { p: new THREE.Vector3(c.x, 2.1 * s, c.z + 0.01), t: c.clone() };
    case 'yard': return { p: new THREE.Vector3(c.x - 0.9 * s, 0.3 * s, c.z + 1.6 * s), t: c.clone().setY(1) };
  }
}

function CameraRig({ view, center, size }: { view: ViewName; center: THREE.Vector3; size: number }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const tween = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; start: number } | null>(null);
  const first = useRef(true);
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const ctl = controls.current;
    if (!ctl) return;
    const { p, t } = viewPose(view, center, size);
    if (first.current || reduce) {
      camera.position.copy(p);
      ctl.target.copy(t);
      ctl.update();
      first.current = false;
      tween.current = null;
    } else {
      tween.current = { p0: camera.position.clone(), t0: ctl.target.clone(), p1: p, t1: t, start: performance.now() };
    }
  }, [view, center, size, camera, reduce]);

  useFrame(() => {
    const tw = tween.current, ctl = controls.current;
    if (!tw || !ctl) return;
    const k = Math.min(1, (performance.now() - tw.start) / 850);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    camera.position.lerpVectors(tw.p0, tw.p1, e);
    ctl.target.lerpVectors(tw.t0, tw.t1, e);
    ctl.update();
    if (k === 1) tween.current = null;
  });

  return <OrbitControls ref={controls} makeDefault enableDamping maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={size * 5} />;
}

function Sun({ hour, center }: { hour: number; center: THREE.Vector3 }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const { scene } = useThree();
  useEffect(() => {
    const l = light.current, h = hemi.current;
    if (!l || !h) return;
    const f = (hour - 6) / 14;
    const el = Math.max(0.06, Math.sin(Math.PI * f) * 1.1);
    const az = Math.PI * f;
    const s = Math.sin(el);
    l.position.set(center.x - Math.cos(az) * 30 * Math.cos(el), 30 * s, center.z + 14 * Math.cos(el) + 6);
    l.target.position.copy(center);
    l.target.updateMatrixWorld();
    l.color.set('#ffa25c').lerp(new THREE.Color('#fff6e8'), Math.min(1, s * 1.3));
    l.intensity = 0.9 + 1.9 * s;
    h.intensity = 0.4 + 0.5 * s;
    const sky = new THREE.Color('#f2c9a6').lerp(new THREE.Color('#bfd9f2'), Math.min(1, s * 1.4));
    scene.background = sky;
    scene.fog = new THREE.Fog(sky, 45, 110);
  }, [hour, center, scene]);
  return (
    <>
      <hemisphereLight ref={hemi} args={['#ffffff', '#7d8f5c', 0.6]} />
      <directionalLight
        ref={light}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-far={100}
      />
    </>
  );
}

function Label({ position, title, sub }: { position: [number, number, number]; title: string; sub?: string }) {
  return (
    <Html position={position} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="lb">
        {title}
        {sub && <small>{sub}</small>}
      </div>
    </Html>
  );
}

export function Viewer({ plan, view, layers, sunHour, selectedId, onSelect }: Props) {
  const { center, size } = useMemo(() => {
    const b = planBounds(plan);
    return { center: new THREE.Vector3(M(b.cx), 0, M(b.cy)), size: M(b.size) };
  }, [plan]);
  const cut = CUT[view];

  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ fov: 45, near: 0.1, far: 400 }}
      gl={{ antialias: true }}
      onPointerMissed={() => onSelect(null)}
    >
      <Sun hour={sunHour} center={center} />
      <CameraRig view={view} center={center} size={size} />

      {plan.levels.map((lvl) => {
        const floorY = M(lvl.elevation ?? 0);
        return (
          <group key={lvl.id}>
            <Floors level={lvl} />
            <Walls level={lvl} cutHeight={cut} />
            {layers.furniture && <Items items={lvl.items ?? []} floorY={floorY} selectedId={selectedId} onSelect={onSelect} />}
            {/* етикетите на стаите само при срязани стени: иначе „светят“ през тях */}
            {layers.labels && cut !== null &&
              lvl.rooms.map((r) => {
                const at = r.label_at ?? r.polygon[0];
                const area = r.area_plan_m2 != null ? r.area_plan_m2.toFixed(2) : '≈' + polygonAreaM2(r.polygon).toFixed(1);
                return <Label key={r.id} position={[M(at[0]), floorY + 0.3, M(at[1])]} title={r.name} sub={area + ' m²'} />;
              })}
          </group>
        );
      })}

      {plan.site && (
        <>
          <Site site={plan.site} center={[center.x, center.z]} showGrass={layers.yard} />
          {layers.yard && <Items items={plan.site.items ?? []} floorY={M(plan.levels[0].elevation ?? 0)} selectedId={selectedId} onSelect={onSelect} />}
          {layers.labels &&
            (plan.site.surfaces ?? [])
              .filter((s) => s.name && s.label_at)
              .map((s) => <Label key={s.id} position={[M(s.label_at![0]), M(s.height ?? 0) + 0.3, M(s.label_at![1])]} title={s.name!} />)}
        </>
      )}
    </Canvas>
  );
}
