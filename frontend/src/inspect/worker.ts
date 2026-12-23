import { canMove, type MoveInput } from './move';

self.onmessage = (e: MessageEvent<{ key: string; input: MoveInput }>) => (self as unknown as Worker).postMessage({ key: e.data.key, out: canMove(e.data.input) });
