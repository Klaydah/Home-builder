import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { Opening, Plan } from '../types/plan';
import { M } from '../lib/geometry';
import { findItem } from '../lib/edit';
import { clearOf, factsOf, openingGeo, rectOf, swingHit } from '../inspect/facts';
import { CASING, isLeaf, leavesOf, modeOf } from '../lib/openings';
import { card, useTouch } from '../state/live';

type V = [number, number, number];
const TONE = { ok: '#2fd07f', warn: '#ffb02e', bad: '#ff4d4d' };

/** Размерна линия с чертички в краищата и число по средата. */
function Dim({ a, b, tick, label, color = '#ffc933', clear = false }: { a: V; b: V; tick: V; label: string; color?: string; clear?: boolean }) {
  const t = (p: V, k: number): V => [p[0] + tick[0] * k, p[1] + tick[1] * k, p[2] + tick[2] * k];
  const mid: V = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return (
    <>
      {[[a, b], [t(a, 1), t(a, -1)], [t(b, 1), t(b, -1)]].map((p, i) => <Line key={i} points={p} color={color} lineWidth={2.2} toneMapped={false} depthTest={false} transparent opacity={0.95} renderOrder={50} />)}
      <Html position={mid} center zIndexRange={[12, 6]} style={{ pointerEvents: 'none' }}><span className={clear ? 'dim clear' : 'dim'}>{label}</span></Html>
    </>
  );
}

/** Откъде започва свободният отвор: крилото остава откъм пантите, плъзгащото откъм страната, на която отива. */
function freeFrom(o: Opening, side: 1 | -1, w: number, cw: number) {
  const e = isLeaf(o) ? M(CASING) : 0.05, mode = modeOf(o), end = mode === 'slide' ? (o.hinge === 'right') === (side === 1) : leavesOf(o, side)[0]?.dir === -1;
  if (mode === 'double') return -cw / 2;
  return end ? (mode === 'slide' && !isLeaf(o) ? w / 2 - e - cw : -w / 2 + e) : -w / 2 + e + (mode === 'turn' && isLeaf(o) ? 0.045 : 0);
}

function Zone({ geo, color, y }: { geo: THREE.BufferGeometry; color: string; y: number }) {
  return <mesh geometry={geo} position-y={y} renderOrder={40}><meshBasicMaterial color={color} transparent opacity={0.34} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} /></mesh>;
}

