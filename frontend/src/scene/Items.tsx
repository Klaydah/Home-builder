import { Component, Suspense, useEffect, useMemo, type ReactNode } from 'react';
import { Edges, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Item } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import { getCatalogItem } from '../data/sources';
import { builders, fallbackBuilder } from '../catalog/builders';
import { M } from '../lib/geometry';
import { SMALL, neutralTint, shrink } from '../materials/library';
import { useActive } from '../state/live';
import { Ghost, ghostMaterial } from './Ghost';

interface Props {
  items: Item[];
  floorY: number; // кота на пода в метри
  selectedId: string | null;
  onSelect: (id: string, delta: number) => void;
  /** леки модели: тежките дървета се заменят с процедурни (телефони, „бързо“ качество) */
  lite: boolean;
  /** при разрез окаченият таван се маха, за да се вижда стаята */
  cut?: boolean;
}

/** Липсващ или повреден .glb не бива да сваля цялата сцена: показва се резервната форма. */
class ModelGuard extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() {
    return { bad: true };
  }
  render() {
    return this.state.bad ? this.props.fallback : this.props.children;
  }
}

const WARM = new THREE.Color('#ffc27a');
/** .glb модел, мащабиран да се побере в размера от каталога. Точката за реалистични модели (v0.4). */
function GltfModel({ url, w, d, h, native, ghost, c: paint, lit }: { url: string; w: number; d: number; h: number; native: boolean; ghost: boolean; c: Record<string, string>; /** лампа: null = не е лампа */ lit: boolean | null }) {
  const { scene } = useGLTF(url), lamp = lit !== null;
  const obj = useMemo(() => {
    const clone = scene.clone(true), painted = new Map<THREE.Material, THREE.Material>();
    if (!native) {
      // разтягане до размера от каталога (за модели без реален мащаб)
      const size = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3());
      clone.scale.set(w / size.x, h / size.y, d / size.z);
    }
    // точно по върховете: приблизителната кутия на завъртени части е по-голяма и предметът би увиснал
    const b2 = new THREE.Box3().setFromObject(clone, !url.includes('tree'));
    const c = b2.getCenter(new THREE.Vector3());
    clone.position.set(-c.x, -b2.min.y, -c.z);
    clone.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = mesh.receiveShadow = !ghost;
      if (ghost) {
        mesh.material = ghostMaterial;
        return;
      }
      // нашите меки мебели: вариантът сменя цвета на плата по името на материала
      const repaint = (m: THREE.Material) => {
        const hex = paint[m.name];
        if (!hex && !lamp) return m;
        let p = painted.get(m) as THREE.MeshStandardMaterial | undefined;
        if (!p) { p = m.clone() as THREE.MeshStandardMaterial; if (hex && m.name === 'leg') p.map = null; if (hex) p.color.copy(neutralTint(hex, p.map)); if (lamp) { p.emissiveMap = p.map; p.userData.glow = p.color.clone().multiply(WARM); } if (url.includes('curtain')) { p.defines = { ...p.defines, GI_THIN: '' }; p.side = THREE.DoubleSide; } painted.set(m, p); }
        return p;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(repaint) : repaint(mesh.material);
      // листа и цветове с прозрачност: alpha test вместо смесване, за да няма грешки в подреждането и сенките
      for (const m of ([] as THREE.Material[]).concat(mesh.material)) {
        if (SMALL) for (const v of Object.values(m)) if ((v as THREE.Texture)?.isTexture) shrink(v as THREE.Texture, 512);
        const sm = m as THREE.MeshStandardMaterial;
        if (sm.transparent && sm.map && sm.opacity === 1) {
          sm.transparent = false;
          sm.alphaTest = 0.5;
          sm.depthWrite = true;
        }
      }
    });
    return clone;
  }, [scene, w, d, h, native, ghost, paint, url, lamp]);
  useEffect(() => {
    if (!lamp) return;
    obj.traverse((o) => { for (const m of ([] as THREE.Material[]).concat((o as THREE.Mesh).material ?? [])) if (m.userData.glow) (m as THREE.MeshStandardMaterial).emissive.copy(m.userData.glow).multiplyScalar(lit ? 0.55 : 0); });
  }, [obj, lamp, lit]);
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

