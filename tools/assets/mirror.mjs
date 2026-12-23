// Огледален модел (ляв и десен ъглов диван): node mirror.mjs вход.glb изход.glb. Обръща точките, а не мащаба, за да са верни осветлението и износът.
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'; import { dequantize } from '@gltf-transform/functions';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const [, , input, output] = process.argv, doc = await io.read(input), done = new Set();
await doc.transform(dequantize());
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  for (const k of ['POSITION', 'NORMAL', 'TANGENT']) {
    const a = p.getAttribute(k);
    if (!a || done.has(a)) continue;
    done.add(a);
    for (let i = 0, v = []; i < a.getCount(); i++) { a.getElement(i, v); v[0] = -v[0]; if (k === 'TANGENT') v[3] = -v[3]; a.setElement(i, v); }
  }
  const x = p.getIndices();
  if (x && !done.has(x)) { done.add(x); const v = x.getArray().slice(); for (let i = 0; i < v.length; i += 3) [v[i + 1], v[i + 2]] = [v[i + 2], v[i + 1]]; x.setArray(v); }
}
for (const n of doc.getRoot().listNodes()) { const t = n.getTranslation(), q = n.getRotation(); n.setTranslation([-t[0], t[1], t[2]]).setRotation([q[0], -q[1], -q[2], q[3]]); }
await io.write(output, doc);
