import type { ChangeEvent } from 'react';
import type { Item, Plan } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import type { Layers, ViewName } from '../scene/Viewer';
import { catalog, parsePlanFile } from '../data/sources';
import { polygonAreaM2 } from '../lib/geometry';

interface Props {
  plans: Plan[];
  plan?: Plan;
  onPickPlan: (id: string) => void;
  onOpenPlan: (p: Plan) => void;
  view: ViewName;
  onView: (v: ViewName) => void;
  layers: Layers;
  onLayers: (l: Layers) => void;
  sunHour: number;
  onSunHour: (h: number) => void;
  selected?: Item;
  selectedCatalog?: CatalogItem;
  onPatchSelected: (patch: Partial<Item>) => void;
  onClearSelection: () => void;
}

const VIEWS: [ViewName, string][] = [['cut', 'Разрез'], ['full', '3D цяла'], ['top', 'Отгоре'], ['yard', 'Двор']];

function downloadJson(plan: Plan) {
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${plan.id}.plan.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function Panel(p: Props) {
  const { plan } = p;

  const openFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      p.onOpenPlan(parsePlanFile(await file.text()));
    } catch (err) {
      alert('Файлът не може да се отвори: ' + (err as Error).message);
    }
  };

  const stats = plan && {
    area: plan.levels.flatMap((l) => l.rooms).reduce((s, r) => s + (r.area_plan_m2 ?? polygonAreaM2(r.polygon)), 0),
    rooms: plan.levels.reduce((s, l) => s + l.rooms.length, 0),
    walls: plan.levels.reduce((s, l) => s + l.walls.length, 0),
    items: plan.levels.reduce((s, l) => s + (l.items?.length ?? 0), 0) + (plan.site?.items?.length ?? 0),
  };

  const sameCategory = p.selectedCatalog ? catalog.items.filter((c) => c.category === p.selectedCatalog!.category) : [];
  const hh = Math.floor(p.sunHour), mm = Math.round((p.sunHour - hh) * 60);

  return (
    <aside className="panel">
      <div>
        <h3>Имот</h3>
        <select value={plan?.id ?? ''} onChange={(e) => p.onPickPlan(e.target.value)} aria-label="Избор на план">
          {p.plans.map((pl) => (
            <option key={pl.id} value={pl.id}>{pl.name}</option>
          ))}
        </select>
        <div className="btns">
          <label className="btn file">
            Отвори файл
            <input type="file" accept=".json,application/json" onChange={openFile} />
          </label>
          {plan && <button onClick={() => downloadJson(plan)}>Свали JSON</button>}
        </div>
      </div>

      {p.selected && p.selectedCatalog && (
        <div className="sel">
          <div className="row">
            <h3>{p.selectedCatalog.name}</h3>
            <button className="x" onClick={p.onClearSelection} aria-label="Затвори">×</button>
          </div>
          <label className="field">
            Артикул
            <select
              value={p.selected.catalog_id}
              onChange={(e) => p.onPatchSelected({ catalog_id: e.target.value, variant: undefined, size: undefined })}
            >
              {sameCategory.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
          <div className="chips">
            {p.selectedCatalog.variants.map((v) => (
              <button
                key={v.id}
                aria-pressed={(p.selected!.variant ?? p.selectedCatalog!.variants[0].id) === v.id}
                onClick={() => p.onPatchSelected({ variant: v.id })}
              >
                <i style={{ background: Object.values(v.colors)[0] }} /> {v.name}
              </button>
            ))}
          </div>
          <button onClick={() => p.onPatchSelected({ rotation: ((p.selected!.rotation ?? 0) + 90) % 360 })}>Завърти на 90°</button>
        </div>
      )}

      <div>
        <h3>Изглед</h3>
        <div className="seg">
          {VIEWS.map(([v, label]) => (
            <button key={v} aria-pressed={p.view === v} onClick={() => p.onView(v)}>{label}</button>
          ))}
        </div>
      </div>

      <div>
        <h3>Слоеве</h3>
        {([['furniture', 'Мебели и обзавеждане'], ['labels', 'Етикети на стаите'], ['yard', 'Двор: трева, дървета, кола']] as [keyof Layers, string][]).map(([k, label]) => (
          <label key={k} className="tg">
            <input type="checkbox" checked={p.layers[k]} onChange={(e) => p.onLayers({ ...p.layers, [k]: e.target.checked })} /> {label}
          </label>
        ))}
      </div>

      <div>
        <div className="row"><h3>Слънце</h3><b>{hh}:{String(mm).padStart(2, '0')}</b></div>
        <input type="range" min={6} max={20} step={0.25} value={p.sunHour} onChange={(e) => p.onSunHour(+e.target.value)} aria-label="Час от деня" />
      </div>

      {stats && (
        <dl>
          <div><dt>Площ</dt><dd>{stats.area.toFixed(1)} m²</dd></div>
          <div><dt>Помещения</dt><dd>{stats.rooms}</dd></div>
          <div><dt>Стени</dt><dd>{stats.walls}</dd></div>
          <div><dt>Предмети</dt><dd>{stats.items}</dd></div>
        </dl>
      )}

      {plan?.uncertainties?.length ? (
        <details>
          <summary>Какво е прието, а не прочетено ({plan.uncertainties.length})</summary>
          <ul>{plan.uncertainties.map((u, i) => <li key={i}>{u}</li>)}</ul>
        </details>
      ) : null}
    </aside>
  );
}
