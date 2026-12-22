import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Html, OrbitControls, Sky } from '@react-three/drei';
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import park from '@pmndrs/assets/hdri/park.exr';
import inside from '@pmndrs/assets/hdri/apartment.exr';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Level, Plan, Surface } from '../types/plan';
import { M, centroid, planBounds, polygonAreaM2 } from '../lib/geometry';
import { isApartment, worldOf } from '../lib/project';
import { useCurrentRoom } from '../state/live';
import { Walls } from './Walls';
import { Openings } from './Openings';
import { Floors } from './Floors';
import { Items } from './Items';
import { Site } from './Site';
import { Roof } from './Roof';
import { FOG, World, lotOf } from './World';
import { Walker } from './Walker';
import { GhostClock } from './Ghost';
import { registerScene } from './exportGlb';

export type ViewName = 'walk' | 'fly' | 'plan' | 'cut' | 'full' | 'drone';

export interface Layers {
  furniture: boolean;
  labels: boolean;
  yard: boolean;
  roof: boolean;
}

export type Selection = { kind: 'item' | 'room' | 'surface' | 'opening'; id: string } | null;

/** „Високо“ добавя ambient occlusion и тежките дървета. */
export type Quality = 'high' | 'fast';

interface Props {
  plan: Plan;
  view: ViewName;
  layers: Layers;
  sunHour: number;
  quality: Quality;
  selection: Selection;
  spawn: { x: number; z: number } | null;
  onSelect: (s: Selection) => void;
  /** докосване на врата, уред или мебел (delta = изминати пиксели, за да не се бърка с влачене) */
  onTouch: (s: NonNullable<Selection>, delta: number) => void;
  onCenterClick: () => void;
  /** спира живата картина, докато „Фото“ ползва видеокартата */
  paused: boolean;
}

const isEgo = (v: ViewName) => v === 'walk' || v === 'fly';

function viewPose(view: ViewName, c: THREE.Vector3, s: number) {
  if (view === 'cut') return { p: new THREE.Vector3(c.x - 0.6 * s, 1.1 * s, c.z + 1.0 * s), t: c.clone() };
  if (view === 'drone') return { p: new THREE.Vector3(c.x + 1.3 * s, 0.75 * s, c.z + 1.5 * s), t: c.clone().setY(1) };
  return { p: new THREE.Vector3(c.x - 1.0 * s, 0.6 * s, c.z + 1.5 * s), t: c.clone().setY(1) };
}

function CameraRig({ view, center, size }: { view: ViewName; center: THREE.Vector3; size: number }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const tween = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; start: number } | null>(null);
  const first = useRef(true);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [cx, cz] = [center.x, center.z];

  useEffect(() => {
    const ctl = controls.current;
    if (!ctl) return;
    const { p, t } = viewPose(view, new THREE.Vector3(cx, 0, cz), size);
    if (first.current || reduce) {
      camera.position.copy(p);
      ctl.target.copy(t);
      ctl.update();
      first.current = false;
      tween.current = null;
    } else tween.current = { p0: camera.position.clone(), t0: ctl.target.clone(), p1: p, t1: t, start: performance.now() };
  }, [view, cx, cz, size, camera, reduce]);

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
  return <OrbitControls ref={controls} makeDefault enableDamping autoRotate={view === 'drone' && !reduce} autoRotateSpeed={0.7} maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={size * 5} />;
}

