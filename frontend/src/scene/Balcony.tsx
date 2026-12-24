import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level, Pt } from '../types/plan';
import { M } from '../lib/geometry';
import { RAIL_H, isBalcony, railsOf } from '../lib/balcony';
import { FRAMES, glassMaterial, wallMaterials } from './materials';

/** Стена по линията: дебела t, от y0 до y1 (метри). */
function along(line: Pt[], t: number, y0: number, y1: number) {
  const n = line.length, side = (k: number) => line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return new THREE.Vector2(M(p[0]) - ((b[1] - a[1]) / l) * k, -(M(p[1]) + ((b[0] - a[0]) / l) * k));
  });
  const g = new THREE.ExtrudeGeometry(new THREE.Shape([...side(t / 2), ...side(-t / 2).reverse()]), { depth: y1 - y0, bevelEnabled: false });
  return g.rotateX(-Math.PI / 2).translate(0, y0, 0);
}

/** Плочата и стъкленият парапет на балконите. */
export function Balconies({ level }: { level: Level }) {
  const list = useMemo(() => level.rooms.filter(isBalcony).map((r) => {
    const lines = railsOf(level, r), h = M(RAIL_H), solid = Math.min(M(r.parapet_solid ?? 8), h - 0.1);
    const slab = new THREE.ExtrudeGeometry(new THREE.Shape(r.polygon.map(([x, y]) => new THREE.Vector2(M(x), -M(y)))), { depth: 0.18, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -0.185, 0);
    return { id: r.id, slab, curb: lines.map((l) => along(l, r.parapet_solid ? 0.15 : 0.1, -0.18, solid)), glass: lines.map((l) => along(l, 0.016, solid + 0.02, h - 0.04)), top: lines.map((l) => along(l, 0.05, h - 0.04, h)) };
  }), [level]);
  return (
    <group position-y={M(level.elevation ?? 0)} name="balconies">
      {list.map((b) => (
        <group key={b.id}>
          <mesh geometry={b.slab} material={wallMaterials.exterior} receiveShadow />
          {b.curb.map((g, i) => <mesh key={`c${i}`} geometry={g} material={wallMaterials.exterior} castShadow receiveShadow />)}
          {b.glass.map((g, i) => <mesh key={`g${i}`} geometry={g} material={glassMaterial} />)}
          {b.top.map((g, i) => <mesh key={`t${i}`} geometry={g} material={FRAMES.anthracite.m} castShadow />)}
        </group>
      ))}
    </group>
  );
}
