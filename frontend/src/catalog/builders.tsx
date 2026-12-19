import type { ReactElement } from 'react';
import * as THREE from 'three';
import { glassMaterial } from '../scene/materials';
import { getMaterial, getMaterialDef } from '../materials/library';
import { extraBuilders } from './builders-extra';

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
  return (
    <mesh position={[x, y + h / 2, z]} castShadow receiveShadow material={material}>
      <boxGeometry args={[w, h, d]} />
      {!material && <meshStandardMaterial color={color} roughness={rough} />}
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

const flat: Builder = ({ w, d, h, c }) => <Box w={w} h={Math.max(h, 0.008)} d={d} color={c.body} />;

const kitchen_counter: Builder = ({ w, d, h, c, mats }) => (
  <group>
    <Box w={w} h={h - 0.04} d={d - 0.03} z={-0.015} color={c.body} />
    <Box w={w} h={0.04} d={d} y={h - 0.04} color={c.top} rough={0.45} material={mats?.top ? slabMaterial(mats.top, w, d) : undefined} />
    {Array.from({ length: Math.max(1, Math.round(w / 0.6)) - 1 }, (_, i) => (
      <Box key={i} w={0.006} h={h - 0.12} d={0.005} x={-w / 2 + ((i + 1) * w) / Math.round(w / 0.6)} y={0.08} z={d / 2 - 0.028} color={DARK} />
    ))}
  </group>
);

const fridge: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={h} d={d} color={c.body} rough={0.35} />
    <Box w={0.02} h={0.5} d={0.03} x={w / 2 - 0.08} y={h * 0.55} z={d / 2 + 0.015} color={DARK} />
    <Box w={w} h={0.006} d={0.005} y={h * 0.62} z={d / 2} color={DARK} />
  </group>
);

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

const wardrobe: Builder = ({ w, d, h, c }) => {
  const n = Math.max(2, Math.round(w / 0.5));
  return (
    <group>
      <Box w={w} h={h} d={d} color={c.body} />
      {Array.from({ length: n - 1 }, (_, i) => (
        <Box key={i} w={0.006} h={h - 0.04} d={0.005} x={-w / 2 + ((i + 1) * w) / n} y={0.02} z={d / 2} color={DARK} />
      ))}
      {Array.from({ length: n }, (_, i) => (
        <Box key={'h' + i} w={0.015} h={0.25} d={0.02} x={-w / 2 + ((i + 0.5) * w) / n + (i % 2 ? -1 : 1) * (w / n / 2 - 0.05)} y={h * 0.45} z={d / 2 + 0.01} color={DARK} />
      ))}
    </group>
  );
};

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

const desk: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={0.04} d={d} y={h - 0.04} color={c.top} />
    {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) => (
      <Box key={i} w={0.04} h={h - 0.04} d={0.04} x={sx * (w / 2 - 0.03)} z={sz * (d / 2 - 0.03)} color={c.leg} />
    ))}
  </group>
);

const toilet: Builder = ({ w, d, c }) => (
  <group>
    <Box w={w * 0.9} h={0.4} d={d * 0.7} z={d * 0.15} color={c.body} rough={0.3} />
    <Box w={w} h={0.4} d={0.18} y={0.4} z={-d / 2 + 0.09} color={c.body} rough={0.3} />
  </group>
);

const sink_pedestal: Builder = ({ w, d, h, c }) => (
  <group>
    <Cyl r={0.08} h={h - 0.12} color={c.body} rough={0.3} />
    <Box w={w} h={0.12} d={d} y={h - 0.12} color={c.body} rough={0.3} />
  </group>
);

const vanity: Builder = ({ w, d, h, c, mats }) => (
  <group>
    <Box w={w} h={h - 0.06} d={d} color={c.body} />
    <Box w={w} h={0.06} d={d} y={h - 0.06} color={c.top} rough={0.3} material={mats?.top ? slabMaterial(mats.top, w, d) : undefined} />
    <mesh position={[0, h + 0.005, 0.02]} scale={[1, 0.35, 0.8]} castShadow>
      <sphereGeometry args={[Math.min(w, d) * 0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshPhysicalMaterial color="#f7f7f4" roughness={0.15} clearcoat={0.8} />
    </mesh>
  </group>
);

const shower: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={0.06} d={d} color={c.body} rough={0.3} />
    <Box w={w} h={h - 0.06} d={0.02} y={0.06} z={d / 2 - 0.01} material={glassMaterial} />
    <Box w={0.02} h={h - 0.06} d={d} y={0.06} x={-w / 2 + 0.01} material={glassMaterial} />
  </group>
);

const washer: Builder = ({ w, d, h, c }) => (
  <group>
    <Box w={w} h={h} d={d} color={c.body} rough={0.35} />
    <Box w={w * 0.55} h={w * 0.55} d={0.01} y={h * 0.25} z={d / 2} color={DARK} rough={0.2} />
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

const tree: Builder = ({ w, h, c }) => (
  <group>
    <mesh position={[0, h * 0.25, 0]} castShadow>
      <cylinderGeometry args={[0.13, 0.17, h * 0.5, 10]} />
      <meshStandardMaterial color={c.bark} roughness={0.9} />
    </mesh>
    <mesh position={[0, h * 0.66, 0]} castShadow>
      <icosahedronGeometry args={[w / 2, 1]} />
      <meshStandardMaterial color={c.leaf} roughness={0.9} flatShading />
    </mesh>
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
  box_cabinet, flat, kitchen_counter, fridge, shelf, round_table, chair, sofa, coffee_table,
  wardrobe, bed, desk, toilet, sink_pedestal, vanity, shower, washer, car, tree, plant_pot, hose_reel,
  ...extraBuilders,
};

/** Резервен модел, когато builder-ът липсва: полупрозрачна кутия, за да се вижда, че нещо не е наред. */
export const fallbackBuilder: Builder = ({ w, d, h }) => (
  <mesh position={[0, h / 2, 0]}>
    <boxGeometry args={[w, h, d]} />
    <meshStandardMaterial color="#ff2e7e" transparent opacity={0.5} />
  </mesh>
);
