import type { Level, Pt, Room } from '../types/plan';

/** Балкон, лоджия или тераса на етажа: на открито, със стъклен парапет там, където няма стена. */
export const isBalcony = (r?: Room) => r?.type === 'balcony';
export const RAIL_H = 105;

/** Ръбовете без стена зад тях, свързани в непрекъснати линии (cm). */
export function railsOf(level: Level, room: Room): Pt[][] {
  const near = (p: Pt) => level.walls.some((w) => {
    const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, u = [(w.end[0] - w.start[0]) / L, (w.end[1] - w.start[1]) / L];
    const t = (p[0] - w.start[0]) * u[0] + (p[1] - w.start[1]) * u[1], s = Math.abs((p[1] - w.start[1]) * u[0] - (p[0] - w.start[0]) * u[1]), k = w.thickness / 2 + 6;
    return t > -k && t < L + k && s < k;
  });
  const n = room.polygon.length, free = room.polygon.map((a, i) => { const b = room.polygon[(i + 1) % n]; return !near([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); });
  const first = free.findIndex((f, i) => f && !free[(i + n - 1) % n]);
  if (first < 0) return free[0] ? [[...room.polygon, room.polygon[0]]] : [];
  const out: Pt[][] = [];
  let run: Pt[] | null = null;
  for (let k = 0; k < n; k++) {
    const i = (first + k) % n;
    if (!free[i]) { run = null; continue; }
    if (!run) out.push((run = [room.polygon[i]]));
    run.push(room.polygon[(i + 1) % n]);
  }
  return out;
}
