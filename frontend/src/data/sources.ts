import type { Plan } from '../types/plan';
import type { Catalog, CatalogItem } from '../types/catalog';
import catalogJson from '../../../catalog/catalog.json';

/**
 * Източници на данни.
 * v0.1: плановете се вграждат статично от папката plans/ в корена на repo-то.
 * По-късно: същият интерфейс ще чете от backend-а (GET /api/plans), без промени в сцената.
 */
const planModules = import.meta.glob<Plan>('../../../plans/*/plan.json', { eager: true, import: 'default' });

export const bundledPlans: Plan[] = Object.values(planModules).sort((a, b) => a.name.localeCompare(b.name, 'bg'));

/**
 * Лични модели (catalog/local/*.json): само на твоя компютър, извън git.
 * Ако папката липсва, glob връща празен обект и приложението работи нормално.
 */
const localModules = import.meta.glob<{ items: CatalogItem[] }>('../../../catalog/local/*.json', { eager: true, import: 'default' });
const localItems = Object.values(localModules).flatMap((m) => m.items ?? []);

const base = catalogJson as unknown as Catalog;
export const catalog: Catalog = {
  ...base,
  items: [...base.items, ...localItems.filter((li) => !base.items.some((b) => b.id === li.id))],
};

const byId = new Map<string, CatalogItem>(catalog.items.map((i) => [i.id, i]));
export const getCatalogItem = (id: string) => byId.get(id);

/** Минимална проверка при отваряне на файл от диска. Пълната валидация е в backend-а. */
export function parsePlanFile(text: string): Plan {
  const data = JSON.parse(text);
  if (data?.schema_version !== '1.0') throw new Error('Неподдържана версия на схемата: ' + String(data?.schema_version));
  if (data.units !== 'cm') throw new Error('Мерните единици трябва да са cm');
  if (!Array.isArray(data.levels) || data.levels.length === 0) throw new Error('Планът няма етажи');
  return data as Plan;
}
