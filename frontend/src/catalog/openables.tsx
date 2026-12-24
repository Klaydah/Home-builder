import { useMemo, type ReactNode } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { roundedBox } from '../lib/rounded';
import type { Builder } from './builders';
import { slabMaterial } from './builders';
import { isWood, veneerMaterial } from '../materials/library';
import { glassMaterial } from '../scene/materials';
import { Hinge, Slide } from '../scene/Motion';

/**
 * Мебели и уреди, които се отварят или включват. Кухи са, за да се вижда вътрешността.
 * Правилата са като в builders.tsx: метри, дъно на y = 0, лице към +z. open идва от живото състояние.
 */
export const DARK = '#2a2d33', CHROME = '#b9bcc2';

export function Box({ x = 0, y = 0, z = 0, w, h, d, color, rough = 0.7, metal = 0, material, glow }: {
  x?: number; y?: number; z?: number; w: number; h: number; d: number; color?: string; rough?: number; metal?: number; material?: THREE.Material; glow?: number;
}) {
  const mat = material ?? (isWood(color) && !glow ? veneerMaterial(color!, w, Math.max(h, d), h > w ? 'y' : 'x') : undefined);
  return (
    <mesh position={[x, y + h / 2, z]} castShadow receiveShadow material={mat} geometry={roundedBox(Math.max(w, 0.001), Math.max(h, 0.001), Math.max(d, 0.001))}>
      {!mat && <meshStandardMaterial color={color} roughness={rough} metalness={metal} emissive={glow ? color : '#000000'} emissiveIntensity={glow ?? 0} />}
    </mesh>
  );
}

/** Корпус без лице: гръб, страници, дъно, таван и рафтове. */
export function Shell({ w, h, d, x = 0, y = 0, z = 0, color, inner = color, t = 0.018, shelves = 1, rough, lid = true }: {
  w: number; h: number; d: number; x?: number; y?: number; z?: number; color: string; inner?: string; t?: number; shelves?: number; rough?: number; /** горна дъска; без нея, когато отгоре влиза мивка */ lid?: boolean;
}) {
  return (
    <group position={[x, y, z]}>
      <Box w={w} h={h} d={t} z={-d / 2 + t / 2} color={inner} rough={rough} />
      <Box w={t} h={h} d={d} x={-w / 2 + t / 2} color={color} rough={rough} />
      <Box w={t} h={h} d={d} x={w / 2 - t / 2} color={color} rough={rough} />
      <Box w={w - 2 * t} h={t} d={d} color={inner} rough={rough} />
      {lid && <Box w={w - 2 * t} h={t} d={d} y={h - t} color={color} rough={rough} />}
      {Array.from({ length: shelves }, (_, i) => <Box key={i} w={w - 2 * t} h={0.012} d={d - 0.05} y={((i + 1) * h) / (shelves + 1)} z={-0.01} color={inner} rough={rough} />)}
    </group>
  );
}

/** Врата на панта: x е левият край, side = от коя страна е пантата. */
export function Door({ x, y, z, w, h, side = -1, open, color, rough = 0.6, angle = 1.75, handle = CHROME, children }: {
  x: number; y: number; z: number; w: number; h: number; side?: 1 | -1; open: boolean; color: string; rough?: number; angle?: number; handle?: string | null; children?: ReactNode;
}) {
  return (
    <Hinge open={open} angle={side * angle} position={[side < 0 ? x : x + w, y, z]}>
      <group position-x={(-side * w) / 2}>
        <Box w={w - 0.004} h={h - 0.004} d={0.02} color={color} rough={rough} />
        {handle && <Box w={0.012} h={Math.min(0.3, h * 0.35)} d={0.022} x={(-side * w) / 2 + side * 0.035} y={h > 1.2 ? h * 0.4 : h * 0.32} z={0.02} color={handle} rough={0.3} metal={0.8} />}
        {children}
      </group>
    </Hinge>
  );
}

function Drawer({ x = 0, y, w, h, d, z, open, color, pull = 0.7 }: { x?: number; y: number; w: number; h: number; d: number; z: number; open: boolean; color: string; pull?: number }) {
  return (
    <Slide open={open} by={[0, 0, d * pull]} position={[x, y, 0]}>
      <Box w={w - 0.004} h={h - 0.004} d={0.02} z={z} color={color} rough={0.6} />
      <Box w={w - 0.05} h={0.01} d={d - 0.06} y={0.02} z={z - d / 2} color="#d9cdb8" />
      <Box w={0.012} h={h * 0.6} d={d - 0.06} x={-w / 2 + 0.03} y={0.02} z={z - d / 2} color="#d9cdb8" />
      <Box w={0.012} h={h * 0.6} d={d - 0.06} x={w / 2 - 0.03} y={0.02} z={z - d / 2} color="#d9cdb8" />
      <Box w={Math.min(0.25, w * 0.4)} h={0.012} d={0.02} y={h * 0.7} z={z + 0.02} color={CHROME} rough={0.3} metal={0.8} />
    </Slide>
  );
}

