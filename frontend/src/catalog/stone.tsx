import { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getMaterial, getMaterialDef, neutralTint } from '../materials/library';
import { glassMaterial } from '../scene/materials';
import { Slide } from '../scene/Motion';
import type { Builder } from './builders';
import { slabMaterial } from './builders';
import { Box, Door, Drum, Shell } from './openables';

/**
 * Каменни маси и баня в черно и сиво. Правилата са като в builders.tsx: метри, дъно на y = 0, лице към +z.
 */
export const BLACK = '#17181a';
export const metal = (color: string) => <meshStandardMaterial color={color} metalness={0.85} roughness={0.34} />;

/** UV в метри: отгоре и отдолу по x/z, по ръба по дължината му. Така жилките минават без разтягане. */
function stoneUV(src: THREE.BufferGeometry) {
  const g = src.toNonIndexed(), p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const flat = Math.abs(n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) > 1.8, a0 = Math.atan2(p.getZ(i), p.getX(i));
    for (let k = i; k < i + 3; k++) {
      const x = p.getX(k), z = p.getZ(k), a = Math.hypot(x, z) < 1e-5 ? a0 : a0 + Math.atan2(Math.sin(Math.atan2(z, x) - a0), Math.cos(Math.atan2(z, x) - a0));
      uv.set(flat ? [x, z] : [a * Math.hypot(x, z), p.getY(k)], k * 2);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
/** Тяло на въртене по точки (радиус, височина); острите преходи се пазят с двойна точка. */
export const turned = (pts: [number, number][], seg = 96) => stoneUV(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg));
/** Кръгъл плот с шлифован ръб. */
export const disc = (R: number, y: number, t: number, r = Math.min(0.006, t * 0.4)) => {
  const arc = (y0: number, s: number) => Array.from({ length: 6 }, (_, i): [number, number] => { const a = (i / 5) * (Math.PI / 2); return s < 0 ? [R - r + Math.sin(a) * r, y0 + r - Math.cos(a) * r] : [R - r + Math.cos(a) * r, y0 - r + Math.sin(a) * r]; });
  return turned([[0, y], [R - r - 0.001, y], ...arc(y, -1), ...arc(y + t, 1), [R - r - 0.001, y + t], [0, y + t]]);
};
export const inMetres = (id: string) => getMaterial(id, [1 / getMaterialDef(id)!.tile_m, 1 / getMaterialDef(id)!.tile_m]);

/** Плоскост с рисунък в истински мащаб; at сменя мястото от рисунъка, за да не са еднакви две съседни врати. */
export function Front({ w, h, d = 0.019, x = 0, y = 0, z = 0, id = 'front_concrete', at = 0 }: { w: number; h: number; d?: number; x?: number; y?: number; z?: number; id?: string; at?: number }) {
  const g = useMemo(() => {
    const b = new THREE.BoxGeometry(w, h, d), u = b.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < u.count; i++) { const f = i >> 2; u.setXY(i, u.getX(i) * (f < 2 ? d : w) + at * 0.37, u.getY(i) * (f === 2 || f === 3 ? d : h) + at * 0.61); }
    return b;
  }, [w, h, d, at]);
  return <mesh geometry={g} material={inMetres(id)} position={[x, y + h / 2, z]} castShadow receiveShadow />;
}

/** Кръгла маса от дебел мрамор: плот 4 cm с шлифован ръб и цяло каменно тяло. */
const stone_table: Builder = ({ w, h, mats }) => {
  const g = useMemo(() => {
    const t = 0.04, H = h - t, R = w * 0.25, waist = R * 0.62;
    const body: [number, number][] = [[0, 0.004], [R - 0.004, 0.004], [R, 0.008], [R, 0.03]];
    for (let i = 1; i <= 26; i++) { const k = i / 26; body.push([waist + (R - waist) * Math.pow(Math.abs(Math.cos(Math.PI * k)), 2.4) * (k < 0.5 ? 1 : 0.86), 0.03 + (H - 0.03) * k]); }
    return mergeGeometries([turned(body), disc(w / 2, H, t, 0.012)])!;
  }, [w, h]);
  return <mesh geometry={g} material={inMetres(mats?.top ?? 'marble_statuario')} castShadow receiveShadow />;
};

