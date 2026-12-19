import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const b = getBounds(doc.getRoot().listScenes()[0]);
  const s = b.max.map((v, i) => Math.round((v - b.min[i]) * 100));
  console.log(f.split('/').pop(), 'size_cm[x,y,z]=', s.join(','), 'min=', b.min.map(v=>v.toFixed(2)).join(','), 'max=', b.max.map(v=>v.toFixed(2)).join(','));
}
