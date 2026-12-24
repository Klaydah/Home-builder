import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { BrightnessContrast, EffectComposer, HueSaturation, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { Plan } from '../types/plan';
import { typing } from '../lib/keys';
import { M, centroid, planBounds, polygonAreaM2 } from '../lib/geometry';
import { isApartment, worldOf } from '../lib/project';
import { Walls } from './Walls';
import { Openings } from './Openings';
import { Floors } from './Floors';
import { Items } from './Items';
import { Site } from './Site';
import { Roof } from './Roof';
import { Balconies } from './Balcony';
import { World, dropOf } from './World';
import { Backdrop } from './Backdrop';
import { Light, Sun } from './Light';
import { isNight } from './worlds';
import { installGi } from '../gi/shader';
import { lampItems, lampRooms } from '../gi/input';
import { useActiveOf } from '../state/live';
import { Walker } from './Walker';
import { Measure } from './Measure';
import { GhostClock } from './Ghost';
import { registerScene } from './exportGlb';

installGi(); // преди първия материал

export type ViewName = 'walk' | 'fly' | 'plan' | 'cut' | 'full' | 'drone';

export interface Layers {
  furniture: boolean;
  labels: boolean;
  yard: boolean;
  roof: boolean;
}

export type Selection = { kind: 'item' | 'room' | 'surface' | 'opening' | 'facade'; id: string; /** при стая: докоснатата стена */ wall?: string } | null;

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
  /** предмет или отвор, за който се показват размерите */
  about: { kind: 'item' | 'opening'; id: string } | null;
}

const isEgo = (v: ViewName) => v === 'walk' || v === 'fly';

function viewPose(view: ViewName, c: THREE.Vector3, s: number, block: boolean) {
  // в City Park се вижда целият блок с парка; дронът обикаля над покривите (36 m), за да не минава през съседите
  if (block && view === 'drone') return { p: new THREE.Vector3(c.x + 36, 42, c.z + 45), t: c.clone().setY(4) };
  if (block && view !== 'cut') return { p: new THREE.Vector3(c.x - 38, 21, c.z + 60), t: new THREE.Vector3(c.x - 11, 7, c.z) };
  if (view === 'cut') return { p: new THREE.Vector3(c.x - 0.6 * s, 1.1 * s, c.z + 1.0 * s), t: c.clone() };
  if (view === 'drone') return { p: new THREE.Vector3(c.x + 1.3 * s, 0.75 * s, c.z + 1.5 * s), t: c.clone().setY(1) };
  return { p: new THREE.Vector3(c.x - 1.0 * s, 0.6 * s, c.z + 1.5 * s), t: c.clone().setY(1) };
}

function CameraRig({ view, center, size, block }: { view: ViewName; center: THREE.Vector3; size: number; block: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const tween = useRef<{ p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; start: number } | null>(null);
  const first = useRef(true);
  const keys = useRef(new Set<string>());
  const [moved, setMoved] = useState(false);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [cx, cz] = [center.x, center.z];

  useEffect(() => {
    const ctl = controls.current;
    if (!ctl) return;
    const { p, t } = viewPose(view, new THREE.Vector3(cx, 0, cz), size, block);
    if (first.current || reduce) {
      camera.position.copy(p);
      ctl.target.copy(t);
      ctl.update();
      first.current = false;
      tween.current = null;
    } else tween.current = { p0: camera.position.clone(), t0: ctl.target.clone(), p1: p, t1: t, start: performance.now() };
  }, [view, cx, cz, size, block, camera, reduce]);

  // WASD и стрелките местят гледката и отвън; дронът спира да се върти, щом го поемеш
  useEffect(() => {
    const kd = (e: KeyboardEvent) => {
      if (typing() || e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASD]|Arrow)/.test(e.code)) return;
      e.preventDefault();
      keys.current.add(e.code);
      setMoved(true);
    };
    const ku = (e: KeyboardEvent) => void keys.current.delete(e.code), clear = () => keys.current.clear();
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', clear); };
  }, []);
  useEffect(() => setMoved(false), [view]);
  useFrame((_, dt) => {
    const k = keys.current, c = controls.current;
    if (!k.size || !c) return;
    tween.current = null;
    const on = (a: string, b: string) => (k.has(a) || k.has(b) ? 1 : 0), f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), r = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft');
    const dir = c.target.clone().sub(camera.position).setY(0).normalize(), s = Math.min(dt, 0.05) * camera.position.distanceTo(c.target) * 0.7;
    const d = new THREE.Vector3(dir.x * f - dir.z * r, 0, dir.z * f + dir.x * r).multiplyScalar(s);
    const lim = size * 2.5, nx = c.target.x + d.x, nz = c.target.z + d.z;
    if (Math.abs(nx - cx) > lim || Math.abs(nz - cz) > lim) return;
    c.target.add(d);
    camera.position.add(d);
  });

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
  return <OrbitControls ref={controls} makeDefault enableDamping autoRotate={view === 'drone' && !reduce && !moved} autoRotateSpeed={0.7} maxPolarAngle={Math.PI * 0.495} minDistance={2} maxDistance={size * (block ? 11 : 5)} />;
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

