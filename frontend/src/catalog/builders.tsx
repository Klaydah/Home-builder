import type { ReactElement } from 'react';
import * as THREE from 'three';
import { roundedBox } from '../lib/rounded';
import { glassMaterial } from '../scene/materials';
import { getMaterial, getMaterialDef, isWood, neutralTint, veneerMaterial } from '../materials/library';
import { extraBuilders } from './builders-extra';
import { openableBuilders } from './openables';
import { modernBuilders } from './modern';
import { stoneBuilders } from './stone';
import { flatBuilders } from './flat';
import { wetroomBuilders } from './wetroom';

/**
 * Процедурни модели за каталога.
 * Всеки builder получава размери в метри и цветовете на варианта.
 * Локални координати: центриран по x/z, дъното е на y = 0, лицето гледа към +z.
 *
 * Реалистичните модели (v0.4) идват като .glb с model.type = "gltf";
 * тези builder-и остават като резервен вариант и за бързи чернови.
 */
export interface BuilderProps {
  w: number;
  d: number;
  h: number;
  c: Record<string, string>;
  /** слот → id на материал (вече с подразбиращите се стойности от каталога) */
  mats?: Record<string, string>;
  /** стабилно число от id на предмета, за процедурна вариация (камъни, храсти) */
  seed?: number;
  /** отворен или включен в момента */
  open?: boolean;
}

/** Материал за горна плоскост w×d (UV на кутия са 0..1, затова repeat = размер / плочка). */
export function slabMaterial(id: string, w: number, d: number) {
  const def = getMaterialDef(id)!;
  return getMaterial(id, [w / def.tile_m, d / def.tile_m]);
}
export type Builder = (p: BuilderProps) => ReactElement;

const DARK = '#2a2d33';

function Box({ x = 0, y = 0, z = 0, w, h, d, color, material, rough = 0.8 }: {
  x?: number; y?: number; z?: number; w: number; h: number; d: number; color?: string; material?: THREE.Material; rough?: number;
}) {
  const mat = material ?? (isWood(color) ? veneerMaterial(color!, w, Math.max(h, d), h > w ? 'y' : 'x') : undefined);
  return (
    <mesh position={[x, y + h / 2, z]} castShadow receiveShadow material={mat} geometry={roundedBox(w, h, d, Math.min(w, h, d) > 0.09 && !mat ? 0.025 : 0.004)}>
      {!mat && <meshStandardMaterial color={color} roughness={rough} />}
    </mesh>
  );
}

function Cyl({ x = 0, y = 0, z = 0, r, h, color, seg = 24, rough = 0.7 }: {
  x?: number; y?: number; z?: number; r: number; h: number; color: string; seg?: number; rough?: number;
}) {
  return (
    <mesh position={[x, y + h / 2, z]} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, h, seg]} />
      <meshStandardMaterial color={color} roughness={rough} />
    </mesh>
  );
}

const box_cabinet: Builder = ({ w, d, h, c }) => <Box w={w} h={h} d={d} color={c.body} />;

/** Килим: истинска къдрава тъкан, оцветена по варианта. */
/** Снимката може още да се зарежда: белият баланс се прави, щом дойде. */
function tintWhenLoaded(m: THREE.MeshStandardMaterial, hex: string) {
  m.color.set(hex);
  const go = (n: number) => { if (m.map?.image) m.color.copy(neutralTint(hex, m.map)); else if (n) setTimeout(() => go(n - 1), 300); };
  go(40);
}
const rugs = new Map<string, THREE.Material>();
const rug: Builder = ({ w, d, c }) => {
  const key = [c.body, w.toFixed(2), d.toFixed(2)].join();
  let m = rugs.get(key);
  if (!m) { m = (slabMaterial('boucle', w, d) as THREE.MeshStandardMaterial).clone(); const x = m as THREE.MeshStandardMaterial; tintWhenLoaded(x, c.body); rugs.set(key, m); }
  return <mesh position-y={0.007} material={m} receiveShadow><boxGeometry args={[w, 0.014, d]} /></mesh>;
};
const flat: Builder = ({ w, d, h, c }) => <Box w={w} h={Math.max(h, 0.008)} d={d} color={c.body} />;

const shelf: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={0.02} h={h} d={d} x={-w / 2 + 0.01} color={c.body} />
    <Box w={0.02} h={h} d={d} x={w / 2 - 0.01} color={c.body} />
    {[0, 1, 2, 3, 4].map((i) => (
      <Box key={i} w={w - 0.04} h={0.02} d={d} y={0.05 + (i * (h - 0.07)) / 4} color={c.body} />
    ))}
  </group>
);

const round_table: Builder = ({ w, h, c }) => (
  <group>
    <Cyl r={w / 2} h={0.04} y={h - 0.04} color={c.top} />
    <Cyl r={0.05} h={h - 0.04} color={c.leg} seg={12} />
    <Cyl r={Math.min(0.28, w / 4)} h={0.02} color={c.leg} />
  </group>
);

