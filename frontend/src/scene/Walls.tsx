import { useMemo } from 'react';
import * as THREE from 'three';
import type { Level } from '../types/plan';
import { M, pointInPolygon } from '../lib/geometry';
import { Edges } from '@react-three/drei';
import type { ThreeEvent } from '@react-three/fiber';
import { paintMaterial, skirtingMaterial, wallMaterials } from './materials';
import { getMaterial } from '../materials/library';
import { PAINTS, coatOf } from '../lib/openings';
import { isBalcony } from '../lib/balcony';

/** Кутия с UV в метри. u0, v0: откъде започва по стената, за да не се чупят фугите над и до прозорците. */
const cache = new Map<string, THREE.BufferGeometry>();
function metreBox(w: number, h: number, d: number, u0: number = 0, v0: number = 0) {
  const key = [w, h, d, u0, v0].map((v) => v.toFixed(4)).join();
  let g = cache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    const u = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) { const f = i >> 2; u.setXY(i, u.getX(i) * (f < 2 ? d : w) + (f === 4 ? u0 : f === 5 ? -u0 - w : 0), u.getY(i) * (f === 2 || f === 3 ? d : h) + (f === 2 || f === 3 ? 0 : v0)); }
    // тънка боя или плочки: ръбовете гледат като лицето, иначе в застъпването проблясва светла нишка
    const thin = [w, h, d].findIndex((v) => v <= 0.012);
    if (thin >= 0) {
      const n = g.attributes.normal as THREE.BufferAttribute, q = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < n.count; i++) if (!n.getComponent(i, thin)) { n.setXYZ(i, 0, 0, 0); n.setComponent(i, thin, Math.sign(q.getComponent(i, thin))); }
    }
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
  uv?: [number, number];
  wall: string;
  room?: string;
}

/**
 * Строи стените на един етаж от сегменти: пълни части между отворите,
 * парапет под прозореца и щурц над отвора. Вратите и прозорците са в Openings.tsx.
 * cutHeight (cm) реже стените за изгледите „разрез“ и „отгоре“.
 */
