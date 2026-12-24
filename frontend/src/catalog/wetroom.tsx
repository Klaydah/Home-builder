import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PROFILE_INSET } from '../lib/lamps';
import { glassMaterial } from '../scene/materials';
import { Mirror } from '../scene/Mirror';
import { Hinge, Slide } from '../scene/Motion';
import type { Builder } from './builders';
import { glow, led, noExport } from './modern';
import { Box, Shell } from './openables';
import { BLACK, Front, Part } from './stone';

/**
 * Баня в черно, мрамор и бетон: ъглова душкабина, мивка върху плот, кръгло огледало, ниша с хавлии.
 * Правилата са като в builders.tsx: метри, дъно на y = 0, гръб към -z, лице към +z.
 */
const MODEL = '/catalog/models/';
const matt = <meshStandardMaterial color={BLACK} metalness={0.55} roughness={0.38} />;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const tube = (pts: THREE.Vector3[], r: number, seg = 80) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 14, false);
const lathe = (pts: [number, number][], seg = 64) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
/** Кръгла розетка върху стената: оста ѝ е към стаята. */
const rosette = (r: number, t: number) => lathe([[0, 0], [r - 0.002, 0], [r, 0.002], [r, t - 0.003], [r - 0.003, t], [0, t]]).rotateX(Math.PI / 2);
const rect = <T extends THREE.Path>(s: T, a: number, b: number, r: number): T => {
  s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -Math.PI / 2, 0, false); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, Math.PI / 2, false);
  s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

