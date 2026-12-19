// Подготовка на модел за каталога: маха вградени светлини и камери, после optimize от CLI-то.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const [,, input, output] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(input);
for (const ext of doc.getRoot().listExtensionsUsed()) if (ext.extensionName === 'KHR_lights_punctual') ext.dispose();
for (const node of doc.getRoot().listNodes()) { if (node.getCamera()) node.setCamera(null); }
await io.write(output, doc);
