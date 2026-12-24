import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cupsOf, dropsOf } from '../lib/lamps';
import { roundedBox } from '../lib/rounded';
import { getMaterial } from '../materials/library';
import { Mirror } from '../scene/Mirror';
import { Hinge, Slide } from '../scene/Motion';
import type { Builder } from './builders';
import { slabMaterial } from './builders';
import { glow, led, noExport } from './modern';
import { Box, Door, Shell } from './openables';
import { BLACK, Part, disc, inMetres, metal, turned } from './stone';

/**
 * Съвременен апартамент без дръжки: секция с ниша за телевизор, кухня с профил „гола“, огледален гардероб,
 * парящ таван, висящи лампи от стъкло, тънки пердета. Правилата са като в builders.tsx: метри, дъно на y = 0, лице към +z.
 */
const MODEL = '/catalog/models/';
const GAP = 0.003;
const PLINTH = '#1b1c1e';
/** Матов лак: почти без отблясък, за да се чете цветът. */
const MATTE = 0.62;
const blackGlass = new THREE.MeshPhysicalMaterial({ color: '#07090a', roughness: 0.035, clearcoat: 1, clearcoatRoughness: 0.02 });

/** Чекмедже без дръжка; отворено показва кутията си. */
function Drawer({ x, y, w, h, d, z, open, color, pull = 0.6 }: { x: number; y: number; w: number; h: number; d: number; z: number; open: boolean; color: string; pull?: number }) {
  const s = '#dcd8d1';
  return (
    <Slide open={open} by={[0, 0, d * pull]} position={[x, y, 0]}>
      <Box w={w - GAP} h={h - GAP} d={0.019} z={z} color={color} rough={MATTE} />
      <Box w={w - 0.05} h={0.01} d={d - 0.06} y={0.02} z={z - d / 2} color={s} />
      {[-1, 1].map((k) => <Box key={k} w={0.012} h={h * 0.6} d={d - 0.06} x={k * (w / 2 - 0.03)} y={0.02} z={z - d / 2} color={s} />)}
    </Slide>
  );
}
/** Врата, която се вдига нагоре: горният ред на секцията. */
function Flap({ x, y, w, h, z, open, color }: { x: number; y: number; w: number; h: number; z: number; open: boolean; color: string }) {
  return <Hinge open={open} axis="x" angle={-1.35} position={[x, y + h, z]}><group position-y={-h}><Box w={w - GAP} h={h - GAP} d={0.019} color={color} rough={MATTE} /></group></Hinge>;
}

/* ---------- дневна ---------- */
/**
 * Секция от пода до тавана: вляво висока витрина от черно стъкло, ниша за телевизора със светла рамка,
 * светли шкафове горе и долу, по-тъмен ред между тях и тесен шкаф вдясно. Телевизорът е отделен предмет.
 */
const tv_wall: Builder = ({ w, d, h, c, open = false }) => {
  const foot = 0.085, low = 0.4, slab = 0.03, y0 = foot + low + slab, fill = 0.06, topRow = 0.5, midRow = 0.27, up = d - 0.06, zu = -0.03;
  const gw = Math.min(0.76, w * 0.24), rw = w - gw, xg = -w / 2 + gw / 2, xr = -w / 2 + gw + rw / 2, side = 0.3, nw = rw - side;
  const yTop = h - fill - topRow, yMid = yTop - slab - midRow, yNiche = yMid - slab, five = [0.2, 0.2, 0.2, 0.2, 0.2].map((k) => k * (w - 0.02));
  const zf = zu + up / 2, face = (x: number, y: number, fw: number, fh: number, color: string) => ({ x, y, w: fw, h: fh, color, z: zf + 0.0095 });
  return (
    <group>
      {/* долен ред: врати, две чекмеджета по средата, врати */}
      <Box w={w - 0.05} h={foot} d={d - 0.07} x={-0.02} z={-0.035} color={PLINTH} rough={0.5} />
      <Shell w={w - 0.02} h={low} d={d - 0.022} x={-0.01} y={foot} z={-0.011} color={c.body} inner="#d8d3ca" shelves={0} rough={MATTE} />
      <Box w={0.02} h={y0 - 0.001} d={d} x={w / 2 - 0.01} color={c.body} rough={MATTE} />
      {five.map((fw, i) => {
        const x = -w / 2 + five.slice(0, i).reduce((s, v) => s + v, 0);
        if (i === 2) return [0, 1].map((k) => <Drawer key={k} x={x + fw / 2} y={foot + (k * low) / 2} w={fw} h={low / 2} d={d - 0.05} z={d / 2 - 0.01} open={open} color={c.body} pull={k ? 0.45 : 0.65} />);
        return <Door key={i} x={x} y={foot} z={d / 2 - 0.01} w={fw} h={low} side={i % 2 ? 1 : -1} open={open} color={c.body} rough={MATTE} handle={null} />;
      })}
      <Box w={w} h={slab} d={d} y={y0 - slab} color={c.body} rough={0.45} />
      {/* висока витрина от черно стъкло с два крила */}
      <group position={[xg, y0, zu]}>
        <Shell w={gw} h={h - fill - y0} d={up} color={c.body} inner="#2a2b2c" shelves={4} rough={MATTE} />
        {[0, 1].map((i) => (
          <Hinge key={i} open={open} angle={i ? 1.7 : -1.7} position={[(i ? 1 : -1) * (gw / 2), 0, up / 2 + 0.01]}>
            <group position-x={(i ? -1 : 1) * (gw / 4)}>
              <mesh position-y={(h - fill - y0) / 2} material={blackGlass} castShadow receiveShadow geometry={roundedBox(gw / 2 - GAP, h - fill - y0 - GAP, 0.02, 0.002)} />
              <Box w={0.012} h={h - fill - y0 - GAP} d={0.026} x={(i ? -1 : 1) * (gw / 4 - 0.007)} color="#101112" rough={0.3} metal={0.6} />
            </group>
          </Hinge>
        ))}
        {[0, 1, 2, 3].flatMap((k) => [-1, 0, 1].map((s) => <mesh key={`${k}${s}`} position={[s * gw * 0.27, ((k + 1) * (h - fill - y0)) / 5 + 0.007, 0]} geometry={stemware} material={clear} />))}
      </group>
      {/* горен ред и рафт под него */}
      <Shell w={rw} h={topRow} d={up} x={xr} y={yTop} z={zu} color={c.body} inner="#d8d3ca" shelves={0} rough={MATTE} />
      {[0, 1, 2].map((i) => <Flap key={i} {...face(xr - rw / 2 + ((i + 0.5) * rw) / 3, yTop, rw / 3, topRow, c.body)} open={open} />)}
      <Box w={rw} h={slab} d={up + 0.03} x={xr} y={yTop - slab} z={zu + 0.015} color={c.body} rough={MATTE} />
      {/* тъмният ред и тесният шкаф вдясно */}
      <Shell w={rw - 0.03} h={midRow} d={up - 0.02} x={xr} y={yMid} z={zu - 0.01} color={c.accent} inner="#8b857d" shelves={0} rough={MATTE} />
      {[0, 1, 2].map((i) => <Box key={i} w={rw / 3 - GAP} h={midRow - GAP} d={0.019} x={xr - rw / 2 + ((i + 0.5) * rw) / 3} y={yMid} z={zf - 0.0095} color={c.accent} rough={MATTE} />)}
      <Shell w={side} h={yMid - y0} d={up - 0.02} x={w / 2 - side / 2 - 0.004} y={y0} z={zu - 0.01} color={c.accent} inner="#8b857d" shelves={3} rough={MATTE} />
      <Door x={w / 2 - side - 0.004} y={y0} z={zf - 0.0095} w={side} h={yMid - y0 - GAP} side={1} open={open} color={c.accent} rough={MATTE} handle={null} />
      {/* нишата: светла рамка и тъмен гръб */}
      <Box w={nw} h={yNiche - y0 + 0.01} d={0.02} x={xr - side / 2} y={y0} z={zu - up / 2 + 0.05} color={c.accent} rough={MATTE} />
      <Box w={nw} h={slab} d={up + 0.03} x={xr - side / 2} y={yNiche} z={zu + 0.015} color={c.body} rough={MATTE} />
      {[-1, 1].map((s) => <Box key={s} w={0.028} h={yNiche - y0} d={up + 0.03} x={xr - side / 2 + s * (nw / 2 - 0.014)} y={y0} z={zu + 0.015} color={c.body} rough={MATTE} />)}
      {/* лайсна до тавана */}
      <Box w={w} h={fill} d={up - 0.012} y={h - fill} z={zu - 0.006} color={c.body} rough={MATTE} />
    </group>
  );
};
const stemware = new THREE.LatheGeometry([[0, 0], [0.032, 0], [0.033, 0.004], [0.005, 0.012], [0.004, 0.09], [0.03, 0.115], [0.038, 0.15], [0.031, 0.2]].map(([x, y]) => new THREE.Vector2(x, y)), 28);
const clear = new THREE.MeshPhysicalMaterial({ color: '#f2f7f8', roughness: 0.03, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false });

