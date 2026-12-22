import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { DoorFinish, Level, Opening, Wall } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { useActive } from '../state/live';
import { frameMaterial, glassMaterial } from './materials';
import { roundedBox } from '../lib/rounded';
import { veneerMaterial } from '../materials/library';
import { Hinge, Slide } from './Motion';

export const DOOR_FINISHES: Record<DoorFinish, { name: string; color: string }> = {
  white: { name: 'Бяла', color: '#f1efea' },
  oak: { name: 'Дъб', color: '#b78a5c' },
  walnut: { name: 'Орех', color: '#6b4830' },
  anthracite: { name: 'Антрацит', color: '#3c4046' },
  glass: { name: 'Матово стъкло', color: '#dfe9ec' },
};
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
const trim = new THREE.MeshStandardMaterial({ color: '#e4dfd4', roughness: 0.6 });

function B({ p, s, m }: { p: [number, number, number]; s: [number, number, number]; m: THREE.Material }) {
  if (s.some((x) => x <= 0.001)) return null;
  return (
    <mesh position={p} material={m} castShadow={m !== glassMaterial} receiveShadow geometry={roundedBox(s[0], s[1], s[2], 0.003)} />
  );
}

/** Рамка с крило: x от 0 до w, y от 0 до h, в равнината z = 0. */
function Sash({ w, h, capped }: { w: number; h: number; capped: boolean }) {
  const f = 0.05, d = 0.06;
  return (
    <>
      <B p={[f / 2, h / 2, 0]} s={[f, h, d]} m={frameMaterial} />
      <B p={[w - f / 2, h / 2, 0]} s={[f, h, d]} m={frameMaterial} />
      <B p={[w / 2, f / 2, 0]} s={[w, f, d]} m={frameMaterial} />
      {capped && <B p={[w / 2, h - f / 2, 0]} s={[w, f, d]} m={frameMaterial} />}
      <B p={[w / 2, h / 2, 0]} s={[w - 2 * f, h - (capped ? 2 * f : f), 0.02]} m={glassMaterial} />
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
    const mid = o.offset + o.width / 2;
    const cx = wall.start[0] + ux * mid, cz = wall.start[1] + uz * mid;
    // +z в локалните координати = (-uz, ux) в плана; крилото се отваря към стаята
    const inside = (s: number) => level.rooms.some((r) => pointInPolygon([cx - uz * s * 40, cz + ux * s * 40], r.polygon));
    return {
      pos: [M(wall.start[0] + ux * o.offset), M(level.elevation ?? 0), M(wall.start[1] + uz * o.offset)] as [number, number, number],
      rot: -Math.atan2(uz, ux),
      side: inside(1) ? 1 : -1,
    };
  }, [wall, o, level]);

  const w = M(o.width), sill = M(o.sill ?? 0), t = M(wall.thickness);
  const top = Math.min(sill + M(o.height), cut === null ? Infinity : M(cut));
  const h = top - sill;
  const capped = cut === null || sill + M(o.height) <= M(cut);
  if (o.type === 'opening' || h <= 0.05) return null;

  const pick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onPick(o.id, e.delta);
  };
  const swing = -g.side * 1.65; // около 95° навътре
  let body;
  if (o.type === 'door' || o.type === 'entrance') {
    const mat = finishMat[o.finish ?? (o.type === 'entrance' ? 'walnut' : 'oak')];
    const c = 0.06, z = g.side * (t / 2 - 0.03);
    body = (
      <>
        <B p={[c / 2, h / 2, 0]} s={[c, h, t + 0.03]} m={trim} />
        <B p={[w - c / 2, h / 2, 0]} s={[c, h, t + 0.03]} m={trim} />
        {capped && <B p={[w / 2, h - c / 2, 0]} s={[w, c, t + 0.03]} m={trim} />}
        <Hinge open={open} angle={swing} position={[c, 0, z]}>
          <B p={[(w - 2 * c) / 2, h / 2, 0]} s={[w - 2 * c - 0.006, h - (capped ? c + 0.01 : 0), 0.045]} m={mat} />
          {h > 1.04 &&
            [1, -1].map((s) => (
              <group key={s}>
                <B p={[w - 2 * c - 0.07, 1.02, s * 0.045]} s={[0.018, 0.018, 0.05]} m={steel} />
                <B p={[w - 2 * c - 0.12, 1.02, s * 0.068]} s={[0.12, 0.018, 0.014]} m={steel} />
              </group>
            ))}
        </Hinge>
      </>
    );
  } else if (o.type === 'sliding_door') {
    const n = Math.max(2, Math.round(w / 1.2)), pw = w / n;
    body = (
      <>
        {Array.from({ length: n - 1 }, (_, i) => (
          <group key={i} position={[(i + 1) * pw, 0, -0.035]}><Sash w={pw} h={h} capped={capped} /></group>
        ))}
        <Slide open={open} by={[pw * 0.95, 0, 0]} position={[0, 0, 0.035]}><Sash w={pw} h={h} capped={capped} /></Slide>
      </>
    );
  } else {
    const n = Math.max(1, Math.round(w / 0.9)), pw = w / n;
    body = (
      <>
        <Hinge open={open} angle={swing * (o.type === 'window' ? 0.75 : 1)}><Sash w={pw} h={h} capped={capped} /></Hinge>
        {Array.from({ length: n - 1 }, (_, i) => (
          <group key={i} position={[(i + 1) * pw, 0, 0]}><Sash w={pw} h={h} capped={capped} /></group>
        ))}
        {o.type === 'window' && <B p={[w / 2, -0.015, g.side * (t / 2 + 0.06)]} s={[w + 0.1, 0.03, 0.18]} m={trim} />}
      </>
    );
  }
  return (
    <group position={g.pos} rotation-y={g.rot} name={`opening:${o.type}:${o.id}`}>
      <group position-y={sill} onClick={pick}>
        {body}
        {selected && (
          <mesh position={[w / 2, h / 2, 0]} raycast={() => null} userData={{ noExport: true }}>
            <boxGeometry args={[w + 0.04, h + 0.04, t + 0.08]} />
            <meshBasicMaterial color="#1240e0" wireframe />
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
