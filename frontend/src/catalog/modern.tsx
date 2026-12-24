import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roundedBox } from '../lib/rounded';
import { veneerMaterial, getMaterial, getMaterialDef } from '../materials/library';
import { GLASS, glassMaterial } from '../scene/materials';
import { globesOf, trayOf } from '../lib/lamps';
import { Mirror } from '../scene/Mirror';
import { Hinge, Slide } from '../scene/Motion';
import type { Builder } from './builders';
import { slabMaterial } from './builders';
import { Box, CHROME, DARK, Door, Shell } from './openables';

/**
 * Модерен апартамент: окачен таван с LED лента, осветени витрини, перално в дървен корпус, климатик.
 * Правилата са като в builders.tsx: метри, дъно на y = 0, лице към +z.
 */
const LED = '#ffd9a6';
const leds = new Map<string, THREE.MeshStandardMaterial>();
/** Самата лента: свети, когато е включена. */
export function led(color: string, on = true) {
  const k = color + on;
  let m = leds.get(k);
  if (!m) leds.set(k, (m = new THREE.MeshStandardMaterial({ color: '#f4efe6', emissive: color, emissiveIntensity: on ? 2.2 : 0, roughness: 0.5 })));
  return m;
}
/** Мекото петно от лентата по тавана или стената: ярко при v = 1, изчезва при v = 0. */
let fade: THREE.Texture | null = null;
const glows = new Map<string, THREE.MeshBasicMaterial>();
export function glow(color: string, k: number) {
  if (!fade) {
    const c = document.createElement('canvas'), g = (c.width = 4, c.height = 128, c.getContext('2d')!), l = g.createLinearGradient(0, 0, 0, 128);
    for (let i = 0; i <= 8; i++) { const v = Math.round(255 * (1 - i / 8) ** 2.2); l.addColorStop(i / 8, `rgb(${v},${v},${v})`); }
    g.fillStyle = l; g.fillRect(0, 0, 4, 128);
    fade = new THREE.CanvasTexture(c);
  }
  const id = color + k;
  let m = glows.get(id);
  if (!m) glows.set(id, (m = new THREE.MeshBasicMaterial({ map: fade, color: new THREE.Color(color).multiplyScalar(k), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
  return m;
}
export const noExport = { noExport: true };

/* ---------- таван ---------- */
/** Окачен таван: рамка от гипсокартон край стените, а в процепа над нея е скрита LED лента. h е колко слиза. */
const ceiling_tray: Builder = ({ w, d, h, c, open = false }) => {
  const { r, spots } = useMemo(() => trayOf(w, d), [w, d]), t = Math.min(0.055, h * 0.5), iw = w - 2 * r, id = d - 2 * r, reach = Math.min(0.75, iw / 2, id / 2);
  const g = useMemo(() => {
    const s = new THREE.Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes = [new THREE.Path([[-iw / 2, -id / 2], [-iw / 2, id / 2], [iw / 2, id / 2], [iw / 2, -id / 2]].map(([x, y]) => new THREE.Vector2(x, y)))];
    return new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, t, 0);
  }, [w, d, iw, id, t]);
  /** светлината по тавана: трапец от всяка страна, за да се срещат в ъглите */
  const light = useMemo(() => {
    const quad = (L: number, x: number, z: number, rot: number) => {
      const b = new THREE.BufferGeometry(), a = L / 2, i = a - reach;
      b.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, 0, a, 0, 0, i, 0, reach, -a, 0, 0, i, 0, reach, -i, 0, reach], 3));
      b.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
      return b.rotateY(rot).translate(x, h - 0.02, z);
    };
    return mergeGeometries([quad(iw, 0, -id / 2, 0), quad(iw, 0, id / 2, Math.PI), quad(id, -iw / 2, 0, Math.PI / 2), quad(id, iw / 2, 0, -Math.PI / 2)])!;
  }, [iw, id, h, reach]);
  const strip = led(c.led, open);
  return (
    <group>
      <mesh geometry={g} castShadow receiveShadow><meshStandardMaterial color={c.body} roughness={0.95} side={THREE.DoubleSide} /></mesh>
      {[-1, 1].map((s) => <group key={s}>
        <mesh position={[0, t + 0.008, s * (id / 2 + 0.03)]} material={strip}><boxGeometry args={[iw + 0.06, 0.012, 0.014]} /></mesh>
        <mesh position={[s * (iw / 2 + 0.03), t + 0.008, 0]} material={strip}><boxGeometry args={[0.014, 0.012, id + 0.06]} /></mesh>
      </group>)}
      {open && <mesh geometry={light} material={glow(c.led, 0.42)} userData={noExport} raycast={() => null} />}
      {spots.map(([x, z], i) => <group key={i} position={[x, 0, z]}>
        <mesh position-y={-0.002}><cylinderGeometry args={[0.042, 0.042, 0.008, 28]} /><meshStandardMaterial color="#e9e6df" roughness={0.4} /></mesh>
        <mesh position-y={-0.0065} material={strip}><cylinderGeometry args={[0.029, 0.029, 0.002, 24]} /></mesh>
      </group>)}
    </group>
  );
};
/** LED лента под шкаф: осветява стената под себе си. */
const led_strip: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <mesh position={[0, h - 0.006, 0]} material={led(c.led, open)}><boxGeometry args={[w, 0.01, Math.min(d, 0.014)]} /></mesh>
    {open && <mesh position={[0, h / 2, -d / 2 + 0.003]} material={glow(c.led, 0.3)} userData={noExport} raycast={() => null}><planeGeometry args={[w, h]} /></mesh>}
  </group>
);
/** Три стъклени глобуса на различна височина; размерът е на цялата група. */
const pendant_trio: Builder = ({ w, h, c, open = false }) => {
  const { r, at } = useMemo(() => globesOf(w, h), [w, h]);
  return (
    <group>
      <mesh position={[0, h - 0.0125, 0]} castShadow><cylinderGeometry args={[w * 0.36, w * 0.36, 0.025, 48]} /><meshStandardMaterial color={c.body} roughness={0.3} metalness={0.85} /></mesh>
      {at.map(([x, y, z], i) => {
        return (
          <group key={i} position={[x, 0, z]}>
            <mesh position-y={(y + r + h) / 2}><cylinderGeometry args={[0.0025, 0.0025, h - y - r, 6]} /><meshStandardMaterial color="#141414" /></mesh>
            <mesh position-y={y + r + 0.02} castShadow><cylinderGeometry args={[0.018, 0.026, 0.07, 24]} /><meshStandardMaterial color={c.body} roughness={0.28} metalness={0.9} /></mesh>
            <mesh position-y={y}><sphereGeometry args={[r, 40, 28]} /><meshPhysicalMaterial color={c.glass} roughness={0.35} transparent opacity={open ? 0.85 : 0.5} emissive={c.led ?? '#ffcf8f'} emissiveIntensity={open ? 0.75 : 0} depthWrite={false} /></mesh>
            <mesh position-y={y + 0.01}><sphereGeometry args={[r * 0.32, 18, 14]} /><meshStandardMaterial color="#fff6e4" emissive={c.led ?? '#ffd48a'} emissiveIntensity={open ? 4 : 0} /></mesh>
          </group>
        );
      })}
    </group>
  );
};