/* ---------- кухня без дръжки ---------- */
const CH = 0.045, TOP = 0.032, FOOT = 0.1;
/** Долен корпус: цокъл, лице, черен профил за хващане и плот. */
function LowBase({ w, d, h, mats, top = true }: { w: number; d: number; h: number; mats?: Record<string, string>; top?: boolean }) {
  return (
    <>
      <Box w={w} h={FOOT} d={d - 0.1} z={-0.05} color={PLINTH} rough={0.5} />
      <Box w={w} h={CH + 0.012} d={0.012} y={h - TOP - CH - 0.012} z={d / 2 - 0.052} color="#141516" rough={0.42} metal={0.5} />
      {top && <mesh position-y={h - TOP / 2} castShadow receiveShadow geometry={roundedBox(w, TOP, d, 0.002)} material={slabMaterial(mats?.top ?? 'quartz_white', w, d)} />}
    </>
  );
}
const gola = (kind: 'drawers' | 'doors'): Builder => ({ w, d, h, c, mats, open = false }) => {
  const H = h - TOP - CH, z = d / 2 - 0.034, n = Math.max(1, Math.round(w / 0.62)), mw = w / n;
  return (
    <group>
      <LowBase w={w} d={d} h={h} mats={mats} />
      <Shell w={w} h={H - FOOT} d={d - 0.06} y={FOOT} z={-0.015} color={c.body} inner="#dedad3" shelves={kind === 'doors' ? 1 : 0} rough={MATTE} />
      {Array.from({ length: n }, (_, i) => {
        const x = -w / 2 + i * mw, hh = H - FOOT;
        if (kind === 'doors') return <Door key={i} x={x} y={FOOT} z={z} w={mw} h={hh} side={i % 2 ? 1 : -1} open={open} color={c.body} rough={MATTE} handle={null} />;
        return [[0, 0.5], [0.5, 0.5]].map(([a, k]) => <Drawer key={`${i}${a}`} x={x + mw / 2} y={FOOT + a * hh} w={mw} h={k * hh} d={d - 0.08} z={z} open={open} color={c.body} pull={a ? 0.4 : 0.65} />);
      })}
    </group>
  );
};
/** Съдомиялна зад лице като на шкафовете: вратата пада напред, вътре е стоманена. */
const gola_dishwasher: Builder = ({ w, d, h, c, mats, open = false }) => {
  const H = h - TOP - CH;
  return (
    <group>
      <LowBase w={w} d={d} h={h} mats={mats} />
      <Shell w={w} h={H - FOOT} d={d - 0.06} y={FOOT} z={-0.015} color={c.body} inner="#c3c8cc" t={0.024} shelves={0} rough={0.3} />
      {[0.12, 0.48].map((t, k) => (
        <Slide key={k} open={open} by={[0, 0, d * (0.55 - k * 0.3)]} position={[0, FOOT + H * t, 0]}>
          <Box w={w - 0.09} h={0.008} d={d - 0.13} color="#8d949b" metal={0.7} rough={0.3} />
          {Array.from({ length: 7 }, (_, i) => <mesh key={i} position={[(i % 2) * 0.02, k ? 0.06 : 0.1, -d / 2 + 0.12 + i * 0.055]} rotation-x={Math.PI / 2 - 0.15}><cylinderGeometry args={[k ? 0.05 : 0.095, k ? 0.034 : 0.06, 0.012, 32]} /><meshStandardMaterial color="#f6f5f1" roughness={0.2} /></mesh>)}
        </Slide>
      ))}
      <Hinge open={open} axis="x" angle={1.5} position={[0, FOOT, d / 2 - 0.034]}>
        <Box w={w - GAP} h={H - FOOT - GAP} d={0.019} color={c.body} rough={MATTE} />
        <Box w={w - 0.05} h={H - FOOT - 0.04} d={0.02} y={0.02} z={-0.02} color="#c3c8cc" metal={0.7} rough={0.3} />
      </Hinge>
    </group>
  );
};
const gunmetal = <meshStandardMaterial color="#4a4744" metalness={0.92} roughness={0.27} />;
const rrect = <T extends THREE.Path>(s: T, a: number, b: number, r: number, x = 0, y = 0): T => {
  s.moveTo(x - a + r, y - b); s.lineTo(x + a - r, y - b); s.absarc(x + a - r, y - b + r, r, -Math.PI / 2, 0, false); s.lineTo(x + a, y + b - r); s.absarc(x + a - r, y + b - r, r, 0, Math.PI / 2, false);
  s.lineTo(x - a + r, y + b); s.absarc(x - a + r, y + b - r, r, Math.PI / 2, Math.PI, false); s.lineTo(x - a, y - b + r); s.absarc(x - a + r, y - b + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};
/** Шкаф с черна мивка под плота и висок смесител с цвят на оръжеен метал. E отваря вратата и пуска водата. */
const gola_sink: Builder = ({ w, d, h, c, mats, open = false }) => {
  const H = h - TOP - CH, a = Math.min(0.25, w / 2 - 0.05), b = 0.19, cz = 0.035, deep = 0.2, tz = -d / 2 + 0.075;
  const g = useMemo(() => {
    const s = new THREE.Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
    s.holes = [rrect(new THREE.Path(), a, b, 0.022, 0, -cz)];
    const top = new THREE.ExtrudeGeometry(s, { depth: TOP - 0.003, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, h - TOP + 0.0015, 0);
    // коритото: стени с дебелина, наклонено дъно и заоблени ъгли
    const wall = rrect(new THREE.Shape(), a + 0.012, b + 0.012, 0.03, 0, -cz); wall.holes = [rrect(new THREE.Path(), a + 0.004, b + 0.004, 0.024, 0, -cz)];
    const bowl = new THREE.ExtrudeGeometry(wall, { depth: deep, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2).translate(0, h - TOP - deep, 0);
    const base = new THREE.ShapeGeometry(rrect(new THREE.Shape(), a + 0.006, b + 0.006, 0.026, 0, -cz), 10).rotateX(-Math.PI / 2).translate(0, h - TOP - deep + 0.002, 0);
    const neck = new THREE.CurvePath<THREE.Vector3>(), v = (y: number, z: number) => new THREE.Vector3(0, h + y, tz + z);
    neck.add(new THREE.LineCurve3(v(0.12, 0), v(0.27, 0))); neck.add(new THREE.QuadraticBezierCurve3(v(0.27, 0), v(0.31, 0), v(0.312, 0.04))); neck.add(new THREE.LineCurve3(v(0.312, 0.04), v(0.316, 0.2)));
    return { top, bowl, base, neck: new THREE.TubeGeometry(neck as unknown as THREE.Curve<THREE.Vector3>, 60, 0.0155, 24, false), body: new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.026, 0.006], [0.0235, 0.008], [0.0235, 0.095], [0.0155, 0.135], [0, 0.135]].map(([x, y]) => new THREE.Vector2(x, y)), 40).translate(0, h, tz) };
  }, [w, d, h, a, b, tz]);
  const composite = <meshStandardMaterial color="#191919" roughness={0.42} side={THREE.DoubleSide} />;
  return (
    <group>
      <LowBase w={w} d={d} h={h} mats={mats} top={false} />
      <Shell w={w} h={H - FOOT} d={d - 0.06} y={FOOT} z={-0.015} color={c.body} inner="#dedad3" shelves={0} rough={MATTE} lid={false} />
      <Door x={-w / 2} y={FOOT} z={d / 2 - 0.034} w={w} h={H - FOOT} open={open} color={c.body} rough={MATTE} handle={null} />
      <mesh geometry={g.top} material={inMetres(mats?.top ?? 'quartz_white')} castShadow receiveShadow />
      <mesh geometry={g.bowl} receiveShadow castShadow>{composite}</mesh>
      <mesh geometry={g.base} receiveShadow>{composite}</mesh>
      <mesh position={[0, h - TOP - deep + 0.004, cz]}><cylinderGeometry args={[0.042, 0.042, 0.004, 40]} />{gunmetal}</mesh>
      <mesh position={[0, h - TOP - 0.035, cz - b - 0.0035]}><boxGeometry args={[0.05, 0.022, 0.002]} />{gunmetal}</mesh>
      <mesh geometry={g.body} castShadow>{gunmetal}</mesh><mesh geometry={g.neck} castShadow>{gunmetal}</mesh>
      <mesh position={[0, h + 0.3, tz + 0.198]} castShadow><cylinderGeometry args={[0.0165, 0.0165, 0.034, 28]} />{gunmetal}</mesh>
      <mesh position={[0.04, h + 0.068, tz]} rotation-z={Math.PI / 2} castShadow><cylinderGeometry args={[0.012, 0.012, 0.05, 24]} />{gunmetal}</mesh>
      <mesh position={[0.06, h + 0.105, tz]} castShadow><cylinderGeometry args={[0.0035, 0.0045, 0.095, 16]} />{gunmetal}</mesh>
      {open && <mesh position={[0, h + 0.045, tz + 0.198]}><cylinderGeometry args={[0.006, 0.005, 0.48, 12]} /><meshPhysicalMaterial color="#dff1f7" roughness={0.02} transparent opacity={0.55} depthWrite={false} /></mesh>}
    </group>
  );
};
/** Горен шкаф без дръжки: вратите слизат малко под дъното, за да има за какво да се хванат. */
const gola_upper: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(1, Math.round(w / 0.62)), dw = w / n;
  return (
    <group>
      <Shell w={w} h={h - 0.018} d={d - 0.022} y={0.018} z={-0.011} color={c.body} inner="#d8d3ca" shelves={h > 0.6 ? 2 : 0} rough={MATTE} />
      {h > 0.6 && Array.from({ length: Math.round(w * 6) }, (_, i) => <mesh key={i} position={[-w / 2 + 0.1 + i * 0.16, (h - 0.018) / 3 + 0.024, -0.02]} geometry={i % 2 ? stemware : cup} material={i % 2 ? clear : china} scale={i % 2 ? 0.8 : 1} />)}
      {Array.from({ length: n }, (_, i) => <Door key={i} x={-w / 2 + i * dw} y={0} z={d / 2 - 0.01} w={dw} h={h} open={open} color={c.body} rough={MATTE} handle={null} side={i % 2 ? 1 : -1} />)}
    </group>
  );
};
const china = new THREE.MeshPhysicalMaterial({ color: '#ece5d8', roughness: 0.4, clearcoat: 0.4, side: THREE.DoubleSide });
/** Чаша с фини канелюри. */
const cup = (() => {
  const g = new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.032, 0.006], [0.041, 0.04], [0.042, 0.085], [0.0385, 0.085], [0.037, 0.04], [0, 0.008]].map(([x, y]) => new THREE.Vector2(x, y)), 144), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), y = p.getY(i); if (r > 0.0405 * Math.min(1, 0.78 + y * 5) - 0.003 && y > 0.008 && y < 0.08) { const k = 1 + 0.018 * Math.cos(Math.atan2(z, x) * 48); p.setX(i, x * k); p.setZ(i, z * k); } }
  g.computeVertexNormals();
  return g;
})();
/** Рамка около хладилника: две светли страници и шкаф над него. */
const fridge_frame: Builder = ({ w, d, h, c, open = false }) => {
  const t = 0.022, y = 1.88;
  return (
    <group>
      {[-1, 1].map((s) => <Box key={s} w={t} h={h} d={d} x={s * (w / 2 - t / 2)} color={c.body} rough={MATTE} />)}
      <Shell w={w - 2 * t} h={h - y} d={d - 0.022} y={y} z={-0.011} color={c.body} inner="#d8d3ca" shelves={1} rough={MATTE} />
      {[0, 1].map((i) => <Door key={i} x={-w / 2 + t + i * (w / 2 - t)} y={y} z={d / 2 - 0.01} w={w / 2 - t} h={h - y} side={i ? 1 : -1} open={open} color={c.body} rough={MATTE} handle={null} />)}
    </group>
  );
};