const chair: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={0.05} d={d} y={0.42} color={c.seat} />
    <Box w={w} h={h - 0.47} d={0.04} y={0.47} z={-d / 2 + 0.02} color={c.seat} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
      <Cyl key={i} r={0.015} h={0.42} x={sx * (w / 2 - 0.03)} z={sz * (d / 2 - 0.03)} color={c.leg} seg={8} />
    ))}
  </group>
);

const sofa: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={0.3} d={d} y={0.1} color={c.body} />
    <Box w={w - 0.36} h={0.1} d={d - 0.22} y={0.4} z={0.11} color={c.body} rough={0.95} />
    <Box w={w} h={h - 0.4} d={0.2} y={0.4} z={-d / 2 + 0.1} color={c.body} />
    <Box w={0.18} h={0.24} d={d} y={0.4} x={-w / 2 + 0.09} color={c.body} />
    <Box w={0.18} h={0.24} d={d} y={0.4} x={w / 2 - 0.09} color={c.body} />
    <Box w={w - 0.1} h={0.1} d={d - 0.1} color={DARK} />
  </group>
);

const coffee_table: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w - 0.1} h={h - 0.06} d={d - 0.1} color={c.leg} />
    <Box w={w} h={0.06} d={d} y={h - 0.06} color={c.top} />
  </group>
);

/** Легло: главата е към -z, краката (лицето) към +z. */
const bed: Builder = ({ w, d, c }) => {
  const pillows = w > 1.2 ? [-w / 4, w / 4] : [0];
  return (
    <group>
      <Box w={w} h={0.3} d={d} color={c.frame} />
      <Box w={w - 0.04} h={0.2} d={d - 0.04} y={0.3} color={c.linen} rough={0.95} />
      <Box w={w} h={0.8} d={0.08} y={0.2} z={-d / 2 + 0.04} color={c.frame} />
      {pillows.map((x, i) => (
        <Box key={i} w={w > 1.2 ? w / 2 - 0.12 : w - 0.2} h={0.12} d={0.4} x={x} y={0.5} z={-d / 2 + 0.32} color={c.linen} rough={0.95} />
      ))}
      <Box w={w - 0.02} h={0.03} d={d * 0.6} y={0.5} z={d / 2 - d * 0.3 - 0.01} color={c.blanket} rough={0.95} />
    </group>
  );
};

const sink_pedestal: Builder = ({ w, d, h, c }) => (
  <group>
    <Cyl r={0.08} h={h - 0.12} color={c.body} rough={0.3} />
    <Box w={w} h={0.12} d={d} y={h - 0.12} color={c.body} rough={0.3} />
  </group>
);

const shower: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={0.06} d={d} color={c.body} rough={0.3} />
    <Box w={w} h={h - 0.06} d={0.02} y={0.06} z={d / 2 - 0.01} material={glassMaterial} />
    <Box w={0.02} h={h - 0.06} d={d} y={0.06} x={-w / 2 + 0.01} material={glassMaterial} />
  </group>
);

/** Кола: дължината е по z. */
const car: Builder = ({ w, d, c }) => (
  <group>
    <Box w={w} h={0.6} d={d} y={0.25} color={c.body} rough={0.3} />
    <Box w={w - 0.3} h={0.5} d={d * 0.5} y={0.85} z={-d * 0.03} color="#23303d" rough={0.15} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
      <mesh key={i} position={[sx * (w / 2 - 0.08), 0.32, sz * (d / 2 - 0.75)]} rotation-z={Math.PI / 2} castShadow>
        <cylinderGeometry args={[0.32, 0.32, 0.22, 20]} />
        <meshStandardMaterial color="#1a1b1e" roughness={0.8} />
      </mesh>
    ))}
  </group>
);

const plant_pot: Builder = ({ w, h, c }) => (
  <group>
    <Cyl r={w * 0.45} h={h * 0.36} color={c.pot} />
    <mesh position={[0, h * 0.68, 0]} castShadow>
      <sphereGeometry args={[w * 0.9, 16, 12]} />
      <meshStandardMaterial color={c.leaf} roughness={0.9} />
    </mesh>
  </group>
);

const hose_reel: Builder = ({ w, d, h, c }) => (
  <group>
    <mesh position={[0, h * 0.5, 0]} rotation-z={Math.PI / 2} castShadow>
      <cylinderGeometry args={[w / 2, w / 2, d * 0.6, 20]} />
      <meshStandardMaterial color={c.body} roughness={0.5} />
    </mesh>
    <Box w={w * 0.3} h={h * 0.25} d={d} color={DARK} />
  </group>
);

export const builders: Record<string, Builder> = {
  box_cabinet, flat, rug, shelf, round_table, chair, sofa, coffee_table, bed, sink_pedestal, shower, car, plant_pot, hose_reel,
  ...extraBuilders,
  ...openableBuilders,
  ...modernBuilders,
  ...stoneBuilders,
  ...flatBuilders,
  ...wetroomBuilders,
};

/** Резервен модел, когато builder-ът липсва: полупрозрачна кутия, за да се вижда, че нещо не е наред. */
export const fallbackBuilder: Builder = ({ w, d, h }) => (
  <mesh position={[0, h / 2, 0]}>
    <boxGeometry args={[w, h, d]} />
    <meshStandardMaterial color="#ff2e7e" transparent opacity={0.5} />
  </mesh>
);