/* ---------- витрини ---------- */
const GLASSWARE: [number, number][][] = [
  [[0, 0], [0.032, 0], [0.033, 0.004], [0.005, 0.012], [0.004, 0.09], [0.03, 0.115], [0.038, 0.15], [0.031, 0.2]],
  [[0, 0], [0.03, 0], [0.036, 0.1], [0.035, 0.1]],
  [[0, 0], [0.045, 0], [0.075, 0.05], [0.05, 0.13], [0.022, 0.17], [0.03, 0.2]],
];
const lathes = new Map<number, THREE.BufferGeometry>();
const ware = (i: number) => { let g = lathes.get(i); if (!g) lathes.set(i, (g = new THREE.LatheGeometry(GLASSWARE[i].map(([x, y]) => new THREE.Vector2(x, y)), 28))); return g; };
const neutralWare = ['#46484a', '#a9a9a7', '#c9c7c3', '#6b6d6f'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, side: THREE.DoubleSide }));
const clearWare = new THREE.MeshPhysicalMaterial({ color: '#f2f7f8', roughness: 0.03, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });
const ceramics = ['#e8e2d6', '#a9765a', '#39424a', '#8f9a85'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, side: THREE.DoubleSide }));
/** Стъклена врата с тънка рамка. */
function GlassDoor({ x, y, z, w, h, open, frame, side = -1 }: { x: number; y: number; z: number; w: number; h: number; open: boolean; frame: string; side?: 1 | -1 }) {
  const f = 0.022;
  return (
    <Hinge open={open} angle={side * 1.75} position={[side < 0 ? x : x + w, y, z]}>
      <group position-x={(-side * w) / 2}>
        <Box w={f} h={h - 0.004} d={0.02} x={-w / 2 + f / 2 + 0.002} color={frame} rough={0.35} metal={0.6} /><Box w={f} h={h - 0.004} d={0.02} x={w / 2 - f / 2 - 0.002} color={frame} rough={0.35} metal={0.6} />
        <Box w={w - 0.01} h={f} d={0.02} color={frame} rough={0.35} metal={0.6} /><Box w={w - 0.01} h={f} d={0.02} y={h - f - 0.004} color={frame} rough={0.35} metal={0.6} />
        <mesh position={[0, h / 2, 0]} material={glassMaterial}><boxGeometry args={[w - 2 * f, h - 2 * f, 0.005]} /></mesh>
        <Box w={0.012} h={0.24} d={0.02} x={(-side * w) / 2 + side * 0.012} y={h * 0.42} z={0.02} color={frame} rough={0.3} metal={0.8} />
      </group>
    </Hinge>
  );
}
/** Лентите отстрани отвътре и светлината им по гърба. */
function CaseLight({ w, h, d, y, color = LED }: { w: number; h: number; d: number; y: number; color?: string }) {
  return (
    <>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.024), y + h / 2, d / 2 - 0.05]} material={led(color)}><boxGeometry args={[0.006, h - 0.05, 0.01]} /></mesh>)}
      {[-1, 1].map((s) => <mesh key={`g${s}`} position={[s * (w / 4), y + h / 2, -d / 2 + 0.022]} rotation-z={(-s * Math.PI) / 2} material={glow(color, 0.34)} userData={noExport} raycast={() => null}><planeGeometry args={[h - 0.04, w / 2 - 0.02]} /></mesh>)}
      <pointLight position={[0, y + h * 0.7, d / 2 - 0.08]} intensity={0.16} distance={1.6} decay={1.8} color={color} />
    </>
  );
}
const vitrine: Builder = ({ w, d, h, c, open = false, seed = 1 }) => {
  const base = 0.42, H = h - base, n = 5, pots = c.ware === 'neutral' ? neutralWare : ceramics;
  return (
    <group>
      <Box w={w - 0.04} h={0.06} d={d - 0.06} z={-0.02} color={DARK} />
      <Shell w={w} h={base - 0.06} d={d - 0.02} y={0.06} color={c.body} shelves={1} />
      <Door x={-w / 2} y={0.06} z={d / 2 - 0.01} w={w} h={base - 0.06} open={open} color={c.body} handle={null} />
      <Shell w={w} h={H} d={d - 0.02} y={base} color={c.body} inner={c.inner} shelves={0} />
      {Array.from({ length: n }, (_, i) => {
        const y = base + 0.02 + (i * (H - 0.04)) / n;
        return (
          <group key={i} position-y={y}>
            {i > 0 && <mesh material={GLASS.clear.m} position={[0, -0.004, -0.01]}><boxGeometry args={[w - 0.04, 0.008, d - 0.07]} /></mesh>}
            {Array.from({ length: Math.max(2, Math.round(w / 0.16)) }, (_, k, m = Math.max(2, Math.round(w / 0.16))) => {
              const t = (i * 7 + k * 5 + seed) % 9, kind = (i + seed) % 3 === 0 ? 2 : (i + seed) % 3 === 1 ? 0 : 1;
              return <mesh key={k} geometry={ware(kind)} material={kind === 2 ? pots[t % 4] : clearWare} position={[-w / 2 + ((k + 0.5) * w) / m, 0.001, -0.03 + ((t % 3) - 1) * 0.035]} scale={kind === 2 ? 0.8 + (t % 3) * 0.12 : 1} castShadow={kind === 2} />;
            })}
          </group>
        );
      })}
      <CaseLight w={w} h={H} d={d} y={base} color={c.led} />
      <GlassDoor x={-w / 2} y={base} z={d / 2 - 0.01} w={w} h={H} open={open} frame={c.frame} />
    </group>
  );
};
/** Витрина за вино: девет реда бутилки, легнали с гърлото напред. */
const bottle = new THREE.LatheGeometry([[0, -0.15], [0.036, -0.15], [0.0375, -0.14], [0.0375, 0.03], [0.03, 0.065], [0.015, 0.09], [0.014, 0.14], [0, 0.14]].map(([x, y]) => new THREE.Vector2(x, y)), 24).rotateX(Math.PI / 2);
const foil = new THREE.CylinderGeometry(0.0158, 0.0158, 0.055, 20).rotateX(Math.PI / 2);
const bottleMat = ['#1c2a1c', '#2b1416', '#20262b'].map((color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }));
const foilMat = ['#7a1f2b', '#b08d4a', '#1d1d20', '#d9d5cc'].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.5 }));
const wine_cabinet: Builder = ({ w, d, h, c, open = false }) => {
  const rows = 9, foot = 0.1, H = h - foot, step = (H - 0.1) / rows, n = Math.max(1, Math.floor((w - 0.05) / 0.095));
  return (
    <group>
      <Box w={w} h={foot} d={d - 0.1} z={-0.05} color={DARK} />
      <Shell w={w} h={H} d={d - 0.02} y={foot} color={c.body} inner={c.inner} shelves={0} />
      {Array.from({ length: rows }, (_, i) => (
        <group key={i} position-y={foot + 0.045 + i * step}>
          {[0.12, -0.12].map((z) => <Box key={z} w={w - 0.04} h={0.012} d={0.022} z={z} color={c.rack ?? '#9b7048'} />)}
          {Array.from({ length: n }, (_, k) => {
            const t = (i * 5 + k * 3) % 12, x = ((k - (n - 1) / 2) * (w - 0.05)) / n;
            return <group key={k} position={[x, 0.05, 0.05]}><mesh geometry={bottle} material={bottleMat[t % 3]} castShadow /><mesh geometry={foil} material={foilMat[t % 4]} position-z={0.114} /></group>;
          })}
        </group>
      ))}
      <CaseLight w={w} h={H} d={d} y={foot} color={c.led} />
      <GlassDoor x={-w / 2} y={foot} z={d / 2 - 0.01} w={w} h={H} open={open} frame={c.frame} />
    </group>
  );
};

