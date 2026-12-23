import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Box, Camera, ChevronDown, CloudSun, Minus, Plus, Redo2, RotateCw, Ruler, Settings2, Trash2, Undo2, X } from 'lucide-react';
import type { Coat, FrameKind, GlassKind, Item, Level, OpenMode, Opening, Plan, Room, Surface, WorldName } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import type { Layers, Quality, ViewName } from '../scene/Viewer';
import { catalog, parsePlanFile } from '../data/sources';
import { WORLD_NAMES, isApartment, worldOf } from '../lib/project';
import { similar } from '../lib/edit';
import { polygonAreaM2 } from '../lib/geometry';
import { OPENING_NAMES } from '../inspect/facts';
import { DOOR_FINISHES, DOOR_STYLES } from '../scene/Openings';
import { FRAMES, GLASS } from '../scene/materials';
import { lampItems } from '../gi/input';
import { PAINTS, coatOf, isLeaf, modeOf, modesFor, roomBeside, sideOf } from '../lib/openings';
import { setActiveAll, setTouch, useActive, useActiveOf, useTouch } from '../state/live';
import { materialsOfKind, resolveMaterialId, swatch } from '../materials/library';
import { HomeCheck } from './InfoCard';
import { verb } from './Hud';

export type Tool = 'add' | 'check' | 'world' | 'more' | null;
export type Selected =
  | { kind: 'item'; item: Item; cat?: CatalogItem }
  | { kind: 'opening'; opening: Opening }
  | { kind: 'room'; room: Room; wall?: string }
  | { kind: 'facade'; level: Level }
  | { kind: 'surface'; surface: Surface }
  | undefined;

const VIEWS: [ViewName, string][] = [['walk', 'Разходка'], ['cut', 'Макет'], ['plan', '2D план'], ['full', 'Отвън'], ['fly', 'Летене'], ['drone', 'Дрон']];

