import { useEffect, useRef, useState, type PointerEvent as PE } from 'react';
import { useProgress } from '@react-three/drei';
import type { Item, Opening, Plan } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import type { Selection, ViewName } from '../scene/Viewer';
import { getCatalogItem } from '../data/sources';
import { findItem, findOpening, similar } from '../lib/edit';
import { isApartment } from '../lib/project';
import { OPENING_NAMES } from '../inspect/facts';
import { DOOR_FINISHES } from '../scene/Openings';
import { stick, useActive, useCurrentRoom, useLocked, useTarget, useTouch } from '../state/live';

export const verb = (cat: CatalogItem | undefined, on: boolean) => (cat?.action === 'switch' ? (on ? 'Изключи' : 'Включи') : on ? 'Затвори' : 'Отвори');

/** Прицел, подсказка какво гледаш, джойстик за телефон. */
export function WalkHud({ plan, fly, busy, info, onInfo, onPhoto, onAct, onSwap, onFly, onSpawn, onExit }: { plan: Plan; fly: boolean; busy: boolean; info: boolean; onInfo: () => void; onPhoto: () => void; onAct: () => void; onSwap: () => void; onFly: () => void; onSpawn: (room: string) => void; onExit: () => void }) {
  const coarse = useTouch(), full = useFull();
  const t = useTarget(), locked = useLocked(), roomId = useCurrentRoom();
  const on = useActive(t?.id ?? '');
  const item = t?.kind === 'item' ? findItem(plan, t.id) : undefined, cat = item && getCatalogItem(item.catalog_id);
  const door = t?.kind === 'opening' ? findOpening(plan, t.id) : undefined;
  const canAct = door || (cat?.action && !item?.placeholder);
  const [help, setHelp] = useState(true);
  useEffect(() => { const x = setTimeout(() => setHelp(false), 9000); return () => clearTimeout(x); }, []);
  const lock = () => document.querySelector<HTMLCanvasElement>('.stage canvas')?.requestPointerLock?.();
  return (
    <>
      <i className="cross" aria-hidden />
      <div className="roombar">
        {coarse && <button onClick={onExit}>Изход</button>}
        <select aria-label="Отиди в стая" value={roomId ?? ''} onChange={(e) => { if (e.target.value) onSpawn(e.target.value); e.target.blur(); }}>
          <option value="">{isApartment(plan) ? 'Избери стая' : 'Навън'}</option>
          {plan.levels[0].rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button className="primary" onClick={onPhoto}>Фото</button>
        <button aria-pressed={fly} onClick={onFly}>{fly ? 'Кацни' : 'Лети'}</button>
        <button aria-pressed={info} onClick={onInfo} title="Клавиш I">Размери</button>
        {coarse && document.fullscreenEnabled && <button aria-pressed={full} onClick={toggleFull}>Цял екран</button>}
        {!coarse && <button onClick={lock} aria-pressed={locked}>{locked ? 'Esc за мишката' : 'Игрови режим'}</button>}
      </div>
      {(door || cat) && !busy && (
        <div className={fly ? 'prompt high' : 'prompt'} role="status">
          <span>{item?.placeholder ? `Холограма: ${cat!.name}` : door ? OPENING_NAMES[door.type] : cat!.name}</span>
          {canAct && <button onClick={onAct}>{!coarse && <kbd>E</kbd>}{verb(cat, on)}</button>}
          <button onClick={onSwap}>{!coarse && <kbd>F</kbd>}{item?.placeholder ? 'Избери модел' : 'Смени'}</button>
        </div>
      )}
      {help && coarse && !busy && <div className="hint">Ляв палец: ходене · Десен палец: оглеждане</div>}
      {help && !coarse && <div className="hint">WASD: ходене · Влачи: оглеждане · Shift: тичане · E: отвори · F: смени · I: размери · V: летене{fly ? ' · Space/C: нагоре/надолу' : ''}</div>}
      {coarse && !busy && <Stick />}
      {coarse && fly && !busy && (
        <div className="lift">
          {([[1, '▲', 'Нагоре'], [-1, '▼', 'Надолу']] as const).map(([v, s, l]) => <button key={v} aria-label={l} onPointerDown={() => (stick.lift = v)} onPointerUp={() => (stick.lift = 0)} onPointerLeave={() => (stick.lift = 0)}>{s}</button>)}
        </div>
      )}
    </>
  );
}

function useFull() {
  const [on, set] = useState(false);
  useEffect(() => { const f = () => set(!!document.fullscreenElement); f(); document.addEventListener('fullscreenchange', f); return () => document.removeEventListener('fullscreenchange', f); }, []);
  return on;
}
async function toggleFull() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen();
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch { /* браузърът не позволява: остава обикновеният изглед */ }
}

