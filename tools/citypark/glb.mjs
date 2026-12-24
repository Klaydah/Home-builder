// Записва изпечените сгради като .glb: node glb.mjs папка/bin изход.glb (нужни са @gltf-transform/core, functions, extensions и meshoptimizer)
import { Document, NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { MeshoptEncoder } from 'meshoptimizer'; import { meshopt, weld } from '@gltf-transform/functions'; import { existsSync, readFileSync } from 'node:fs';
await MeshoptEncoder.ready;
const [, , dir, out] = process.argv, doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
const read = (f, T) => { const b = readFileSync(`${dir}/${f}`); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
for (const n of ['own', 'solid', 'own_win', 'own_rail', 'win', 'rail', 'car', 'car_lo']) {
  const p = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(read(`${n}.pos`, Float32Array)).setBuffer(buf)).setIndices(doc.createAccessor().setType('SCALAR').setArray(read(`${n}.idx`, Uint32Array)).setBuffer(buf));
  for (const [k, a] of [['noon', '_NOON'], ['gold', '_GOLD'], ['night', '_NIGHT'], ['tone', '_TONE']]) if (existsSync(`${dir}/${n}.${k}`)) p.setAttribute(a, doc.createAccessor().setType('VEC4').setNormalized(true).setArray(read(`${n}.${k}`, Uint8Array)).setBuffer(buf));
  if (existsSync(`${dir}/${n}.nrm`)) p.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(read(`${n}.nrm`, Float32Array)).setBuffer(buf));
  scene.addChild(doc.createNode(n).setMesh(doc.createMesh(n).addPrimitive(p)));
}
await doc.transform(weld(), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeGeneric: 8 }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(out, doc);
