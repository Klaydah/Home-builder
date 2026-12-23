import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { getBounds, prune } from '@gltf-transform/functions'; import fs from 'fs'
// Отворено лицензирани модели на Khronos → наши имена на материали (body/accent), стъкло без transmission (втори пас на кадър)
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), [D, O] = process.argv.slice(2)
const J = { CarConcept: ['car_concept', { 'Paint 1 Carmine': 'body', 'Paint 2 Carmine': 'accent' }], GlassVaseFlowers: ['vase_flowers', {}], IridescenceLamp: ['lamp_table_glass', {}], MaterialsVariantsShoe: ['sneakers', {}], SunglassesKhronos: ['sunglasses', {}] }
for (const [f, [out, names]] of Object.entries(J)) {
  const d = await io.read(`${D}/${f}.glb`), r = d.getRoot()
  for (const e of r.listExtensionsUsed()) if (/variants/.test(e.extensionName)) e.dispose()
  for (const m of r.listMaterials()) {
    if (names[m.getName()]) m.setName(names[m.getName()])
    if (m.getExtension('KHR_materials_transmission')) { const lens = /lens/.test(m.getName()), car = f === 'CarConcept'; m.setAlphaMode('BLEND').setBaseColorFactor(lens ? [.03, .02, .02, .8] : car ? [.02, .025, .03, .55] : [.75, .8, .82, .28]).setRoughnessFactor(.04).setMetallicFactor(0).setBaseColorTexture(null) }
  }
  for (const e of r.listExtensionsUsed()) if (/transmission|volume|iridescence|ior|emissive_strength|dispersion/.test(e.extensionName)) e.dispose()
  if (out === 'sneakers') { const s = d.getRoot().listScenes()[0], K = s.listChildren(), g = z => { const n = d.createNode().setTranslation([0, 0, z]); s.addChild(n); return n }, a = g(.065), b = g(-.065).setScale([1, 1, -1]); for (const k of K) { b.addChild(d.createNode().setMesh(k.getMesh()).setMatrix(k.getMatrix())); a.addChild(k) } }
  await d.transform(prune()); const b = getBounds(r.listScenes()[0]); console.log('SIZE', out, b.max.map((v, i) => Math.round((v - b.min[i]) * 1000) / 10).join(' ')); await io.write(`${O}/${out}.glb`, d)
}
