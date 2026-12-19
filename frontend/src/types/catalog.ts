export interface CatalogVariant {
  id: string;
  name: string;
  colors: Record<string, string>;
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
}

export interface Catalog {
  catalog_version: string;
  units: 'cm';
  categories: { id: string; name: string }[];
  items: CatalogItem[];
}