function save(plan: Plan) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(plan, null, 2)], { type: 'application/json' }));
  a.download = `${plan.id}.plan.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- горе: проект, изгледи, отмяна и снимка ---------- */
export function TopBar({ plans, plan, view, onView, onPickPlan, onOpenPlan, onNew, onDeletePlan, onUndo, onRedo, onPhoto, onExport, busy }: {
  plans: Plan[]; plan?: Plan; view: ViewName; onView: (v: ViewName) => void; onPickPlan: (id: string) => void; onOpenPlan: (p: Plan) => void; onNew: () => void; onDeletePlan?: () => void;
  onUndo: () => void; onRedo: () => void; onPhoto: () => void; onExport: () => void; busy: string | null;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', out);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', out); window.removeEventListener('keydown', esc); };
  }, [open]);
  const read = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { onOpenPlan(parsePlanFile(await f.text())); setOpen(false); } catch (err) { alert('Файлът не може да се отвори: ' + (err as Error).message); }
  };
  const run = (f: () => void) => () => { f(); setOpen(false); };
  const cutaway = view === 'plan' || view === 'cut';
  return (
    <header className="top">
      <div className="project" ref={box}>
        <button className="film name" onClick={() => setOpen(!open)} aria-expanded={open}><b>{plan?.name ?? 'StroyGen'}</b><ChevronDown size={18} aria-hidden /></button>
        {open && (
          <div className="film menu">
            <ul>{plans.map((p) => <li key={p.id}><button aria-pressed={p.id === plan?.id} onClick={run(() => onPickPlan(p.id))}>{p.name}<small>{p.levels[0].rooms.reduce((s, r) => s + (r.area_plan_m2 ?? polygonAreaM2(r.polygon)), 0).toFixed(0)} m²</small></button></li>)}</ul>
            <button onClick={run(onNew)}><Plus size={18} aria-hidden />Нов проект</button>
            <label className="btn">Отвори файл<input type="file" accept=".json,application/json" onChange={read} /></label>
            {plan && <button onClick={run(() => save(plan))}>Запази като файл</button>}
            <button onClick={run(onExport)} disabled={!!busy || cutaway} title={cutaway ? 'Мини на „Отвън“ или „Разходка“' : undefined}>{busy ?? 'Изнеси 3D модел (.glb)'}</button>
            {cutaway && <small>3D износът иска цели стени: мини на „Отвън“.</small>}
            {onDeletePlan && <button className="danger" onClick={run(onDeletePlan)}>Изтрий проекта</button>}
          </div>
        )}
      </div>
      <nav className="film views" aria-label="Изглед">{VIEWS.map(([v, n]) => <button key={v} aria-pressed={view === v} onClick={() => onView(v)}>{n}</button>)}</nav>
      <div className="film acts">
        <button onClick={onUndo} aria-label="Отмени" title="Отмени (Ctrl+Z)"><Undo2 size={20} /></button>
        <button onClick={onRedo} aria-label="Върни" title="Върни (Ctrl+Y)"><Redo2 size={20} /></button>
        <button onClick={onPhoto} disabled={view === 'plan'}><Camera size={20} aria-hidden /><span>Фото</span></button>
      </div>
    </header>
  );
}

/* ---------- вляво: инструменти и тяхното чекмедже ---------- */
const TOOLS: [NonNullable<Tool>, string, typeof Plus][] = [['add', 'Добави', Plus], ['check', 'Проверка', Ruler], ['world', 'Светлина', CloudSun], ['more', 'Настройки', Settings2]];

export function Rail({ tool, onTool }: { tool: Tool; onTool: (t: Tool) => void }) {
  return <nav className="film rail" aria-label="Инструменти">{TOOLS.map(([id, n, Icon]) => <button key={id} aria-pressed={tool === id} onClick={() => onTool(tool === id ? null : id)}><Icon size={22} strokeWidth={1.8} aria-hidden /><span>{n}</span></button>)}</nav>;
}

function Sheet({ title, sub, side, onClose, children }: { title: string; sub?: ReactNode; side: 'left' | 'right'; onClose: () => void; children: ReactNode }) {
  return (
    <aside className={`film sheet ${side}`} aria-label={title}>
      <div className="sheet-top"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button className="icon" onClick={onClose} aria-label="Затвори"><X size={20} /></button></div>
      <div className="sheet-body">{children}</div>
    </aside>
  );
}

export function Thumb({ id, color }: { id: string; color?: string }) {
  const [bad, setBad] = useState(0); // 1 = личен модел от catalog/local, 2 = няма снимка
  return <span className="thumb">{bad > 1 ? <Box size={26} strokeWidth={1.4} aria-hidden /> : <img src={`/catalog/${bad ? 'local/' : ''}thumbs/${id}.webp`} alt="" loading="lazy" width={120} height={100} onError={() => setBad(bad + 1)} />}{color && <i style={{ background: color }} />}</span>;
}

export function ToolSheet({ tool, plan, onClose, onAdd, onInspect, onWorld, sunHour, onSunHour, layers, onLayers, quality, onQuality }: {
  tool: NonNullable<Tool>; plan: Plan; onClose: () => void; onAdd: (c: CatalogItem) => void; onInspect: (k: 'item' | 'opening', id: string) => void; onWorld: (w: WorldName) => void;
  sunHour: number; onSunHour: (h: number) => void; layers: Layers; onLayers: (l: Layers) => void; quality: Quality; onQuality: (q: Quality) => void;
}) {
  const touch = useTouch(), lamps = useMemo(() => lampItems(plan).map((l) => l.id), [plan]), lit = useActiveOf(lamps);
  const [cat, setCat] = useState(catalog.categories[0].id), [q, setQ] = useState('');
  const title = TOOLS.find((t) => t[0] === tool)![1];
  const hh = Math.floor(sunHour), mm = String(Math.round((sunHour - hh) * 60)).padStart(2, '0');
  const shown = catalog.items.filter((i) => !i.hidden);
  const found = q.trim() ? shown.filter((i) => `${i.name} ${catalog.categories.find((c) => c.id === i.category)?.name}`.toLowerCase().includes(q.trim().toLowerCase())) : shown.filter((i) => i.category === cat);
  if (tool === 'add')
    return (
      <Sheet title={title} side="left" onClose={onClose}>
        <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Търси диван, лампа, храст" aria-label="Търси в каталога" />
        {!q.trim() && <select aria-label="Категория" value={cat} onChange={(e) => setCat(e.target.value)}>{catalog.categories.filter((c) => catalog.items.some((i) => i.category === c.id && !i.hidden)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
        <ul className="grid">{found.map((i) => <li key={i.id}><button onClick={() => onAdd(i)}><Thumb id={i.id} /><b>{i.name}</b><small>{i.size.slice(0, 3).join(' × ')}</small></button></li>)}</ul>
        {!found.length && <p className="note">Няма такъв предмет. Опитай с по-обща дума, например „шкаф“.</p>}
      </Sheet>
    );
  if (tool === 'check') return <Sheet title={title} side="left" onClose={onClose}><HomeCheck key={plan.id} plan={plan} onPick={onInspect} /></Sheet>;
  if (tool === 'world')
    return (
      <Sheet title={title} side="left" onClose={onClose}>
        <label className="field"><span>Час от деня<b>{hh}:{mm}</b></span><input type="range" min={6} max={23} step={0.25} value={sunHour} onChange={(e) => onSunHour(+e.target.value)} /></label>
        {!!lamps.length && <label className="sw"><span>Всички лампи<small>{lamps.length === 1 ? '1 лампа' : `${lamps.length} лампи`}</small></span><input type="checkbox" checked={lit === lamps.join('|')} onChange={(e) => setActiveAll(lamps, e.target.checked)} /></label>}
        <p className="note">След 19:45 в стаите без включена лампа светва таванната.</p>
        <div className="field"><span>Околност</span><div className="opts">{Object.entries(WORLD_NAMES).map(([k, n]) => <button key={k} aria-pressed={worldOf(plan.property) === k} onClick={() => onWorld(k as WorldName)}>{n}</button>)}</div></div>
        {worldOf(plan.property) === 'citypark' && <p className="note">Карта: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>, Overture Maps. Съдържа променени данни от Copernicus Sentinel 2026.</p>}
      </Sheet>
    );
  return (
    <Sheet title={title} side="left" onClose={onClose}>
      {([['furniture', 'Мебели'], ['labels', 'Имена на стаите'], ['yard', 'Двор и околност'], ['roof', 'Покрив отвън']] as [keyof Layers, string][]).map(([k, n]) => <label key={k} className="sw"><span>{n}</span><input type="checkbox" checked={layers[k]} onChange={(e) => onLayers({ ...layers, [k]: e.target.checked })} /></label>)}
      <hr />
      <label className="sw"><span>Високо качество<small>Иска видеокарта</small></span><input type="checkbox" aria-label="Високо качество" checked={quality === 'high'} onChange={(e) => onQuality(e.target.checked ? 'high' : 'fast')} /></label>
      <label className="sw"><span>Телефонен режим<small>Джойстик на екрана</small></span><input type="checkbox" checked={touch} onChange={(e) => setTouch(e.target.checked)} /></label>
    </Sheet>
  );
}

/* ---------- вдясно: всичко за избраното ---------- */
function Swatches({ kinds, value, none, onPick }: { kinds: string[]; value?: string; /** нищо не е избрано */ none?: boolean; onPick: (id: string) => void }) {
  const now = none ? '' : resolveMaterialId(value);
  const list = kinds.flatMap(materialsOfKind).filter((m, i, a) => a.findIndex((x) => x.id === m.id) === i);
  return <div className="swatches">{list.map((m) => <button key={m.id} aria-pressed={now === m.id} onClick={() => onPick(m.id)}><i style={m.maps ? { backgroundImage: `url(${m.maps.color})` } : { background: swatch(m.id) }} />{m.name}</button>)}</div>;
}

const MODES: Record<OpenMode, string> = { turn: 'На панти', double: 'Двукрило', slide: 'Плъзгащо', tilt: 'На проветряване', fixed: 'Не се отваря' };
function Opts<T extends string>({ label, list, value, onPick }: { label: string; list: [T, string][]; value: T; onPick: (v: T) => void }) {
  return <div className="field"><span>{label}</span><div className="opts">{list.map(([k, n]) => <button key={k} aria-pressed={value === k} onClick={() => onPick(k)}>{n}</button>)}</div></div>;
}
function Tiles<T extends string>({ label, list, value, onPick }: { label: string; list: [T, string, string][]; value: T; onPick: (v: T) => void }) {
  return <div className="field"><span>{label}</span><div className="swatches">{list.map(([k, n, bg]) => <button key={k} aria-pressed={value === k} onClick={() => onPick(k)}><i style={{ background: bg }} />{n}</button>)}</div></div>;
}
function Step({ label, value, step = 5, onChange }: { label: string; value: number; step?: number; onChange: (v: number) => void }) {
  return <div className="step"><span>{label}</span><button className="icon" onClick={() => onChange(value - step)} aria-label={`${label}: по-малко`}><Minus size={17} /></button><b>{Math.round(value)}</b><button className="icon" onClick={() => onChange(value + step)} aria-label={`${label}: повече`}><Plus size={17} /></button></div>;
}
/** Боя: готовите цветове и свой. */
function Paints({ value, onPick }: { value?: string; onPick: (hex: string) => void }) {
  const own = value && !PAINTS.some(([h]) => h === value) ? value : undefined;
  return (
    <div className="dots paints">
      {PAINTS.map(([h, n]) => <button key={h} aria-pressed={value === h} aria-label={n} title={n} onClick={() => onPick(h)}><i style={{ background: h }} /></button>)}
      <label className="own" title="Свой цвят" aria-label="Свой цвят"><i style={{ background: own ?? 'conic-gradient(#e36,#ec3,#5b6,#3bc,#64d,#e36)' }} /><input type="color" defaultValue={own ?? '#c5cdbb'} onChange={(e) => { const v = e.target.value; clearTimeout(paintWait); paintWait = window.setTimeout(() => onPick(v), 250); }} /></label>
    </div>
  );
}
let paintWait = 0;

function OpeningSheet({ plan, o, view, on, onClose, onAct, onPatch, onSize }: { plan: Plan; o: Opening; view: ViewName; on: boolean; onClose: () => void; onAct: (id: string) => void; onPatch: (p: Partial<Opening>) => void; onSize: (p: { width?: number; height?: number; sill?: number }) => void }) {
  const l = plan.levels[0], wall = l.walls.find((w) => w.openings?.some((x) => x.id === o.id));
  if (!wall) return null;
  const leaf = isLeaf(o), mode = modeOf(o), modes = modesFor(o), side = sideOf(l, wall, o), home = (o.swing === 'out' ? -side : side) as 1 | -1;
  const [a, b] = [roomBeside(l, wall, o, home), roomBeside(l, wall, o, -home)], both = a && b;
  const hinge = o.hinge ?? (mode === 'slide' ? 'left' : side === 1 ? 'left' : 'right'), glazed = !leaf || o.style === 'glazed';
  return (
    <Sheet title={OPENING_NAMES[o.type]} sub={both ? `${a.name} – ${b.name}` : (a ?? b)?.name} side="right" onClose={onClose}>
      {view !== 'plan' && mode !== 'fixed' && o.type !== 'opening' && <div className="acts2"><button className="primary" onClick={() => onAct(o.id)}>{verb(undefined, on)}</button></div>}
      {modes.length > 1 && <Opts label="Отваряне" list={modes.map((m) => [m, MODES[m]])} value={mode} onPick={(m) => onPatch({ mode: m })} />}
      {(mode === 'turn' || mode === 'double' || mode === 'tilt' || (mode === 'slide' && leaf)) && (
        <Opts label={mode === 'slide' ? 'Върви по стената откъм' : 'Посока'} list={both ? [['in', `Към ${a.name}`], ['out', `Към ${b.name}`]] : [['in', 'Навътре'], ['out', 'Навън']]} value={o.swing ?? 'in'} onPick={(v) => onPatch({ swing: v })} />
      )}
      {(mode === 'turn' || mode === 'slide') && <Opts label={mode === 'slide' ? 'Плъзга се' : 'Панти'} list={mode === 'slide' ? [['left', 'Наляво'], ['right', 'Надясно']] : [['left', 'Отляво'], ['right', 'Отдясно']]} value={hinge} onPick={(v) => onPatch({ hinge: v })} />}
      {leaf && <Opts label="Вид" list={Object.entries(DOOR_STYLES) as [NonNullable<Opening['style']>, string][]} value={o.style ?? 'flat'} onPick={(v) => onPatch({ style: v, ...(o.finish === 'glass' ? { finish: 'white' } : {}) })} />}
      {leaf && <Tiles label="Цвят" list={Object.entries(DOOR_FINISHES).map(([k, f]) => [k as NonNullable<Opening['finish']>, f.name, f.color])} value={o.finish ?? (o.type === 'entrance' ? 'walnut' : 'oak')} onPick={(v) => onPatch({ finish: v })} />}
      {glazed && o.type !== 'opening' && <Tiles label="Стъкло" list={Object.entries(GLASS).map(([k, g]) => [k as GlassKind, g.name, g.swatch])} value={o.glass ?? 'clear'} onPick={(v) => onPatch({ glass: v })} />}
      {!leaf && o.type !== 'opening' && <Tiles label="Дограма" list={Object.entries(FRAMES).map(([k, f]) => [k as FrameKind, f.name, f.color])} value={o.frame ?? 'anthracite'} onPick={(v) => onPatch({ frame: v })} />}
      <div className="field"><span>Размери на отвора, cm</span>
        <Step label="Ширина" value={o.width} onChange={(width) => onSize({ width })} />
        <Step label="Височина" value={o.height} onChange={(height) => onSize({ height })} />
        {o.type === 'window' && <Step label="От пода" value={o.sill ?? 0} onChange={(sill) => onSize({ sill })} />}
      </div>
    </Sheet>
  );
}

function RoomSheet({ r, wall, onClose, onPatch, onCoat, onSuggest, onWalkHere }: { r: Room; wall?: string; onClose: () => void; onPatch: (p: Partial<Room>) => void; onCoat: (c: Coat, wall?: string) => void; onSuggest: (id: string) => void; onWalkHere: (id: string) => void }) {
  const [one, setOne] = useState(!!wall), at = one ? wall : undefined, now = coatOf(r, at ?? '');
  const walls = (
    <>
      {wall && <Opts label="Стени" list={[['one', 'Само тази'], ['all', 'Цялата стая']]} value={one ? 'one' : 'all'} onPick={(v) => setOne(v === 'one')} />}
      <div className="field"><span>{wall ? 'Боя' : 'Боя на стените'}</span><Paints value={now.material ? undefined : (now.color ?? PAINTS[0][0])} onPick={(color) => onCoat({ color }, at)} /></div>
      <div className="field"><span>Плочки и облицовка</span><Swatches kinds={['wet', 'face']} none={!now.material} value={now.material} onPick={(id) => onCoat({ material: id }, at)} /></div>
    </>
  );
  const floor = <div className="field"><span>Под</span><Swatches kinds={['floor', 'wet']} value={r.floor_material} onPick={(id) => onPatch({ floor_material: id })} /></div>;
  return (
    <Sheet title={r.name} sub={`${(r.area_plan_m2 ?? polygonAreaM2(r.polygon)).toFixed(1)} m²`} side="right" onClose={onClose}>
      <div className="acts2"><button className="primary" onClick={() => onWalkHere(r.id)}>Влез тук</button><button onClick={() => onSuggest(r.id)}>Предложи мебели</button></div>
      {wall ? walls : floor}
      {wall ? floor : walls}
      <div className="field"><span>Таван</span><Paints value={r.ceiling_color ?? PAINTS[0][0]} onPick={(c) => onPatch({ ceiling_color: c })} /></div>
    </Sheet>
  );
}

export function Inspector({ plan, s, view, onClose, onAct, onSwap, onPatchOpening, onSizeOpening, onCoat, onFacade, onGhost, onDelete, onPatchItem, onPatchRoom, onPatchSurface, onSuggest, onWalkHere }: {
  plan: Plan; s: NonNullable<Selected>; view: ViewName; onClose: () => void; onAct: (id: string) => void; onSwap: (i: Item, to: CatalogItem, v?: string) => void; onPatchOpening: (id: string, p: Partial<Opening>) => void; onSizeOpening: (id: string, p: { width?: number; height?: number; sill?: number }) => void; onCoat: (r: Room, c: Coat, wall?: string) => void; onFacade: (level: string, c: Coat) => void;
  onGhost: (i: Item) => void; onDelete: () => void; onPatchItem: (p: Partial<Item>) => void; onPatchRoom: (p: Partial<Room>) => void; onPatchSurface: (p: Partial<Surface>) => void; onSuggest: (id: string) => void; onWalkHere: (id: string) => void;
}) {
  const on = useActive(s.kind === 'item' ? s.item.id : s.kind === 'opening' ? s.opening.id : '');
  if (s.kind === 'item') {
    const { item, cat } = s;
    if (!cat) return null;
    const by = (dx: number, dy: number) => onPatchItem({ position: [item.position[0] + dx, item.position[1] + dy] });
    const now = item.variant ?? cat.variants[0]?.id;
    return (
      <Sheet title={cat.name} sub={item.placeholder ? 'Холограма: избери модел' : undefined} side="right" onClose={onClose}>
        <div className="acts2">
          {cat.action && !item.placeholder && view !== 'plan' && <button className="primary" onClick={() => onAct(item.id)}>{verb(cat, on)}</button>}
          {!item.placeholder && <button onClick={() => onGhost(item)}>Направи холограма</button>}
          <button className="icon danger" onClick={onDelete} aria-label="Изтрий" title="Изтрий (Delete)"><Trash2 size={19} /></button>
        </div>
        {cat.variants.length > 1 && !item.placeholder && (
          <div className="field"><span>Цвят</span><div className="dots">{cat.variants.map((v) => <button key={v.id} aria-pressed={now === v.id} aria-label={v.name} title={v.name} onClick={() => onSwap(item, cat, v.id)}><i style={{ background: Object.values(v.colors).find((x) => x.startsWith('#')) ?? 'var(--soft)' }} /></button>)}</div></div>
        )}
        {cat.material_slots?.map((m) => <div key={m.slot} className="field"><span>{m.name}</span><Swatches kinds={[m.kind]} value={item.materials?.[m.slot] ?? m.default} onPick={(id) => onPatchItem({ materials: { ...item.materials, [m.slot]: id } })} /></div>)}
        <div className="field"><span>Премести с 10 cm</span>
          <div className="pad">
            <button className="icon" onClick={() => by(-10, 0)} aria-label="Наляво"><ArrowLeft size={19} /></button><button className="icon" onClick={() => by(0, -10)} aria-label="Нагоре"><ArrowUp size={19} /></button>
            <button className="icon" onClick={() => by(0, 10)} aria-label="Надолу"><ArrowDown size={19} /></button><button className="icon" onClick={() => by(10, 0)} aria-label="Надясно"><ArrowRight size={19} /></button>
            <button onClick={() => onPatchItem({ rotation: ((item.rotation ?? 0) + 45) % 360 })}><RotateCw size={18} aria-hidden />45°</button>
          </div>
        </div>
        {(cat.placement === 'wall' || cat.placement === 'surface' || cat.placement === 'ceiling') && <Step label="Височина от пода, cm" value={item.elevation ?? 0} onChange={(v) => onPatchItem({ elevation: Math.max(0, v) })} />}
        <div className="field"><span>{item.placeholder ? 'Модели' : 'Смени с'}</span>
          <ul className="grid">{similar(cat).map((c) => <li key={c.id}><button aria-pressed={!item.placeholder && c.id === cat.id} onClick={() => onSwap(item, c, c.variants[0]?.id)}><Thumb id={c.id} /><b>{c.name}</b><small>{(c.variants[0]?.size ?? c.size).slice(0, 3).join(' × ')}</small></button></li>)}</ul>
        </div>
      </Sheet>
    );
  }
  if (s.kind === 'opening') return <OpeningSheet plan={plan} o={s.opening} view={view} on={on} onClose={onClose} onAct={onAct} onPatch={(p) => onPatchOpening(s.opening.id, p)} onSize={(p) => onSizeOpening(s.opening.id, p)} />;
  if (s.kind === 'room') return <RoomSheet r={s.room} wall={s.wall} onClose={onClose} onPatch={onPatchRoom} onCoat={(c, w) => onCoat(s.room, c, w)} onSuggest={onSuggest} onWalkHere={onWalkHere} />;
  if (s.kind === 'facade') {
    const f = s.level.facade ?? {};
    return (
      <Sheet title="Фасада" sub="Всички външни стени" side="right" onClose={onClose}>
        <div className="field"><span>Мазилка</span><Paints value={f.material ? undefined : (f.color ?? '#efebe4')} onPick={(color) => onFacade(s.level.id, { color })} /></div>
        <div className="field"><span>Облицовка</span><Swatches kinds={['face']} none={!f.material} value={f.material} onPick={(material) => onFacade(s.level.id, { material })} /></div>
      </Sheet>
    );
  }
  return (
    <Sheet title={s.surface.name ?? 'Настилка'} side="right" onClose={onClose}>
      <div className="field"><span>Материал</span><Swatches kinds={s.surface.type === 'pool' ? ['wet'] : ['outdoor']} value={s.surface.material} onPick={(id) => onPatchSurface({ material: id })} /></div>
      {isApartment(plan) && null}
    </Sheet>
  );
}