/* ---------- мебели ---------- */
const kitchen_counter: Builder = ({ w, d, h, c, mats, open = false }) => {
  const n = Math.max(1, Math.round(w / 0.6)), mw = w / n, H = h - 0.04, foot = 0.1, front = d / 2 - 0.03;
  return (
    <group>
      <Box w={w} h={foot} d={d - 0.1} z={-0.05} color={DARK} />
      <Shell w={w} h={H - foot} d={d - 0.04} y={foot} color={c.body} inner="#efece5" shelves={0} />
      {Array.from({ length: n }, (_, i) => {
        const x0 = -w / 2 + i * mw;
        if (i % 2 === 0) return [0, 1, 2].map((k) => { const dh = (H - foot) / 3; return <Drawer key={`${i}${k}`} x={x0 + mw / 2} y={foot + k * dh} w={mw} h={dh} d={d - 0.06} z={front} open={open} color={c.body} pull={0.3 + (2 - k) * 0.2} />; });
        return <Door key={i} x={x0} y={foot} z={front} w={mw} h={H - foot} open={open} color={c.body} side={i % 4 === 1 ? 1 : -1} />;
      })}
      <Box w={w} h={0.04} d={d} y={H} color={c.top} rough={0.4} material={mats?.top ? slabMaterial(mats.top, w, d) : undefined} />
    </group>
  );
};

/** Мивката е наш модел от Blender: коритото и смесителят. */
const SINK = '/catalog/models/own_sink_inset.glb';
function SinkBowl({ open }: { open: boolean }) {
  const { scene } = useGLTF(SINK);
  const o = useMemo(() => { const c = scene.clone(true); c.traverse((m) => { (m as THREE.Mesh).castShadow = (m as THREE.Mesh).receiveShadow = true; }); c.position.y = -new THREE.Box3().setFromObject(c, true).max.y + 0.34; return c; }, [scene]);
  return (
    <>
      <primitive object={o} />
      {open && <mesh position={[0, 0.03, 0.022]}><cylinderGeometry args={[0.006, 0.005, 0.42, 10]} /><meshPhysicalMaterial color="#dff1f7" roughness={0.02} transparent opacity={0.55} depthWrite={false} /></mesh>}
    </>
  );
}
/** Шкаф с мивка: E отваря вратите и пуска водата. */
const kitchen_sink: Builder = ({ w, d, h, c, mats, open = false }) => {
  const H = h - 0.04, foot = 0.1, front = d / 2 - 0.03, hx = 0.245, hz = 0.195, cz = 0, n = w > 0.55 ? 2 : 1;
  const top = (tw: number, td: number, x: number, z: number) => <Box w={tw} h={0.04} d={td} x={x} y={H} z={z} color={c.top} rough={0.4} material={mats?.top ? slabMaterial(mats.top, tw, td) : undefined} />;
  return (
    <group>
      <Box w={w} h={foot} d={d - 0.1} z={-0.05} color={DARK} />
      <Box w={w} h={H - foot} d={0.018} y={foot} z={-d / 2 + 0.03} color="#efece5" />
      <Box w={0.018} h={H - foot} d={d - 0.04} x={-w / 2 + 0.009} y={foot} color={c.body} />
      <Box w={0.018} h={H - foot} d={d - 0.04} x={w / 2 - 0.009} y={foot} color={c.body} />
      <Box w={w - 0.036} h={0.018} d={d - 0.05} y={foot} color="#efece5" />
      {/* отдолу: сифон, кофа и препарати */}
      <mesh position={[0, foot + 0.42, 0]}><cylinderGeometry args={[0.022, 0.022, 0.24, 14]} /><meshStandardMaterial color="#e8e8e4" roughness={0.5} /></mesh>
      <Box w={0.2} h={0.32} d={0.26} x={w / 4} y={foot + 0.02} z={-0.04} color="#7d858b" rough={0.5} />
      {['#e5703a', '#3f7fae', '#e9d9a0'].map((k, i) => <Box key={k} w={0.065} h={0.2 + i * 0.03} d={0.06} x={-w / 2 + 0.09 + i * 0.085} y={foot + 0.02} z={-0.02} color={k} rough={0.35} />)}
      {Array.from({ length: n }, (_, i) => <Door key={i} x={-w / 2 + (i * w) / n} y={foot} z={front} w={w / n} h={H - foot} open={open} color={c.body} side={n === 2 && i ? 1 : -1} />)}
      {top(w, d / 2 - hz + cz, 0, -d / 2 + (d / 2 - hz + cz) / 2)}
      {top(w, d / 2 - hz - cz, 0, d / 2 - (d / 2 - hz - cz) / 2)}
      {top(w / 2 - hx, 2 * hz, -w / 2 + (w / 2 - hx) / 2, cz)}
      {top(w / 2 - hx, 2 * hz, w / 2 - (w / 2 - hx) / 2, cz)}
      <group position={[0, h, cz]}><SinkBowl open={open} /></group>
    </group>
  );
};
/** Остров: шкафове от едната страна, място за бар столове от другата. */
const kitchen_island: Builder = ({ w, d, h, c, mats, open = false }) => {
  const n = Math.max(1, Math.round(w / 0.6)), mw = (w - 0.06) / n, H = h - 0.04, foot = 0.08, body = Math.min(d - 0.25, 0.6), z0 = d / 2 - body / 2 - 0.02;
  return (
    <group>
      <Box w={w - 0.1} h={foot} d={body - 0.08} z={z0 - 0.02} color={DARK} />
      <group position-z={z0}><Shell w={w - 0.06} h={H - foot} d={body} y={foot} color={c.body} inner="#efece5" shelves={0} /></group>
      {Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => { const dh = (H - foot) / 3; return <Drawer key={`${i}${k}`} x={-w / 2 + 0.03 + (i + 0.5) * mw} y={foot + k * dh} w={mw} h={dh} d={body - 0.04} z={d / 2 - 0.01} open={open} color={c.body} pull={0.25 + (2 - k) * 0.2} />; }))}
      <Box w={w} h={0.04} d={d} y={H} color={c.top} rough={0.4} material={mats?.top ? slabMaterial(mats.top, w, d) : undefined} />
    </group>
  );
};

