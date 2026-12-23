// Типове, огледални на schema/plan.schema.json (schema_version 1.0). Всички дължини са в сантиметри.

export type Pt = [number, number];

export type OpeningType = 'door' | 'entrance' | 'window' | 'balcony_door' | 'sliding_door' | 'opening';

export type DoorFinish = 'white' | 'oak' | 'walnut' | 'anthracite' | 'glass';

export type WorldName = 'city' | 'suburb' | 'beach' | 'mountain' | 'forest' | 'field';

export interface Property {
  type: 'apartment' | 'house' | 'other';
  /** свободната дума при „друго“ */
  label?: string;
  world?: WorldName;
  floor?: number;
}

export interface Opening {
  id: string;
  type: OpeningType;
  offset: number;
  width: number;
  height: number;
  sill?: number;
  estimated?: boolean;
  finish?: DoorFinish;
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
  /** облицовка на стените; баня и WC имат плочки и без него, 'none' ги маха */
  wall_material?: string;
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
  /** холограма: мястото е запазено, моделът още не е избран */
  placeholder?: boolean;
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
  ground?: 'lawn' | 'gravel' | 'soil' | 'sand' | 'none';
  surfaces?: Surface[];
  items?: Item[];
}

export interface Plan {
  schema_version: '1.0';
  id: string;
  name: string;
  units: 'cm';
  source?: Record<string, string>;
  property?: Property;
  levels: Level[];
  site?: Site;
  uncertainties?: string[];
}
