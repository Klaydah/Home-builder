import { useState, type ChangeEvent } from 'react';
import type { Item, Plan, Room, Surface } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import type { Layers, Quality, ViewName } from '../scene/Viewer';
import { catalog, parsePlanFile } from '../data/sources';
import { polygonAreaM2 } from '../lib/geometry';
import { materialsOfKind, resolveMaterialId, swatch } from '../materials/library';

type Selected =
  | { kind: 'item'; item: Item; cat?: CatalogItem }
  | { kind: 'room'; room: Room }
  | { kind: 'surface'; surface: Surface }
  | undefined;

interface Props {
  plans: Plan[];
  plan?: Plan;
  onPickPlan: (id: string) => void;
  onOpenPlan: (p: Plan) => void;
  view: ViewName;
  onView: (v: ViewName) => void;
  layers: Layers;
  onLayers: (l: Layers) => void;
  quality: Quality;
  onQuality: (q: Quality) => void;
  sunHour: number;
  onSunHour: (h: number) => void;
  selected: Selected;
  onClearSelection: () => void;
  onPatchItem: (patch: Partial<Item>) => void;
  onDeleteItem: () => void;
  onPatchRoom: (patch: Partial<Room>) => void;
  onPatchSurface: (patch: Partial<Surface>) => void;
  onAddItem: (cat: CatalogItem) => void;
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

function MaterialChips({ kinds, value, onPick }: { kinds: string[]; value?: string; onPick: (id: string) => void }) {
  const current = resolveMaterialId(value, '');
  const list = kinds.flatMap(materialsOfKind).filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i);
  return (
    <div className="chips">
      {list.map((m) => (
        <button key={m.id} aria-pressed={current === m.id} onClick={() => onPick(m.id)}>
          <i style={{ background: swatch(m.id) }} /> {m.name}
        </button>
      ))}
    </div>
  );
}