/* ---------- спалня ---------- */
/** Гардероб от стена до стена с огледални врати в тънки черни рамки. Затворен, огледалото е едно и отразява стаята; E отваря вратите. */
const wardrobe_mirror: Builder = ({ w, d, h, c, open = false }) => {
  const n = Math.max(2, Math.round(w / 0.54)), dw = w / n, f = 0.026, foot = 0.05, H = h - foot, zf = d / 2 - 0.012, inner = c.inner ?? '#d9d4cb', half = Math.ceil(n / 2);
  return (
    <group>
      <Box w={w} h={foot} d={d - 0.05} z={-0.025} color={PLINTH} rough={0.5} />
      <Shell w={w} h={H} d={d - 0.03} y={foot} z={-0.015} color={inner} inner={inner} shelves={0} />
      {Array.from({ length: half - 1 }, (_, i) => <Box key={i} w={0.018} h={H - 0.04} d={d - 0.06} x={-w / 2 + (i + 1) * 2 * dw} y={foot + 0.02} z={-0.02} color={inner} />)}
      <Box w={w - 0.04} h={0.018} d={d - 0.06} y={h - 0.42} z={-0.02} color={inner} />
      <mesh position={[0, h - 0.49, -0.02]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.012, 0.012, w - 0.04, 16]} />{metal('#2a2b2d')}</mesh>
      {Array.from({ length: half }, (_, i) => <Part key={i} url={`${MODEL}own_clothes.glb`} position={[-w / 2 + Math.min((i * 2 + 1) * dw, w - dw / 2), h - 0.475 - 1.06, -0.02]} rotation={i % 2 ? Math.PI : 0} />)}
      {Array.from({ length: n }, (_, i) => <Part key={i} url={`${MODEL}own_towels.glb`} position={[-w / 2 + (i + 0.5) * dw, h - 0.4, -0.03]} rotation={i % 2 ? 0.04 : -0.03} tint={{ body: ['#8d857c', '#c9c0b2', '#5a5550'][i % 3], cloth: ['#c9c0b2', '#7d766e', '#d9d2c6'][i % 3] }} />)}
      <Box w={w} h={f} d={0.03} y={h - f} z={zf} color={BLACK} rough={0.42} metal={0.5} />
      {!open && <group position={[0, foot + (H - f) / 2, zf + 0.004]}><Mirror w={w - 0.01} h={H - f} /></group>}
      {Array.from({ length: n }, (_, i) => {
        const side = i % 2 ? 1 : -1, hh = H - f - 0.004, bar = (k: number) => <Box key={k} w={f} h={hh} d={0.022} x={k * (dw / 2 - f / 2 - 0.001)} color={BLACK} rough={0.42} metal={0.5} />;
        return (
          <Hinge key={i} open={open} angle={side * 1.6} position={[-w / 2 + (side < 0 ? i : i + 1) * dw, foot, zf]}>
            <group position-x={(-side * dw) / 2}>
              {[-1, 1].map(bar)}
              {[0, hh - f].map((y) => <Box key={y} w={dw - 2 * f} h={f} d={0.022} y={y} color={BLACK} rough={0.42} metal={0.5} />)}
              {open && <mesh position-y={hh / 2}><boxGeometry args={[dw - 2 * f, hh - 2 * f, 0.008]} /><meshStandardMaterial color="#cfd6d9" metalness={1} roughness={0.03} /></mesh>}
              <Box w={0.012} h={0.2} d={0.016} x={(-side * dw) / 2 + side * 0.013} y={0.95} z={0.018} color={BLACK} rough={0.35} metal={0.6} />
            </group>
          </Hinge>
        );
      })}
    </group>
  );
};
/** Опънат „парящ“ таван: светлината излиза от процепа край стените и гасне навътре; черна шина прави правоъгълник. */
const ceiling_float: Builder = ({ w, d, h, c, open = false }) => {
  const inset = Math.min(0.42, w * 0.16, d * 0.16), reach = Math.min(0.62, w / 2 - 0.05, d / 2 - 0.05), tw = w - 2 * inset, td = d - 2 * inset, s = 0.026, track = Math.min(w, d) > 2;
  const light = useMemo(() => {
    const quad = (L: number, x: number, z: number, rot: number) => {
      const b = new THREE.BufferGeometry(), a = L / 2, i = a - reach;
      b.setAttribute('position', new THREE.Float32BufferAttribute([-a, 0, 0, i, 0, reach, a, 0, 0, -a, 0, 0, -i, 0, reach, i, 0, reach], 3));
      b.setAttribute('uv', new THREE.Float32BufferAttribute([0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0], 2));
      return b.rotateY(rot).translate(x, -0.0015, z);
    };
    const e = 0.014;
    return mergeGeometries([quad(w - 2 * e, 0, -d / 2 + e, 0), quad(w - 2 * e, 0, d / 2 - e, Math.PI), quad(d - 2 * e, -w / 2 + e, 0, Math.PI / 2), quad(d - 2 * e, w / 2 - e, 0, -Math.PI / 2)])!;
  }, [w, d, reach]);
  const strip = led(c.led, open);
  return (
    <group>
      <mesh position-y={h / 2} receiveShadow><boxGeometry args={[w - 0.028, h, d - 0.028]} /><meshStandardMaterial color={c.body} roughness={0.9} /></mesh>
      {[-1, 1].map((k) => <group key={k}>
        <mesh position={[0, h / 2 + 0.004, k * (d / 2 - 0.008)]} material={strip}><boxGeometry args={[w, h - 0.006, 0.012]} /></mesh>
        <mesh position={[k * (w / 2 - 0.008), h / 2 + 0.004, 0]} material={strip}><boxGeometry args={[0.012, h - 0.006, d]} /></mesh>
        {track && <>
          <mesh position={[0, -0.0005, k * (td / 2)]}><boxGeometry args={[tw + s, 0.004, s]} /><meshStandardMaterial color="#0e0e0f" roughness={0.5} /></mesh>
          <mesh position={[k * (tw / 2), -0.0005, 0]}><boxGeometry args={[s, 0.004, td + s]} /><meshStandardMaterial color="#0e0e0f" roughness={0.5} /></mesh>
          <Box w={0.24} h={0.012} d={0.02} x={k * tw * 0.22} y={-0.012} z={-k * (td / 2)} color="#151516" rough={0.4} />
        </>}
      </group>)}
      {open && <mesh geometry={light} material={glow(c.led, 0.62)} userData={noExport} raycast={() => null} />}
    </group>
  );
};