function Sun({ hour, center, fog }: { hour: number; center: THREE.Vector3; fog: [number, number] }) {
  const light = useRef<THREE.DirectionalLight>(null);
  const { scene } = useThree();
  const [cx, cz] = [center.x, center.z];
  const { dir, s } = useMemo(() => {
    const f = (hour - 6) / 14, el = Math.max(0.06, Math.sin(Math.PI * f) * 1.1), az = Math.PI * f;
    return { dir: new THREE.Vector3(-Math.cos(az) * Math.cos(el), Math.sin(el), 0.47 * Math.cos(el) + 0.2).normalize(), s: Math.sin(el) };
  }, [hour]);
  useEffect(() => {
    const l = light.current;
    if (!l) return;
    l.position.set(cx, 0, cz).addScaledVector(dir, 45);
    l.target.position.set(cx, 0, cz);
    l.target.updateMatrixWorld();
    l.color.set('#ffa25c').lerp(new THREE.Color('#fff6e8'), Math.min(1, s * 1.3));
    scene.fog = new THREE.Fog(new THREE.Color('#f0d2b4').lerp(new THREE.Color('#cfe0ee'), Math.min(1, s * 1.4)), fog[0], fog[1]);
  }, [dir, s, cx, cz, scene, fog]);
  return (
    <>
      <Sky distance={4500} sunPosition={dir.toArray()} turbidity={4} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.85} />
      <hemisphereLight args={['#ffffff', '#7d8f5c', 0.1 + 0.25 * s]} />
      <directionalLight
        ref={light}
        castShadow
        intensity={0.6 + 2.2 * s}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={22}
        shadow-camera-bottom={-22}
        shadow-camera-far={110}
      />
    </>
  );
}

/** Една мека таванна светлина, която следва стаята на героя: евтино, но стаите не са тъмни. */
function RoomLight({ level }: { level: Level }) {
  const id = useCurrentRoom();
  const r = level.rooms.find((x) => x.id === id);
  if (!r) return null;
  const c = centroid(r.polygon);
  return <pointLight name="helper" position={[M(c[0]), M((level.elevation ?? 0) + level.ceiling_height) - 0.35, M(c[1])]} intensity={9} distance={11} decay={1.5} color="#fff1dc" />;
}

function Label({ position, title, sub }: { position: [number, number, number]; title: string; sub?: string }) {
  return (
    <Html position={position} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      <div className="lb">{title}{sub && <small>{sub}</small>}</div>
    </Html>
  );
}

/**
 * „Бързо“ качество (телефони, слаби карти):
 *  - връща autoClear, който EffectComposer изключва (иначе кадрите се наслагват);
 *  - сенките се смятат на всеки 12-и кадър;
 *  - стъклото е обикновена прозрачност: истинското пречупване рисува цялата сцена втори път.
 */
function PlainRender() {
  const { gl, scene } = useThree();
  const n = useRef(0);
  useEffect(() => {
    const changed = new Map<THREE.MeshPhysicalMaterial, [number, number]>();
    const plain = () =>
      scene.traverse((o) => {
        for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) {
          const g = m as THREE.MeshPhysicalMaterial;
          if (!(g.transmission > 0)) continue;
          changed.set(g, [g.transmission, g.opacity]);
          g.transmission = 0;
          g.transparent = true;
          g.opacity = Math.min(g.opacity, 0.3);
          g.needsUpdate = true;
        }
      });
    plain();
    const t = setInterval(plain, 1500); // нови предмети, добавени по-късно
    gl.shadowMap.autoUpdate = false;
    return () => {
      clearInterval(t);
      gl.shadowMap.autoUpdate = true;
      changed.forEach(([tr, op], g) => { g.transmission = tr; g.opacity = op; g.needsUpdate = true; });
    };
  }, [gl, scene]);
  useFrame(() => {
    gl.autoClear = true;
    if (n.current++ % 12 === 0) gl.shadowMap.needsUpdate = true;
  });
  return null;
}

function SceneHandle() {
  const { scene, camera, gl } = useThree();
  useEffect(() => registerScene({ scene, camera, gl }), [scene, camera, gl]);
  return null;
}