function SelectedCard({ s, p }: { s: NonNullable<Selected>; p: Props }) {
  if (s.kind === 'item') {
    const { item, cat } = s;
    if (!cat) return null;
    const same = catalog.items.filter((c) => c.category === cat.category);
    const nudge = (dx: number, dy: number) => p.onPatchItem({ position: [item.position[0] + dx, item.position[1] + dy] });
    return (
      <div className="sel">
        <div className="row">
          <h3>{cat.name}</h3>
          <button className="x" onClick={p.onClearSelection} aria-label="Затвори">×</button>
        </div>
        <label className="field">
          Артикул
          <select value={item.catalog_id} onChange={(e) => p.onPatchItem({ catalog_id: e.target.value, variant: undefined, size: undefined, materials: undefined })}>
            {same.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        {cat.variants.length > 1 && (
          <div className="chips">
            {cat.variants.map((v) => (
              <button key={v.id} aria-pressed={(item.variant ?? cat.variants[0].id) === v.id} onClick={() => p.onPatchItem({ variant: v.id })}>
                <i style={{ background: Object.values(v.colors).find((x) => x.startsWith('#')) ?? '#ccc' }} /> {v.name}
              </button>
            ))}
          </div>
        )}
        {cat.material_slots?.map((slot) => (
          <div key={slot.slot} className="field">
            {slot.name}
            <MaterialChips kinds={[slot.kind]} value={item.materials?.[slot.slot] ?? slot.default} onPick={(id) => p.onPatchItem({ materials: { ...item.materials, [slot.slot]: id } })} />
          </div>
        ))}
        <div className="pad">
          <button onClick={() => nudge(0, -10)} aria-label="Нагоре">↑</button>
          <button onClick={() => nudge(-10, 0)} aria-label="Наляво">←</button>
          <button onClick={() => nudge(10, 0)} aria-label="Надясно">→</button>
          <button onClick={() => nudge(0, 10)} aria-label="Надолу">↓</button>
          <button onClick={() => p.onPatchItem({ rotation: ((item.rotation ?? 0) + 45) % 360 })}>⟳ 45°</button>
          <button className="danger" onClick={p.onDeleteItem}>Изтрий</button>
        </div>
        {cat.realistic && <p className="note">Реалистичен 3D модел (виж catalog/ATTRIBUTION.md).</p>}
      </div>
    );
  }
  if (s.kind === 'room') {
    const { room } = s;
    return (
      <div className="sel">
        <div className="row">
          <h3>{room.name}</h3>
          <button className="x" onClick={p.onClearSelection} aria-label="Затвори">×</button>
        </div>
        <p className="note">{(room.area_plan_m2 ?? polygonAreaM2(room.polygon)).toFixed(1)} m² · новите предмети от каталога отиват тук</p>
        <div className="field">
          Под
          <MaterialChips kinds={['floor', 'wet']} value={room.floor_material} onPick={(id) => p.onPatchRoom({ floor_material: id })} />
        </div>
      </div>
    );
  }
  const { surface } = s;
  return (
    <div className="sel">
      <div className="row">
        <h3>{surface.name ?? 'Повърхност'}</h3>
        <button className="x" onClick={p.onClearSelection} aria-label="Затвори">×</button>
      </div>
      <div className="field">
        Настилка
        <MaterialChips kinds={surface.type === 'pool' ? ['wet'] : ['outdoor']} value={surface.material} onPick={(id) => p.onPatchSurface({ material: id })} />
      </div>
    </div>
  );
}

function CatalogBrowser({ onAdd }: { onAdd: (c: CatalogItem) => void }) {
  const [cat, setCat] = useState(catalog.categories[0].id);
  const items = catalog.items.filter((i) => i.category === cat);
  return (
    <details className="catalog">
      <summary><h3>Добави от каталога ({catalog.items.length})</h3></summary>
      <div className="tabs scroll">
        {catalog.categories.map((c) => (
          <button key={c.id} aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
        ))}
      </div>
      <ul className="items">
        {items.map((i) => (
          <li key={i.id}>
            <button onClick={() => onAdd(i)}>
              <span>{i.name}</span>
              <small>{i.size[0]}×{i.size[1]}×{i.size[2]} cm{i.realistic ? ' · реалистичен' : ''}</small>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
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
    items: plan.levels.reduce((s, l) => s + (l.items?.length ?? 0), 0) + (plan.site?.items?.length ?? 0),
  };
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

      {p.selected && <SelectedCard s={p.selected} p={p} />}

      <CatalogBrowser onAdd={p.onAddItem} />

      <div>
        <h3>Изглед</h3>
        <div className="seg">
          {VIEWS.map(([v, label]) => (
            <button key={v} aria-pressed={p.view === v} onClick={() => p.onView(v)}>{label}</button>
          ))}
        </div>
      </div>

      <div>
        <h3>Слоеве и качество</h3>
        {([['furniture', 'Мебели и обзавеждане'], ['labels', 'Етикети на стаите'], ['yard', 'Двор: трева, растения, кола']] as [keyof Layers, string][]).map(([k, label]) => (
          <label key={k} className="tg">
            <input type="checkbox" checked={p.layers[k]} onChange={(e) => p.onLayers({ ...p.layers, [k]: e.target.checked })} /> {label}
          </label>
        ))}
        <label className="tg">
          <input type="checkbox" checked={p.quality === 'high'} onChange={(e) => p.onQuality(e.target.checked ? 'high' : 'fast')} /> Високо качество (сенки в ъглите)
        </label>
      </div>

      <div>
        <div className="row"><h3>Слънце</h3><b>{hh}:{String(mm).padStart(2, '0')}</b></div>
        <input type="range" min={6} max={20} step={0.25} value={p.sunHour} onChange={(e) => p.onSunHour(+e.target.value)} aria-label="Час от деня" />
      </div>

      {stats && (
        <dl>
          <div><dt>Площ</dt><dd>{stats.area.toFixed(1)} m²</dd></div>
          <div><dt>Помещения</dt><dd>{stats.rooms}</dd></div>
          <div><dt>Предмети</dt><dd>{stats.items}</dd></div>
          <div><dt>В каталога</dt><dd>{catalog.items.length}</dd></div>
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
