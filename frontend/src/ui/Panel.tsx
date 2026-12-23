import { useState, type ChangeEvent } from 'react';
import type { Item, Plan, Room, Surface, WorldName } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import type { Layers, Quality, ViewName } from '../scene/Viewer';
import { catalog, parsePlanFile } from '../data/sources';
import { WORLD_NAMES, isApartment, worldOf } from '../lib/project';
import { polygonAreaM2 } from '../lib/geometry';
import { HomeCheck } from './InfoCard';
import { setTouch, useTouch } from '../state/live';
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
  onNew: () => void;
  onDeletePlan?: () => void;
  onWorld: (w: WorldName) => void;
  onSuggest: (roomId: string) => void;
  onInspect: (kind: 'item' | 'opening', id: string) => void;
  onWalkHere: (roomId: string) => void;
  onExport: () => void;
  onPhoto: () => void;
  busy: string | null;
}

const VIEWS: [ViewName, string, string][] = [
  ['walk', 'Разходка', 'От първо лице'],
  ['plan', '2D план', 'Влачи мебелите'],
  ['cut', 'Макет', 'Без покрив'],
  ['full', 'Отвън', 'Цялата сграда'],
  ['fly', 'Летене', 'Свободна камера'],
  ['drone', 'Дрон', 'Обикаля сам'],
];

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
    const nudge = (dx: number, dy: number) => p.onPatchItem({ position: [item.position[0] + dx, item.position[1] + dy] });
    return (
      <div className="sel">
        <div className="row">
          <h3>{cat.name}</h3>
          <button className="x" onClick={p.onClearSelection} aria-label="Затвори">×</button>
        </div>
        <p className="note">Моделите и цветовете са в лентата под сцената.</p>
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
        <div className="btns"><button onClick={() => p.onWalkHere(room.id)}>Влез тук</button><button onClick={() => p.onSuggest(room.id)}>Предложи холограми</button></div>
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
  const touchUi = useTouch();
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
    items: plan.levels.reduce((s, l) => s + (l.items?.filter((i) => !i.placeholder).length ?? 0), 0) + (plan.site?.items?.length ?? 0),
    ghosts: plan.levels.reduce((s, l) => s + (l.items?.filter((i) => i.placeholder).length ?? 0), 0),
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
          <button className="primary" onClick={p.onNew}>+ Нов проект</button>
          <label className="btn file">
            Отвори файл
            <input type="file" accept=".json,application/json" onChange={openFile} />
          </label>
          {plan && <button onClick={() => downloadJson(plan)}>Свали JSON</button>}
          {p.onDeletePlan && <button className="danger" onClick={p.onDeletePlan}>Изтрий проекта</button>}
        </div>
      </div>


      <div>
        <h3>Изглед</h3>
        <div className="seg">
          {VIEWS.map(([v, label, sub]) => (
            <button key={v} aria-pressed={p.view === v} onClick={() => p.onView(v)}>{label}<small>{sub}</small></button>
          ))}
        </div>
      </div>

      <label className="tg"><input type="checkbox" checked={touchUi} onChange={(e) => setTouch(e.target.checked)} /> Телефонен режим: джойстик на екрана</label>

      {p.selected && <SelectedCard s={p.selected} p={p} />}

      {plan && <HomeCheck key={plan.id} plan={plan} onPick={p.onInspect} />}

      <CatalogBrowser onAdd={p.onAddItem} />

      {plan && (
        <div>
          <h3>Свят наоколо</h3>
          <select value={worldOf(plan.property)} onChange={(e) => p.onWorld(e.target.value as WorldName)} aria-label="Свят наоколо">
            {Object.entries(WORLD_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
          </select>
        </div>
      )}

      <div>
        <h3>Снимка и Unreal</h3>
        <div className="btns">
          <button onClick={p.onPhoto} disabled={p.view === 'plan'}>Фото</button>
          <button onClick={p.onExport} disabled={!!p.busy || p.view === 'plan' || p.view === 'cut'}>{p.busy ?? 'Изнеси .glb'}</button>
        </div>
        <p className="note">{p.view === 'plan' || p.view === 'cut' ? 'Износът иска цели стени: мини на „Отвън“ или „Разходка“.' : 'Файлът .glb се отваря в Unreal, Blender и Twinmotion (папка unreal/).'}</p>
      </div>

      <div>
        <h3>Слоеве и качество</h3>
        {([['furniture', 'Мебели и обзавеждане'], ['labels', 'Етикети на стаите'], ['yard', 'Двор и околност'], ['roof', 'Покрив (отвън)']] as [keyof Layers, string][]).map(([k, label]) => (
          <label key={k} className="tg">
            <input type="checkbox" checked={p.layers[k]} onChange={(e) => p.onLayers({ ...p.layers, [k]: e.target.checked })} /> {label}
          </label>
        ))}
        <label className="tg">
          <input type="checkbox" checked={p.quality === 'high'} onChange={(e) => p.onQuality(e.target.checked ? 'high' : 'fast')} /> Високо качество (иска видеокарта)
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
          <div><dt>{stats.ghosts ? 'Чакат избор' : 'Предмети'}</dt><dd>{stats.ghosts || stats.items}</dd></div>
          <div><dt>{isApartment(plan!) ? 'Етаж' : 'В каталога'}</dt><dd>{isApartment(plan!) ? (plan!.property?.floor ?? 4) : catalog.items.length}</dd></div>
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