const upper_cabinet: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(1, Math.round(w / 0.5)), dw = w / n;
  return (
    <group>
      <Shell w={w} h={h} d={d - 0.02} color={c.body} inner="#efece5" shelves={1} />
      {Array.from({ length: Math.round(w * 6) }, (_, i) => <mesh key={i} position={[-w / 2 + 0.1 + i * 0.16, 0.07, -0.02]} castShadow><cylinderGeometry args={[0.035, 0.028, 0.1, 14]} /><meshStandardMaterial color={i % 3 ? '#e9e4da' : '#7fa0b0'} roughness={0.4} /></mesh>)}
      {Array.from({ length: n }, (_, i) => <Door key={i} x={-w / 2 + i * dw} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} color={c.body} side={i % 2 ? 1 : -1} />)}
    </group>
  );
};

const wardrobe: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(2, Math.round(w / 0.5)), dw = w / n;
  const cloth = ['#5d7391', '#a94f43', '#e6e0d3', '#40454d', '#8a9b6d', '#c39a5b'];
  return (
    <group>
      <Shell w={w} h={h} d={d - 0.02} color={c.body} inner="#efe9dd" shelves={0} />
      <Box w={w - 0.04} h={0.02} d={d - 0.06} y={h - 0.38} z={-0.02} color="#efe9dd" />
      <mesh position={[0, h - 0.46, -0.02]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.012, 0.012, w - 0.04, 8]} /><meshStandardMaterial color={CHROME} metalness={0.8} roughness={0.3} /></mesh>
      {Array.from({ length: Math.round(w * 9) }, (_, i) => <Box key={i} w={0.045} h={0.75 + (i % 3) * 0.12} d={d * 0.62} x={-w / 2 + 0.1 + i * 0.105} y={h - 1.24 - (i % 3) * 0.12} z={-0.03} color={cloth[i % 6]} rough={0.95} />)}
      {Array.from({ length: n }, (_, i) => <Door key={i} x={-w / 2 + i * dw} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} color={c.body} side={i % 2 ? 1 : -1} handle={DARK} />)}
    </group>
  );
};

