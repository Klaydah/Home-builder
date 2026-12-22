import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { skirtingMaterial, wallMaterials } from './materials';

interface Piece {
  key: string;
  position: [number, number, number];
  size: [number, number, number];
  rotY: number;
  material: THREE.Material;
  shadow: boolean;
}

/**
 * Строи стените на един етаж от сегменти: пълни части между отворите,
 * парапет под прозореца и щурц над отвора. Вратите и прозорците са в Openings.tsx.
 * cutHeight (cm) реже стените за изгледите „разрез“ и „отгоре“.
 */
export function Walls({ level, cutHeight }: { level: Level; cutHeight: number | null }) {
  const pieces = useMemo(() => {
    const out: Piece[] = [];
    const base = M(level.elevation ?? 0);
    for (const w of level.walls) {
      const H = M(Math.min(w.height ?? level.ceiling_height, cutHeight ?? Infinity));
      const [ax, az] = [M(w.start[0]), M(w.start[1])];
      const [bx, bz] = [M(w.end[0]), M(w.end[1])];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 1e-4) continue;
      const ang = Math.atan2(dz, dx);
      const t = M(w.thickness);
      const mat = wallMaterials[w.type];

      const add = (s: number, e: number, y0: number, y1: number, m: THREE.Material) => {
        if (e - s < 0.005 || y1 - y0 < 0.005) return;
        const mid = (s + e) / 2;
        out.push({
          key: `${w.id}-${out.length}`,
          position: [ax + (dx / L) * mid, base + (y0 + y1) / 2, az + (dz / L) * mid],
          size: [e - s, y1 - y0, t],
          rotY: -ang,
          material: m,
          shadow: true,
        });
      };

      // перваз само откъм стаите
      const n = [-dz / L, dx / L];
      const skirt = (s: number, e: number) => {
        if (e - s < 0.05) return;
        const mid = (s + e) / 2;
        for (const k of [1, -1]) {
          const px = ax + (dx / L) * mid + n[0] * k * (t / 2 + 0.08), pz = az + (dz / L) * mid + n[1] * k * (t / 2 + 0.08);
          if (!level.rooms.some((r) => pointInPolygon([px * 100, pz * 100], r.polygon))) continue;
          const off = k * (t / 2 + 0.006);
          out.push({ key: `${w.id}-sk-${k}-${s.toFixed(2)}`, position: [ax + (dx / L) * mid + n[0] * off, base + 0.04, az + (dz / L) * mid + n[1] * off], size: [e - s, 0.08, 0.014], rotY: -ang, material: skirtingMaterial, shadow: false });
        }
      };

      let cur = 0;
      const ops = [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset);
      for (const o of ops) {
        const s = M(o.offset), e = M(o.offset + o.width), sill = M(o.sill ?? 0), top = sill + M(o.height);
        add(cur, s, 0, H, mat);
        skirt(cur, s);
        if (sill > 0.1) skirt(s, e);
        add(s, e, 0, Math.min(sill, H), mat);
        add(s, e, Math.min(top, H), H, mat);
        cur = e;
      }
      add(cur, L, 0, H, mat);
      skirt(cur, L);

      // колони в краищата, за да няма дупки в ъглите
      for (const [px, pz] of [[ax, az], [bx, bz]]) {
        out.push({ key: `${w.id}-post-${px}-${pz}`, position: [px, base + H / 2, pz], size: [t, H, t], rotY: 0, material: mat, shadow: true });
      }
    }
    return out;
  }, [level, cutHeight]);

  return (
    <group name="walls">
      {pieces.map((p) => (
        <mesh key={p.key} position={p.position} rotation-y={p.rotY} material={p.material} castShadow={p.shadow} receiveShadow>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
    </group>
  );
}
