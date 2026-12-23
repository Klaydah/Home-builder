import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { skirtingMaterial, wallMaterials } from './materials';
import { getMaterial } from '../materials/library';

const TILED: Record<string, string> = { bathroom: 'wall_tile_long', wc: 'wall_tile_long' };

/** Кутия с UV в метри, за да е мазилката еднакво едра навсякъде. */
const cache = new Map<string, THREE.BufferGeometry>();
function metreBox(w: number, h: number, d: number) {
  const key = [w, h, d].map((v) => v.toFixed(3)).join();
  let g = cache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    const u = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) { const f = i >> 2; u.setXY(i, u.getX(i) * (f < 2 ? d : w), u.getY(i) * (f === 2 || f === 3 ? d : h)); }
    cache.set(key, g);
  }
  return g;
}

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
      /** плочки от пода до тавана, 1 cm пред стената; отворите остават свободни */
      const panels = (s: number, e: number, k: number, id: string, opening: number) => {
        const o = opening < 0 ? undefined : ops.find((x) => Math.abs(M(x.offset) - opening) < 0.005);
        const bands: [number, number][] = o ? [[0, M(o.sill ?? 0)], [M((o.sill ?? 0) + o.height), H]] : [[0, H]];
        for (const [y0, y1] of bands) {
          if (Math.min(y1, H) - y0 < 0.02) continue;
          const mid = (s + e) / 2, off = k * (t / 2 + 0.005), top = Math.min(y1, H);
          out.push({ key: `${w.id}-t-${k}-${s.toFixed(2)}-${y0.toFixed(2)}`, position: [ax + (dx / L) * mid + n[0] * off, base + (y0 + top) / 2, az + (dz / L) * mid + n[1] * off], size: [e - s, top - y0, 0.01], rotY: -ang, material: getMaterial(id), shadow: false });
        }
      };
      const ops = [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset);
      const skirt = (s: number, e: number) => {
        if (e - s < 0.02) return;
        const under = ops.some((x) => Math.abs(M(x.offset) - s) < 0.005 && !x.sill && Math.abs(M(x.offset + x.width) - e) < 0.005);
        for (const k of [1, -1]) {
          // една стена минава покрай няколко стаи: разделя се там, където стаята се сменя
          const roomAt = (m: number) => {
            const px = ax + (dx / L) * m + n[0] * k * (t / 2 + 0.08), pz = az + (dz / L) * m + n[1] * k * (t / 2 + 0.08);
            return level.rooms.find((r) => pointInPolygon([px * 100, pz * 100], r.polygon));
          };
          let from = s, room = roomAt(s + 0.02);
          const flush = (to: number) => {
            if (!room || to - from < 0.03) return;
            const tile = room.wall_material ?? TILED[room.type];
            if (tile && tile !== 'none') return panels(from, to, k, tile, under || !!ops.find((x) => Math.abs(M(x.offset) - s) < 0.005) ? s : -1);
            if (under) return; // под врата няма перваз
            const mid = (from + to) / 2, off = k * (t / 2 + 0.006);
            out.push({ key: `${w.id}-sk-${k}-${from.toFixed(2)}`, position: [ax + (dx / L) * mid + n[0] * off, base + 0.04, az + (dz / L) * mid + n[1] * off], size: [to - from, 0.08, 0.014], rotY: -ang, material: skirtingMaterial, shadow: false });
          };
          for (let m = s + 0.05; m < e; m += 0.05) {
            const r = roomAt(m);
            if (r?.id !== room?.id) { flush(m); from = m; room = r; }
          }
          flush(e);
        }
      };

      let cur = 0;
      for (const o of ops) {
        const s = M(o.offset), e = M(o.offset + o.width), sill = M(o.sill ?? 0), top = sill + M(o.height);
        add(cur, s, 0, H, mat);
        skirt(cur, s);
        if (sill > 0.1 || w.type === 'interior') skirt(s, e);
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
        <mesh key={p.key} position={p.position} rotation-y={p.rotY} material={p.material} geometry={metreBox(...p.size)} castShadow={p.shadow} receiveShadow>
        </mesh>
      ))}
    </group>
  );
}