/** Размерите върху самия предмет или врата, свободното място по пода и дъгата на крилото. */
export function Measure({ plan, about, ego }: { plan: Plan; about: { kind: 'item' | 'opening'; id: string }; ego: boolean }) {
  const l = plan.levels[0], y0 = M(l.elevation ?? 0);
  const s = useMemo(() => {
    if (about.kind === 'item') {
      const item = findItem(plan, about.id), r = item && rectOf(item), f = factsOf(plan, about);
      if (!item || !r || !f) return null;
      const w = M(r.w), d = M(r.d), h = M(r.y1 - r.y0), base = (item.base === 'ground' ? 0 : y0) + M(r.y0), z = f.zone;
      let zone: THREE.BufferGeometry | null = null;
      if (z) { zone = new THREE.PlaneGeometry(M(z.w), M(z.d)); zone.rotateX(-Math.PI / 2); zone.translate(0, 0, d / 2 + M(z.d) / 2); }
      return { pos: [M(r.c[0]), base, M(r.c[1])] as V, rot: ((item.rotation ?? 0) * Math.PI) / 180, w, d, h, zone, tone: z ? TONE[z.state] : '', anchor: new THREE.Vector3(M(r.c[0]), base + Math.min(h, 1.7), M(r.c[1])), door: null };
    }
    const g = openingGeo(l, about.id);
    if (!g) return null;
    const { o } = g, w = M(o.width), sill = M(o.sill ?? 0), h = M(o.height), [cw, ch] = clearOf(o), hit = swingHit(l, g), leaf = isLeaf(o), leaves = o.type === 'window' ? [] : leavesOf(o, g.side);
    let zone: THREE.BufferGeometry | null = null;
    if (leaves.length) {
      const max = ((hit?.deg ?? 90) * Math.PI) / 180, k = g.side * (M(g.wall.thickness) / 2 - 0.03);
      zone = new THREE.ShapeGeometry(leaves.map((f) => {
        const x = M(f.x) - w / 2, R = M(f.len), sh = new THREE.Shape([new THREE.Vector2(x, 0)]);
        for (let i = 0; i <= 24; i++) { const a = (max * i) / 24; sh.lineTo(x + f.dir * Math.cos(a) * R, Math.sin(a) * R * g.side); }
        return sh;
      }));
      zone.rotateX(Math.PI / 2);
      zone.translate(0, 0, k);
    }
    return {
      pos: [M(g.mid[0]), y0, M(g.mid[1])] as V, rot: -Math.atan2(g.u[1], g.u[0]), w, d: 0, h, zone, tone: hit ? (hit.deg < 60 ? TONE.bad : TONE.warn) : TONE.ok,
      anchor: new THREE.Vector3(M(g.mid[0]), y0 + sill + h * 0.72, M(g.mid[1])), door: { sill, cw: M(cw), ch: M(ch), leaf, x0: freeFrom(o, g.side, w, M(cw)), z: g.side * (M(g.wall.thickness) / 2 + 0.03), window: o.type === 'window' },
    };
  }, [plan, about.kind, about.id, l, y0]); // eslint-disable-line react-hooks/exhaustive-deps

  // картата следва предмета, но не закрива прицела и лентата с бутоните
  const p = useMemo(() => new THREE.Vector3(), []), docked = useTouch();
  useFrame(({ camera, size }) => {
    const el = card.el;
    if (!el || !s || docked) { if (el && docked) el.style.transform = ''; return; }
    p.copy(s.anchor).project(camera);
    const cw = el.offsetWidth, ch = el.offsetHeight, W = size.width, H = size.height, behind = p.z > 1;
    const px = behind ? W / 2 : ((p.x + 1) / 2) * W, py = behind ? H / 2 : ((1 - p.y) / 2) * H;
    // отстрани може да стоят чекмеджетата
    const L0 = document.querySelector('.sheet.left') ? 440 : 100, R0 = document.querySelector('.sheet.right') ? 340 : 12;
    const low = ego ? H * 0.5 + 22 : H - 60, left = px > W * 0.55 && px - cw - 90 > 8;
    let x = left ? px - cw - 90 : px + 90, y = py - ch / 2;
    if (ego && ch > low - 78) x = left ? Math.min(x, W / 2 - cw - 200) : Math.max(x, W / 2 + 200); // нисък екран: встрани от бутоните
    else y = Math.min(y, low - ch);
    x = THREE.MathUtils.clamp(x, L0, Math.max(L0, W - cw - R0));
    y = THREE.MathUtils.clamp(y, 78, Math.max(78, H - ch - 12));
    const old = el.dataset.at?.split(',').map(Number) ?? [x, y], k = 0.25, nx = old[0] + (x - old[0]) * k, ny = old[1] + (y - old[1]) * k;
    el.dataset.at = `${nx},${ny}`;
    el.style.transform = `translate(${nx.toFixed(1)}px,${ny.toFixed(1)}px)`;
    el.style.opacity = '1';
  });
  if (!s) return null;
  const n = (m: number) => `${Math.round(m * 100)}`, q = s.door;
  return (
    <group position={s.pos} rotation-y={s.rot} userData={{ noExport: true }}>
      {s.zone && <Zone geo={s.zone} color={s.tone} y={0.02 - (q ? 0 : s.pos[1] - y0)} />}
      {q ? (
        <>
          {q.cw > 0 && <Dim a={[q.x0, q.sill + (q.window ? q.ch * 0.5 : 1.25), q.z]} b={[q.x0 + q.cw, q.sill + (q.window ? q.ch * 0.5 : 1.25), q.z]} tick={[0, 0.05, 0]} label={`${n(q.cw)} чисто`} color="#ffffff" clear />}
          <Dim a={[-s.w / 2, q.sill + s.h + 0.05, q.z]} b={[s.w / 2, q.sill + s.h + 0.05, q.z]} tick={[0, 0.05, 0]} label={n(s.w)} />
          <Dim a={[s.w / 2 + 0.05, q.sill, q.z]} b={[s.w / 2 + 0.05, q.sill + s.h, q.z]} tick={[0.05, 0, 0]} label={n(s.h)} />
          {q.window && <Dim a={[-s.w / 2 - 0.05, 0, q.z]} b={[-s.w / 2 - 0.05, q.sill, q.z]} tick={[0.05, 0, 0]} label={n(q.sill)} />}
        </>
      ) : (
        <>
          <Dim a={[-s.w / 2, s.h + 0.03, s.d / 2]} b={[s.w / 2, s.h + 0.03, s.d / 2]} tick={[0, 0.04, 0]} label={n(s.w)} />
          <Dim a={[s.w / 2 + 0.03, 0, s.d / 2]} b={[s.w / 2 + 0.03, s.h, s.d / 2]} tick={[0.04, 0, 0]} label={n(s.h)} />
          <Dim a={[s.w / 2 + 0.03, s.h, -s.d / 2]} b={[s.w / 2 + 0.03, s.h, s.d / 2]} tick={[0.04, 0, 0]} label={n(s.d)} />
        </>
      )}
    </group>
  );
}
