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
}

export interface Catalog {
  catalog_version: string;
  units: 'cm';
  categories: { id: string; name: string }[];
  items: CatalogItem[];
}
