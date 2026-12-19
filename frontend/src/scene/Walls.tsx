import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level } from '../types/plan';
import { M } from '../lib/geometry';
import { doorMaterial, frameMaterial, glassMaterial, wallMaterials } from './materials';

interface Piece {
  key: string;
  position: [number, number, number];
  size: [number, number, number];
  rotY: number;
  material: THREE.Material;
  shadow: boolean;
}

/** Какво запълва отвора. null = празен отвор (вътрешните врати се показват отворени). */
function fillFor(type: string): THREE.Material | null {
  if (type === 'entrance') return doorMaterial;
  if (type === 'window' || type === 'balcony_door' || type === 'sliding_door') return glassMaterial;
  return null;
}

/**
 * Строи стените на един етаж от сегменти: пълни части между отворите,
 * парапет под прозореца, щурц над отвора и пълнеж (стъкло/врата).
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

      const add = (s: number, e: number, y0: number, y1: number, m: THREE.Material, depth: number | false = false) => {
        if (e - s < 0.005 || y1 - y0 < 0.005) return;
        const mid = (s + e) / 2;
        out.push({
          key: `${w.id}-${out.length}`,
          position: [ax + (dx / L) * mid, base + (y0 + y1) / 2, az + (dz / L) * mid],
          size: [e - s, y1 - y0, depth === false ? t : depth],
          rotY: -ang,
          material: m,
          shadow: m !== glassMaterial,
        });
      };

      let cur = 0;
      const ops = [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset);
      for (const o of ops) {
        const s = M(o.offset), e = M(o.offset + o.width), sill = M(o.sill ?? 0), top = sill + M(o.height);
        add(cur, s, 0, H, mat);
        add(s, e, 0, Math.min(sill, H), mat);
        add(s, e, Math.min(top, H), H, mat);
        const fill = fillFor(o.type);
        const fy1 = Math.min(top, H);
        if (fill && fy1 > sill) {
          add(s + 0.02, e - 0.02, sill, fy1, fill, 0.03);
          if (fill === glassMaterial) {
            // тъмна алуминиева рамка + разделители, както при истинската дограма
            const f = 0.05, fd = 0.08;
            add(s, s + f, sill, fy1, frameMaterial, fd);
            add(e - f, e, sill, fy1, frameMaterial, fd);
            add(s, e, sill, sill + f, frameMaterial, fd);
            if (top <= H) add(s, e, fy1 - f, fy1, frameMaterial, fd);
            const panes = Math.max(1, Math.round((e - s) / 0.9));
            for (let k = 1; k < panes; k++) {
              const x = s + ((e - s) * k) / panes;
              add(x - 0.025, x + 0.025, sill, fy1, frameMaterial, fd);
            }
          }
        }
        cur = e;
      }
      add(cur, L, 0, H, mat);

      // колони в краищата, за да няма дупки в ъглите
      for (const [px, pz] of [[ax, az], [bx, bz]]) {
        out.push({ key: `${w.id}-post-${px}-${pz}`, position: [px, base + H / 2, pz], size: [t, H, t], rotY: 0, material: mat, shadow: true });
      }
    }
    return out;
  }, [level, cutHeight]);

  return (
    <group>
      {pieces.map((p) => (
        <mesh key={p.key} position={p.position} rotation-y={p.rotY} material={p.material} castShadow={p.shadow} receiveShadow>
          <boxGeometry args={p.size} />
        </mesh>
      ))}
    </group>
  );
}
