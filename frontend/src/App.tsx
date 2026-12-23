import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Plan, WorldName } from './types/plan';
import { bundledPlans, getCatalogItem } from './data/sources';
import * as edit from './lib/edit';
import { suggestForRoom } from './lib/furnish';
import { M, centroid } from './lib/geometry';
import { typing } from './lib/keys';
import { Viewer, type Layers, type Quality, type Selection, type ViewName } from './scene/Viewer';
import { download, exportHome } from './scene/exportGlb';
import { getTarget, resetActive, toggleActive, useCurrentRoom, useTarget, useTouch } from './state/live';
import { Panel } from './ui/Panel';
import { Plan2D } from './ui/Plan2D';
import { PhotoMode } from './ui/PhotoMode';
import { NewProject } from './ui/NewProject';
import { Loading, SwapBar, WalkHud } from './ui/Hud';
import { InfoCard } from './ui/InfoCard';

const KEY = 'stroygen:v1';
const phone = matchMedia('(pointer: coarse)').matches;

/** Промените се пазят в браузъра: само променените планове, за да влизат обновленията на вградените. */
function loadSaved(): Plan[] {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '[]') as Plan[]).filter((p) => p.schema_version === '1.0' && p.levels?.length);
  } catch {
    return [];
  }
}

export default function App() {
  const [saved, setSaved] = useState<Plan[]>(loadSaved);
  const plans = useMemo(() => [...saved.filter((s) => !bundledPlans.some((b) => b.id === s.id)), ...bundledPlans.map((b) => saved.find((s) => s.id === b.id) ?? b)], [saved]);
  const [planId, setPlanId] = useState(() => loadSaved()[0]?.id ?? bundledPlans.find((p) => p.property?.type === 'house')?.id ?? bundledPlans[0]?.id ?? '');
  const [view, setView] = useState<ViewName>('cut');
  const [layers, setLayers] = useState<Layers>({ furniture: true, labels: true, yard: true, roof: true });
  const [quality, setQuality] = useState<Quality>(phone ? 'fast' : 'high');
  const [sunHour, setSunHour] = useState(15);
  const [selection, setSelection] = useState<Selection>(null);
  const [spawn, setSpawn] = useState<{ x: number; z: number } | null>(null);
  const [creating, setCreating] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [info, setInfo] = useState(true);
  const target = useTarget(), touchUi = useTouch();
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const history = useRef<{ undo: Plan[]; redo: Plan[] }>({ undo: [], redo: [] });
  const room = useCurrentRoom();

  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  const ego = view === 'walk' || view === 'fly';

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch { /* пълна или забранена памет: работим без запис */ }
  }, [saved]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(''), 4000); return () => clearTimeout(t); }, [toast]);

  const put = useCallback((p: Plan) => setSaved((s) => [p, ...s.filter((x) => x.id !== p.id)]), []);
  const commit = (next: Plan) => {
    if (!plan || next === plan) return;
    history.current.undo = [...history.current.undo.slice(-49), plan];
    history.current.redo = [];
    put(next);
  };
  const step = (from: 'undo' | 'redo', to: 'undo' | 'redo') => {
    const p = history.current[from].pop();
    if (!p || !plan) return;
    history.current[to].push(plan);
    put(p);
  };
  const open = (id: string) => {
    history.current = { undo: [], redo: [] };
    resetActive();
    setPlanId(id);
    setSelection(null);
    setSpawn(null);
  };
  const walkTo = (roomId: string) => {
    const r = plan?.levels[0].rooms.find((x) => x.id === roomId);
    if (!r) return;
    const c = r.label_at ?? centroid(r.polygon);
    setSpawn({ x: M(c[0]), z: M(c[1]) });
    if (!ego) setView('walk');
    setSelection(null);
  };

  /** Докосване в 3D: вратите се отварят, мебелите се избират; при разходка уредите и се отварят. */
  const touch = (s: NonNullable<Selection>, delta = 0) => {
    if (delta > 7 || !plan) return;
    setSelection(s);
    if (s.kind === 'opening') return toggleActive(s.id);
    const it = s.kind === 'item' ? edit.findItem(plan, s.id) : undefined;
    if (ego && it && !it.placeholder && getCatalogItem(it.catalog_id)?.action) toggleActive(s.id);
  };
  const act = () => {
    const t = getTarget();
    if (!t || !plan) return;
    const it = t.kind === 'item' ? edit.findItem(plan, t.id) : undefined;
    if (it?.placeholder) return setSelection(t);
    if (t.kind === 'opening' || (it && getCatalogItem(it.catalog_id)?.action)) toggleActive(t.id);
  };
  const swapTarget = () => { const t = getTarget(); if (t) { setSelection(t); if (document.pointerLockElement) document.exitPointerLock(); } };
  const remove = () => { if (plan && selection?.kind === 'item') { commit(edit.removeItem(plan, selection.id)); setSelection(null); } };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (creating || photo || typing()) return;
    // буквите са за играта: иначе Firefox отваря „Търсене в страницата“ още при първото натискане
    if (view !== 'plan' && !e.ctrlKey && !e.metaKey && !e.altKey && e.key.length === 1 && e.code !== 'Space') e.preventDefault();
    // e.code: работи еднакво на българска и английска подредба
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') { e.preventDefault(); return e.shiftKey ? step('redo', 'undo') : step('undo', 'redo'); }
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); return step('redo', 'undo'); }
    if (e.ctrlKey || e.metaKey || e.repeat) return;
    if (e.code === 'Escape') setSelection(null);
    if (e.code === 'Delete') remove();
    if (e.code === 'KeyI') setInfo((v) => !v);
    if (!ego) return;
    if (e.code === 'KeyE') act();
    if (e.code === 'KeyF') swapTarget();
    if (e.code === 'KeyV') setView(view === 'fly' ? 'walk' : 'fly');
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  // за какво са размерите: избраното, а при разходка и това, което гледаш
  const about = !info || photo || view === 'plan' ? null : selection?.kind === 'item' || selection?.kind === 'opening' ? { kind: selection.kind, id: selection.id } : ego && !selection ? target : null;

  const selected = useMemo(() => {
    if (!plan || !selection) return undefined;
    if (selection.kind === 'item') { const item = edit.findItem(plan, selection.id); return item && { kind: 'item' as const, item, cat: getCatalogItem(item.catalog_id) }; }
    if (selection.kind === 'room') { const r = plan.levels.flatMap((l) => l.rooms).find((x) => x.id === selection.id); return r && { kind: 'room' as const, room: r }; }
    if (selection.kind === 'surface') { const s = plan.site?.surfaces?.find((x) => x.id === selection.id); return s && { kind: 'surface' as const, surface: s }; }
    return undefined;
  }, [plan, selection]);

  return (
    <div className={`app${ego ? ' ego' : ''}${touchUi ? ' touch' : ''}`}>
      <header className="top">
        <h1>StroyGen</h1>
        <div className="tools">
          <button onClick={() => step('undo', 'redo')} aria-label="Отмени" title="Ctrl+Z">↶</button>
          <button onClick={() => step('redo', 'undo')} aria-label="Върни" title="Ctrl+Y">↷</button>
          <button onClick={() => setView(ego ? 'cut' : 'walk')}>{ego ? 'Изход' : 'Разходка'}</button>
        </div>
      </header>
      <main className="work">
        <section className="stage">
          {!plan ? <p className="empty">Няма планове. Създай нов проект от панела.</p> : view === 'plan' ? (
            <Plan2D plan={plan} selection={selection} onSelect={setSelection} onMove={(id, p) => commit(edit.moveItem(plan, id, p))} />
          ) : (
            <Viewer plan={plan} view={view} layers={layers} sunHour={sunHour} quality={quality} selection={selection} spawn={spawn} onSelect={setSelection} onTouch={touch} onCenterClick={act} paused={photo} about={about} />
          )}
          {photo && plan && <PhotoMode plan={plan} indoor={ego && !!room} onClose={() => setPhoto(false)} />}
          {plan && ego && <WalkHud plan={plan} fly={view === 'fly'} busy={!!selection} info={info} onInfo={() => setInfo(!info)} onPhoto={() => { setSelection(null); setPhoto(true); }} onAct={act} onSwap={swapTarget} onFly={() => setView(view === 'fly' ? 'walk' : 'fly')} onSpawn={walkTo} onExit={() => { if (document.fullscreenElement) void document.exitFullscreen(); setSelection(null); setView('cut'); }} />}
          <Loading />
          {plan && about && <InfoCard key={about.id} plan={plan} about={about} />}
          {!ego && !selection && <div className="hint">{view === 'plan' ? 'Влачи мебел, за да я преместиш · Колелце: мащаб' : 'Влачи: въртене · WASD: местене · Докосни врата, мебел или холограма'}</div>}
          {plan && (
            <SwapBar
              plan={plan}
              selection={selection}
              view={view}
              onAct={toggleActive}
              onSwap={(it, to, v) => commit(edit.swapItem(plan, it, to, v))}
              onFinish={(id, f) => commit(edit.updateOpening(plan, id, { finish: f }))}
              onGhost={(it) => commit(edit.updateItem(plan, it.id, { placeholder: true }))}
              onDelete={remove}
              onClose={() => setSelection(null)}
            />
          )}
          {toast && <div className="toast" role="status">{toast}</div>}
        </section>
        <Panel
          plans={plans}
          plan={plan}
          onPickPlan={open}
          onOpenPlan={(p) => { put(p); open(p.id); }}
          onNew={() => setCreating(true)}
          onDeletePlan={plan && saved.some((s) => s.id === plan.id) && !bundledPlans.some((b) => b.id === plan.id) ? () => { if (confirm(`Да изтрия ли „${plan.name}“? Това не може да се върне.`)) { setSaved((s) => s.filter((x) => x.id !== plan.id)); open(bundledPlans[0]?.id ?? ''); } } : undefined}
          view={view}
          onView={(v) => { setView(v); if (v === 'walk' || v === 'fly') setSelection(null); }}
          layers={layers}
          onLayers={setLayers}
          quality={quality}
          onQuality={setQuality}
          sunHour={sunHour}
          onSunHour={setSunHour}
          selected={selected}
          onClearSelection={() => setSelection(null)}
          onPatchItem={(patch) => plan && selection && commit(edit.updateItem(plan, selection.id, patch))}
          onDeleteItem={remove}
          onPatchRoom={(patch) => plan && selection && commit(edit.updateRoom(plan, selection.id, patch))}
          onPatchSurface={(patch) => plan && selection && commit(edit.updateSurface(plan, selection.id, patch))}
          onAddItem={(cat) => {
            if (!plan) return;
            const r = edit.addItem(plan, cat, selection?.kind === 'room' ? selection.id : room);
            commit(r.plan);
            setSelection({ kind: 'item', id: r.id });
          }}
          onWorld={(w: WorldName) => plan && commit({ ...plan, property: { ...(plan.property ?? { type: 'house' }), world: w }, ...(plan.site ? { site: { ...plan.site, ground: w === 'beach' ? 'sand' : w === 'city' ? 'gravel' : 'lawn' } } : {}) })}
          onSuggest={(id) => {
            if (!plan) return;
            const l = plan.levels[0], r = l.rooms.find((x) => x.id === id);
            const add = r ? suggestForRoom(l, r, l.items ?? []) : [];
            if (!add.length) return setToast('Няма какво да добавя: стаята е пълна или няма свободна стена.');
            commit({ ...plan, levels: plan.levels.map((x, i) => (i ? x : { ...x, items: [...(x.items ?? []), ...add] })) });
            setToast(`Добавих ${add.length} холограми. Докосни някоя, за да избереш модел.`);
          }}
          onInspect={(k, id) => { setInfo(true); if (view === 'plan') setView('cut'); setSelection({ kind: k, id }); }}
          onWalkHere={walkTo}
          busy={busy}
          onPhoto={() => { setSelection(null); setPhoto(true); }}
          onExport={async () => {
            if (!plan) return;
            setBusy('Изнасям…');
            try {
              await new Promise((r) => setTimeout(r, 50));
              download(await exportHome(), `${plan.id}.glb`);
            } catch (e) {
              setToast('Износът не стана: ' + (e as Error).message);
            } finally {
              setBusy(null);
            }
          }}
        />
      </main>
      {creating && <NewProject plans={plans} onClose={() => setCreating(false)} onCreate={(p) => { put(p); open(p.id); setCreating(false); setView('walk'); }} />}
    </div>
  );
}
