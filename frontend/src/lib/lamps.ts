/** Къде са лампите в готовите тела: еднакво за картината и за светлината. Метри, център на предмета. */

/** Окачен таван: ширина на рамката и местата на луничките. */
export function trayOf(w: number, d: number) {
  const r = Math.min(0.38, w * 0.2, d * 0.2), spots: [number, number][] = [], nx = Math.max(1, Math.round(w / 1.3)), nz = Math.max(1, Math.round(d / 1.3));
  for (let i = 0; i < nx; i++) for (const s of [-1, 1]) spots.push([-w / 2 + ((i + 0.5) * w) / nx, s * (d / 2 - r / 2)]);
  for (let i = 1; i < nz - 1; i++) for (const s of [-1, 1]) spots.push([s * (w / 2 - r / 2), -d / 2 + ((i + 0.5) * d) / nz]);
  return { r, spots };
}
/** Трите глобуса на висящата лампа. */
export function globesOf(w: number, h: number) {
  const r = Math.min(0.105, w * 0.22), R = w / 2 - r;
  return { r, at: [0, 0.27, 0.54].map((k, i): [number, number, number] => { const a = (i / 3) * Math.PI * 2 + 0.5; return [Math.cos(a) * R, r + h * k, Math.sin(a) * R]; }) };
}
/** Три капки на обща шина, на една височина. */
export const dropsOf = (w: number) => [-1, 0, 1].map((s): [number, number, number] => [s * (w / 2 - 0.045), 0.12, 0]);
/** Три чаши от тъмно стъкло на различна височина. */
export const cupsOf = (w: number, h: number) => [0, 0.2, 0.4].map((k, i): [number, number, number] => { const a = (i / 3) * Math.PI * 2 + 0.9, R = w / 2 - 0.09; return [Math.cos(a) * R, h * k, Math.sin(a) * R]; });

/** Светещата линия в тавана на банята стои на толкова от стените. */
export const PROFILE_INSET = 0.33;