/* ---------- душ ---------- */
/** Една страна на кабината: стената е към +x, ъгълът с входа към -x. */
function Side({ L, h, f, open }: { L: number; h: number; f: number; open: boolean }) {
  const top = 0.062, y0 = f + 0.03, gh = h - top - y0 + 0.01, dw = L / 2 + 0.015, stile = 0.022;
  return (
    <group>
      <Box w={L} h={top} d={0.046} y={h - top} color={BLACK} metal={0.5} rough={0.4} />
      <Box w={L} h={0.03} d={0.046} y={f} color={BLACK} metal={0.5} rough={0.4} />
      <Box w={0.045} h={h - f} d={0.046} x={L / 2 - 0.0225} y={f} color={BLACK} metal={0.5} rough={0.4} />
      <mesh position={[L / 4 - 0.02, y0 + gh / 2, -0.011]} material={glassMaterial}><boxGeometry args={[L / 2 - 0.05, gh, 0.006]} /></mesh>
      <Box w={stile} h={gh} d={0.018} x={stile / 2} y={y0} z={-0.011} color={BLACK} metal={0.5} rough={0.4} />
      <Slide open={open} by={[L / 2 - 0.075, 0, 0]} position={[-L / 2 + dw / 2, 0, 0.011]}>
        <mesh position={[0, y0 + gh / 2, 0]} material={glassMaterial}><boxGeometry args={[dw - 2 * stile, gh, 0.006]} /></mesh>
        {[-1, 1].map((s) => <Box key={s} w={stile} h={gh} d={0.018} x={s * (dw / 2 - stile / 2)} y={y0} color={BLACK} metal={0.5} rough={0.4} />)}
        {[-1, 1].map((s) => <group key={s}>
          <Box w={0.02} h={0.25} d={0.009} x={-dw / 2 + 0.05} y={0.92} z={s * 0.04} color={BLACK} metal={0.5} rough={0.38} />
          {[0.95, 1.12].map((y) => <Box key={y} w={0.014} h={0.014} d={0.034} x={-dw / 2 + 0.05} y={y} z={s * 0.02} color={BLACK} metal={0.5} rough={0.38} />)}
        </group>)}
      </Slide>
    </group>
  );
}
/** Ъглова душкабина с плъзгащи врати от двете страни на ъгъла: гърбът е към плочките с душа, дясната страна също е стена. E отваря вратите. */
const shower_corner: Builder = ({ w, d, h, mats, open = false }) => {
  const f = 0.022, zb = -d / 2, xr = -0.1, xh = 0.13;
  const g = useMemo(() => {
    const arm = tube([V(xr, 2.02, zb), V(xr, 2.05, zb + 0.06), V(xr, 2.075, zb + 0.18), V(xr, 2.07, zb + 0.3), V(xr, 2.035, zb + 0.36), V(xr, 2.005, zb + 0.365)], 0.0105, 60);
    const head = lathe([[0, 0], [0.122, 0], [0.125, 0.002], [0.125, 0.006], [0.12, 0.009], [0.03, 0.013], [0.018, 0.03], [0, 0.03]], 96).translate(xr, 1.975, zb + 0.365);
    const hose = tube([V(xh, 1.02, zb + 0.045), V(xh, 0.95, zb + 0.05), V(xh - 0.03, 0.72, zb + 0.05), V(xh - 0.06, 0.52, zb + 0.055), V(xh - 0.02, 0.45, zb + 0.06), V(xh + 0.045, 0.6, zb + 0.06), V(xh + 0.05, 0.95, zb + 0.065), V(xh + 0.02, 1.15, zb + 0.07), V(xh, 1.215, zb + 0.075)], 0.0062, 160);
    // слушалката: дръжка и кръгла глава, леко наведена
    const hand = mergeGeometries([new THREE.CylinderGeometry(0.0115, 0.0125, 0.16, 28).translate(0, 0.08, 0), new THREE.CylinderGeometry(0.052, 0.05, 0.018, 56).rotateX(Math.PI / 2 - 0.35).translate(0, 0.19, 0.014)])!.rotateX(0.18).translate(xh, 1.21, zb + 0.075);
    return { arm, head, hose, hand, plate: rosette(0.072, 0.01), knob: rosette(0.024, 0.036), small: rosette(0.027, 0.014) };
  }, [zb]);
  return (
    <group>
      <Front w={w} h={f} d={d} id={mats?.top ?? 'tiles_dark_stone'} />
      <Box w={w * 0.8} h={0.003} d={0.06} y={f - 0.001} z={zb + 0.09} color="#0b0b0c" rough={0.8} />
      <Box w={w * 0.79} h={0.004} d={0.042} y={f} z={zb + 0.09} color="#4b4b4d" metal={0.7} rough={0.4} />
      <group position={[0, 0, d / 2 - 0.023]}><Side L={w} h={h} f={f} open={open} /></group>
      <group position={[-w / 2 + 0.023, 0, 0]} rotation-y={Math.PI / 2}><group scale={[1, 1, -1]}><Side L={d} h={h} f={f} open={open} /></group></group>
      {[g.arm, g.head, g.hose, g.hand].map((x, i) => <mesh key={i} geometry={x} castShadow receiveShadow>{matt}</mesh>)}
      <mesh geometry={g.small} position={[xr, 2.02, zb]}>{matt}</mesh>
      {/* тръбно окачване, вграден термостат и държач */}
      <Box w={0.024} h={0.72} d={0.012} x={xr} y={1.16} z={zb + 0.045} color={BLACK} metal={0.5} rough={0.38} />
      {[1.18, 1.84].map((y) => <Box key={y} w={0.024} h={0.03} d={0.045} x={xr} y={y} z={zb + 0.0225} color={BLACK} metal={0.5} rough={0.38} />)}
      <Box w={0.07} h={0.03} d={0.03} x={xr} y={1.55} z={zb + 0.055} color={BLACK} metal={0.5} rough={0.38} />
      <mesh geometry={g.plate} position={[xr, 1.0, zb]} castShadow>{matt}</mesh>
      {[-0.03, 0.03].map((y) => <mesh key={y} geometry={g.knob} position={[xr, 1.0 + y, zb + 0.009]} castShadow>{matt}</mesh>)}
      {[-0.03, 0.03].map((y) => <Box key={y} w={0.045} h={0.007} d={0.007} x={xr + 0.014} y={0.9965 + y} z={zb + 0.043} color={BLACK} metal={0.5} rough={0.38} />)}
      <mesh geometry={g.small} position={[xh, 1.02, zb]}>{matt}</mesh><mesh geometry={g.small} position={[xh, 1.23, zb]}>{matt}</mesh>
      <Box w={0.022} h={0.022} d={0.06} x={xh} y={1.02 - 0.011} z={zb + 0.03} color={BLACK} metal={0.5} rough={0.38} /><Box w={0.024} h={0.03} d={0.07} x={xh} y={1.215} z={zb + 0.04} color={BLACK} metal={0.5} rough={0.38} />
      <Part url={`${MODEL}own_bath_shelf.glb`} position={[w / 2, 1.38, zb + 0.2]} rotation={-Math.PI / 2} />
    </group>
  );
};