/** Докато се свалят модели и текстури: на телефон това трае. */
export function Loading() {
  const { active, loaded, total } = useProgress();
  return active && total > 3 ? <div className="loading" role="status">Зареждам дома… {loaded} от {total}<i><b style={{ width: `${(100 * loaded) / total}%` }} /></i></div> : null;
}

function Stick() {
  const knob = useRef<HTMLElement>(null);
  const set = (x: number, y: number) => { stick.x = x; stick.y = y; if (knob.current) knob.current.style.transform = `translate(${x * 34}px,${y * 34}px)`; };
  const move = (e: PE<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const b = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - b.left - b.width / 2) / (b.width / 2), y = (e.clientY - b.top - b.height / 2) / (b.height / 2);
    const n = Math.max(1, Math.hypot(x, y));
    x /= n; y /= n;
    set(x, y);
  };
  return <div className="stick" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move} onPointerUp={() => set(0, 0)} onPointerCancel={() => set(0, 0)}><i ref={knob} /></div>;
}

/** Лента за смяна върху самата сцена: подобни модели и цветове. */
export function SwapBar({ plan, selection, view, onAct, onSwap, onFinish, onGhost, onDelete, onClose }: {
  plan: Plan; selection: Selection; view: ViewName; onAct: (id: string) => void; onSwap: (item: Item, to: CatalogItem, variant?: string) => void;
  onFinish: (id: string, f: NonNullable<Opening['finish']>) => void; onGhost: (item: Item) => void; onDelete: () => void; onClose: () => void;
}) {
  const on = useActive(selection?.id ?? '');
  if (!selection || (selection.kind !== 'item' && selection.kind !== 'opening')) return null;
  if (selection.kind === 'opening') {
    const o = findOpening(plan, selection.id);
    if (!o) return null;
    const leaf = o.type === 'door' || o.type === 'entrance';
    return (
      <div className="swap">
        <div className="row"><b>{OPENING_NAMES[o.type]}</b><span className="grow" />{view !== 'plan' && <button onClick={() => onAct(o.id)}>{verb(undefined, on)}</button>}<button className="x" onClick={onClose} aria-label="Затвори лентата">×</button></div>
        {leaf ? (
          <div className="cards">{Object.entries(DOOR_FINISHES).map(([k, f]) => <button key={k} aria-pressed={(o.finish ?? (o.type === 'entrance' ? 'walnut' : 'oak')) === k} onClick={() => onFinish(o.id, k as NonNullable<Opening['finish']>)}><i style={{ background: f.color }} />{f.name}</button>)}</div>
        ) : <p className="note">{o.width}×{o.height} cm</p>}
      </div>
    );
  }
  const item = findItem(plan, selection.id), cat = item && getCatalogItem(item.catalog_id);
  if (!item || !cat) return null;
  return (
    <div className="swap">
      <div className="row">
        <b>{item.placeholder ? `Избери: ${cat.name.toLowerCase()}` : cat.name}</b><span className="grow" />
        {cat.action && !item.placeholder && view !== 'plan' && <button onClick={() => onAct(item.id)}>{verb(cat, on)}</button>}
        {!item.placeholder && <button onClick={() => onGhost(item)}>Холограма</button>}
        <button className="danger" onClick={onDelete}>Изтрий</button>
        <button className="x" onClick={onClose} aria-label="Затвори лентата">×</button>
      </div>
      <div className="cards">
        {similar(cat).flatMap((c) => c.variants.map((v) => {
          const col = Object.values(v.colors).find((x) => x.startsWith('#'));
          return (
            <button key={c.id + v.id} aria-pressed={!item.placeholder && c.id === cat.id && (item.variant ?? cat.variants[0].id) === v.id} onClick={() => onSwap(item, c, v.id)}>
              <i style={{ background: col ?? 'conic-gradient(#8aa05a,#c9a173,#5f6f86,#8aa05a)' }} />
              <span>{c.name}{c.variants.length > 1 && <small>{v.name}</small>}<small>{(v.size ?? c.size).slice(0, 3).join('×')} cm</small></span>
            </button>
          );
        }))}
      </div>
    </div>
  );
}