/** Колко от окръжността под плота заемат краката и колко от малката маса влиза под голямата. */
const LEGS = 0.65, UNDER = 0.55;
/** Краката: прътове между две дъги, които следват ръба на плота; отворът е към +x. */
function arcLegs(R: number, h: number) {
  const span = Math.PI * 2 * LEGS, from = Math.PI * (1 - LEGS), n = Math.round((span * R) / 0.036), r = 0.006;
  const rail = (y: number) => {
    const curve = new THREE.CatmullRomCurve3(Array.from({ length: 49 }, (_, i) => { const a = from + (span * i) / 48; return new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R); }));
    return new THREE.TubeGeometry(curve, 96, 0.008, 12, false).toNonIndexed();
  };
  const caps = [from, from + span].flatMap((a) => [0.008, h - 0.008].map((y) => new THREE.SphereGeometry(0.008, 12, 8).translate(Math.cos(a) * R, y, Math.sin(a) * R).toNonIndexed()));
  const rods = Array.from({ length: n + 1 }, (_, i) => { const a = from + (span * i) / n; return new THREE.CylinderGeometry(r, r, h - 0.016, 12, 1, true).translate(Math.cos(a) * R, h / 2, Math.sin(a) * R).toNonIndexed(); });
  return mergeGeometries([rail(0.008), rail(h - 0.008), ...caps, ...rods])!;
}
/** Две кръгли маси: малката се плъзга под голямата през отвора между краката. E я издърпва. */
const nest_tables: Builder = ({ w, d, h, c, mats, open = false }) => {
  // w е цялата дължина, d диаметърът на голямата: оттам излиза малката
  const R = d / 2, s = (w - d) / (2 * (1 - UNDER)), r = Math.min(s, R * 0.8), gap = R + r - UNDER * 2 * r, t = 0.02, hs = h - 0.075;
  const g = useMemo(() => ({ big: disc(R, h - t, t), legs: arcLegs(R - 0.035, h - t), small: disc(r, hs - t, t), low: arcLegs(r - 0.03, hs - t) }), [R, r, h, hs]);
  const top = inMetres(mats?.top ?? 'stone_grey'), x0 = -w / 2 + R;
  return (
    <group>
      <mesh geometry={g.big} material={top} position-x={x0} castShadow receiveShadow />
      <mesh geometry={g.legs} position-x={x0} castShadow receiveShadow>{metal(c.leg)}</mesh>
      <Slide open={open} by={[0.28, 0, 0]} position={[x0 + gap, 0, 0]}>
        <mesh geometry={g.small} material={inMetres(mats?.small ?? 'marble_statuario')} castShadow receiveShadow />
        <mesh geometry={g.low} castShadow receiveShadow>{metal(c.leg)}</mesh>
      </Slide>
    </group>
  );
};

/* ---------- баня ---------- */
/** Наш модел от Blender вътре в друг предмет; дъното му е на y = 0. */
export function Part({ url, position, rotation = 0, tint }: { url: string; position: [number, number, number]; rotation?: number; tint?: Record<string, string> }) {
  const { scene } = useGLTF(url);
  const o = useMemo(() => {
    const k = scene.clone(true);
    k.traverse((x) => {
      const m = x as THREE.Mesh, src = m.material as THREE.MeshStandardMaterial;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      if (tint?.[src.name]) { const p = src.clone(); p.color.copy(neutralTint(tint[src.name], p.map)); m.material = p; }
    });
    return k;
  }, [scene, tint]);
  return <group position={position} rotation-y={rotation}><primitive object={o} /></group>;
}
const MODEL = '/catalog/models/';

