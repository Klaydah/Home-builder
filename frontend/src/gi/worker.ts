import { finish, gatherer, solve, type GiInput, type GiSlice, type GiState } from './core';

/** Един процес: solve и finish се смятат в първия, резените (slice) се разпределят между всички. */
export type GiTask = { id: number; do: 'solve'; input: GiInput } | { id: number; do: 'state'; state: GiState } | { id: number; do: 'slice'; z: number } | { id: number; do: 'finish'; slices: GiSlice[] };
let state: GiState | null = null, gather: ReturnType<typeof gatherer> | null = null;
const post = (m: object, t: Transferable[] = []) => (self as unknown as Worker).postMessage(m, t);

self.onmessage = (e: MessageEvent<GiTask>) => {
  const m = e.data;
  if (m.do === 'solve') {
    const r = solve(m.input);
    state = r.state; gather = null;
    post({ id: m.id, done: 'solve', out: r.out, state: m.input.vox ? r.state : undefined }, [r.out.data.buffer, r.out.lum.buffer]);
  } else if (m.do === 'state') { state = m.state; gather = null; }
  else if (m.do === 'slice') {
    const s = (gather ??= gatherer(state!))(m.z);
    post({ id: m.id, done: 'slice', slice: s }, [s.E.buffer, s.kind.buffer]);
  } else {
    const out = finish(state!, m.slices);
    post({ id: m.id, done: 'finish', out }, [out.data.buffer, out.lum.buffer]);
  }
};