export function Viewer({ plan, view, layers, sunHour, quality, selection, spawn, onSelect, onTouch, onCenterClick, paused }: Props) {
  const sel = (k: NonNullable<Selection>['kind']) => (selection?.kind === k ? selection.id : null);
  const b = planBounds(plan);
  const center = useMemo(() => new THREE.Vector3(M(b.cx), 0, M(b.cy)), [b.cx, b.cy]);
  const site2 = useMemo<[number, number]>(() => [center.x, center.z], [center]);
  const size = M(b.size);
  const world = worldOf(plan.property), apartment = isApartment(plan), ego = isEgo(view);
  const room = useCurrentRoom();
  const cut = view === 'cut' ? 105 : null;
  const roof = ego || (layers.roof && cut === null);
  const fog = FOG[world];
  const touchItem = (id: string, d: number) => onTouch({ kind: 'item', id }, d);
  // улицата е без трева
  const bare = useMemo<Surface[]>(() => {
    if (apartment || !plan.site) return [];
    const l = lotOf(plan), far = 6000, cm = (n: number) => n * 100;
    const [x0, x1, z0, z1] = l.street === 'n' ? [-far, far, cm(l.z0) - 1100, cm(l.z0)] : l.street === 's' ? [-far, far, cm(l.z1), cm(l.z1) + 1100] : l.street === 'w' ? [cm(l.x0) - 1100, cm(l.x0), -far, far] : [cm(l.x1), cm(l.x1) + 1100, -far, far];
    return [{ id: 'street', type: 'path', polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]] }];
  }, [plan, apartment]);

  return (
    <Canvas frameloop={paused ? 'never' : 'always'} shadows dpr={quality === 'high' ? [1, 2] : [1, 1.25]} camera={{ fov: 45, near: 0.1, far: 900 }} gl={{ antialias: true, toneMapping: THREE.AgXToneMapping }} onPointerMissed={(e) => { if (e.type === 'click' && !ego) onSelect(null); }}>
      <SceneHandle />
      <GhostClock />
      <Environment files={ego && (apartment || !!room) ? inside : park} environmentIntensity={ego ? 0.7 : 0.9} />
      {ego && <ambientLight color="#fff0dc" intensity={0.35} />}
      <Sun hour={sunHour} center={center} fog={fog} />
      {quality === 'fast' && <PlainRender />}
      {quality === 'high' && (
        <EffectComposer multisampling={4}>
          <N8AO aoRadius={0.6} intensity={2.2} distanceFalloff={0.6} halfRes />
          <ToneMapping mode={ToneMappingMode.AGX} />
        </EffectComposer>
      )}
      {ego ? <Walker plan={plan} fly={view === 'fly'} outdoor={!apartment} spawn={spawn} onCenterClick={onCenterClick} /> : <CameraRig view={view} center={center} size={size} />}

      {(layers.yard || ego) && <World plan={plan} world={world} cutaway={!roof} />}

      {plan.levels.map((lvl) => {
        const floorY = M(lvl.elevation ?? 0);
        return (
          <group key={lvl.id} name={`level:${lvl.id}`}>
            <Floors level={lvl} selectedRoom={sel('room')} onSelectRoom={(id) => { if (!ego) onSelect({ kind: 'room', id }); }} />
            <Walls level={lvl} cutHeight={cut} />
            <Openings level={lvl} cut={cut} selectedId={sel('opening')} onPick={(id, d) => onTouch({ kind: 'opening', id }, d)} />
            {roof && <Roof level={lvl} flat={!apartment} />}
            {ego && <RoomLight level={lvl} />}
            {layers.furniture && <Items items={lvl.items ?? []} floorY={floorY} selectedId={sel('item')} onSelect={touchItem} lite={quality === 'fast'} />}
            {layers.labels && cut !== null &&
              lvl.rooms.map((r) => {
                const at = r.label_at ?? centroid(r.polygon);
                const area = r.area_plan_m2 != null ? r.area_plan_m2.toFixed(2) : '≈' + polygonAreaM2(r.polygon).toFixed(1);
                return <Label key={r.id} position={[M(at[0]), floorY + 0.3, M(at[1])]} title={r.name} sub={area + ' m²'} />;
              })}
          </group>
        );
      })}

      {plan.site && !apartment && (
        <>
          <Site
            site={plan.site}
            center={site2}
            showGrass={layers.yard}
            bare={bare}
            blades={quality === 'high' ? 34000 : 9000}
            selectedSurface={sel('surface')}
            onSelectSurface={(id) => { if (!ego) onSelect({ kind: 'surface', id }); }}
          />
          {layers.yard && <Items items={plan.site.items ?? []} floorY={M(plan.levels[0].elevation ?? 0)} selectedId={sel('item')} onSelect={touchItem} lite={quality === 'fast'} />}
          {layers.labels && cut !== null &&
            (plan.site.surfaces ?? []).filter((s) => s.name && s.label_at).map((s) => <Label key={s.id} position={[M(s.label_at![0]), M(s.height ?? 0) + 0.3, M(s.label_at![1])]} title={s.name!} />)}
        </>
      )}
    </Canvas>
  );
}