const drawer_unit: Builder = ({ w, d, h, c, open = false }) => {
  const cols = Math.max(1, Math.round(w / 0.6)), rows = Math.max(1, Math.round(h / 0.22)), cw = w / cols, rh = (h - 0.05) / rows;
  return (
    <group>
      <Shell w={w} h={h - 0.05} d={d - 0.02} y={0.05} color={c.body} shelves={0} />
      <Box w={w - 0.06} h={0.05} d={d - 0.08} color={DARK} />
      {Array.from({ length: cols * rows }, (_, i) => {
        const r = Math.floor(i / cols);
        return <Drawer key={i} x={-w / 2 + ((i % cols) + 0.5) * cw} y={0.05 + r * rh} w={cw} h={rh} d={d - 0.04} z={d / 2 - 0.01} open={open} color={c.body} pull={0.35 + (rows - 1 - r) * 0.25} />;
      })}
    </group>
  );
};

const desk: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <Box w={w} h={0.035} d={d} y={h - 0.035} color={c.top} rough={0.5} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => <Box key={i} w={0.04} h={h - 0.035} d={0.04} x={sx * (w / 2 - 0.04)} z={sz * (d / 2 - 0.04)} color={c.leg} />)}
    {d < 0.75 && <Drawer x={w / 4 - 0.02} y={h - 0.15} w={w / 2 - 0.12} h={0.11} d={d - 0.08} z={d / 2 - 0.03} open={open} color={c.top} pull={0.6} />}
  </group>
);

