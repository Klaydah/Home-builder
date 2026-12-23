import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Item, Plan } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { blocked, buildColliders, itemSize, openYaw, resolve, roomAt, spawnPoint, toLocal } from '../lib/collision';
import { M, pointInPolygon } from '../lib/geometry';
import { isActive, isLocked, setCurrentRoom, setLocked, setTarget, stick, type Target } from '../state/live';

const EYE = 1.65;
const typing = () => /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '') && (document.activeElement as HTMLInputElement).type !== 'range';

interface Props {
  plan: Plan;
  fly: boolean;
  outdoor: boolean;
  spawn?: { x: number; z: number } | null;
  /** клик при заключена мишка: действа върху това в центъра */
  onCenterClick: () => void;
}

/** Героят: WASD/стрелки или джойстик, влачене за оглеждане, по желание заключена мишка. */
export function Walker({ plan, fly, outdoor, spawn, onCenterClick }: Props) {
  const { camera, gl } = useThree();
  const keys = useRef(new Set<string>());
  const look = useRef({ yaw: 0, pitch: 0 });
  const pos = useRef({ x: 0, y: EYE, z: 0 });
  const tick = useRef(0);
  if (import.meta.env.DEV) Object.assign(window, { __walker: { pos, look } }); // само за тестове
  const click = useRef(onCenterClick);
  click.current = onCenterClick;
  const colliders = useMemo(() => buildColliders(plan, outdoor), [plan, outdoor]);
  const lvl = plan.levels[0];
  const floorY = M(lvl.elevation ?? 0);

  // старт: само при нов план или изрично избрано място, не и при всяка промяна на мебел
  useEffect(() => {
    const s = spawn ? { ...spawn, yaw: openYaw(colliders, spawn.x, spawn.z) } : spawnPoint(plan);
    if (!spawn) s.yaw = openYaw(colliders, s.x, s.z, s.yaw);
    pos.current = { x: s.x, y: floorY + EYE, z: s.z };
    look.current = { yaw: s.yaw, pitch: -0.05 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, spawn]);

  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const old = { fov: cam.fov, near: cam.near };
    cam.fov = 68;
    cam.near = 0.05;
    cam.updateProjectionMatrix();
    return () => {
      cam.fov = old.fov;
      cam.near = old.near;
      cam.rotation.order = 'XYZ';
      cam.updateProjectionMatrix();
      setTarget(null);
      setCurrentRoom(null);
      if (document.pointerLockElement) document.exitPointerLock();
    };
  }, [camera]);

  useEffect(() => {
    const el = gl.domElement;
    let drag: { id: number; x: number; y: number } | null = null;
    const turn = (dx: number, dy: number, k: number) => {
      look.current.yaw -= dx * k;
      look.current.pitch = THREE.MathUtils.clamp(look.current.pitch - dy * k, -1.45, 1.45);
    };
    const down = (e: PointerEvent) => { if (!isLocked()) drag ??= { id: e.pointerId, x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (isLocked()) return turn(e.movementX, e.movementY, 0.0022);
      if (drag?.id !== e.pointerId) return;
      turn(e.clientX - drag.x, e.clientY - drag.y, e.pointerType === 'touch' ? 0.006 : 0.0045);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => { if (drag?.id === e.pointerId) drag = null; };
    const lockedClick = (e: MouseEvent) => { if (isLocked()) { e.stopImmediatePropagation(); click.current(); } };
    const lock = () => setLocked(document.pointerLockElement === el);
    const kd = (e: KeyboardEvent) => { if (!typing()) { keys.current.add(e.code); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); } };
    const ku = (e: KeyboardEvent) => void keys.current.delete(e.code);
    const clear = () => keys.current.clear();
    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    el.addEventListener('click', lockedClick, true);
    document.addEventListener('pointerlockchange', lock);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', clear);
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      el.removeEventListener('click', lockedClick, true);
      document.removeEventListener('pointerlockchange', lock);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('blur', clear);
      stick.x = stick.y = stick.lift = 0;
    };
  }, [gl]);

  /** Височина на терена под героя. */
  const ground = (x: number, z: number) => {
    if (roomAt(plan, x, z)) return floorY;
    if (!outdoor) return floorY;
    for (const s of plan.site?.surfaces ?? []) if (pointInPolygon([x * 100, z * 100], s.polygon)) return s.type === 'pool' ? -0.85 : M(s.height ?? 0);
    return 0;
  };

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), k = keys.current, p = pos.current, { yaw, pitch } = look.current;
    const has = (...c: string[]) => c.some((x) => k.has(x));
    let f = (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) - stick.y;
    let r = (has('KeyD') ? 1 : 0) - (has('KeyA') ? 1 : 0) + stick.x;
    if (has('ArrowLeft')) look.current.yaw += dt * 1.9;
    if (has('ArrowRight')) look.current.yaw -= dt * 1.9;
    const n = Math.max(1, Math.hypot(f, r));
    f /= n;
    r /= n;
    const speed = (fly ? 5 : 2.1) * (has('ShiftLeft', 'ShiftRight') ? 2.1 : 1) * dt;
    const sx = Math.sin(yaw), cz = Math.cos(yaw);
    if (fly) {
      const cp = Math.cos(pitch);
      p.x += (-sx * cp * f + cz * r) * speed;
      p.z += (-cz * cp * f - sx * r) * speed;
      p.y += (Math.sin(pitch) * f + (has('Space') ? 1 : 0) - (has('KeyC') ? 1 : 0) + stick.lift) * speed;
      p.y = THREE.MathUtils.clamp(p.y, 0.3, 60);
    } else {
      const next = { x: p.x + (-sx * f + cz * r) * speed, z: p.z + (-cz * f - sx * r) * speed };
      resolve(next, colliders, isActive);
      // в апартамент героят не излиза извън жилището
      if (outdoor || roomAt(plan, next.x, next.z)) { p.x = next.x; p.z = next.z; }
      p.y = THREE.MathUtils.damp(p.y, ground(p.x, p.z) + EYE, 9, dt);
    }
    camera.rotation.order = 'YXZ';
    camera.rotation.set(look.current.pitch, look.current.yaw, 0);
    camera.position.set(p.x, p.y, p.z);

    if (tick.current++ % 6 === 0) {
      setTarget(findTarget(plan, colliders, p, look.current, outdoor));
      setCurrentRoom(roomAt(plan, p.x, p.z)?.id ?? null);
    }
  });
  return null;
}

