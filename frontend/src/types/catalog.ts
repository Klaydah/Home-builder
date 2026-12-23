export interface CatalogVariant {
  id: string;
  name: string;
  colors: Record<string, string>;
  /** вариант с отделен 3D модел (напр. различни храсти от един комплект) */
  model_url?: string;
  /** реален размер на този вариант, ако се различава от артикула */
  size?: [number, number, number];
}

export interface CatalogModel {
  /** procedural: строи се от код; gltf: зарежда .glb от catalog/models/ */
  type: 'procedural' | 'gltf';
  builder?: string;
  url?: string;
  /** native: моделът е в истински размер и не се разтяга */
  fit?: 'native' | 'stretch';
}

export interface MaterialSlot {
  slot: string;
  name: string;
  kind: string;
  default: string;
}

export interface CatalogItem {
  id: string;
  name: string;
  category: string;
  placement: 'floor' | 'wall' | 'surface' | 'ground' | 'ceiling';
  size: [number, number, number];
  resizable?: boolean;
  model: CatalogModel;
  variants: CatalogVariant[];
  material_slots?: MaterialSlot[];
  realistic?: boolean;
  /** подобни артикули, между които се сменя (хладилник ↔ хладилник) */
  family?: string;
  /** какво прави при докосване: отваря се или се включва */
  action?: 'open' | 'switch';
  /** polyhaven | khronos | local (лични модели, не се качват в git) */
  source?: string;
  /** стар опростен модел: работи в запазени проекти, но не се предлага */
  hidden?: boolean;
  /** среден цвят на модела: оцветява отразената от него светлина */
  tint?: string;
  license_note?: string;
  /** височина на плота, когато над него има още нещо (cm) */
  top?: number;
  /** лампа: къде е крушката (x, y, z от средата на дъното, метри) и колко е силна */
  light?: [number, number, number, number];
  /** ъглова мебел: от кои правоъгълници се състои [x, y, ширина, дълбочина] в cm от центъра, лице към +y */
  parts?: [number, number, number, number][];
}

export interface Catalog {
  catalog_version: string;
  units: 'cm';
  categories: { id: string; name: string }[];
  items: CatalogItem[];
}