/* ---------- лампи ---------- */
/** LED линия в тавана: вграден профил с матов разсейвател. */
const led_line: Builder = ({ w, d, h, c, open = false }) => (
  <group>
    <Box w={w + 0.006} h={h} d={d + 0.006} color="#e6e4df" rough={0.5} />
    <mesh position-y={-0.0006} material={led(c.led, open)}><boxGeometry args={[w, 0.003, d]} /></mesh>
  </group>
);
const warm = '#ffc27a';
const smoky = (color: string, opacity: number) => <meshPhysicalMaterial color={color} roughness={0.03} metalness={0} clearcoat={1} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} />;
/** Крушка „Едисон“ с видима жичка. */
function Filament({ y, on, k = 1 }: { y: number; on: boolean; k?: number }) {
  const g = useMemo(() => {
    const loop = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(Math.cos((i / 8) * Math.PI * 4) * 0.008, (i % 2 ? 0.02 : -0.02) + (i / 8 - 0.5) * 0.006, Math.sin((i / 8) * Math.PI * 4) * 0.008)));
    return { wire: new THREE.TubeGeometry(loop, 64, 0.0011, 6, false), bulb: new THREE.LatheGeometry([[0, -0.045], [0.014, -0.043], [0.026, -0.03], [0.03, -0.012], [0.027, 0.008], [0.016, 0.034], [0.0125, 0.05]].map(([x, z]) => new THREE.Vector2(x, z)), 32) };
  }, []);
  return (
    <group position-y={y} scale={k}>
      <mesh geometry={g.wire}><meshStandardMaterial color="#ffb765" emissive={warm} emissiveIntensity={on ? 9 : 0} /></mesh>
      <mesh geometry={g.bulb}><meshPhysicalMaterial color="#ffcf94" roughness={0.02} transparent opacity={0.2} emissive={warm} emissiveIntensity={on ? 0.55 : 0} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <mesh position-y={0.062}><cylinderGeometry args={[0.0135, 0.0135, 0.028, 24]} />{metal('#b08a4e')}</mesh>
    </group>
  );
}
const cable = (x: number, z: number, a: number, b: number) => <mesh position={[x, (a + b) / 2, z]}><cylinderGeometry args={[0.0028, 0.0028, b - a, 8]} /><meshStandardMaterial color="#121213" roughness={0.6} /></mesh>;
/** Висящ глобус от опушено стъкло с топла крушка. */
const pendant_globe: Builder = ({ w, h, c, open = false }) => {
  const R = w / 2, g = useMemo(() => new THREE.SphereGeometry(R, 56, 40, 0, Math.PI * 2, 0.16, Math.PI - 0.16), [R]);
  // стъклото е по-тъмно горе
  useMemo(() => { const p = g.attributes.position, k = new Float32Array(p.count * 4), top = new THREE.Color(c.glass ?? '#4a3a30'); for (let i = 0; i < p.count; i++) { const t = Math.max(0, p.getY(i) / R / 2 + 0.5); k.set([top.r, top.g, top.b, 0.3 + 0.58 * t ** 1.4], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(k, 4)); }, [g, R, c.glass]);
  return (
    <group>
      <mesh position-y={h - 0.0125} castShadow><cylinderGeometry args={[0.05, 0.05, 0.025, 48]} /><meshStandardMaterial color={BLACK} roughness={0.5} /></mesh>
      {cable(0, 0, 2 * R + 0.03, h - 0.02)}
      <mesh position-y={2 * R + 0.008} castShadow><cylinderGeometry args={[0.012, 0.024, 0.055, 32]} /><meshStandardMaterial color={BLACK} roughness={0.45} /></mesh>
      <mesh geometry={g} position-y={R}><meshPhysicalMaterial vertexColors roughness={0.025} clearcoat={1} transparent side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <Filament y={R + 0.012} on={open} k={1.25} />
    </group>
  );
};
/** Три стъклени капки на обща черна шина: отвън прозрачно стъкло, вътре матово. */
const pendant_drops: Builder = ({ w, d, h, open = false }) => {
  const g = useMemo(() => {
    const L = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 56);
    return {
      out: L([[0.04, 0], [0.046, 0.03], [0.0505, 0.07], [0.049, 0.11], [0.04, 0.155], [0.026, 0.19], [0.0155, 0.212]]),
      inside: L([[0.031, 0.028], [0.034, 0.07], [0.033, 0.11], [0.026, 0.15], [0.017, 0.178]]),
      cap: L([[0, 0.205], [0.0215, 0.205], [0.022, 0.212], [0.0055, 0.288], [0, 0.29]]),
    };
  }, []);
  return (
    <group>
      <mesh position-y={h - 0.0125} castShadow geometry={roundedBox(w, 0.025, Math.min(d, 0.05), 0.006)}><meshStandardMaterial color={BLACK} roughness={0.45} /></mesh>
      {dropsOf(w).map(([x], i) => (
        <group key={i} position-x={x}>
          {cable(0, 0, 0.285, h - 0.02)}
          <mesh geometry={g.cap} castShadow><meshStandardMaterial color={BLACK} roughness={0.4} /></mesh>
          <mesh geometry={g.inside}><meshPhysicalMaterial color="#fff6e6" roughness={0.6} emissive="#ffd9a0" emissiveIntensity={open ? 2.4 : 0} side={THREE.DoubleSide} /></mesh>
          <mesh geometry={g.out} renderOrder={2}>{smoky('#eef1ee', 0.2)}</mesh>
        </group>
      ))}
    </group>
  );
};
/** Три чаши от тъмно опушено стъкло на различна височина. */
const pendant_cups: Builder = ({ w, h, c, open = false }) => {
  const g = useMemo(() => {
    const L = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 64);
    return { out: L([[0.062, 0], [0.074, 0.018], [0.083, 0.05], [0.086, 0.09], [0.083, 0.13], [0.07, 0.152], [0.03, 0.16], [0, 0.161]]), inside: L([[0.056, 0.012], [0.064, 0.05], [0.064, 0.1], [0.05, 0.13], [0, 0.135]]), lens: new THREE.CircleGeometry(0.057, 48).rotateX(Math.PI / 2) };
  }, []);
  return (
    <group>
      <mesh position-y={h - 0.0125} castShadow><cylinderGeometry args={[w * 0.3, w * 0.3, 0.025, 64]} /><meshStandardMaterial color={BLACK} roughness={0.4} /></mesh>
      {cupsOf(w, h).map(([x, y, z], i) => (
        <group key={i}>
          {cable(x, z, y + 0.2, h - 0.02)}
          <group position={[x, y, z]}>
            <mesh position-y={0.178} castShadow><cylinderGeometry args={[0.014, 0.022, 0.045, 32]} /><meshStandardMaterial color={BLACK} roughness={0.35} metalness={0.4} /></mesh>
            <mesh geometry={g.inside}><meshStandardMaterial color="#d9d3ca" roughness={0.5} side={THREE.DoubleSide} emissive="#ffdcae" emissiveIntensity={open ? 0.3 : 0} /></mesh>
            <mesh geometry={g.lens} position-y={0.02}><meshStandardMaterial color="#f7f3ea" emissive="#ffe0b8" emissiveIntensity={open ? 3.2 : 0} /></mesh>
            <mesh geometry={g.out} renderOrder={2} castShadow>{smoky(c.glass ?? '#17171a', 0.93)}</mesh>
          </group>
        </group>
      ))}
    </group>
  );
};

