import { useMemo, useState } from 'react';
import type { Item, Plan } from './types/plan';
import { bundledPlans, getCatalogItem } from './data/sources';
import { Viewer, type Layers, type ViewName } from './scene/Viewer';
import { Panel } from './ui/Panel';

/** Намира предмет по id в етажите и в двора и връща копие на плана с промяната. */
function updateItem(plan: Plan, id: string, patch: Partial<Item>): Plan {
  const map = (items?: Item[]) => items?.map((it) => (it.id === id ? { ...it, ...patch } : it));
  return {
    ...plan,
    levels: plan.levels.map((l) => ({ ...l, items: map(l.items) })),
    site: plan.site ? { ...plan.site, items: map(plan.site.items) } : plan.site,
  };
}

function findItem(plan: Plan, id: string | null): Item | undefined {
  if (!id) return undefined;
  for (const l of plan.levels) {
    const it = l.items?.find((i) => i.id === id);
    if (it) return it;
  }
  return plan.site?.items?.find((i) => i.id === id);
}

export default function App() {
  const [plans, setPlans] = useState<Plan[]>(bundledPlans);
  const [planId, setPlanId] = useState(bundledPlans[0]?.id ?? '');
  const [view, setView] = useState<ViewName>('cut');
  const [layers, setLayers] = useState<Layers>({ furniture: true, labels: true, yard: true });
  const [sunHour, setSunHour] = useState(15);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const plan = plans.find((p) => p.id === planId);
  const selected = useMemo(() => (plan ? findItem(plan, selectedId) : undefined), [plan, selectedId]);

  const replacePlan = (next: Plan) => setPlans((ps) => (ps.some((p) => p.id === next.id) ? ps.map((p) => (p.id === next.id ? next : p)) : [...ps, next]));

  return (
    <div className="app">
      <header className="top">
        <h1>StroyGen</h1>
        <span className="tag">v0.1 · ръчен режим</span>
      </header>
      <main className="work">
        <section className="stage">
          {plan ? (
            <Viewer plan={plan} view={view} layers={layers} sunHour={sunHour} selectedId={selectedId} onSelect={setSelectedId} />
          ) : (
            <p className="empty">Няма планове в папката plans/. Отвори plan.json от панела.</p>
          )}
          <div className="hint">Влачи: въртене · Скрол/щипване: мащаб · Десен бутон: местене · Клик върху мебел: избор</div>
        </section>
        <Panel
          plans={plans}
          plan={plan}
          onPickPlan={(id) => { setPlanId(id); setSelectedId(null); }}
          onOpenPlan={(p) => { replacePlan(p); setPlanId(p.id); setSelectedId(null); }}
          view={view}
          onView={setView}
          layers={layers}
          onLayers={setLayers}
          sunHour={sunHour}
          onSunHour={setSunHour}
          selected={selected}
          selectedCatalog={selected ? getCatalogItem(selected.catalog_id) : undefined}
          onPatchSelected={(patch) => plan && selectedId && replacePlan(updateItem(plan, selectedId, patch))}
          onClearSelection={() => setSelectedId(null)}
        />
      </main>
    </div>
  );
}
