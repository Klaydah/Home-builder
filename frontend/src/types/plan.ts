// Типове, огледални на schema/plan.schema.json (schema_version 1.0). Всички дължини са в сантиметри.

export type Pt = [number, number];

export type OpeningType = 'door' | 'entrance' | 'window' | 'balcony_door' | 'sliding_door' | 'opening';

export type DoorFinish = 'white' | 'oak' | 'walnut' | 'walnut_light' | 'anthracite' | 'glass' | 'black' | 'grey' | 'sage' | 'navy';
export type DoorStyle = 'flat' | 'panel' | 'glazed' | 'panes';
/** turn: на панти; double: двукрила; slide: плъзга се; tilt: пада навътре отгоре; fixed: не се отваря */
export type OpenMode = 'turn' | 'double' | 'slide' | 'tilt' | 'fixed';
export type GlassKind = 'clear' | 'frosted' | 'ribbed' | 'bronze' | 'grey' | 'mirror';
export type FrameKind = 'anthracite' | 'white' | 'black' | 'oak' | 'walnut';

export type WorldName = 'city' | 'suburb' | 'beach' | 'mountain' | 'forest' | 'field' | 'citypark';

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
  style?: DoorStyle;
  mode?: OpenMode;
  /** in: към стаята (при вътрешна врата към първата стая), out: обратно */
  swing?: 'in' | 'out';
  /** пантите, гледано от страната, към която се отваря */
  hinge?: 'left' | 'right';
  glass?: GlassKind;
  frame?: FrameKind;
  /** брой крила на прозореца; без него следва от ширината */
  panes?: number;
}

/** Покритие на стена: цвят боя или облицовка от catalog/materials.json. */
export interface Coat {
  color?: string;
  material?: string;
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
  /** боя на стените, #rrggbb */
  wall_color?: string;
  ceiling_color?: string;
  /** само за балкон: плътната част на парапета, cm; нагоре е стъкло */
  parapet_solid?: number;
  /** перваз; ако липсва, е бял */
  skirting_color?: string;
  /** само отделни стени: id на стена → покритие */
  walls?: Record<string, Coat>;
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
  /** свети или е отворено още при влизане */
  on?: boolean;
  /** слот → id на материал от catalog/materials.json */
  materials?: Record<string, string>;
}

export interface Level {
  id: string;
  name: string;
  elevation?: number;
  ceiling_height: number;
  /** фасадата отвън */
  facade?: Coat;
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