/* ---------- мивка и огледало ---------- */
const ceramic = <meshPhysicalMaterial color="#f3f3f1" roughness={0.12} clearcoat={1} clearcoatRoughness={0.06} side={THREE.DoubleSide} />;
/** Шкаф с две чекмеджета, тънък светъл плот и правоъгълна мивка отгоре. h е до ръба на мивката. E отваря чекмеджетата. */
const vanity_vessel: Builder = ({ w, d, h, mats, open = false }) => {
  const bowl = 0.13, top = 0.014, H = h - bowl - top, gap = 0.026, fh = (H - gap) / 2, a = Math.min(0.29, w / 2 - 0.06), b = Math.min(0.185, d / 2 - 0.03), zf = d / 2 - 0.0095, zs = 0.03;
  const g = useMemo(() => {
    const ring = rect(new THREE.Shape(), a, b, 0.034); ring.holes = [rect(new THREE.Path(), a - 0.012, b - 0.012, 0.024)];
    const wall = new THREE.ExtrudeGeometry(ring, { depth: bowl - 0.004, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 3, curveSegments: 14 }).rotateX(-Math.PI / 2).translate(0, 0.002, 0);
    // дъното слиза към сифона
    const base = new THREE.ShapeGeometry(rect(new THREE.Shape(), a - 0.011, b - 0.011, 0.024), 14).rotateX(-Math.PI / 2).translate(0, 0.022, 0);
    const tap = mergeGeometries([lathe([[0, 0], [0.026, 0], [0.026, 0.005], [0.0195, 0.007], [0.0195, 0.292], [0.0185, 0.295], [0, 0.295]], 48).toNonIndexed(), new THREE.BoxGeometry(0.026, 0.013, 0.15).translate(0, 0.222, 0.075).toNonIndexed(), new THREE.BoxGeometry(0.018, 0.008, 0.115).translate(0, 0.304, -0.028).toNonIndexed()])!;
    return { wall, base, tap, cup: lathe([[0, 0.004], [0.034, 0.004], [0.036, 0], [0.036, 0.09], [0.033, 0.09], [0.032, 0.012], [0, 0.012]]), jar: lathe([[0, 0], [0.026, 0], [0.028, 0.004], [0.028, 0.04], [0, 0.04]]), lid: lathe([[0, 0.04], [0.029, 0.04], [0.029, 0.056], [0.027, 0.058], [0, 0.058]]) };
  }, [a, b]);
  return (
    <group>
      <Shell w={w} h={H} d={d - 0.022} z={-0.011} color="#1d1c1c" inner="#cfc8bf" shelves={0} rough={0.5} lid={false} />
      {[-1, 1].map((s) => <Front key={s} w={0.012} h={H} d={d - 0.024} x={s * (w / 2 - 0.003)} z={-0.012} at={s + 2} />)}
      {[0, 1].map((k) => (
        <Slide key={k} open={open} by={[0, 0, d * (k ? 0.5 : 0.72)]} position={[0, k * (fh + gap), 0]}>
          <Front w={w - 0.012} h={fh} z={zf} at={k * 1.7} />
          <Box w={w - 0.07} h={0.012} d={d - 0.08} y={0.03} z={-0.02} color="#cfc8bf" />
          {[-1, 1].map((s) => <Box key={s} w={0.013} h={fh * 0.6} d={d - 0.08} x={s * (w / 2 - 0.042)} y={0.03} z={-0.02} color="#cfc8bf" />)}
        </Slide>
      ))}
      <Box w={w - 0.012} h={gap} d={0.012} y={fh} z={d / 2 - 0.034} color="#0e0e0f" metal={0.5} rough={0.4} />
      <Front w={w + 0.012} h={top} d={d + 0.006} y={H} id={mats?.top ?? 'quartz_plain'} />
      <group position={[0, H + top, zs]}>
        <mesh geometry={g.wall} castShadow receiveShadow>{ceramic}</mesh><mesh geometry={g.base} receiveShadow>{ceramic}</mesh>
        <mesh position-y={0.024}><cylinderGeometry args={[0.031, 0.031, 0.004, 48]} /><meshStandardMaterial color="#c9cbcd" metalness={0.95} roughness={0.12} /></mesh>
      </group>
      <mesh geometry={g.tap} position={[0, H + top, -d / 2 + 0.036]} castShadow>{matt}</mesh>
      <group position={[w / 2 - 0.055, H + top, -0.04]}><mesh geometry={g.cup} castShadow>{matt}</mesh><mesh position={[0.008, 0.085, 0.006]} rotation-z={-0.16} castShadow><cylinderGeometry args={[0.004, 0.0032, 0.17, 12]} /><meshStandardMaterial color="#e9e7e3" roughness={0.4} /></mesh><mesh position={[-0.01, 0.095, -0.006]} rotation-z={0.13} castShadow><boxGeometry args={[0.034, 0.15, 0.012]} /><meshStandardMaterial color="#eceff0" roughness={0.35} /></mesh></group>
      <group position={[w / 2 - 0.05, H + top, 0.1]}><mesh geometry={g.jar} castShadow><meshPhysicalMaterial color="#28425f" roughness={0.12} clearcoat={1} /></mesh><mesh geometry={g.lid} castShadow><meshStandardMaterial color="#e8e8e6" roughness={0.4} /></mesh></group>
    </group>
  );
};
/** Кръгло огледало в тънка черна рамка с матова светеща ивица; отразява стаята. E го пали. */
const mirror_round: Builder = ({ w, d, c, open = false }) => {
  const R = w / 2, g = useMemo(() => ({ glass: new THREE.CircleGeometry(R - 0.005, 128), band: new THREE.RingGeometry(R - 0.052, R - 0.018, 128), frame: lathe([[R - 0.006, 0], [R, 0], [R, d], [R - 0.006, d], [R - 0.006, 0]], 128).rotateX(Math.PI / 2), halo: new THREE.RingGeometry(R, R + 0.16, 128, 1) }), [R, d]);
  useMemo(() => { const p = g.halo.attributes.position, u = g.halo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) u.setXY(i, 0.5, 1 - (Math.hypot(p.getX(i), p.getY(i)) - R) / 0.16); }, [g, R]);
  return (
    <group position-y={R}>
      <mesh geometry={g.frame} position-z={-d / 2} castShadow>{matt}</mesh>
      <mesh position-z={-d / 2 + 0.004}><circleGeometry args={[R - 0.002, 96]} /><meshStandardMaterial color="#202224" /></mesh>
      <group position-z={d / 2 - 0.003}><Mirror w={w} h={w} geometry={g.glass} /></group>
      <mesh geometry={g.band} position-z={d / 2 - 0.0012} material={open ? led(c.led, true) : undefined}>{!open && <meshStandardMaterial color="#c9d2d2" roughness={0.55} />}</mesh>
      {open && <mesh geometry={g.halo} position-z={-d / 2 + 0.002} material={glow(c.led, 0.35)} userData={noExport} raycast={() => null} />}
    </group>
  );
};

