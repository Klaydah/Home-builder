import { fineGrid, type GiInput, type GiResult, type GiSlice, type GiState } from './core';
import type { GiTask } from './worker';

type Reply = { id: number; done: 'solve'; out: GiResult; state?: GiState } | { id: number; done: 'slice'; slice: GiSlice } | { id: number; done: 'finish'; out: GiResult };
const pool: Worker[] = [];
const get = (i: number) => (pool[i] ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
let job = 0;
export const cancelGi = () => void job++;

/**
 * Първо бърза груба светлина (1–3 s), после ситната на резени в няколко процеса.
 * Нова промяна прекъсва старото смятане: останалите резени просто не се раздават.
 */
export function runGi(input: GiInput, show: (r: GiResult, fine: boolean) => void) {
  const id = ++job, send = (i: number, m: GiTask) => get(i).postMessage(m), live = () => id === job;
  const cores = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)), slices: GiSlice[] = [];
  let next = 0, total = 0;
  const hand = (i: number) => { if (next < total) send(i, { id, do: 'slice', z: next++ }); };
  const on = (i: number) => (e: MessageEvent<Reply>) => {
    const m = e.data;
    if (m.id !== id || !live()) return;
    if (m.done === 'slice') {
      slices.push(m.slice);
      if (slices.length === total) send(0, { id, do: 'finish', slices });
      else hand(i);
      return;
    }
    show(m.out, m.done === 'finish');
    if (m.done === 'solve' && m.state) {
      total = fineGrid(input).n[2];
      for (let k = 0; k < cores; k++) { get(k).onmessage = on(k); if (k) send(k, { id, do: 'state', state: m.state }); hand(k); }
    }
  };
  get(0).onmessage = on(0);
  send(0, { id, do: 'solve', input });
}