/** Душкабина от стена до стена: прозрачно стъкло, черни профили и ъгли, черна душ колона. E плъзга вратата. */
const shower_cabin: Builder = ({ w, d, h, mats, open = false }) => {
  const f = 0.024, z = d / 2 - 0.02, door = Math.min(0.72, w * 0.48), fixed = w - door + 0.04, H = h - 0.05;
  const corner = (x: number, y: number, k: number, zz: number) => <Box key={`${x}${y}`} w={0.055} h={0.055} d={0.016} x={x + k * 0.0275} y={y} z={zz} color={BLACK} metal={0.6} rough={0.35} />;
  return (
    <group>
      <mesh position-y={f / 2} receiveShadow material={slabMaterial(mats?.top ?? 'tiles_grey_stone', w, d)}><boxGeometry args={[w, f, d]} /></mesh>
      {/* линеен сифон до стената и праг под стъклото */}
      <Box w={w * 0.62} h={0.003} d={0.07} y={f - 0.001} z={-d / 2 + 0.09} color="#0b0b0c" rough={0.8} />
      <Box w={w * 0.61} h={0.004} d={0.05} y={f} z={-d / 2 + 0.09} color={BLACK} metal={0.6} rough={0.35} />
      <Box w={w} h={0.012} d={0.045} y={f} z={z} color={BLACK} metal={0.6} rough={0.35} />
      {[-1, 1].map((s) => <Box key={s} w={0.028} h={h - f} d={0.04} x={s * (w / 2 - 0.014)} y={f} z={z} color={BLACK} metal={0.6} rough={0.35} />)}
      <Box w={w - 0.05} h={0.032} d={0.042} y={h - 0.034} z={z} color={BLACK} metal={0.6} rough={0.35} />
      <mesh position={[-w / 2 + fixed / 2, f + 0.012 + (H - f) / 2, z - 0.012]} material={glassMaterial}><boxGeometry args={[fixed, H - f, 0.008]} /></mesh>
      {[f + 0.012, H - 0.055].map((y) => corner(-w / 2 + 0.028, y, 1, z - 0.012))}
      <Box w={0.014} h={H - f} d={0.014} x={-w / 2 + fixed - 0.007} y={f + 0.012} z={z - 0.012} color={BLACK} metal={0.6} rough={0.35} />
      <Slide open={open} by={[-(door - 0.08), 0, 0]} position={[w / 2 - 0.028 - door / 2, 0, 0]}>
        <mesh position={[0, f + 0.012 + (H - f) / 2, z + 0.01]} material={glassMaterial}><boxGeometry args={[door, H - f, 0.008]} /></mesh>
        {[-1, 1].flatMap((s) => [f + 0.014, H - 0.055].map((y) => corner((s * door) / 2, y, -s, z + 0.01)))}
        {[1, -1].map((s) => <group key={s}>
          <mesh position={[-door / 2 + 0.07, 1.08, z + 0.01 + s * 0.04]} castShadow><cylinderGeometry args={[0.009, 0.009, 0.42, 20]} />{metal(BLACK)}</mesh>
          {[0.92, 1.24].map((y) => <mesh key={y} position={[-door / 2 + 0.07, y, z + 0.01 + s * 0.02]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.007, 0.007, 0.04, 16]} />{metal(BLACK)}</mesh>)}
        </group>)}
      </Slide>
      <Part url={`${MODEL}own_shower_black.glb`} position={[0, 0.5, -d / 2]} />
      <Part url={`${MODEL}own_bath_shelf.glb`} position={[w * 0.28, 1.12, -d / 2]} />
    </group>
  );
};