/** Точно под прицела: лъч срещу кутиите на предметите и правоъгълниците на отворите. */
function underCross(plan: Plan, c: ReturnType<typeof buildColliders>, p: { x: number; y: number; z: number }, v: THREE.Vector3, outdoor: boolean): Target | null {
  const lvl = plan.levels[0], fy = M(lvl.elevation ?? 0);
  let best: Target | null = null, near = 4.2;
  /** o, d: лъчът в местни координати; h: половин размери */
  const slab = (o: number[], d: number[], h: number[]) => {
    let t0 = 0, t1 = near;
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-6) { if (Math.abs(o[i]) > h[i]) return -1; continue; }
      const a = (-h[i] - o[i]) / d[i], b = (h[i] - o[i]) / d[i];
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
    return t0 <= t1 ? t0 : -1;
  };
  const take = (t: number, id: string, kind: Target['kind']) => {
    if (t < 0 || t >= near || blocked(p.x, p.z, p.x + v.x * t * 0.98, p.z + v.z * t * 0.98, c, isActive, id)) return;
    near = t;
    best = { id, kind };
  };
  for (const it of [...(lvl.items ?? []), ...(outdoor ? (plan.site?.items ?? []) : [])]) {
    const cat = getCatalogItem(it.catalog_id);
    if (!cat || cat.model.builder === 'hose') continue;
    const k = it.scale ?? 1, [w, d, h] = itemSize(it).map((n) => M(n) * k), a = ((it.rotation ?? 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const y = (it.base === 'ground' ? 0 : fy) + M(it.elevation ?? 0) + h / 2, dx = p.x - M(it.position[0]), dz = p.z - M(it.position[1]);
    take(slab([dx * cos - dz * sin, p.y - y, dx * sin + dz * cos], [v.x * cos - v.z * sin, v.y, v.x * sin + v.z * cos], [w / 2, h / 2, d / 2]), it.id, 'item');
  }
  for (const w of lvl.walls) {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, ux = (w.end[0] - w.start[0]) / L, uz = (w.end[1] - w.start[1]) / L;
    for (const o of w.openings ?? []) {
      if (o.type === 'opening') continue;
      const m = o.offset + o.width / 2, dx = p.x - M(w.start[0] + ux * m), dz = p.z - M(w.start[1] + uz * m), y = fy + M((o.sill ?? 0) + o.height / 2);
      take(slab([dx * ux + dz * uz, p.y - y, -dx * uz + dz * ux], [v.x * ux + v.z * uz, v.y, -v.x * uz + v.z * ux], [M(o.width) / 2, M(o.height) / 2, M(w.thickness) / 2]), o.id, 'opening');
    }
  }
  return best;
}

/** Кое гледаме: първо точно под прицела, иначе близка врата, уред или холограма по ъгъл и разстояние до предмета, без скъп raycast през хиляди триъгълници. */
function findTarget(plan: Plan, c: ReturnType<typeof buildColliders>, p: { x: number; y: number; z: number }, l: { yaw: number; pitch: number }, outdoor: boolean): Target | null {
  const lvl = plan.levels[0], fy = M(lvl.elevation ?? 0);
  const v = new THREE.Vector3(-Math.sin(l.yaw) * Math.cos(l.pitch), Math.sin(l.pitch), -Math.cos(l.yaw) * Math.cos(l.pitch));
  const exact = underCross(plan, c, p, v, outdoor);
  if (exact) return exact;
  const flat = new THREE.Vector3(v.x, v.y * 0.35, v.z).normalize();
  let best: Target | null = null, score = 0.86;
  const test = (t: Target, x: number, y: number, z: number, reach: number, bonus: number) => {
    // височината тежи по-малко: печката е под погледа, но я имаш предвид
    const d = [x - p.x, (y - p.y) * 0.35, z - p.z], len = Math.hypot(...d);
    if (Math.hypot(d[0], d[2]) > reach) return;
    const dot = len < 0.35 ? 0.9 : (d[0] * flat.x + d[1] * flat.y + d[2] * flat.z) / len;
    const s = dot + bonus - len * 0.012;
    if (s <= score || blocked(p.x, p.z, x, z, c, isActive, t.id)) return;
    score = s;
    best = t;
  };
  for (const w of lvl.walls) {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1;
    for (const o of w.openings ?? []) {
      if (o.type === 'opening') continue;
      // най-близката точка от отвора, за да работят и широките витрини
      const ux = (w.end[0] - w.start[0]) / L, uz = (w.end[1] - w.start[1]) / L;
      const along = (p.x * 100 - w.start[0]) * ux + (p.z * 100 - w.start[1]) * uz;
      const t = THREE.MathUtils.clamp(along, o.offset + Math.min(30, o.width / 2), o.offset + o.width - Math.min(30, o.width / 2));
      const y = fy + THREE.MathUtils.clamp(p.y - fy + v.y, M(o.sill ?? 0) + 0.2, M((o.sill ?? 0) + o.height) - 0.2);
      test({ id: o.id, kind: 'opening' }, M(w.start[0] + ux * t), y, M(w.start[1] + uz * t), 2.3, 0);
    }
  }
  const items: Item[] = [...(lvl.items ?? []), ...(outdoor ? (plan.site?.items ?? []) : [])];
  for (const it of items) {
    const cat = getCatalogItem(it.catalog_id);
    const x = M(it.position[0]), z = M(it.position[1]);
    if (!cat || Math.hypot(x - p.x, z - p.z) > 4 || cat.model.builder === 'flat' || (!cat.action && !it.placeholder)) continue;
    const [w, d, h] = itemSize(it).map(M);
    const a = ((it.rotation ?? 0) * Math.PI) / 180, b = { id: '', x, z, cos: Math.cos(a), sin: Math.sin(a), hw: w / 2, hd: d / 2 };
    const [lx, lz] = toLocal(b, p.x, p.z);
    // точка от лицето на предмета, срещу героя
    const qx = THREE.MathUtils.clamp(lx, -b.hw * 0.7, b.hw * 0.7), qz = THREE.MathUtils.clamp(lz, -b.hd, b.hd);
    const y0 = (it.base === 'ground' ? 0 : fy) + M(it.elevation ?? 0);
    const y = THREE.MathUtils.clamp(p.y + v.y * 1.2, y0 + h * 0.15, y0 + h * 0.9);
    test({ id: it.id, kind: 'item' }, x + qx * b.cos + qz * b.sin, y, z - qx * b.sin + qz * b.cos, 2.4, cat.action || it.placeholder ? 0.02 : -0.02);
  }
  return best;
}
