import { Suspense, useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Item } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import { getCatalogItem } from '../data/sources';
import { builders, fallbackBuilder } from '../catalog/builders';
import { M } from '../lib/geometry';

interface Props {
  items: Item[];
  floorY: number; // кота на пода в метри
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

/** .glb модел, мащабиран да се побере в размера от каталога. Точката за реалистични модели (v0.4). */
function GltfModel({ url, w, d, h }: { url: string; w: number; d: number; h: number }) {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = box.getSize(new THREE.Vector3());
    clone.scale.set(w / size.x, h / size.y, d / size.z);
    const b2 = new THREE.Box3().setFromObject(clone);
    const c = b2.getCenter(new THREE.Vector3());
    clone.position.set(-c.x, -b2.min.y, -c.z);
    clone.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    return clone;
  }, [scene, w, d, h]);
  return <primitive object={obj} />;
}

function variantColors(cat: CatalogItem, variantId?: string) {
  return (cat.variants.find((v) => v.id === variantId) ?? cat.variants[0])?.colors ?? {};
}

function Hose({ item, cat }: { item: Item; cat: CatalogItem }) {
  const geo = useMemo(() => {
    const pts = (item.path ?? []).map(([x, y]) => new THREE.Vector3(M(x), 0.04, M(y)));
    if (pts.length < 2) return null;
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 16, 0.025, 8, false);
  }, [item.path]);
  if (!geo) return null;
  return (
    <mesh geometry={geo} castShadow>
      <meshStandardMaterial color={variantColors(cat, item.variant).body} roughness={0.5} />
    </mesh>
  );
}

export function Items({ items, floorY, selectedId, onSelect }: Props) {
  return (
    <group>
      {items.map((item) => {
        const cat = getCatalogItem(item.catalog_id);
        if (!cat) return null; // неизвестен артикул: валидацията в backend-а го хваща
        if (cat.model.builder === 'hose') return <Hose key={item.id} item={item} cat={cat} />;

        const [sw, sd, sh] = item.size ?? cat.size;
        const [w, d, h] = [M(sw), M(sd), M(sh ?? cat.size[2])];
        const c = variantColors(cat, item.variant);
        const baseY = item.base === 'ground' ? 0 : floorY;
        const Build = (cat.model.builder && builders[cat.model.builder]) || fallbackBuilder;
        const selected = item.id === selectedId;
        const click = (e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          onSelect(item.id);
        };

        return (
          <group
            key={item.id}
            position={[M(item.position[0]), baseY + M(item.elevation ?? 0), M(item.position[1])]}
            rotation-y={((item.rotation ?? 0) * Math.PI) / 180}
            scale={item.scale ?? 1}
            onClick={click}
          >
            {cat.model.type === 'gltf' && cat.model.url ? (
              <Suspense fallback={<Build w={w} d={d} h={h} c={c} />}>
                <GltfModel url={cat.model.url} w={w} d={d} h={h} />
              </Suspense>
            ) : (
              <Build w={w} d={d} h={h} c={c} />
            )}
            {selected && (
              <mesh position={[0, h / 2, 0]}>
                <boxGeometry args={[w + 0.06, h + 0.06, d + 0.06]} />
                <meshBasicMaterial color="#1240e0" wireframe />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}