const NONE: Record<string, string> = {};
function variantColors(cat: CatalogItem, variantId?: string) {
  return (cat.variants.find((v) => v.id === variantId) ?? cat.variants[0])?.colors ?? NONE;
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

function OneItem({ item, cat, floorY, selected, onSelect, lite }: { item: Item; cat: CatalogItem; floorY: number; selected: boolean; onSelect: Props['onSelect']; lite: boolean }) {
  const open = useActive(item.id);
  const variant = cat.variants.find((v) => v.id === item.variant) ?? cat.variants[0];
  const [sw, sd, sh] = item.size ?? variant?.size ?? cat.size;
  const [w, d, h] = [M(sw), M(sd), M(sh ?? cat.size[2])];
  const heavyTree = lite && cat.id === 'tree_real';
  const modelUrl = heavyTree ? '/catalog/models/tree_small_lite.glb' : (variant?.model_url ?? cat.model.url);
  const Build = (cat.model.builder && builders[cat.model.builder]) || fallbackBuilder;
  const c = variantColors(cat, item.variant);
  const ghost = !!item.placeholder;
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(item.id, e.delta);
  };
  const body =
    cat.model.type === 'gltf' && modelUrl ? (
      <ModelGuard key={modelUrl} fallback={fallbackBuilder({ w, d, h, c })}>
        <Suspense fallback={null}>
          <GltfModel url={modelUrl} w={w} d={d} h={h} native={cat.model.fit !== 'stretch'} ghost={ghost} c={c} lit={cat.light ? open && !ghost : null} />
        </Suspense>
      </ModelGuard>
    ) : (
      <ModelGuard fallback={fallbackBuilder({ w, d, h, c })}><Suspense fallback={null}><Build w={w} d={d} h={h} c={c} mats={slotMaterials(cat, item)} seed={seedOf(item.id)} open={open && !ghost} /></Suspense></ModelGuard>
    );
  return (
    <group
      name={`item:${cat.id}:${item.id}`}
      userData={{ target: { kind: 'item', id: item.id, colors: cat.variants.length > 1 ? cat.variants.map((v) => v.colors) : undefined } }}
      position={[M(item.position[0]), (item.base === 'ground' ? 0 : floorY) + M(item.elevation ?? 0), M(item.position[1])]}
      rotation-y={((item.rotation ?? 0) * Math.PI) / 180}
      scale={item.scale ?? 1}
      onClick={click}
    >
      {/* key: при смяна холограма ↔ модел частите се строят наново с истинските си материали */}
      {ghost ? <Ghost key={'g' + cat.id}>{body}</Ghost> : <group key={'m' + cat.id}>{body}</group>}
      {/* скритата лента осветява равномерно цялата стая (gi/), без ярко петно под нея */}
      {cat.light && cat.family !== 'cove' && open && !ghost && <pointLight position={[cat.light[0], cat.light[1], cat.light[2]]} intensity={1.3 * cat.light[3]} distance={2.8} decay={1.8} color={c.led ?? '#ffd9a3'} />}
      {selected && (
        <mesh position={[0, h / 2, 0]} raycast={() => null} userData={{ noExport: true }}>
          <boxGeometry args={[w + 0.06, h + 0.06, d + 0.06]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          <Edges color="#ffc933" toneMapped={false} />
        </mesh>
      )}
    </group>
  );
}

export function Items({ items, floorY, selectedId, onSelect, lite, cut }: Props) {
  return (
    <group>
      {items.map((item) => {
        const cat = getCatalogItem(item.catalog_id);
        if (cut && cat?.family === 'cove') return null;
        if (!cat) return null; // неизвестен артикул: валидацията в backend-а го хваща
        if (cat.model.builder === 'hose') return <Hose key={item.id} item={item} cat={cat} />;
        return <OneItem key={item.id} item={item} cat={cat} floorY={floorY} selected={item.id === selectedId} onSelect={onSelect} lite={lite} />;
      })}
    </group>
  );
}