/* ---------- кухня и перално ---------- */
/** Плот без шкаф: над съдомиялна или пералня. */
const worktop: Builder = ({ w, d, h, mats }) => <mesh position-y={h / 2} castShadow receiveShadow geometry={roundedBox(w, h, d)} material={slabMaterial(mats?.top ?? 'quartz_white', w, d)} />;
/** Гръб между плота и горните шкафове, или облицовка на стена. */
const backsplash: Builder = ({ w, d, h, mats }) => {
  const id = mats?.top ?? 'marble_carrara', tile = getMaterialDef(id)!.tile_m;
  return <mesh position-y={h / 2} receiveShadow material={getMaterial(id, [w / tile, h / tile])}><boxGeometry args={[w, h, d]} /></mesh>;
};
const induction: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <Box w={w} h={Math.max(h, 0.008)} d={d} color={c.body} rough={0.06} />
    {[[-0.24, -0.2, 0.09], [0.24, -0.2, 0.07], [-0.24, 0.18, 0.07], [0.24, 0.18, 0.1]].map(([x, z, r], i) => <mesh key={i} position={[x * w, Math.max(h, 0.008) + 0.001, z * d]} rotation-x={-Math.PI / 2}><ringGeometry args={[r - 0.004, r, 48]} /><meshStandardMaterial color="#73777d" emissive="#ff4a1a" emissiveIntensity={open && i !== 1 ? 2.2 : 0} /></mesh>)}
    <Box w={w * 0.34} h={0.001} d={0.012} y={Math.max(h, 0.008)} z={d / 2 - 0.03} color="#e8f2f5" glow={open ? 1.6 : 0.15} />
  </group>
);
/** Абсорбатор под горния шкаф: стъклено чело, метални филтри; включен се издърпва и свети над плота. */
const hood_slim: Builder = ({ w, d, h, c, open = false }) => {
  const t = 0.05, W = w - 0.004;
  return (
    <group>
      <Box w={W} h={h - t} d={d - 0.02} y={t} z={-0.01} color={c.body} rough={0.25} />
      <Box w={W} h={t} d={d - 0.03} z={-0.015} color="#b9bdc1" metal={0.85} rough={0.3} />
      {[-0.25, 0.25].map((x) => <group key={x}>
        <Box w={w * 0.44} h={0.004} d={d * 0.62} x={x * w} y={-0.004} z={-0.02} color="#9ea3a7" metal={0.9} rough={0.35} />
        {Array.from({ length: 9 }, (_, i) => <Box key={i} w={w * 0.42} h={0.003} d={0.006} x={x * w} y={-0.007} z={-0.02 + (i - 4) * d * 0.066} color="#6f757a" metal={0.8} rough={0.4} />)}
      </group>)}
      <Slide open={open} by={[0, 0, 0.13]} position={[0, 0, 0]}>
        <Box w={W} h={0.022} d={0.2} y={0.004} z={d / 2 - 0.12} color="#c3c7ca" metal={0.85} rough={0.28} />
        <Box w={W} h={h - 0.004} d={0.018} y={0.002} z={d / 2 - 0.009} color={c.body} rough={0.08} />
        <Box w={W} h={0.012} d={0.021} y={0.002} z={d / 2 - 0.009} color="#c3c7ca" metal={0.9} rough={0.25} />
        <Box w={0.1} h={0.006} d={0.002} x={w * 0.36} y={h * 0.45} z={d / 2 + 0.001} color="#dfe6ea" glow={open ? 1.8 : 0.1} />
        {[-0.2, 0.2].map((x) => <mesh key={x} position={[x, 0.002, d / 2 - 0.1]} rotation-x={Math.PI / 2}><circleGeometry args={[0.022, 24]} /><meshStandardMaterial color="#ffffff" emissive="#fff1dc" emissiveIntensity={open ? 5 : 0} /></mesh>)}
      </Slide>
    </group>
  );
};