export function Walls({ level, cutHeight, selected, onPick }: { level: Level; cutHeight: number | null; selected?: string; onPick?: (wall: string, room: string | null, delta: number) => void }) {
  const pieces = useMemo(() => {
    const out: Piece[] = [];
    const base = M(level.elevation ?? 0);
    /** точката е в друга стена, която минава оттук: боята ѝ вече покрива лицето и второ парче под нея проблясва по ръбовете */
    const covered = (own: Level['walls'][number], x: number, z: number) => level.walls.some((v) => {
      if (v === own) return false;
      const ux = M(v.end[0] - v.start[0]), uz = M(v.end[1] - v.start[1]), l = Math.hypot(ux, uz), px = x - M(v.start[0]), pz = z - M(v.start[1]), at = (px * ux + pz * uz) / l;
      return at > 0 && at < l && Math.abs(px * uz - pz * ux) / l < M(v.thickness) / 2 && !v.openings?.some((o) => at > M(o.offset) && at < M(o.offset + o.width));
    });
    for (const w of level.walls) {
      const H = M(Math.min(w.height ?? level.ceiling_height, cutHeight ?? Infinity));
      const [ax, az] = [M(w.start[0]), M(w.start[1])];
      const [bx, bz] = [M(w.end[0]), M(w.end[1])];
      const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 1e-4) continue;
      const ang = Math.atan2(dz, dx);
      const t = M(w.thickness);
      const facade = w.type === 'exterior' ? level.facade : undefined;
      // сърцевината се вижда по отворите и краищата: вътре е с боята на стаята
      const side = (k: number) => level.rooms.find((r) => pointInPolygon([((ax + bx) / 2 - (dz / L) * k * (t / 2 + 0.08)) * 100, ((az + bz) / 2 + (dx / L) * k * (t / 2 + 0.08)) * 100], r.polygon))?.wall_color;
      const paint = w.type === 'interior' ? side(1) ?? side(-1) : undefined;
      const mat = facade?.material ? getMaterial(facade.material) : facade?.color ? paintMaterial(facade.color, true) : paint ? paintMaterial(paint) : wallMaterials[w.type];

      // цветът на фасадата стига до рамката на прозореца; навътре страниците на отвора са с боята на стаята
      const inside = (at: number, k: number) => level.rooms.find((r) => !isBalcony(r) && pointInPolygon([(ax + (dx / L) * at - (dz / L) * k * (t / 2 + 0.08)) * 100, (az + (dz / L) * at + (dx / L) * k * (t / 2 + 0.08)) * 100], r.polygon));
      const add = (s: number, e: number, y0: number, y1: number, m: THREE.Material) => {
        if (e - s < 0.005 || y1 - y0 < 0.005) return;
        const mid = (s + e) / 2, a = facade && inside(mid, 1), b = facade && inside(mid, -1), room = a ?? b, k = a ? 1 : -1, skin = room && !(a && b) && t > 0.24 ? 0.14 : 0;
        const slab = (d: number, off: number, x: THREE.Material) => out.push({
          key: `${w.id}-${out.length}`,
          position: [ax + (dx / L) * mid - (dz / L) * off, base + (y0 + y1) / 2, az + (dz / L) * mid + (dx / L) * off],
          size: [e - s, y1 - y0, d],
          rotY: -ang,
          material: x,
          shadow: true,
          uv: [s, y0],
          wall: w.id,
        });
        if (!skin) { slab(t, 0, m); return; }
        slab(skin, (-k * (t - skin)) / 2, m);
        slab(t - skin, (k * skin) / 2, paintMaterial(coatOf(room!, w.id).color ?? PAINTS[0][0]));
      };

      // перваз само откъм стаите
      const n = [-dz / L, dx / L];
      /** боя или облицовка от пода до тавана, 4–10 mm пред стената; отворите остават свободни; парчетата се застъпват с 1 mm, за да не прозира цепка */
      const panels = (s: number, e: number, k: number, m: THREE.Material, depth: number, room: string, opening: number) => {
        const th = opening < 0 ? depth : depth - 0.0006; // застъпените парчета не са в една равнина, за да не трептят
        const o = opening < 0 ? undefined : ops.find((x) => Math.abs(M(x.offset) - opening) < 0.005);
        const bands: [number, number][] = o ? [[0, M(o.sill ?? 0)], [M((o.sill ?? 0) + o.height), H]] : [[0, H]];
        for (const [y0, y1] of bands) {
          if (Math.min(y1, H) - y0 < 0.02) continue;
          const mid = (s + e) / 2, off = k * (t / 2 + th / 2), top = Math.min(y1, H);
          out.push({ key: `${w.id}-t-${k}-${s.toFixed(2)}-${y0.toFixed(2)}`, position: [ax + (dx / L) * mid + n[0] * off, base + (y0 + top) / 2, az + (dz / L) * mid + n[1] * off], size: [e - s + 0.002, top - y0 + 0.002, th], rotY: -ang, material: m, shadow: false, uv: [s, y0], wall: w.id, room });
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
            const coat = coatOf(room, w.id), color = coat.color ?? PAINTS[0][0], at = ops.some((x) => Math.abs(M(x.offset) - s) < 0.005) ? s : -1;
            if (coat.material) return panels(from, to, k, getMaterial(coat.material), 0.01, room.id, at);
            panels(from, to, k, paintMaterial(color), 0.004, room.id, at);
            if (under) return; // под врата няма перваз
            const mid = (from + to) / 2, off = k * (t / 2 + 0.006);
            out.push({ key: `${w.id}-sk-${k}-${from.toFixed(2)}`, position: [ax + (dx / L) * mid + n[0] * off, base + 0.04, az + (dz / L) * mid + n[1] * off], size: [to - from, 0.08, 0.016], rotY: -ang, material: skirtingMaterial(room.skirting_color), shadow: false, wall: w.id, room: room.id });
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
        skirt(s, e);
        add(s, e, 0, Math.min(sill, H), mat);
        add(s, e, Math.min(top, H), H, mat);
        cur = e;
      }
      add(cur, L, 0, H, mat);
      skirt(cur, L);

      // колони в краищата, за да няма дупки в ъглите
      for (const [px, pz] of [[ax, az], [bx, bz]]) {
        out.push({ key: `${w.id}-post-${px}-${pz}`, position: [px, base + H / 2, pz], size: [t, H, t], rotY: 0, material: mat, shadow: true, wall: w.id });
        // челото на колоната, което остава да се вижда в стая, е с нейната боя (по половини: от двете страни на ъгъла може да са различни стаи; застъпват се с 3 mm, за да не прозира цепка)
        for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const half of [-1, 1]) {
          const cx = px + (half * nz * t) / 4, cz = pz + (half * nx * t) / 4, r = level.rooms.find((q) => pointInPolygon([(cx + nx * (t / 2 + 0.03)) * 100, (cz + nz * (t / 2 + 0.03)) * 100], q.polygon));
          if (!r || covered(w, cx + nx * (t / 2 - 0.005), cz + nz * (t / 2 - 0.005))) continue;
          const coat = coatOf(r, w.id), th = (coat.material ? 0.009 : 0.003) - (half > 0 ? 0.0006 : 0), face = (k: string, h: number, y: number, d: number, m: THREE.Material) =>
            out.push({ key: `${w.id}-${k}-${px}-${pz}-${nx}-${nz}-${half}`, position: [cx + nx * (t / 2 + d / 2), base + y, cz + nz * (t / 2 + d / 2)], size: nx ? [d, h, t / 2 + 0.003] : [t / 2 + 0.003, h, d], rotY: 0, material: m, shadow: false, wall: w.id, room: r.id });
          face('cap', H, H / 2, th, coat.material ? getMaterial(coat.material) : paintMaterial(coat.color ?? PAINTS[0][0]));
          if (!coat.material) face('cap-sk', 0.08, 0.04, 0.0135, skirtingMaterial(r.skirting_color));
        }
      }
    }
    return out;
  }, [level, cutHeight]);

  /** коя стая гледа тази страна на стената: точка на 15 cm пред допрялото място */
  const roomAt = (h: THREE.Intersection) => {
    if (h.object.userData.room) return h.object.userData.room as string;
    const n = h.face!.normal.clone().transformDirection(h.object.matrixWorld);
    return level.rooms.find((r) => pointInPolygon([(h.point.x + n.x * 0.15) * 100, (h.point.z + n.z * 0.15) * 100], r.polygon))?.id ?? null;
  };
  const pick = (p: Piece) => (e: ThreeEvent<MouseEvent>) => {
    if (!onPick || !e.face) return;
    e.stopPropagation();
    onPick(p.wall, roomAt(e), e.delta);
  };
  return (
    <group name="walls" userData={{ roomAt }}>
      {pieces.map((p) => (
        <mesh key={p.key} name={`wall:${p.wall}:${p.room ?? 'core'}`} userData={{ wall: p.wall, room: p.room }} position={p.position} rotation-y={p.rotY} material={p.material} geometry={metreBox(...p.size, ...(p.uv ?? []))} castShadow={p.shadow} receiveShadow onClick={onPick ? pick(p) : undefined}>
          {selected === p.wall && !p.room && p.uv && <Edges color="#ffc933" toneMapped={false} userData={{ noExport: true }} />}
        </mesh>
      ))}
    </group>
  );
}