export function Viewer({ plan, view, layers, sunHour, quality, selection, spawn, onSelect, onTouch, onCenterClick, paused, about }: Props) {
  const sel = (k: NonNullable<Selection>['kind']) => (selection?.kind === k ? selection.id : null);
  const b = planBounds(plan);
  const center = useMemo(() => new THREE.Vector3(M(b.cx), 0, M(b.cy)), [b.cx, b.cy]);
  const site2 = useMemo<[number, number]>(() => [center.x, center.z], [center]);
  const size = M(b.size);
  const world = worldOf(plan.property), apartment = isApartment(plan), ego = isEgo(view);
  const cut = view === 'cut' ? 105 : null;
  const roof = ego || (layers.roof && cut === null);
  const drop = dropOf(plan);
  const night = isNight(sunHour), all = useMemo(() => lampItems(plan), [plan]), on = useActiveOf(all.map((l) => l.id));
  const lamps = useMemo(() => { const lit = new Set(all.filter((l) => on.split('|').includes(l.id)).map((l) => l.room ?? '')); return new Set(lampRooms(plan, night, lit).map((r) => r.id)); }, [plan, night, all, on]);
  const touchItem = (id: string, d: number) => onTouch({ kind: 'item', id }, d);
  /** бавно устройство: по-малко пиксели вместо накъсване */
  const [slow, setSlow] = useState(false);
  return (
    <Canvas frameloop={paused ? 'never' : 'always'} shadows dpr={quality === 'high' ? [1, 2] : slow ? 0.8 : [1, 1.25]} camera={{ fov: 45, near: 0.1, far: 1500 }} gl={{ antialias: true, toneMapping: THREE.AgXToneMapping }} onPointerMissed={(e) => { if (e.type === 'click' && !ego) onSelect(null); }}>
      <SceneHandle />
      <GhostClock />
      <Backdrop world={world} hour={sunHour} center={site2} ground={-drop - 0.02} height={world === 'citypark' ? drop + 1.6 : drop ? 9 : 1.7} radius={world === 'citypark' ? 470 : drop ? 160 : 45} />
      <Sun hour={sunHour} world={world} center={center} big={quality === 'high'} />
      <Light plan={plan} world={world} hour={sunHour} quality={quality} inside={cut === null} />
      {quality === 'fast' && <PlainRender />}
      {quality === 'fast' && <PerformanceMonitor onDecline={() => setSlow(true)} />}
      {quality === 'high' && (
        <EffectComposer multisampling={4}>
          <N8AO aoRadius={0.22} intensity={1.5} distanceFalloff={0.3} halfRes />
          <ToneMapping mode={ToneMappingMode.AGX} />
          {/* AgX е мек като суров кадър; това е „проявяването“ */}
          <BrightnessContrast brightness={-0.02} contrast={0.13} />
          <HueSaturation saturation={0.1} />
        </EffectComposer>
      )}
      {ego ? <Walker plan={plan} fly={view === 'fly'} outdoor={!apartment} spawn={spawn} onCenterClick={onCenterClick} /> : <CameraRig view={view} center={center} size={size} block={world === 'citypark'} />}

      {about && <Measure key={about.id} plan={plan} about={about} ego={ego} />}

      {(layers.yard || ego) && <World plan={plan} cutaway={!roof} hour={sunHour} />}

      {plan.levels.map((lvl) => {
        const floorY = M(lvl.elevation ?? 0);
        return (
          <group key={lvl.id} name={`level:${lvl.id}`}>
            <Floors level={lvl} selectedRoom={sel('room')} onSelectRoom={(id) => { if (!ego) onSelect({ kind: 'room', id }); }} />
            <Walls level={lvl} cutHeight={cut} selected={selection?.wall} onPick={ego ? undefined : (wall, room, d) => { if (d <= 7) onSelect(room ? { kind: 'room', id: room, wall } : { kind: 'facade', id: lvl.id }); }} />
            <Balconies level={lvl} />
            <Openings level={lvl} cut={cut} selectedId={sel('opening')} onPick={(id, d) => onTouch({ kind: 'opening', id }, d)} />
            {roof && <Roof level={lvl} flat={!apartment} lamps={lamps} />}
            {layers.furniture && <Items items={lvl.items ?? []} cut={cut !== null} floorY={floorY} selectedId={sel('item')} onSelect={touchItem} lite={quality === 'fast'} />}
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
            world={world}
            reach={ego ? 26 : 75}
            blades={quality === 'high' ? 60000 : 9000}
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