/* ---------- хавлии и шкафове ---------- */
/** Навита хавлия: платът се вижда на спирала отпред. */
const roll = (() => {
  const s: THREE.Vector2[] = [], q: THREE.Vector2[] = [], N = 130, turns = 3.4;
  for (let i = 0; i <= N; i++) { const t = i / N, a = t * turns * Math.PI * 2, r = 0.006 + 0.044 * t; s.push(new THREE.Vector2(Math.cos(a) * (r + 0.0046), Math.sin(a) * (r + 0.0046))); q.unshift(new THREE.Vector2(Math.cos(a) * (r - 0.0052), Math.sin(a) * (r - 0.0052))); }
  return () => new THREE.ExtrudeGeometry(new THREE.Shape([...s, ...q]), { depth: 0.17, bevelSize: 0.0025, bevelThickness: 0.006, bevelSegments: 3, steps: 1 }).translate(0, 0.05, -0.085);
})();
let rolled: THREE.BufferGeometry | undefined;
/** Горен шкаф над тоалетната; под него е ниша с навити хавлии и лампичка. E отваря вратата и пали лампичката. */
const niche_cabinet: Builder = ({ w, d, h, c, open = false }) => {
  const n = 0.25, t = 0.018, g = (rolled ??= roll()), cloth = <meshPhysicalMaterial color={c.cloth ?? '#4b454d'} roughness={1} sheen={0.35} sheenColor="#7f7c80" sheenRoughness={0.7} />;
  return (
    <group>
      <Front w={w} h={t} d={d} /><Front w={w} h={n} d={t} z={-d / 2 + t / 2} y={0} at={1} />
      {[-1, 1].map((s) => <Front key={s} w={t} h={h} d={d} x={s * (w / 2 - t / 2)} at={s + 3} />)}
      <Shell w={w - 2 * t} h={h - n} d={d - 0.022} y={n} z={-0.011} color="#6f6560" inner="#cfc8bf" shelves={3} rough={0.5} />
      <Hinge open={open} angle={-1.7} position={[-w / 2 + 0.002, 0, d / 2 - 0.0095]}><Front w={w - 0.004} h={h - n - 0.003} x={w / 2 - 0.002} y={n} at={5} /></Hinge>
      <mesh position={[0, n - 0.003, d / 2 - 0.045]} material={led(c.led ?? '#fff0da', true)}><boxGeometry args={[w - 0.06, 0.005, 0.01]} /></mesh>
      {[[-0.052, t], [0.052, t], [0.002, t + 0.078]].map(([x, y], i) => <mesh key={i} geometry={g} position={[x, y, d / 2 - 0.105]} rotation-z={0} castShadow receiveShadow>{cloth}</mesh>)}
    </group>
  );
};
/** Хигиенен душ: кръгъл вграден смесител, слушалка на държач и шлаух. */
const bidet_spray: Builder = ({ d }) => {
  const zb = -d / 2, g = useMemo(() => ({
    plate: rosette(0.062, 0.009), hub: rosette(0.021, 0.034), hold: rosette(0.022, 0.02),
    hose: tube([V(-0.17, 0.0, zb + 0.04), V(-0.168, -0.09, zb + 0.045), V(-0.2, -0.32, zb + 0.05), V(-0.175, -0.46, zb + 0.05), V(-0.125, -0.38, zb + 0.045), V(-0.115, -0.2, zb + 0.035), V(-0.115, -0.13, zb + 0.02)], 0.0058, 140),
    hand: mergeGeometries([new THREE.CylinderGeometry(0.0095, 0.0085, 0.12, 24), new THREE.CylinderGeometry(0.019, 0.013, 0.034, 32).rotateX(Math.PI / 2 - 0.5).translate(0, 0.066, 0.012)])!.translate(-0.17, 0.055, zb + 0.042),
  }), [zb]);
  return (
    <group position-y={0.52}>
      <mesh geometry={g.plate} position-z={zb} castShadow>{matt}</mesh><mesh geometry={g.hub} position-z={zb + 0.008} castShadow>{matt}</mesh>
      <Box w={0.014} h={0.085} d={0.011} x={0} y={-0.08} z={zb + 0.036} color={BLACK} metal={0.5} rough={0.38} />
      <mesh geometry={g.hold} position={[-0.17, 0.03, zb]} castShadow>{matt}</mesh><mesh geometry={g.hold} position={[-0.115, -0.13, zb]} castShadow>{matt}</mesh>
      <Box w={0.03} h={0.022} d={0.035} x={-0.17} y={0.02} z={zb + 0.028} color={BLACK} metal={0.5} rough={0.38} />
      <mesh geometry={g.hose} castShadow>{matt}</mesh><mesh geometry={g.hand} castShadow>{matt}</mesh>
    </group>
  );
};
/** Рошаво килимче за баня: снопчета на редове, неравен ръб. */
const bath_mat: Builder = ({ w, d, h, c, seed = 1 }) => {
  const g = useMemo(() => {
    const nx = Math.round(w / 0.0055), nz = Math.round(d / 0.0055), b = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), p = b.attributes.position, k = new Float32Array(p.count * 3), base = new THREE.Color(c.body), q = new THREE.Color();
    const r = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 17.3) * 43758.5453; return s - Math.floor(s); };
    const smooth = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), e = v * v * (3 - 2 * v); return (r(i, j) * (1 - a) + r(i + 1, j) * a) * (1 - e) + (r(i, j + 1) * (1 - a) + r(i + 1, j + 1) * a) * e; };
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), row = smooth(x * 3, z * 21) * 0.6 + smooth(x * 9 + 40, z * 30) * 0.4, tuft = smooth(x * 88 + 9, z * 88), fine = r(i, 3), e = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) + (smooth(x * 60, z * 60 + 7) - 0.5) * 0.012, rim = Math.min(1, Math.max(0, e / 0.022));
      const y = (0.35 + 0.42 * row + 0.38 * tuft + 0.1 * fine) * h * Math.sqrt(rim) + 0.001, v = 0.62 + 0.34 * row + 0.26 * tuft + 0.05 * fine;
      p.setXYZ(i, x + (r(i, 1) - 0.5) * 0.005, y, z + (r(i, 2) - 0.5) * 0.005);
      q.copy(base).multiplyScalar(Math.min(1.12, v)); k.set([q.r, q.g, q.b], i * 3);
    }
    b.setAttribute('color', new THREE.BufferAttribute(k, 3)); b.computeVertexNormals();
    return b;
  }, [w, d, h, c.body, seed]);
  return <mesh geometry={g} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={1} side={THREE.DoubleSide} /></mesh>;
};

/* ---------- таван ---------- */
/** Опънат таван със светеща линия по правоъгълник; край стените остава тънък процеп. */
const ceiling_profile: Builder = ({ w, d, h, c, open = false }) => {
  const a = w / 2 - PROFILE_INSET, b = d / 2 - PROFILE_INSET, s = 0.034;
  const g = useMemo(() => {
    const ring = rect(new THREE.Shape(), a + s / 2, b + s / 2, 0.001); ring.holes = [rect(new THREE.Path(), a - s / 2, b - s / 2, 0.001)];
    return new THREE.ShapeGeometry(ring).rotateX(Math.PI / 2);
  }, [a, b]);
  return (
    <group>
      <mesh position-y={h / 2} receiveShadow><boxGeometry args={[w - 0.012, h, d - 0.012]} /><meshPhysicalMaterial color={c.body} roughness={0.42} clearcoat={0.25} clearcoatRoughness={0.3} /></mesh>
      <mesh geometry={g} position-y={-0.0008} material={led(c.led, open)} />
    </group>
  );
};

export const wetroomBuilders: Record<string, Builder> = { shower_corner, vanity_vessel, mirror_round, niche_cabinet, bidet_spray, bath_mat, ceiling_profile };
