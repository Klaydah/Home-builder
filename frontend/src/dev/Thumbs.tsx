import { useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { catalog } from '../data/sources';
import { M } from '../lib/geometry';
import { loadSky } from '../scene/worlds';
import { Items } from '../scene/Items';
import { installGi } from '../gi/shader';
import { mirrorMetal, restMirrors } from '../scene/Mirror';

installGi();
restMirrors(true);
mirrorMetal.metalness = 0.15; // на снимката в каталога огледалото не отразява чужда поляна
mirrorMetal.roughness = 0.2;
mirrorMetal.color.set('#bccbd2');
/** Само за разработка (?thumbs): снима всеки артикул за каталога. Пуска го tools/assets/thumbs.py. */
function Stage({ id }: { id: string }) {
  const { scene, camera } = useThree();
  useEffect(() => void loadSky('suburb').then((s) => { scene.environment = s.env; scene.environmentIntensity = 1; }), [scene]);
  const cat = catalog.items.find((i) => i.id === id)!;
  useEffect(() => {
    const fit = () => {
      const box = new THREE.Box3().setFromObject(scene.getObjectByName('thumb')!), c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3()), r = size.length() / 2 || M(cat.size[0]);
      const room = size.y > r * 1.7 ? 1.08 : 0.92; // високите шкафове искат повече място
      const cam = camera as THREE.PerspectiveCamera;
      cam.fov = 24;
      cam.position.copy(c).addScaledVector(new THREE.Vector3(0.62, 0.42, 1).normalize(), (r / Math.sin((12 * Math.PI) / 180)) * room);
      cam.near = r * 0.1; cam.far = r * 40;
      cam.lookAt(c);
      cam.updateProjectionMatrix();
    };
    const t = setInterval(fit, 120);
    return () => clearInterval(t);
  }, [id, scene, camera, cat]);
  return (
    <>
      <directionalLight position={[-3, 5, 4]} intensity={2.6} color="#fff4e2" />
      <group name="thumb"><Items key={id} items={[{ id: 't', catalog_id: id, position: [0, 0] }]} floorY={0} selectedId={null} onSelect={() => {}} lite /></group>
    </>
  );
}
export default function Thumbs() {
  const [id, setId] = useState(catalog.items[0].id);
  useEffect(() => { Object.assign(window, { __thumb: setId, __ids: catalog.items.map((i) => i.id) }); }, []);
  return <div style={{ width: 240, height: 200 }}><Canvas gl={{ alpha: true, preserveDrawingBuffer: true, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.25 }} dpr={1}><Stage id={id} /></Canvas></div>;
}