/* ---------- маса, пердета, антре ---------- */
/** Кръгла маса: тънък каменен плот върху черен пръстен и четири греди, които се кръстосват по средата. */
const cross_table: Builder = ({ w, h, c, mats }) => {
  const g = useMemo(() => {
    const t = 0.013, R = w / 2, beams = [0, 1, 2, 3].map((k) => {
      const a = (k * Math.PI) / 2 + Math.PI / 4, y1 = h - t - 0.055, r0 = R * 0.62, r1 = R * 0.3, L = Math.hypot(r0 + r1, y1), lean = Math.atan2(r0 + r1, y1), b = new THREE.BoxGeometry(0.075, L + 0.12, 0.042).toNonIndexed(), p = b.attributes.position;
      b.rotateX(lean).translate(0, y1 / 2, (r1 - r0) / 2);
      // краищата се срязват по пода и по пръстена
      const dz = Math.tan(lean);
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), n = Math.min(y1, Math.max(0.004, y)); p.setZ(i, p.getZ(i) + (n - y) * dz); p.setY(i, n); }
      b.computeVertexNormals();
      return b.rotateY(a);
    });
    const ring = turned([[R - 0.06, h - t - 0.055], [R - 0.026, h - t - 0.055], [R - 0.022, h - t - 0.051], [R - 0.022, h - t], [0, h - t]]);
    return { top: disc(R, h - t, t, 0.003), frame: mergeGeometries([...beams.map((b) => { b.deleteAttribute('uv'); return b; }), (() => { const r = ring.clone(); r.deleteAttribute('uv'); return r; })()])! };
  }, [w, h]);
  return (
    <group>
      <mesh geometry={g.top} material={inMetres(mats?.top ?? 'marble_beige')} castShadow receiveShadow />
      <mesh geometry={g.frame} castShadow receiveShadow><meshStandardMaterial color={c.leg ?? BLACK} roughness={0.55} metalness={0.2} side={THREE.DoubleSide} /></mesh>
    </group>
  );
};
/** Подложка от оплетени шнурове, навити на спирала. */
const placemat: Builder = ({ w, c }) => {
  const g = useMemo(() => {
    const R = w / 2, n = Math.round(R / 0.0052), pts: THREE.Vector2[] = [new THREE.Vector2(0, 0.0045)];
    for (let i = 0; i < n; i++) for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI; pts.push(new THREE.Vector2((i + 0.5 - Math.cos(a) / 2) * (R / n), 0.0018 + Math.sin(a) * 0.0032)); }
    pts.push(new THREE.Vector2(R, 0));
    const seg = 220, b = new THREE.LatheGeometry(pts, seg), p = b.attributes.position, k = new Float32Array(p.count * 3), base = new THREE.Color(c.body), q = new THREE.Color();
    // усукването на шнура: светло и тъмно по дължината
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x), ring = Math.floor((r / R) * n), v = 1 + 0.16 * Math.sin(a * (18 + ring * 6) + ring * 1.7) + 0.05 * Math.sin(ring * 2.3); q.copy(base).multiplyScalar(v); k.set([q.r, q.g, q.b], i * 3); }
    b.setAttribute('color', new THREE.BufferAttribute(k, 3));
    return b;
  }, [w, c.body]);
  return <mesh geometry={g} castShadow receiveShadow><meshStandardMaterial vertexColors roughness={0.6} side={THREE.DoubleSide} /></mesh>;
};
/** светлината минава през плата: вълните не стават на райета, когато слънцето е отстрани (виж gi/shader.ts) */
const SHEER = { STANDARD: '', PHYSICAL: '', GI_THIN: '', GI_SHEER: '' };
/** Тънко перде: много ситни вълни, през които се вижда навън; където се застъпват, е по-плътно. */
const sheer: Builder = ({ w, h, c, seed = 1 }) => {
  const g = useMemo(() => {
    const F = Math.max(3, Math.round(w / 0.075)), nx = F * 14, nz = 18, pos: number[] = [], idx: number[] = [], r = (k: number) => { const s = Math.sin(k * 12.9898 + seed * 7.13) * 43758.5453; return s - Math.floor(s); };
    for (let j = 0; j <= nz; j++) {
      const t = j / nz, low = 1 - t;
      for (let i = 0; i <= nx; i++) {
        const f = (i / nx) * F, k = Math.floor(f), u = f - k, mixr = (o: number) => r(k + o) * (1 - u) + r(k + 1 + o) * u, drift = (mixr(0) - 0.5) * 1.5 * low, ph = (f + drift) * Math.PI * 2, amp = (0.014 + 0.015 * mixr(50)) * (0.55 + 0.45 * low), fold = 0.004 + 0.012 * mixr(90) * (0.4 + low * 0.6);
        pos.push((i / nx - 0.5) * (w - 0.04) + fold * Math.sin(2 * ph) + drift * 0.02, t * h, amp * Math.sin(ph) + 0.006 * Math.sin(ph * 0.37 + t * 4) * low);
        if (i < nx && j < nz) { const a = j * (nx + 1) + i; idx.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); }
      }
    }
    const b = new THREE.BufferGeometry();
    b.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); b.setIndex(idx); b.computeVertexNormals();
    return b;
  }, [w, h, seed]);
  return (
    <group>
      <mesh geometry={g}><meshPhysicalMaterial defines={SHEER} color={c.body} roughness={0.95} transparent opacity={0.46} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <Box w={w} h={0.012} d={0.02} y={h - 0.004} color="#e9e7e2" />
    </group>
  );
};
/** Отворена закачалка за антре: светла рамка, тъмен гръб с куки, пейка с две чекмеджета и шкаф горе. */
const coat_unit: Builder = ({ w, d, h, c, open = false }) => {
  const t = 0.03, foot = 0.07, bench = 0.42, up = h - 0.46, iw = w - 2 * t, hooks = Math.max(3, Math.round(w / 0.17));
  return (
    <group>
      {/* отляво страницата стига до пейката и нишата е отворена към антрето; отдясно е цяла */}
      {[-1, 1].map((s) => <Box key={s} w={t} h={s < 0 ? bench : h - 0.004} d={d} x={s * (w / 2 - t / 2)} color={c.body} rough={MATTE} />)}
      <Box w={iw} h={foot} d={d - 0.05} z={-0.02} color={c.body} rough={MATTE} />
      <Box w={iw + t} h={h - bench - 0.034} d={0.018} x={-t / 2} y={bench} z={-d / 2 + 0.012} color={c.accent} rough={MATTE} />
      <Box w={0.003} h={h - bench - 0.034} d={0.002} x={0} y={bench} z={-d / 2 + 0.0215} color="#4f4a45" /><Box w={iw + t} h={0.003} d={0.002} x={-t / 2} y={up} z={-d / 2 + 0.0215} color="#4f4a45" />
      <Shell w={iw} h={bench - foot - 0.03} d={d - 0.03} y={foot} z={-0.012} color={c.accent} shelves={0} rough={MATTE} />
      {[0, 1].map((k) => { const hh = (bench - foot - 0.03) / 2; return <Drawer key={k} x={0} y={foot + k * hh} w={iw} h={hh} d={d - 0.05} z={d / 2 - 0.012} open={open} color={c.accent} pull={k ? 0.4 : 0.6} />; })}
      <Box w={iw} h={0.03} d={d} y={bench - 0.03} color={c.body} rough={0.45} />
      <Box w={iw + t} h={0.03} d={d} x={-t / 2} y={h - 0.034} color={c.body} rough={MATTE} />
      {Array.from({ length: hooks }, (_, i) => { const x = -iw / 2 + ((i + 0.5) * iw) / hooks; return (
        <group key={i} position={[x, 1.72, -d / 2 + 0.022]}>
          <Box w={0.022} h={0.07} d={0.006} color={BLACK} rough={0.4} metal={0.5} />
          <mesh position={[0, 0.012, 0.028]} rotation-x={Math.PI / 2 - 0.25} castShadow><cylinderGeometry args={[0.005, 0.005, 0.055, 16]} />{metal(BLACK)}</mesh><mesh position={[0, 0.02, 0.055]}><sphereGeometry args={[0.0085, 20, 14]} />{metal(BLACK)}</mesh>
        </group>
      ); })}
      <Part url={`${MODEL}own_jacket.glb`} position={[-iw / 2 + (0.5 * iw) / hooks + 0.02, 1.76 - 0.78, -d / 2 + 0.1]} />
      {/* кутия с капак върху пейката */}
      <group position={[iw / 2 - 0.17, bench, -0.02]}><Box w={0.26} h={0.17} d={0.24} color="#cfcac1" rough={0.85} /><Box w={0.27} h={0.04} d={0.25} y={0.165} color="#c4beb4" rough={0.85} /><Box w={0.05} h={0.02} d={0.004} y={0.11} z={0.12} color={BLACK} /></group>
    </group>
  );
};
/** Контакт или ключ: светли модули в черна рамка. Броят им следва от ширината. */
const socket: Builder = ({ w, d, h, c }) => {
  const n = Math.max(1, Math.round(w / 0.071 - 0.6)), m = 0.045, step = 0.071, sw = c.kind === 'switch';
  return (
    <group>
      <Box w={w} h={h} d={d * 0.7} z={-d * 0.15} color={BLACK} rough={0.35} />
      {Array.from({ length: n }, (_, i) => (
        <group key={i} position={[(i - (n - 1) / 2) * step, 0, d * 0.2]}>
          <Box w={m} h={h - 0.002} d={d * 0.5} y={0.001} color={c.body} rough={0.4} />
          {sw ? <Box w={0.0012} h={h * 0.8} d={0.001} y={h * 0.1} z={d * 0.25} color="#9d978d" /> : <>
            <mesh position={[0, h / 2, d * 0.252]}><ringGeometry args={[0.0165, 0.0195, 40]} /><meshStandardMaterial color="#b9b2a6" roughness={0.5} /></mesh>
            {[-0.0095, 0.0095].map((x) => <mesh key={x} position={[x, h / 2, d * 0.253]}><circleGeometry args={[0.0026, 16]} /><meshStandardMaterial color="#191919" /></mesh>)}
          </>}
        </group>
      ))}
    </group>
  );
};

