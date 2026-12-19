import { useMemo, useState } from 'react';
import type { Item, Plan, Room, Surface } from './types/plan';
import type { CatalogItem } from './types/catalog';
import { bundledPlans, getCatalogItem } from './data/sources';
import { centroid } from './lib/geometry';
import { Viewer, type Layers, type Quality, type Selection, type ViewName } from './scene/Viewer';
import { Panel } from './ui/Panel';

/* ---------- чисти функции за промени в плана (лесни за тестване и за бъдещо undo) ---------- */
function mapItems(plan: Plan, fn: (items: Item[] | undefined) => Item[] | undefined): Plan {
  return {
    ...plan,
    levels: plan.levels.map((l) => ({ ...l, items: fn(l.items) })),
    site: plan.site ? { ...plan.site, items: fn(plan.site.items) } : plan.site,
  };
}
const updateItem = (plan: Plan, id: string, patch: Partial<Item>) => mapItems(plan, (items) => items?.map((it) => (it.id === id ? { ...it, ...patch } : it)));
const removeItem = (plan: Plan, id: string) => mapItems(plan, (items) => items?.filter((it) => it.id !== id));
const updateRoom = (plan: Plan, id: string, patch: Partial<Room>) => ({
  ...plan,
  levels: plan.levels.map((l) => ({ ...l, rooms: l.rooms.map((r) => (r.id === id ? { ...r, ...patch } : r)) })),
});
const updateSurface = (plan: Plan, id: string, patch: Partial<Surface>) =>
  plan.site ? { ...plan, site: { ...plan.site, surfaces: plan.site.surfaces?.map((s) => (s.id === id ? { ...s, ...patch } : s)) } } : plan;

function findItem(plan: Plan, id: string): Item | undefined {
  for (const l of plan.levels) {
    const it = l.items?.find((i) => i.id === id);
    if (it) return it;
  }
  return plan.site?.items?.find((i) => i.id === id);
}

/** Нов предмет: в избраната стая, иначе в средата на къщата; дворните отиват на двора. */
function addItem(plan: Plan, cat: CatalogItem, selection: Selection): { plan: Plan; id: string } {
  const id = `${cat.id}-${Date.now().toString(36)}`;
  const outdoor = cat.placement === 'ground' || cat.category === 'outdoor' || cat.category === 'vehicle';
  const room = selection?.kind === 'room' ? plan.levels[0].rooms.find((r) => r.id === selection.id) : undefined;
  const firstRoom = plan.levels[0].rooms[0];
  let position = room ? (room.label_at ?? centroid(room.polygon)) : firstRoom ? centroid(firstRoom.polygon) : [0, 0];
  if (outdoor) {
    const xs = plan.levels[0].walls.flatMap((w) => [w.start[0], w.end[0]]);
    const ys = plan.levels[0].walls.flatMap((w) => [w.start[1], w.end[1]]);
    position = [(Math.min(...xs) + Math.max(...xs)) / 2, Math.max(...ys) + 600];
  }
  const elevation = cat.placement === 'wall' ? 130 : cat.placement === 'ceiling' ? plan.levels[0].ceiling_height - cat.size[2] : 0;
  const item: Item = {
    id,
    catalog_id: cat.id,
    variant: cat.variants[0]?.id,
    position: [Math.round(position[0]), Math.round(position[1])],
    rotation: 0,
    ...(elevation ? { elevation } : {}),
    ...(outdoor ? { base: 'ground' as const } : { room: room?.id }),
  };
  if (outdoor) return { id, plan: { ...plan, site: { ...(plan.site ?? {}), items: [...(plan.site?.items ?? []), item] } } };
  return { id, plan: { ...plan, levels: plan.levels.map((l, i) => (i === 0 ? { ...l, items: [...(l.items ?? []), item] } : l)) } };
}

export default function App() {
  const [plans, setPlans] = useState<Plan[]>(bundledPlans);
  const [planId, setPlanId] = useState(bundledPlans[0]?.id ?? '');
  const [view, setView] = useState<ViewName>('cut');
  const [layers, setLayers] = useState<Layers>({ furniture: true, labels: true, yard: true });
  const [quality, setQuality] = useState<Quality>('high');
  const [sunHour, setSunHour] = useState(15);
  const [selection, setSelection] = useState<Selection>(null);

  const plan = plans.find((p) => p.id === planId);
  const replacePlan = (next: Plan) => setPlans((ps) => (ps.some((p) => p.id === next.id) ? ps.map((p) => (p.id === next.id ? next : p)) : [...ps, next]));

  const selected = useMemo(() => {
    if (!plan || !selection) return undefined;
    if (selection.kind === 'item') {
      const item = findItem(plan, selection.id);
      return item && { kind: 'item' as const, item, cat: getCatalogItem(item.catalog_id) };
    }
    if (selection.kind === 'room') {
      const room = plan.levels.flatMap((l) => l.rooms).find((r) => r.id === selection.id);
      return room && { kind: 'room' as const, room };
    }
    const surface = plan.site?.surfaces?.find((s) => s.id === selection.id);
    return surface && { kind: 'surface' as const, surface };
  }, [plan, selection]);

  return (
    <div className="app">
      <header className="top">
        <h1>StroyGen</h1>
        <span className="tag">v0.2 · ръчен режим</span>
      </header>
      <main className="work">
        <section className="stage">
          {plan ? (
            <Viewer plan={plan} view={view} layers={layers} sunHour={sunHour} quality={quality} selection={selection} onSelect={setSelection} />
          ) : (
            <p className="empty">Няма планове в папката plans/. Отвори plan.json от панела.</p>
          )}
          <div className="hint">Влачи: въртене · Скрол: мащаб · Десен бутон: местене · Клик: мебел, под или тераса</div>
        </section>
        <Panel
          plans={plans}
          plan={plan}
          onPickPlan={(id) => { setPlanId(id); setSelection(null); }}
          onOpenPlan={(p) => { replacePlan(p); setPlanId(p.id); setSelection(null); }}
          view={view}
          onView={setView}
          layers={layers}
          onLayers={setLayers}
          quality={quality}
          onQuality={setQuality}
          sunHour={sunHour}
          onSunHour={setSunHour}
          selected={selected}
          onClearSelection={() => setSelection(null)}
          onPatchItem={(patch) => plan && selection && replacePlan(updateItem(plan, selection.id, patch))}
          onDeleteItem={() => { if (plan && selection) { replacePlan(removeItem(plan, selection.id)); setSelection(null); } }}
          onPatchRoom={(patch) => plan && selection && replacePlan(updateRoom(plan, selection.id, patch))}
          onPatchSurface={(patch) => plan && selection && replacePlan(updateSurface(plan, selection.id, patch))}
          onAddItem={(cat) => {
            if (!plan) return;
            const r = addItem(plan, cat, selection);
            replacePlan(r.plan);
            setSelection({ kind: 'item', id: r.id });
          }}
        />
      </main>
    </div>
  );
}