const SOFT = [{ body: '#8d9195', cloth: '#c6c9cc' }, { body: '#c2c5c8', cloth: '#6f7478' }];
/** Висок шкаф за бойлера: горе е той, под него са хавлиите. Вратите са плътни. */
const boiler_cabinet: Builder = ({ w, d, h, c, mats, open = false }) => {
  const foot = 0.06, cut = Math.min(1.16, h * 0.46), z = d / 2 - 0.012, dw = w / 2, D = d - 0.024, bh = Math.min(0.92, h - cut - 0.3), br = Math.min(0.225, w / 2 - 0.05, D / 2 - 0.03), by = cut + 0.16;
  return (
    <group>
      <Box w={w - 0.02} h={foot} d={d - 0.07} z={-0.035} color={BLACK} />
      <Shell w={w} h={cut - foot} d={D} y={foot} color={c.body} inner={c.inner} shelves={2} rough={0.45} />
      <Shell w={w} h={h - cut} d={D} y={cut} color={c.body} inner={c.inner} shelves={0} rough={0.45} />
      {mats?.front && [-1, 1].map((s) => <Front key={s} w={0.003} h={h - foot} d={D + 0.012} x={s * (w / 2 + 0.0012)} y={foot} z={0.004} id={mats.front} at={s + 4} />)}
      <group position={[0, by, 0]}>
        <mesh position-y={bh / 2} castShadow receiveShadow><cylinderGeometry args={[br, br, bh - 0.1, 48, 1, true]} /><meshPhysicalMaterial color="#eef0f0" roughness={0.28} clearcoat={0.5} /></mesh>
        {[0, 1].map((k) => <mesh key={k} position-y={k ? bh - 0.05 : 0.05} rotation-x={k ? 0 : Math.PI} castShadow><sphereGeometry args={[br, 48, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshPhysicalMaterial color="#e4e6e6" roughness={0.3} clearcoat={0.5} /></mesh>)}
        <Box w={0.09} h={0.05} d={0.01} y={0.2} z={br - 0.002} color="#14171a" rough={0.1} /><Box w={0.05} h={0.016} d={0.002} y={0.217} z={br + 0.004} color="#8fe9ff" glow={1.1} />
        {[-0.07, 0.07].map((x, i) => <mesh key={x} position={[x, -0.15, 0]}><cylinderGeometry args={[0.011, 0.011, 0.2, 16]} /><meshStandardMaterial color={i ? '#b9bcc2' : '#c08a5a'} metalness={0.85} roughness={0.3} /></mesh>)}
      </group>
      {[0, 1, 2].flatMap((k) => [-1, 1].map((s) => <Part key={`${k}${s}`} url={`${MODEL}own_towels.glb`} position={[s * w * 0.23, foot + 0.02 + (k * (cut - foot)) / 3, -0.02]} rotation={s * 0.03} tint={SOFT[(k + (s > 0 ? 1 : 0)) % 2]} />))}
      {[0, 1].flatMap((i) => [[foot, cut - foot], [cut, h - cut]].map(([y, dh]) => (
        <Door key={`${i}${y}`} x={-w / 2 + i * dw} y={y} z={z} w={dw} h={dh} side={i ? 1 : -1} open={open} color={c.body} rough={0.42} handle={null}>
          {mats?.front && <Front w={dw - 0.004} h={dh - 0.004} d={0.003} z={0.0112} id={mats.front} at={i * 2 + (y > 0.5 ? 1 : 0)} />}
          <Box w={0.01} h={0.34} d={0.02} x={(i ? -1 : 1) * (dw / 2 - 0.03)} y={y > 0.5 ? 0.06 : dh - 0.4} z={0.018} color={BLACK} metal={0.6} rough={0.35} />
        </Door>
      )))}
    </group>
  );
};

/** Пералня и сушилня една над друга зад две плътни врати; E отваря вратите. Уредите остават бели. */
const laundry_case: Builder = ({ w, d, h, c, open = false }) => {
  const t = 0.02, iw = w - 2 * t - 0.03, mh = 0.85, dd = Math.min(d - 0.07, 0.56), y1 = 0.07, y2 = y1 + mh + 0.05, top = y2 + mh + 0.02, zf = d / 2 - 0.012;
  return (
    <group>
      <Box w={w - 0.01} h={y1 - 0.012} d={d - 0.07} z={-0.03} color={BLACK} />
      <Shell w={w} h={h - y1 + 0.012} d={d - 0.024} y={y1 - 0.012} color={c.body} shelves={0} />
      <Box w={w - 2 * t} h={0.024} d={d - 0.04} y={y1 + mh + 0.012} z={-0.01} color={c.body} />
      <Box w={w - 2 * t} h={0.02} d={d - 0.04} y={top - 0.01} z={-0.01} color={c.body} />
      {[y1 + 0.004, y2].map((y) => <group key={y} position={[0, y, zf - 0.035 - dd / 2]}><Drum w={iw} d={dd} h={mh - 0.012} open={false} color="#f3f4f4" /></group>)}
      {[0, 1].map((i) => (
        <Door key={i} x={-w / 2 + (i * w) / 2} y={y1 - 0.01} z={zf} w={w / 2} h={h - y1 + 0.01} side={i ? 1 : -1} open={open} color={c.body} angle={2} handle={null}>
          <Box w={0.01} h={0.5} d={0.02} x={(i ? -1 : 1) * (w / 4 - 0.028)} y={0.78} z={0.018} color={BLACK} metal={0.6} rough={0.35} />
        </Door>
      ))}
    </group>
  );
};

/** Килим с дебелина и подгънат ръб; шарката е една за целия килим. */
const rug_art: Builder = ({ w, d, c }) => {
  const g = useMemo(() => {
    const t = 0.016, r = 0.02, s = new THREE.Shape(), a = w / 2 - 0.006, b = d / 2 - 0.006;
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5);
    const g = new THREE.ExtrudeGeometry(s, { depth: t - 0.008, bevelSize: 0.006, bevelThickness: 0.004, bevelSegments: 3, curveSegments: 6 }).rotateX(-Math.PI / 2).translate(0, 0.004, 0), p = g.attributes.position;
    g.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => [p.getX(i) / w + 0.5, 0.5 - p.getZ(i) / d]).flat(), 2));
    return g;
  }, [w, d]);
  const pile = getMaterial(c.map ?? 'rug_grey', [1, 1]);
  return <mesh geometry={g} receiveShadow castShadow material={[pile, pile]} userData={{ edge: c.edge }} />;
};

export const stoneBuilders: Record<string, Builder> = { rug_art, stone_table, nest_tables, shower_cabin, boiler_cabinet, laundry_case };
