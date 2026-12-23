import { solve, type GiInput } from './core';

self.onmessage = (e: MessageEvent<{ id: number; input: GiInput }>) => {
  const out = solve(e.data.input);
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, [out.data.buffer, out.lum.buffer, out.outdoor.buffer]);
};