/* ---------- съхранение и стени ---------- */
const tall_cabinet: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(1, Math.round(w / 0.55)), dw = w / n, cut = 0.42;
  const books = ['#7c5a43', '#d7cbb5', '#475664', '#9a4b3c', '#6d7a5c'];
  return (
    <group>
      <Box w={w - 0.04} h={0.06} d={d - 0.06} z={-0.02} color={DARK} />
      <Shell w={w} h={h - 0.06} d={d - 0.02} y={0.06} color={c.body} inner="#efe9dd" shelves={5} />
      {Array.from({ length: Math.round(w * 40) }, (_, i) => <Box key={i} w={0.022 + (i % 3) * 0.006} h={0.19 + (i % 4) * 0.02} d={d * 0.5} x={-w / 2 + 0.05 + (i % Math.round(w * 20)) * 0.045} y={0.06 + ((h - 0.06) * (i < w * 20 ? 3 : 4)) / 6 + 0.006} z={-0.03} color={books[i % 5]} rough={0.9} />)}
      {Array.from({ length: n }, (_, i) => <group key={i}>
        <Door x={-w / 2 + i * dw} y={0.06} z={d / 2 - 0.01} w={dw} h={cut - 0.06} open={open} color={c.body} side={i % 2 ? 1 : -1} handle={null} />
        <Door x={-w / 2 + i * dw} y={cut} z={d / 2 - 0.01} w={dw} h={h - cut} open={open} color={c.body} side={i % 2 ? 1 : -1} handle={DARK} />
      </group>)}
    </group>
  );
};
/** Гардероб по цяла стена: средните две врати са от опушено стъкло и вътре свети. */
const wardrobe_glass: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(4, 2 * Math.round(w / 1)), dw = w / n, calm = c.ware === 'neutral', cloth = calm ? ['#f0f1f1', '#b4b9bd', '#5f656b', '#dfe1e2', '#8f959a', '#3f444a'] : ['#5d7391', '#e6e0d3', '#40454d', '#a98a6a', '#d9d4ca', '#7b8571'];
  const mid = (i: number) => i === n / 2 - 1 || i === n / 2;
  return (
    <group>
      <Shell w={w} h={h} d={d - 0.02} color={c.body} inner={c.inner} shelves={0} />
      <Box w={w - 0.04} h={0.02} d={d - 0.06} y={h - 0.38} z={-0.02} color={c.inner} />
      {Array.from({ length: n / 2 - 1 }, (_, i) => <Box key={i} w={0.018} h={h - 0.04} d={d - 0.05} x={-w / 2 + (i + 1) * 2 * dw} y={0.02} z={-0.015} color={c.inner} />)}
      <mesh position={[0, h - 0.46, -0.02]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.012, 0.012, w - 0.04, 10]} /><meshStandardMaterial color={CHROME} metalness={0.8} roughness={0.3} /></mesh>
      {Array.from({ length: Math.round(w * 11) }, (_, i) => <Box key={i} w={0.036} h={0.78 + ((i * 5) % 4) * 0.1} d={d * 0.6} x={-w / 2 + 0.08 + i * 0.09} y={h - 1.28 - ((i * 5) % 4) * 0.1} z={-0.03} color={cloth[(i * 7) % 6]} rough={0.95} />)}
      {Array.from({ length: n }, (_, i) => <Box key={i} w={dw * 0.7} h={0.26} d={d * 0.6} x={-w / 2 + (i + 0.5) * dw} y={0.03} z={-0.03} color={calm ? (i % 2 ? '#dcdfe1' : '#a9aeb2') : i % 2 ? '#c9b99e' : '#8d857a'} rough={0.9} />)}
      <mesh position={[0, h - 0.4, 0.06]} material={led(c.led ?? LED)}><boxGeometry args={[2 * dw - 0.04, 0.008, 0.012]} /></mesh>
      <pointLight position={[0, h - 0.6, d / 2 - 0.06]} intensity={0.5} distance={2} decay={1.8} color={c.led ?? LED} />
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + i * dw, side = i % 2 ? 1 : -1;
        if (!mid(i)) return <Door key={i} x={x} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} color={c.body} side={side} handle={DARK} />;
        return <GlassDoor key={i} x={x} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} frame={c.frame ?? DARK} side={side} />;
      })}
    </group>
  );
};
/** Вертикални летви върху тъмна основа. */
const slat_panel: Builder = ({ w, d, h, c }) => {
  const g = useMemo(() => { const n = Math.max(2, Math.round(w / 0.042)), s = w / n; return mergeGeometries(Array.from({ length: n }, (_, i) => new THREE.BoxGeometry(s * 0.66, h, d * 0.7).translate(-w / 2 + (i + 0.5) * s, h / 2, d * 0.15)))!; }, [w, d, h]);
  return <group><Box w={w} h={h} d={d * 0.3} z={-d * 0.35} color="#23211f" rough={0.9} /><mesh geometry={g} material={veneerMaterial(c.body, 0.04, h, 'y')} castShadow receiveShadow /></group>;
};
/** Кръгла масичка с набраздено тяло и каменен плот. */
const drum_table: Builder = ({ w, h, c, mats }) => {
  const g = useMemo(() => {
    const n = 44, R = w / 2 - 0.05, s = new THREE.Shape();
    for (let i = 0; i <= n * 8; i++) { const a = (i / (n * 8)) * Math.PI * 2, r = R - 0.007 + 0.009 * Math.abs(Math.sin((a * n) / 2)); if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0); }
    return new THREE.ExtrudeGeometry(s, { depth: h - 0.045, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
  }, [w, h]);
  return (
    <group>
      <mesh position-y={0.01}><cylinderGeometry args={[w / 2 - 0.08, w / 2 - 0.08, 0.02, 48]} /><meshStandardMaterial color={DARK} /></mesh>
      <mesh geometry={g} castShadow receiveShadow><meshStandardMaterial color={c.body} roughness={0.55} /></mesh>
      <mesh position-y={h - 0.0125} castShadow receiveShadow material={slabMaterial(mats?.top ?? 'marble_carrara', w, w)}><cylinderGeometry args={[w / 2, w / 2, 0.025, 72]} /></mesh>
    </group>
  );
};

/* ---------- климатик и баня ---------- */
/** Вътрешно тяло на климатик: E отваря клапата и пуска дисплея. */
const ac_split: Builder = ({ w, d, h, c, open = false }) => {
  const g = useMemo(() => {
    const s = new THREE.Shape(); // профил отстрани: гръб на −d/2, заоблено лице
    s.moveTo(-d / 2, 0.012); s.lineTo(-d / 2, h); s.lineTo(d / 2 - 0.045, h); s.quadraticCurveTo(d / 2, h, d / 2, h - 0.045); s.lineTo(d / 2, 0.085); s.quadraticCurveTo(d / 2 - 0.006, 0.05, d / 2 - 0.045, 0.035); s.lineTo(-d / 2 + 0.05, 0);
    return new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false, curveSegments: 14 }).rotateY(-Math.PI / 2).translate(w / 2, 0, 0);
  }, [w, d, h]);
  return (
    <group>
      <mesh geometry={g} castShadow receiveShadow><meshPhysicalMaterial color={c.body} roughness={0.32} clearcoat={0.35} side={THREE.DoubleSide} /></mesh>
      <Box w={w - 0.05} h={0.004} d={0.004} y={0.098} z={d / 2} color="#c9cbcc" />
      <Box w={w - 0.1} h={0.006} d={0.05} y={0.026} z={d / 2 - 0.062} color="#24272a" />
      <Hinge open={open} axis="x" angle={0.95} position={[0, 0.036, d / 2 - 0.04]}><group position-z={0.002}><Box w={w - 0.08} h={0.008} d={0.07} y={-0.008} z={-0.026} color={c.body} rough={0.3} /></group></Hinge>
      <Box w={0.055} h={0.022} d={0.001} x={w / 2 - 0.12} y={0.14} z={d / 2 + 0.0005} color={open ? '#8fe9ff' : '#e9ebeb'} glow={open ? 1.4 : 0} />
    </group>
  );
};
/** Открит душ: линеен сифон, неподвижно стъкло, квадратна пита и ръчен душ. */
const walkin_shower: Builder = ({ w, d, h, mats, open = false }) => {
  const gw = Math.min(w * 0.55, w - 0.55);
  return (
    <group>
      <mesh position-y={0.012} receiveShadow material={slabMaterial(mats?.top ?? 'porcelain_grey', w, d)}><boxGeometry args={[w, 0.024, d]} /></mesh>
      <Box w={w * 0.6} h={0.003} d={0.06} y={0.024} z={-d / 2 + 0.1} color={CHROME} metal={0.85} rough={0.3} />
      <mesh position={[-w / 2 + gw / 2, 0.024 + (h - 0.024) / 2, d / 2 - 0.01]} material={glassMaterial}><boxGeometry args={[gw, h - 0.024, 0.01]} /></mesh>
      <Box w={0.02} h={h - 0.02} d={0.025} x={-w / 2 + 0.01} y={0.02} z={d / 2 - 0.01} color="#17181a" metal={0.5} rough={0.35} />
      <Box w={gw} h={0.02} d={0.025} x={-w / 2 + gw / 2} y={h - 0.01} z={d / 2 - 0.01} color="#17181a" metal={0.5} rough={0.35} />
      <Box w={0.022} h={h - 1} d={0.022} y={0.98} z={-d / 2 + 0.035} color="#17181a" metal={0.6} rough={0.3} />
      <Box w={0.022} h={0.022} d={0.38} y={h - 0.04} z={-d / 2 + 0.21} color="#17181a" metal={0.6} rough={0.3} />
      <Box w={0.26} h={0.012} d={0.26} y={h - 0.065} z={-d / 2 + 0.38} color="#17181a" metal={0.6} rough={0.3} />
      <Box w={0.27} h={0.045} d={0.05} y={1.02} z={-d / 2 + 0.05} color="#17181a" metal={0.6} rough={0.3} />
      <mesh position={[0.17, 1.35, -d / 2 + 0.07]} rotation-x={0.35} castShadow><cylinderGeometry args={[0.013, 0.015, 0.22, 14]} /><meshStandardMaterial color="#17181a" metalness={0.6} roughness={0.3} /></mesh>
      {open && <mesh position={[0, (h - 0.07) / 2, -d / 2 + 0.38]}><cylinderGeometry args={[0.1, 0.12, h - 0.09, 24, 1, true]} /><meshStandardMaterial color="#e6f5fa" transparent opacity={0.22} depthWrite={false} side={THREE.DoubleSide} /></mesh>}
    </group>
  );
};
/** Огледало, осветено по краищата: матирана лента в стъклото и меко сияние по стената зад него. */
const led_mirror: Builder = ({ w, d, h, c, open = false }) => {
  const g = useMemo(() => {
    const r = Math.min(0.03, w * 0.08), rect = (S: THREE.Path, k: number, q: number) => {
      const a = w / 2 - k, b = h / 2 - k;
      S.moveTo(-a + q, -b); S.lineTo(a - q, -b); S.absarc(a - q, -b + q, q, -Math.PI / 2, 0); S.lineTo(a, b - q); S.absarc(a - q, b - q, q, 0, Math.PI / 2); S.lineTo(-a + q, b); S.absarc(-a + q, b - q, q, Math.PI / 2, Math.PI); S.lineTo(-a, -b + q); S.absarc(-a + q, -b + q, q, Math.PI, Math.PI * 1.5);
      return S;
    };
    const out = rect(new THREE.Shape(), 0, r) as THREE.Shape, band = rect(new THREE.Shape(), 0.012, r - 0.008) as THREE.Shape;
    band.holes = [rect(new THREE.Path(), 0.028, Math.max(0.002, r - 0.022))];
    const e = 0.16, W = w + 2 * e, H = h + 2 * e, quad = (L: number, x: number, y: number, rot: number) => {
      const q = new THREE.BufferGeometry(), a = L / 2, i = a - e;
      q.setAttribute('position', new THREE.Float32BufferAttribute([-i, 0, 0, i, 0, 0, a, e, 0, -i, 0, 0, a, e, 0, -a, e, 0], 3));
      q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 1, 1, 0, 0, 0], 2));
      return q.rotateZ(rot).translate(x, y, 0);
    };
    const halo = mergeGeometries([quad(W, 0, h / 2, 0), quad(W, 0, -h / 2, Math.PI), quad(H, -w / 2, 0, Math.PI / 2), quad(H, w / 2, 0, -Math.PI / 2)])!;
    return { glass: new THREE.ShapeGeometry(out, 10), back: new THREE.ExtrudeGeometry(out, { depth: d - 0.002, bevelEnabled: false, curveSegments: 10 }), band: new THREE.ShapeGeometry(band, 10), halo };
  }, [w, h, d]);
  return (
    <group position-y={h / 2}>
      <mesh geometry={g.back} position-z={-d / 2} castShadow><meshStandardMaterial color="#202224" metalness={0.5} roughness={0.4} /></mesh>
      <group position-z={d / 2 - 0.0015}><Mirror w={w} h={h} geometry={g.glass} /></group>
      <mesh geometry={g.band} position-z={d / 2 + 0.0004} material={led(c.led, open)} />
      {open && <mesh geometry={g.halo} position-z={-d / 2 + 0.004} material={glow(c.led, 0.5)} userData={noExport} raycast={() => null} />}
    </group>
  );
};

export const modernBuilders: Record<string, Builder> = {
  ceiling_tray, led_strip, pendant_trio, vitrine, wine_cabinet, worktop, backsplash, induction, hood_slim, tall_cabinet, wardrobe_glass, slat_panel, drum_table, ac_split, walkin_shower, led_mirror,
};
