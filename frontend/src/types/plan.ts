// Типове, огледални на schema/plan.schema.json (schema_version 1.0). Всички дължини са в сантиметри.

export type Pt = [number, number];

export type OpeningType = 'door' | 'entrance' | 'window' | 'balcony_door' | 'sliding_door' | 'opening';

export interface Opening {
  id: string;
  type: OpeningType;
  offset: number;
  width: number;
  height: number;
  sill?: number;
  estimated?: boolean;
}

export interface Wall {
  id: string;
  start: Pt;
  end: Pt;
  thickness: number;
  type: 'exterior' | 'interior';
  height?: number;
  material?: string;
  openings?: Opening[];
  estimated?: boolean;
}

export interface Room {
  id: string;
  name: string;
  type: string;
  polygon: Pt[];
  area_plan_m2?: number | null;
  floor_material?: string;
  label_at?: Pt;
}

export interface Item {
  id: string;
  catalog_id: string;
  variant?: string;
  position: Pt;
  rotation?: number;
  elevation?: number;
  size?: number[];
  base?: 'floor' | 'ground';
  path?: Pt[];
  scale?: number;
  room?: string;
  /** слот → id на материал от catalog/materials.json */
  materials?: Record<string, string>;
}

export interface Level {
  id: string;
  name: string;
  elevation?: number;
  ceiling_height: number;
  walls: Wall[];
  rooms: Room[];
  items?: Item[];
}

export interface Surface {
  id: string;
  type: string;
  name?: string;
  polygon: Pt[];
  height?: number;
  material?: string;
  label_at?: Pt;
  depth?: number;
}

export interface Site {
  ground?: 'lawn' | 'gravel' | 'soil' | 'none';
  surfaces?: Surface[];
  items?: Item[];
}

export interface Plan {
  schema_version: '1.0';
  id: string;
  name: string;
  units: 'cm';
  source?: Record<string, string>;
  levels: Level[];
  site?: Site;
  uncertainties?: string[];
}
