import { useMemo, type ReactNode } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { DoorFinish, DoorStyle, Level, Opening, Wall } from '../types/plan';
import { M } from '../lib/geometry';
import { CASING, isLeaf, leavesOf, modeOf, panes, sideOf } from '../lib/openings';
import { useActive } from '../state/live';
import { FRAMES, GLASS, isGlass } from './materials';
import { roundedBox } from '../lib/rounded';
import { veneerMaterial } from '../materials/library';
import { Hinge, Slide } from './Motion';

export const DOOR_FINISHES: Record<DoorFinish, { name: string; color: string }> = {
  white: { name: 'Бяла', color: '#f1efea' },
  oak: { name: 'Дъб', color: '#b78a5c' },
  walnut: { name: 'Орех', color: '#6b4830' },
  grey: { name: 'Сива', color: '#a5a8aa' },
  sage: { name: 'Градински чай', color: '#8f9c83' },
  navy: { name: 'Тъмносиня', color: '#2f4256' },
  anthracite: { name: 'Антрацит', color: '#3c4046' },
  black: { name: 'Черна', color: '#17181a' },
  glass: { name: 'Матово стъкло', color: '#dfe9ec' },
};
export const DOOR_STYLES: Record<DoorStyle, string> = { flat: 'Гладка', panel: 'Касетирана', glazed: 'С прозорец' };
const finishMat = Object.fromEntries(
  Object.entries(DOOR_FINISHES).map(([k, v]) => [
    k,
    k === 'glass'
      ? new THREE.MeshPhysicalMaterial({ color: v.color, roughness: 0.55, transmission: 0.6, transparent: true, opacity: 0.8 })
      : k === 'oak' || k === 'walnut'
        ? veneerMaterial(v.color, 0.8, 2, 'y')
        : new THREE.MeshPhysicalMaterial({ color: v.color, roughness: 0.4, clearcoat: 0.25, clearcoatRoughness: 0.3 }),
  ]),
) as unknown as Record<DoorFinish, THREE.Material>;
const steel = new THREE.MeshStandardMaterial({ color: '#b9bcc2', roughness: 0.25, metalness: 0.9 });
/** боядисаните врати са с каса в същия цвят, дървените са с бяла */
const PAINTED = new Set<string>(['grey', 'anthracite', 'black', 'sage', 'navy']);
const trim = new THREE.MeshStandardMaterial({ color: '#e9e8e4', roughness: 0.6 });

function B({ p, s, m }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material }) {
  if (s.some((x) => x <= 0.001)) return null;
  return <mesh position={p} material={m} castShadow={!isGlass(m)} receiveShadow geometry={roundedBox(s[0], s[1], s[2], 0.003)} />;
}

/** Рамка с крило: x от 0 до w, y от 0 до h, в равнината z = 0. handle: от коя страна е дръжката. */
function Sash({ w, h, capped, frame, glass, handle }: { w: number; h: number; capped: boolean; frame: THREE.Material; glass: THREE.Material; handle?: 'end' | 'start' | 'top' }) {
  const f = 0.05, d = 0.06, hx = handle === 'top' ? w / 2 : handle === 'start' ? f / 2 : w - f / 2;
  return (
    <>
      <B p={[f / 2, h / 2, 0]} s={[f, h, d]} m={frame} />
      <B p={[w - f / 2, h / 2, 0]} s={[f, h, d]} m={frame} />
      <B p={[w / 2, f / 2, 0]} s={[w, f, d]} m={frame} />
      {capped && <B p={[w / 2, h - f / 2, 0]} s={[w, f, d]} m={frame} />}
      <B p={[w / 2, h / 2, 0]} s={[w - 2 * f, h - (capped ? 2 * f : f), 0.02]} m={glass} />
      {handle && capped && [1, -1].map((s) => <B key={s} p={[hx, handle === 'top' ? h - f / 2 : Math.min(h / 2, 1.05), s * 0.045]} s={handle === 'top' ? [0.12, 0.018, 0.02] : [0.018, 0.12, 0.02]} m={steel} />)}
    </>
  );
}

