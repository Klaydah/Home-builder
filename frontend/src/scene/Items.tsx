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
function GltfModel({ url, w, d, h, native }: { url: string; w: number; d: number; h: number; native: boolean }) {
  const { scene } = useGLTF(url);
  const obj = useMemo(() => {
    const clone = scene.clone(true);
    if (!native) {
      // разтягане до размера от каталога (за модели без реален мащаб)
      const size = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3());
      clone.scale.set(w / size.x, h / size.y, d / size.z);
    }
    const b2 = new THREE.Box3().setFromObject(clone);
    const c = b2.getCenter(new THREE.Vector3());
    clone.position.set(-c.x, -b2.min.y, -c.z);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = true;
      // листа и цветове с прозрачност: alpha test вместо смесване, за да няма грешки в подреждането и сенките
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        const sm = m as THREE.MeshStandardMaterial;
        if (sm.transparent && sm.map && sm.opacity === 1) {
          sm.transparent = false;
          sm.alphaTest = 0.5;
          sm.depthWrite = true;
        }
      }
    });
    return clone;
  }, [scene, w, d, h, native]);
  return <primitive object={obj} />;
}

/** Стабилно число от id на предмета: един и същ камък/храст изглежда еднакво при всяко зареждане. */
function seedOf(id: string) {
  let h = 7;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 100003;
  return h + 1;
}

/** Материалите по слотове: подразбиращите се от каталога, презаписани от плана. */
function slotMaterials(cat: CatalogItem, item: Item) {
  const out: Record<string, string> = {};
  for (const s of cat.material_slots ?? []) out[s.slot] = item.materials?.[s.slot] ?? s.default;
  return out;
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

        const variant = cat.variants.find((v) => v.id === item.variant) ?? cat.variants[0];
        const [sw, sd, sh] = item.size ?? variant?.size ?? cat.size;
        const modelUrl = variant?.model_url ?? cat.model.url;
        const [w, d, h] = [M(sw), M(sd), M(sh ?? cat.size[2])];
        const c = variantColors(cat, item.variant);
        const mats = slotMaterials(cat, item);
        const seed = seedOf(item.id);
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
            {cat.model.type === 'gltf' && modelUrl ? (
              <Suspense fallback={null}>
                <GltfModel url={modelUrl} w={w} d={d} h={h} native={cat.model.fit !== 'stretch'} />
              </Suspense>
            ) : (
              <Build w={w} d={d} h={h} c={c} mats={mats} seed={seed} />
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
