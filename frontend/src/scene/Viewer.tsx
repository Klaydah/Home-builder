import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Html, OrbitControls, Sky } from '@react-three/drei';
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import park from '@pmndrs/assets/hdri/park.exr';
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

export type Selection = { kind: 'item' | 'room' | 'surface'; id: string } | null;

/** Качество на картината: „високо“ добавя ambient occlusion (контактни сенки в ъглите и под мебелите). */
export type Quality = 'high' | 'fast';

interface Props {
  plan: Plan;
  view: ViewName;
  layers: Layers;
  sunHour: number;
  quality: Quality;
  selection: Selection;
  onSelect: (s: Selection) => void;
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
  const sunDir = useMemo(() => {
    const f = (hour - 6) / 14;
    const el = Math.max(0.06, Math.sin(Math.PI * f) * 1.1);
    const az = Math.PI * f;
    return new THREE.Vector3(-Math.cos(az) * Math.cos(el), Math.sin(el), 0.47 * Math.cos(el) + 0.2).normalize();
  }, [hour]);
  useEffect(() => {
    const l = light.current, h = hemi.current;
    if (!l || !h) return;
    const f = (hour - 6) / 14;
    const el = Math.max(0.06, Math.sin(Math.PI * f) * 1.1);
    const s = Math.sin(el);
    l.position.copy(center).addScaledVector(sunDir, 35);
    l.target.position.copy(center);
    l.target.updateMatrixWorld();
    l.color.set('#ffa25c').lerp(new THREE.Color('#fff6e8'), Math.min(1, s * 1.3));
    l.intensity = 0.6 + 2.2 * s;
    h.intensity = 0.1 + 0.25 * s;
    const haze = new THREE.Color('#f0d2b4').lerp(new THREE.Color('#cfe0ee'), Math.min(1, s * 1.4));
    scene.fog = new THREE.Fog(haze, 40, 95);
  }, [hour, center, scene, sunDir]);
  return (
    <>
      {/* атмосферно небе (Rayleigh/Mie разсейване), синхронизирано със слънцето */}
      <Sky distance={4500} sunPosition={sunDir.toArray()} turbidity={4} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.85} />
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

export function Viewer({ plan, view, layers, sunHour, quality, selection, onSelect }: Props) {
  const selectedId = selection?.kind === 'item' ? selection.id : null;
  const pickItem = (id: string | null) => onSelect(id ? { kind: 'item', id } : null);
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
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      onPointerMissed={() => onSelect(null)}
    >
      {/* HDRI (CC0, Poly Haven през @pmndrs/assets): мека светлина от небето и отражения */}
      <Environment files={park} environmentIntensity={0.9} />
      <Sun hour={sunHour} center={center} />
      {quality === 'high' && (
        <EffectComposer multisampling={4}>
          <N8AO aoRadius={0.6} intensity={2.2} distanceFalloff={0.6} halfRes />
          <ToneMapping mode={ToneMappingMode.AGX} />
        </EffectComposer>
      )}
      <CameraRig view={view} center={center} size={size} />

      {plan.levels.map((lvl) => {
        const floorY = M(lvl.elevation ?? 0);
        return (
          <group key={lvl.id}>
            <Floors level={lvl} selectedRoom={selection?.kind === 'room' ? selection.id : null} onSelectRoom={(id) => onSelect({ kind: 'room', id })} />
            <Walls level={lvl} cutHeight={cut} />
            {layers.furniture && <Items items={lvl.items ?? []} floorY={floorY} selectedId={selectedId} onSelect={pickItem} />}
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
          <Site
            site={plan.site}
            center={[center.x, center.z]}
            showGrass={layers.yard}
            selectedSurface={selection?.kind === 'surface' ? selection.id : null}
            onSelectSurface={(id) => onSelect({ kind: 'surface', id })}
          />
          {layers.yard && <Items items={plan.site.items ?? []} floorY={M(plan.levels[0].elevation ?? 0)} selectedId={selectedId} onSelect={pickItem} />}
          {layers.labels &&
            (plan.site.surfaces ?? [])
              .filter((s) => s.name && s.label_at)
              .map((s) => <Label key={s.id} position={[M(s.label_at![0]), M(s.height ?? 0) + 0.3, M(s.label_at![1])]} title={s.name!} />)}
        </>
      )}
    </Canvas>
  );
}