/** Крилото на врата: x от 0 до w. Стилът добавя касети или стъкло. */
function DoorLeaf({ w, h, m, style, glass }: { w: number; h: number; m: THREE.Material; style: DoorStyle; glass: THREE.Material }) {
  const d = 0.045, s = 0.11;
  if (style === 'glazed' && h > 1.5) {
    const y0 = 0.95, top = h - s;
    return (
      <>
        <B p={[s / 2, h / 2, 0]} s={[s, h, d]} m={m} /><B p={[w - s / 2, h / 2, 0]} s={[s, h, d]} m={m} />
        <B p={[w / 2, y0 / 2, 0]} s={[w - 2 * s, y0, d]} m={m} /><B p={[w / 2, h - s / 2, 0]} s={[w - 2 * s, s, d]} m={m} />
        <B p={[w / 2, (y0 + top) / 2, 0]} s={[w - 2 * s, top - y0, 0.012]} m={glass} />
        <B p={[w / 2, (y0 + top) / 2, 0]} s={[0.02, top - y0, d * 0.8]} m={m} />
      </>
    );
  }
  const boxes = style === 'panel' && h > 1.5 ? [[0.13, 0.82], [1.02, h - 0.13]] : [];
  return (
    <>
      <B p={[w / 2, h / 2, 0]} s={[w, h, d]} m={m} />
      {boxes.flatMap(([a, b], i) => [1, -1].flatMap((k) => {
        const z = k * (d / 2 + 0.004), x0 = s, x1 = w - s, t = 0.022;
        return [
          <B key={`${i}${k}a`} p={[(x0 + x1) / 2, a, z]} s={[x1 - x0, t, 0.014]} m={m} />, <B key={`${i}${k}b`} p={[(x0 + x1) / 2, b, z]} s={[x1 - x0, t, 0.014]} m={m} />,
          <B key={`${i}${k}c`} p={[x0, (a + b) / 2, z]} s={[t, b - a, 0.014]} m={m} />, <B key={`${i}${k}d`} p={[x1, (a + b) / 2, z]} s={[t, b - a, 0.014]} m={m} />,
          <B key={`${i}${k}e`} p={[(x0 + x1) / 2, (a + b) / 2, z - k * 0.002]} s={[x1 - x0 - 0.09, b - a - 0.09, 0.012]} m={m} />,
        ];
      }))}
    </>
  );
}

