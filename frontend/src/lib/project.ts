import type { Item, Plan, Property, WorldName } from '../types/plan';
import { getCatalogItem } from '../data/sources';
import { furnishEmptyRooms } from './furnish';

export const WORLD_NAMES: Record<WorldName, string> = {
  city: 'Град',
  suburb: 'Квартал с дворове',
  beach: 'Плаж',
  mountain: 'Планина',
  forest: 'Гора',
  field: 'Поле',
  citypark: 'City Park Юг, Варна',
};

/**
 * „Друго“: думата на потребителя → свят. Работи без интернет и без AI.
 * По-късно тук може да се включи AI за непознати думи; интерфейсът остава същият.
 */
const WORDS: [WorldName, string[]][] = [
  ['citypark', ['сити парк', 'city park', 'ситипарк', 'citypark']],
  ['beach', ['плаж', 'море', 'морск', 'бунгало', 'бийч', 'beach', 'яхт', 'остров']],
  ['mountain', ['хижа', 'планин', 'шале', 'ски', 'chalet', 'връх']],
  ['forest', ['вила', 'гора', 'горск', 'къмпинг', 'колиба', 'ловн', 'cabin', 'дървес']],
  ['field', ['ферма', 'обор', 'плевня', 'село', 'селск', 'оранжерия', 'винарна', 'лозе', 'farm', 'поле']],
  ['suburb', ['гараж', 'градина', 'таунхаус', 'пристройка', 'мезонет', 'барбекю', 'детска']],
  ['city', ['офис', 'магазин', 'ресторант', 'кафе', 'бар', 'салон', 'студио', 'склад', 'хотел', 'кабинет', 'фитнес', 'зала', 'ателие', 'банка', 'клиника', 'училище', 'office', 'shop']],
];

export function worldFromWord(word: string): { world: WorldName; known: boolean } {
  const w = word.trim().toLowerCase();
  const hit = WORDS.find(([, keys]) => keys.some((k) => (k.length <= 3 ? w.split(/\s+/).includes(k) : w.includes(k))));
  return hit ? { world: hit[0], known: true } : { world: 'field', known: false };
}

export const worldOf = (p?: Property): WorldName =>
  p?.world ?? (p?.type === 'apartment' ? 'city' : p?.type === 'other' && p.label ? worldFromWord(p.label).world : 'suburb');

export const isApartment = (plan: Plan) => plan.property?.type === 'apartment';

const FURNITURE = new Set(['appliances', 'kitchen', 'dining', 'living', 'bedroom', 'storage', 'bathroom', 'lighting']);

/** Превръща мебелите в холограми; декорацията върху тях се маха, за да не виси във въздуха. */
export function toPlaceholders(items: Item[] = []): Item[] {
  return items.flatMap((i) => {
    const cat = getCatalogItem(i.catalog_id);
    if (!cat) return [];
    if (FURNITURE.has(cat.category)) return cat.id === 'cutting_board_real' ? [] : [{ ...i, placeholder: true }];
    return cat.placement === 'surface' ? [] : [i];
  });
}

export function createProject(base: Plan, opts: { name: string; property: Property; ghosts: boolean }): Plan {
  const world = opts.property.world ?? worldOf(opts.property);
  const apartment = opts.property.type === 'apartment';
  let plan: Plan = {
    ...structuredClone(base),
    id: `p-${Date.now().toString(36)}`,
    name: opts.name,
    property: { ...opts.property, world },
  };
  if (opts.ghosts) plan.levels = plan.levels.map((l) => ({ ...l, items: toPlaceholders(l.items) }));
  plan = furnishEmptyRooms(plan);
  if (apartment) delete plan.site;
  else plan.site = { ...(plan.site ?? { surfaces: [], items: [] }), ground: world === 'beach' ? 'sand' : world === 'city' ? 'gravel' : 'lawn' };
  return plan;
}
