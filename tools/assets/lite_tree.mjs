// Лека версия на дървото: пази част от листата и ги уголемява, стволът остава.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'; import { dequantize, simplify, weld, meshopt } from '@gltf-transform/functions';
await MeshoptDecoder.ready; await MeshoptEncoder.ready; await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [src, dst, keep, grow] = process.argv.slice(2), d = await io.read(src); await d.transform(dequantize());
for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  const idx = p.getIndices().getArray(), pos = p.getAttribute('POSITION').getArray().slice(), n = pos.length / 3, par = new Int32Array(n).map((_, i) => i);
  const f = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const key = new Map(); for (let i = 0; i < n; i++) { const k = pos[i*3].toFixed(4)+pos[i*3+1].toFixed(4)+pos[i*3+2].toFixed(4); if (key.has(k)) par[f(i)] = f(key.get(k)); else key.set(k, i); }
  for (let i = 0; i < idx.length; i += 3) { par[f(idx[i])] = f(idx[i+1]); par[f(idx[i+1])] = f(idx[i+2]); }
  const parts = new Map(); for (let i = 0; i < idx.length; i += 3) { const r = f(idx[i]); if (!parts.has(r)) parts.set(r, []); parts.get(r).push(idx[i], idx[i+1], idx[i+2]); }
  console.log(p.getMaterial().getName(), idx.length/3, 'части', parts.size);
  if (parts.size < 2000 || !/leaf|leaves|twig/i.test(p.getMaterial().getName()) && parts.size < 5000) continue;
  const out = []; let h = 1;
  for (const t of parts.values()) { h = (h * 16807) % 2147483647; if (h / 2147483647 > +keep) continue; const v = new Set(t), c = [0,0,0]; for (const i of v) for (let a=0;a<3;a++) c[a] += pos[i*3+a]/v.size; for (const i of v) for (let a=0;a<3;a++) pos[i*3+a] = c[a] + (pos[i*3+a]-c[a])*+grow; out.push(...t); }
  p.getAttribute('POSITION').setArray(pos); p.getIndices().setArray(new Uint32Array(out)); console.log(' →', out.length/3);
}
await d.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.6, error: 0.001, lockBorder: true }), meshopt({ encoder: MeshoptEncoder }));
await io.write(dst, d);