const vanity: Builder = ({ w, d, h, c, mats, open = false }) => (
  <group>
    <Shell w={w} h={h - 0.3} d={d - 0.02} y={0.24} color={c.body} shelves={0} />
    <Drawer y={0.24} w={w} h={(h - 0.3) / 2} d={d - 0.05} z={d / 2 - 0.01} open={open} color={c.body} pull={0.65} />
    <Drawer y={0.24 + (h - 0.3) / 2} w={w} h={(h - 0.3) / 2} d={d - 0.05} z={d / 2 - 0.01} open={open} color={c.body} pull={0.35} />
    <Box w={w} h={0.06} d={d} y={h - 0.06} color={c.top} rough={0.3} material={mats?.top ? slabMaterial(mats.top, w, d) : undefined} />
    <mesh position={[0, h + 0.005, 0.02]} scale={[1, 0.35, 0.8]} castShadow>
      <sphereGeometry args={[Math.min(w, d) * 0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshPhysicalMaterial color="#f7f7f4" roughness={0.15} clearcoat={0.8} />
    </mesh>
    <Box w={0.025} h={0.2} d={0.025} y={h} z={-d / 2 + 0.07} color={CHROME} rough={0.2} metal={0.9} />
    <Box w={0.022} h={0.02} d={0.14} y={h + 0.19} z={-d / 2 + 0.13} color={CHROME} rough={0.2} metal={0.9} />
  </group>
);

const toilet: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <mesh position={[0, 0.2, d * 0.12]} castShadow receiveShadow scale={[1, 1, 1.3]}><cylinderGeometry args={[w * 0.46, w * 0.3, 0.4, 28]} /><meshPhysicalMaterial color={c.body} roughness={0.2} clearcoat={0.6} /></mesh>
    <mesh position={[0, 0.401, d * 0.12]} rotation-x={-Math.PI / 2} scale={[1, 1.3, 1]}><circleGeometry args={[w * 0.32, 28]} /><meshStandardMaterial color="#b8d3da" roughness={0.1} /></mesh>
    <Box w={w} h={Math.max(0.1, h - 0.4)} d={0.17} y={0.4} z={-d / 2 + 0.085} color={c.body} rough={0.2} />
    <Hinge open={open} axis="x" angle={-1.45} position={[0, 0.41, -d / 2 + 0.2]}>
      <mesh position={[0, 0.012, d * 0.33]} scale={[1, 1, 1.25]} castShadow><cylinderGeometry args={[w * 0.46, w * 0.46, 0.022, 28]} /><meshStandardMaterial color={c.body} roughness={0.3} /></mesh>
    </Hinge>
  </group>
);

/* ---------- бяла техника ---------- */
const FOOD = ['#d8503f', '#e9b53c', '#6da04b', '#e8e0cf', '#b86a3c', '#7d4a86'];
function Food({ w, y, d, n, k }: { w: number; y: number; d: number; n: number; k: number }) {
  return <>{Array.from({ length: n }, (_, i) => { const hh = 0.08 + ((i * 7 + k * 3) % 5) * 0.022; return <Box key={i} w={0.07} h={hh} d={0.08} x={-w / 2 + 0.08 + (i * (w - 0.14)) / n} y={y} z={-d * 0.08} color={FOOD[(i * 2 + k) % 6]} />; })}</>;
}
function ColdBox({ w, h, d, y, open, color, frozen = false }: { w: number; h: number; d: number; y: number; open: boolean; color: string; frozen?: boolean }) {
  const n = Math.max(1, Math.round(h / 0.32) - 1);
  return (
    <>
      <Shell w={w} h={h} d={d - 0.06} y={y} color={color} inner="#fafcfd" t={0.035} shelves={frozen ? 0 : n} rough={0.3} />
      <Box w={w * 0.5} h={0.015} d={0.05} y={y + h - 0.055} z={0} color="#f4fbff" glow={open ? 3 : 0} />
      {frozen
        ? Array.from({ length: Math.max(1, Math.round(h / 0.25)) }, (_, i, a = Math.max(1, Math.round(h / 0.25))) => <Box key={i} w={w - 0.1} h={(h - 0.1) / a - 0.03} d={d - 0.16} y={y + 0.045 + (i * (h - 0.09)) / a} color="#dcebf2" rough={0.2} />)
        : Array.from({ length: n + 1 }, (_, i) => <Food key={i} w={w} d={d} n={Math.max(2, Math.round(w / 0.13))} k={i} y={y + (i === 0 ? 0.04 : (i * h) / (n + 1) + 0.012)} />)}
    </>
  );
}
const fridge: Builder = ({ w, d, h, c, open = false }) => {
  const f = h * 0.36, z = d / 2 - 0.03;
  return (
    <group>
      <ColdBox w={w} h={f} d={d} y={0} open={open} color={c.body} frozen />
      <ColdBox w={w} h={h - f} d={d} y={f} open={open} color={c.body} />
      <Door x={-w / 2} y={0} z={z} w={w} h={f} open={open} color={c.body} rough={0.25} side={1} angle={1.3} handle={c.handle} />
      <Door x={-w / 2} y={f} z={z} w={w} h={h - f} open={open} color={c.body} rough={0.25} side={1} angle={1.9} handle={c.handle}>
        {[0.2, 0.45, 0.7].map((t, i) => <group key={i}><Box w={w - 0.1} h={0.07} d={0.08} y={(h - f) * t} z={-0.05} color="#eef4f7" rough={0.2} /><Box w={0.07} h={0.2} d={0.06} x={-0.12 + i * 0.1} y={(h - f) * t + 0.01} z={-0.05} color={FOOD[i + 1]} /></group>)}
      </Door>
    </group>
  );
};
const fridge_side: Builder = ({ w, d, h, c, open = false }) => {
  const a = w * 0.42, z = d / 2 - 0.03;
  return (
    <group>
      <group position-x={-w / 2 + a / 2}><ColdBox w={a} h={h} d={d} y={0} open={open} color={c.body} frozen /></group>
      <group position-x={w / 2 - (w - a) / 2}><ColdBox w={w - a} h={h} d={d} y={0} open={open} color={c.body} /></group>
      <Door x={-w / 2} y={0} z={z} w={a} h={h} open={open} color={c.body} rough={0.25} />
      <Door x={-w / 2 + a} y={0} z={z} w={w - a} h={h} open={open} color={c.body} rough={0.25} side={1} />
    </group>
  );
};
const fridge_small: Builder = ({ w, d, h, c, open = false }) => (
  <group><ColdBox w={w} h={h} d={d} y={0} open={open} color={c.body} /><Door x={-w / 2} y={0} z={d / 2 - 0.03} w={w} h={h} open={open} color={c.body} rough={0.25} side={1} /></group>
);

/** Фурна: вратата пада напред, отвътре свети и има тава. */
function Oven({ w, h, d, y, open, color }: { w: number; h: number; d: number; y: number; open: boolean; color: string }) {
  return (
    <group position-y={y}>
      <Shell w={w} h={h} d={d - 0.04} color={color} inner="#33363b" t={0.04} shelves={0} rough={0.4} />
      <Box w={w * 0.4} h={0.012} d={0.04} y={h - 0.06} z={-0.05} color="#ffb765" glow={open ? 4 : 1.2} />
      <Box w={w - 0.1} h={0.014} d={d - 0.14} y={h * 0.4} color="#1b1c1f" metal={0.6} />
      <mesh position={[0, h * 0.4 + 0.045, 0]} scale={[1.4, 0.7, 1]} castShadow><sphereGeometry args={[0.09, 18, 12]} /><meshStandardMaterial color="#b8733a" roughness={0.8} /></mesh>
      <Hinge open={open} axis="x" angle={1.5} position={[0, 0.01, d / 2 - 0.02]}>
        <Box w={w - 0.006} h={h - 0.02} d={0.03} color={color} rough={0.3} />
        <Box w={w * 0.74} h={h * 0.52} d={0.004} y={h * 0.18} z={0.017} color="#15171a" rough={0.08} />
        <Box w={w * 0.8} h={0.018} d={0.03} y={h * 0.84} z={0.035} color={CHROME} rough={0.25} metal={0.9} />
      </Hinge>
    </group>
  );
}
const stove: Builder = ({ w, d, h, c, open = false }) => {
  const two = w > 0.75, low = 0.12, ph = 0.1, oh = h - low - ph - 0.02;
  return (
    <group>
      <Box w={w} h={low} d={d - 0.04} color={c.body} rough={0.3} />
      {(two ? [-w / 4, w / 4] : [0]).map((x) => <group key={x} position-x={x}><Oven w={two ? w / 2 : w} h={oh} d={d} y={low} open={open} color={c.body} /></group>)}
      <Box w={w} h={ph} d={d - 0.02} y={h - ph - 0.02} color={c.body} rough={0.3} />
      {Array.from({ length: two ? 7 : 5 }, (_, i, n = two ? 7 : 5) => <mesh key={i} position={[-w / 2 + ((i + 0.5) * w) / n, h - 0.07, d / 2]} rotation-x={Math.PI / 2} castShadow><cylinderGeometry args={[0.018, 0.02, 0.03, 18]} /><meshStandardMaterial color={CHROME} metalness={0.8} roughness={0.3} /></mesh>)}
      <Box w={w} h={0.02} d={d} y={h - 0.02} color="#101114" rough={0.08} />
      {[[-1, -1, 0.09], [1, -1, 0.07], [-1, 1, 0.07], [1, 1, 0.09]].map(([sx, sz, r], i) => <mesh key={i} position={[sx * w * 0.23, h + 0.001, sz * d * 0.22]} rotation-x={-Math.PI / 2}><ringGeometry args={[r - 0.006, r, 36]} /><meshStandardMaterial color={open && i === 3 ? '#ff5a2a' : '#6d7077'} emissive={open && i === 3 ? '#ff4a1a' : '#000000'} emissiveIntensity={2} /></mesh>)}
    </group>
  );
};
const oven_tower: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <Shell w={w} h={0.62} d={d - 0.02} color={c.body} shelves={0} />
    <Drawer y={0} w={w} h={0.31} d={d - 0.05} z={d / 2 - 0.01} open={open} color={c.body} pull={0.5} />
    <Drawer y={0.31} w={w} h={0.31} d={d - 0.05} z={d / 2 - 0.01} open={false} color={c.body} />
    <Oven w={w} h={0.6} d={d} y={0.62} open={open} color={c.body} />
    <group position-y={1.22}><Micro w={w} h={0.38} d={d} open={open} color={c.body} /></group>
    <Shell w={w} h={h - 1.6} d={d - 0.02} y={1.6} color={c.body} shelves={0} />
    <Door x={-w / 2} y={1.6} z={d / 2 - 0.01} w={w} h={h - 1.6} open={false} color={c.body} />
  </group>
);
function Micro({ w, h, d, open, color }: { w: number; h: number; d: number; open: boolean; color: string }) {
  const dw = w * 0.74;
  return (
    <group>
      <Shell w={w} h={h} d={d - 0.03} color={color} inner="#e9ecee" t={0.02} shelves={0} rough={0.3} />
      <mesh position={[-w * 0.12, 0.035, 0]}><cylinderGeometry args={[Math.min(dw, d) * 0.38, Math.min(dw, d) * 0.38, 0.008, 30]} /><meshStandardMaterial color="#dfe8ea" roughness={0.1} /></mesh>
      <Box w={dw * 0.4} h={0.008} d={0.03} x={-w * 0.12} y={h - 0.035} color="#fff0c8" glow={open ? 3 : 0} />
      <Box w={w - dw} h={h} d={0.02} x={w / 2 - (w - dw) / 2} z={d / 2 - 0.01} color="#1b1d21" rough={0.2} />
      <Box w={(w - dw) * 0.6} h={0.03} d={0.004} x={w / 2 - (w - dw) / 2} y={h * 0.76} z={d / 2 + 0.002} color="#59e0c5" glow={1.5} />
      <Door x={-w / 2} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} color={color} rough={0.3}><Box w={dw * 0.76} h={h * 0.6} d={0.004} y={h * 0.2} z={0.012} color="#15171a" rough={0.1} /></Door>
    </group>
  );
}
const microwave: Builder = ({ w, d, h, c, open = false }) => <Micro w={w} h={h} d={d} open={open} color={c.body} />;
const hood: Builder = ({ w, d, h, c }) => (
  <group>
    <mesh position={[0, 0.12, 0]} rotation-y={Math.PI / 4} scale={[w / d, 1, 1]} castShadow><cylinderGeometry args={[0.15, d * 0.7, 0.2, 4]} /><meshStandardMaterial color={c.body} roughness={0.3} /></mesh>
    <Box w={0.24} h={h - 0.2} d={0.22} y={0.2} z={-d / 2 + 0.12} color={c.body} rough={0.3} />
    <Box w={w * 0.3} h={0.006} d={0.05} y={0.012} color="#fff3d2" glow={2} />
  </group>
);
const dishwasher: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <Shell w={w} h={h} d={d - 0.04} color={c.body} inner="#c9ced3" t={0.03} shelves={0} rough={0.3} />
    {[0.16, 0.5].map((t, k) => (
      <Slide key={k} open={open} by={[0, 0, d * (0.55 - k * 0.3)]} position={[0, h * t, 0]}>
        <Box w={w - 0.09} h={0.01} d={d - 0.12} color="#8d949b" metal={0.7} rough={0.3} />
        {Array.from({ length: 7 }, (_, i) => <mesh key={i} position={[0, 0.1, -d / 2 + 0.12 + i * 0.055]} rotation-x={Math.PI / 2 - 0.15}><cylinderGeometry args={[k ? 0.05 : 0.095, k ? 0.05 : 0.095, 0.008, 22]} /><meshStandardMaterial color="#f6f5f1" roughness={0.2} /></mesh>)}
      </Slide>
    ))}
    <Hinge open={open} axis="x" angle={1.5} position={[0, 0.06, d / 2 - 0.02]}>
      <Box w={w - 0.006} h={h - 0.07} d={0.03} color={c.body} rough={0.3} />
      <Box w={w * 0.7} h={0.015} d={0.03} y={h * 0.78} z={0.03} color={CHROME} metal={0.9} rough={0.25} />
    </Hinge>
  </group>
);
export function Drum({ w, d, h, open, color }: { w: number; d: number; h: number; open: boolean; color: string }) {
  const r = w * 0.31, cy = h * 0.46, z = d / 2;
  const front = (() => {
    const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    const hole = new THREE.Path();
    hole.absarc(0, cy, r * 0.86, 0, Math.PI * 2, true);
    s.holes = [hole];
    return s;
  })();
  return (
    <group>
      <Shell w={w} h={h} d={d - 0.02} color={color} shelves={0} t={0.02} rough={0.3} />
      <mesh position={[0, 0, z - 0.02]} castShadow receiveShadow><shapeGeometry args={[front, 32]} /><meshStandardMaterial color={color} roughness={0.3} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0, cy, 0]} rotation-x={Math.PI / 2}><cylinderGeometry args={[r * 0.95, r * 0.95, d - 0.08, 32, 1, true]} /><meshStandardMaterial color="#9aa1a8" metalness={0.8} roughness={0.35} side={THREE.DoubleSide} /></mesh>
      <mesh position={[0.02, cy - r * 0.55, 0]} scale={[1.5, 0.7, 1.6]}><sphereGeometry args={[r * 0.42, 14, 10]} /><meshStandardMaterial color="#5d86b3" roughness={1} /></mesh>
      <Box w={w * 0.92} h={0.085} d={0.006} y={h - 0.11} z={z - 0.015} color="#e2e5e8" />
      <Box w={0.1} h={0.04} d={0.006} x={w * 0.22} y={h - 0.09} z={z - 0.01} color="#173a4a" glow={0.4} />
      <Hinge open={open} angle={-2} position={[-r, cy, z]}>
        <mesh position={[r, 0, 0]} castShadow><torusGeometry args={[r * 0.88, 0.028, 12, 40]} /><meshStandardMaterial color="#c3c8cd" metalness={0.6} roughness={0.3} /></mesh>
        <mesh position={[r, 0, 0]} rotation-x={Math.PI / 2} material={glassMaterial}><cylinderGeometry args={[r * 0.86, r * 0.7, 0.05, 32]} /></mesh>
      </Hinge>
    </group>
  );
}
const washer: Builder = ({ w, d, h, c, open = false }) => <Drum w={w} d={d} h={h} open={open} color={c.body} />;
const washer_stack: Builder = ({ w, d, h, c, open = false }) => (
  <group><Drum w={w} d={d} h={h / 2 - 0.005} open={open} color={c.body} /><group position-y={h / 2}><Drum w={w} d={d} h={h / 2 - 0.005} open={open} color={c.body} /></group></group>
);