/* ---------- дребни неща върху плота ---------- */
const wire = (pts: [number, number, number][], r: number, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed, 'catmullrom', 0.02), pts.length * 12, r, 10, closed);
/** Сушилник за съдове: алуминиева рамка върху черна тавичка, с чаши и чинийки. */
const dish_rack: Builder = ({ w, d }) => {
  const g = useMemo(() => {
    const a = w / 2 - 0.02, b = d / 2 - 0.025, loop = (y: number, k = 0): THREE.TubeGeometry => wire([[-a + 0.02, y, -b - k], [a - 0.02, y, -b - k], [a, y, -b + 0.02], [a, y, b - 0.02], [a - 0.02, y, b + k], [-a + 0.02, y, b + k], [-a, y, b - 0.02], [-a, y, -b + 0.02]], 0.0045, true);
    const rods = Array.from({ length: 11 }, (_, i) => new THREE.CylinderGeometry(0.0022, 0.0022, 2 * b, 8).rotateX(Math.PI / 2).translate(-a + ((i + 1) * 2 * a) / 12, 0.04, 0)), posts = [-1, 1].flatMap((x) => [-1, 1].map((z) => new THREE.CylinderGeometry(0.004, 0.004, 0.09, 12).translate(x * (a - 0.01), 0.075, z * b)));
    return mergeGeometries([loop(0.04), loop(0.12), ...rods, ...posts].map((q) => q.toNonIndexed()))!;
  }, [w, d]);
  return (
    <group>
      <Box w={w} h={0.018} d={d} color="#1a1b1c" rough={0.5} /><Box w={w - 0.03} h={0.003} d={d - 0.03} y={0.017} color="#101112" rough={0.6} />
      <mesh geometry={g} castShadow>{metal('#b9bcbe')}</mesh>
      {[-0.3, -0.05].map((x, i) => <group key={x} position={[x * w, 0.046, 0.02 * i]}><mesh geometry={cup} material={china} position-y={0.085} rotation-x={Math.PI} castShadow /><mesh position={[0.05, 0.045, 0]} castShadow><torusGeometry args={[0.02, 0.005, 12, 28]} /><primitive object={china} attach="material" /></mesh></group>)}
      {[0, 1, 2, 3].map((i) => <mesh key={i} geometry={plate} material={china} position={[w * (0.14 + i * 0.075), 0.105, 0]} rotation-z={Math.PI / 2 - 0.22} castShadow />)}
      <Box w={0.11} h={0.12} d={0.07} x={-w * 0.28} y={0.018} z={-d / 2 + 0.03} color="#1a1b1c" rough={0.55} />
    </group>
  );
};
const plate = new THREE.LatheGeometry([[0, 0], [0.038, 0], [0.066, 0.01], [0.0675, 0.013], [0.038, 0.004], [0, 0.004]].map(([x, y]) => new THREE.Vector2(x, y)), 56);
/** Две помпи за сапун в черна метална поставка. */
const soap_set: Builder = ({ w, d }) => {
  const g = useMemo(() => {
    const a = w / 2 - 0.004, b = d / 2 - 0.004, loop = (y: number) => wire([[-a, y, -b], [0, y, -b], [a, y, -b], [a, y, 0], [a, y, b], [0, y, b], [-a, y, b], [-a, y, 0]], 0.0028, true);
    return { rack: mergeGeometries([loop(0.045), loop(0.085)].map((q) => q.toNonIndexed()))!, bottle: new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.028, 0.004], [0.028, 0.1], [0.022, 0.118], [0.012, 0.126], [0.012, 0.132]].map(([x, y]) => new THREE.Vector2(x, y)), 40), soap: new THREE.CylinderGeometry(0.0255, 0.0255, 0.085, 36) };
  }, [w, d]);
  return (
    <group>
      <Box w={w} h={0.006} d={d} color={BLACK} rough={0.5} /><mesh geometry={g.rack} castShadow><meshStandardMaterial color={BLACK} roughness={0.5} /></mesh>
      {[-1, 1].map((s) => (
        <group key={s} position={[s * 0.032, 0.006, -0.012]}>
          <mesh geometry={g.soap} position-y={0.046}><meshPhysicalMaterial color={s < 0 ? '#1f7a3d' : '#e9ebea'} roughness={0.15} /></mesh><mesh geometry={g.bottle} material={clear} renderOrder={2} />
          <mesh position-y={0.142}><cylinderGeometry args={[0.013, 0.013, 0.022, 28]} /><meshStandardMaterial color={BLACK} roughness={0.35} /></mesh><mesh position-y={0.168}><cylinderGeometry args={[0.0045, 0.0045, 0.034, 14]} /><meshStandardMaterial color={BLACK} /></mesh>
          <Box w={0.014} h={0.01} d={0.045} y={0.183} z={0.012} color={BLACK} rough={0.35} />
        </group>
      ))}
      <Box w={w - 0.03} h={0.04} d={0.022} y={0.007} z={d / 2 - 0.018} color="#35383a" rough={0.95} />
    </group>
  );
};
/** Стойка с руло кухненска хартия. */
const paper_roll: Builder = ({ h }) => (
  <group>
    <mesh position-y={0.006} castShadow><cylinderGeometry args={[0.075, 0.075, 0.012, 56]} /><meshStandardMaterial color={BLACK} roughness={0.55} /></mesh>
    <mesh position-y={h / 2} castShadow><cylinderGeometry args={[0.007, 0.007, h, 20]} /><meshStandardMaterial color={BLACK} roughness={0.55} /></mesh><mesh position-y={h - 0.006} castShadow><cylinderGeometry args={[0.013, 0.013, 0.012, 24]} /><meshStandardMaterial color={BLACK} roughness={0.55} /></mesh>
    <mesh position-y={0.125} castShadow receiveShadow material={getMaterial('plaster_white', [2, 1.2])}><cylinderGeometry args={[0.056, 0.056, 0.224, 64]} /></mesh>
    <mesh position={[0.066, 0.075, 0]} castShadow><cylinderGeometry args={[0.005, 0.005, 0.14, 16]} /><meshStandardMaterial color={BLACK} roughness={0.55} /></mesh>
  </group>
);
/** Стоманена кана с черна дръжка. E я включва: светва копчето. */
const kettle_steel: Builder = ({ open = false }) => {
  const g = useMemo(() => {
    const L = (p: [number, number][]) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), 72), v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
    const curve = new THREE.CatmullRomCurve3([v(0.045, 0.212), v(0.085, 0.216), v(0.118, 0.185), v(0.121, 0.125), v(0.1, 0.07), v(0.074, 0.05)]), grip = new THREE.TubeGeometry(curve, 60, 0.0115, 16, false);
    grip.scale(1, 1, 1.25);
    const spout = new THREE.CylinderGeometry(0.012, 0.026, 0.05, 4, 1, false).rotateY(Math.PI / 4).scale(1, 1, 0.8).rotateZ(0.7).translate(-0.06, 0.186, 0);
    return { body: L([[0.0735, 0.03], [0.076, 0.034], [0.0755, 0.05], [0.066, 0.13], [0.0575, 0.198], [0.055, 0.206]]), base: L([[0, 0], [0.078, 0], [0.08, 0.004], [0.079, 0.02], [0.0745, 0.031], [0, 0.031]]), lid: L([[0.056, 0.204], [0.054, 0.214], [0.03, 0.222], [0, 0.224]]), grip, spout };
  }, []);
  const plastic = <meshStandardMaterial color="#151617" roughness={0.38} />;
  return (
    <group>
      <mesh geometry={g.base} castShadow>{plastic}</mesh><mesh geometry={g.lid} castShadow>{plastic}</mesh><mesh geometry={g.grip} castShadow>{plastic}</mesh>
      <mesh geometry={g.body} castShadow receiveShadow><meshPhysicalMaterial color="#b5afa6" metalness={0.95} roughness={0.32} anisotropy={0.6} side={THREE.DoubleSide} /></mesh><mesh geometry={g.spout} castShadow>{metal('#b5afa6')}</mesh>
      <mesh position={[0.07, 0.018, 0.034]} rotation-y={1.1}><boxGeometry args={[0.014, 0.012, 0.012]} /><meshStandardMaterial color="#b31212" emissive="#ff2a1a" emissiveIntensity={open ? 1.6 : 0} /></mesh>
    </group>
  );
};

export const flatBuilders: Record<string, Builder> = {
  tv_wall, gola_drawers: gola('drawers'), gola_doors: gola('doors'), gola_dishwasher, gola_sink, gola_upper, fridge_frame, wardrobe_mirror, ceiling_float, led_line, pendant_globe, pendant_drops, pendant_cups,
  cross_table, placemat, sheer, coat_unit, socket, dish_rack, soap_set, paper_roll, kettle_steel,
};