function OneOpening({ wall, o, level, cut, selected, onPick }: {
  wall: Wall; o: Opening; level: Level; cut: number | null; selected: boolean; onPick: (id: string, delta: number) => void;
}) {
  const open = useActive(o.id);
  const g = useMemo(() => {
    const L = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]) || 1;
    const ux = (wall.end[0] - wall.start[0]) / L, uz = (wall.end[1] - wall.start[1]) / L;
    return { pos: [M(wall.start[0] + ux * o.offset), M(level.elevation ?? 0), M(wall.start[1] + uz * o.offset)] as [number, number, number], rot: -Math.atan2(uz, ux), side: sideOf(level, wall, o) };
  }, [wall, o, level]);

  const w = M(o.width), sill = M(o.sill ?? 0), t = M(wall.thickness), side = g.side;
  const top = Math.min(sill + M(o.height), cut === null ? Infinity : M(cut));
  const h = top - sill;
  const capped = cut === null || sill + M(o.height) <= M(cut);
  if (o.type === 'opening' || h <= 0.05) return null;

  const pick = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick(o.id, e.delta); };
  const mode = modeOf(o), leaves = leavesOf(o, side), glass = GLASS[o.glass ?? 'clear'].m, frame = FRAMES[o.frame ?? 'anthracite'].m, sash = { h, capped, frame, glass };
  let body: ReactNode;
  if (isLeaf(o)) {
    const mat = finishMat[o.finish ?? (o.type === 'entrance' ? 'walnut' : 'oak')], c = M(CASING), lh = h - (capped ? c + 0.01 : 0), jamb = PAINTED.has(o.finish ?? '') ? mat : trim;
    const handle = (x: number, dir: number) => h > 1.04 && [1, -1].map((s) => (
      <group key={s}><B p={[x, 1.02, s * 0.045]} s={[0.018, 0.018, 0.05]} m={steel} /><B p={[x - dir * 0.05, 1.02, s * 0.068]} s={[0.12, 0.018, 0.014]} m={steel} /></group>
    ));
    const leaf = (lw: number) => <DoorLeaf w={lw} h={lh} m={mat} style={o.finish === 'glass' ? 'flat' : (o.style ?? 'flat')} glass={glass} />;
    body = (
      <>
        <B p={[c / 2, h / 2, 0]} s={[c, h, t + 0.03]} m={jamb} />
        <B p={[w - c / 2, h / 2, 0]} s={[c, h, t + 0.03]} m={jamb} />
        {capped && <B p={[w / 2, h - c / 2, 0]} s={[w, c, t + 0.03]} m={jamb} />}
        {leaves.map((l, i) => (
          <Hinge key={`${mode}${i}${l.dir}${side}`} open={open} angle={-l.dir * side * 1.65} position={[M(l.x), 0, side * (t / 2 - 0.03)]}>
            <group position-x={l.dir > 0 ? 0 : -M(l.len)}>{leaf(M(l.len))}</group>
            {handle(l.dir * (M(l.len) - 0.07), l.dir)}
          </Hinge>
        ))}
        {mode === 'slide' && (() => {
          // плъзга се по стената пред касата, към страната на пантите
          const dir = (o.hinge === 'right') === (side === 1) ? 1 : -1, z = side * (t / 2 + 0.045), lw = w + 0.02;
          return (
            <>
              <B p={[w / 2 + (dir * w) / 2, h + 0.03, z]} s={[2 * w, 0.045, 0.03]} m={FRAMES.black.m} />
              <Slide key={`s${dir}${side}`} open={open} by={[dir * (w - 0.06), 0, 0]} position={[-0.01, 0, z]}>
                {leaf(lw)}
                {h > 1.04 && [1, -1].map((s) => <B key={s} p={[dir > 0 ? 0.07 : lw - 0.07, 1.02, s * 0.035]} s={[0.02, 0.26, 0.022]} m={steel} />)}
              </Slide>
            </>
          );
        })()}
      </>
    );
  } else if (mode === 'slide' || (o.type === 'sliding_door' && mode === 'fixed')) {
    const n = panes(o), pw = w / n, last = (o.hinge === 'right') === (side === 1);
    body = (
      <>
        {Array.from({ length: n }, (_, i) => i).filter((i) => mode === 'fixed' || i !== (last ? n - 1 : 0)).map((i) => <group key={i} position={[i * pw, 0, -0.035]}><Sash w={pw} {...sash} /></group>)}
        {mode === 'slide' && <Slide key={String(last)} open={open} by={[(last ? -1 : 1) * pw * 0.95, 0, 0]} position={[last ? w - pw : 0, 0, 0.035]}><Sash w={pw} {...sash} handle={last ? 'end' : 'start'} /></Slide>}
      </>
    );
  } else {
    const n = panes(o), pw = w / n, moving = new Set(mode === 'tilt' ? [0] : leaves.map((l) => (l.dir > 0 ? 0 : n - 1)));
    body = (
      <>
        {leaves.map((l, i) => (
          <Hinge key={`${mode}${i}${l.dir}${side}`} open={open} angle={-l.dir * side * 1.65 * (o.type === 'window' ? 0.75 : 1)} position={[M(l.x), 0, 0]}>
            <group position-x={l.dir > 0 ? 0 : -pw}><Sash w={pw} {...sash} handle={l.dir > 0 ? 'end' : 'start'} /></group>
          </Hinge>
        ))}
        {mode === 'tilt' && <Hinge key={`tilt${side}`} open={open} axis="x" angle={side * 0.17}><Sash w={pw} {...sash} handle="top" /></Hinge>}
        {Array.from({ length: n }, (_, i) => i).filter((i) => !moving.has(i)).map((i) => <group key={i} position={[i * pw, 0, 0]}><Sash w={pw} {...sash} /></group>)}
      </>
    );
  }
  const inner = side * (o.swing === 'out' ? -1 : 1);
  return (
    <group position={g.pos} rotation-y={g.rot} name={`opening:${o.type}:${o.id}`} userData={{ target: { kind: 'opening', id: o.id } }}>
      <group position-y={sill} onClick={pick}>
        {body}
        {o.type === 'window' && <B p={[w / 2, -0.015, inner * (t / 2 + 0.06)]} s={[w + 0.1, 0.03, 0.18]} m={trim} />}
        {selected && (
          <mesh position={[w / 2, h / 2, 0]} raycast={() => null} userData={{ noExport: true }}>
            <boxGeometry args={[w + 0.04, h + 0.04, t + 0.08]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            <Edges color="#ffc933" toneMapped={false} />
          </mesh>
        )}
      </group>
    </group>
  );
}

export function Openings({ level, cut, selectedId, onPick }: { level: Level; cut: number | null; selectedId: string | null; onPick: (id: string, delta: number) => void }) {
  return (
    <group>
      {level.walls.flatMap((w) => (w.openings ?? []).map((o) => <OneOpening key={o.id} wall={w} o={o} level={level} cut={cut} selected={o.id === selectedId} onPick={onPick} />))}
    </group>
  );
}