/* ---------- включване ---------- */
const tv: Builder = ({ w, d, h, c, open = false }) => {
  const foot = c.stand === 'none' ? 0 : 0.05, rim = foot ? 0.03 : 0.012;
  return (
  <group>
    <Box w={w} h={h - foot} d={0.035} y={foot} color="#101114" rough={0.25} />
    {foot > 0 && <Box w={w * 0.4} h={foot} d={d} color="#1b1c1f" />}
    <mesh position={[0, foot + (h - foot) / 2, 0.0185]}><planeGeometry args={[w - rim, h - foot - rim]} />
      {open ? <meshStandardMaterial key="on" color="#05070b" emissive="#5aa9e6" emissiveIntensity={1.6} emissiveMap={screenTexture()} roughness={0.2} /> : <meshStandardMaterial key="off" color="#0b0c0e" roughness={0.12} />}
    </mesh>
    {open && <pointLight position={[0, h / 2, 0.6]} intensity={1.5} distance={4} color="#9cc9ff" />}
  </group>
  );
};
let screen: THREE.Texture | null = null;
function screenTexture() {
  if (screen) return screen;
  const c = document.createElement('canvas'); c.width = 320; c.height = 180;
  const g = c.getContext('2d')!, l = g.createLinearGradient(0, 0, 0, 180);
  l.addColorStop(0, '#ffd9a0'); l.addColorStop(0.55, '#ff9d7a'); l.addColorStop(0.56, '#2f6d8f'); l.addColorStop(1, '#123248');
  g.fillStyle = l; g.fillRect(0, 0, 320, 180); g.fillStyle = '#fff4d0'; g.beginPath(); g.arc(210, 84, 18, 0, 7); g.fill();
  g.fillStyle = '#3f3350'; g.beginPath(); g.moveTo(0, 101); g.lineTo(60, 60); g.lineTo(120, 101); g.fill();
  screen = new THREE.CanvasTexture(c); screen.colorSpace = THREE.SRGBColorSpace;
  return screen;
}
const Bulb = ({ y, open }: { y: number; open: boolean }) => (
  <group position-y={y}>
    <mesh><sphereGeometry args={[0.045, 14, 10]} /><meshStandardMaterial color="#fff3d6" emissive="#ffd48a" emissiveIntensity={open ? 4 : 0} /></mesh>
  </group>
);
const floor_lamp: Builder = ({ w, h, c, open = false }) => (
  <group>
    <mesh position={[0, 0.01, 0]} castShadow><cylinderGeometry args={[w * 0.4, w * 0.42, 0.02, 32]} /><meshStandardMaterial color={c.body} roughness={0.35} metalness={0.6} /></mesh>
    <mesh position={[0, h * 0.42, 0]} castShadow><cylinderGeometry args={[0.012, 0.012, h * 0.84, 10]} /><meshStandardMaterial color={c.body} roughness={0.35} metalness={0.6} /></mesh>
    <mesh position={[0, h - 0.14, 0]}><cylinderGeometry args={[w * 0.38, w * 0.5, 0.28, 32, 1, true]} /><meshStandardMaterial color={c.shade} roughness={0.8} side={THREE.DoubleSide} emissive="#ffca7a" emissiveIntensity={open ? 0.5 : 0} /></mesh>
    <Bulb y={h - 0.2} open={open} />
  </group>
);
const pendant_lamp: Builder = ({ w, h, c, open = false }) => (
  <group>
    <mesh position={[0, h - (h - 0.2) / 2, 0]}><cylinderGeometry args={[0.004, 0.004, h - 0.2, 6]} /><meshStandardMaterial color="#111111" /></mesh>
    <mesh position={[0, 0.1, 0]}><coneGeometry args={[w / 2, 0.2, 32, 1, true]} /><meshStandardMaterial color={c.body} roughness={0.4} metalness={0.3} side={THREE.DoubleSide} /></mesh>
    <Bulb y={0.03} open={open} />
  </group>
);

export const openableBuilders: Record<string, Builder> = {
  kitchen_counter, kitchen_sink, kitchen_island, upper_cabinet, wardrobe, drawer_unit, desk, vanity, toilet, fridge, fridge_side, fridge_small,
  stove, oven_tower, microwave, hood, dishwasher, washer, washer_stack, tv, floor_lamp, pendant_lamp,
};
