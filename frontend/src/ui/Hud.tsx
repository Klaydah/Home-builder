import { useEffect, useRef, useState, type PointerEvent as PE } from 'react';
import { Camera, Maximize, Mouse, Ruler, X } from 'lucide-react';
import { useProgress } from '@react-three/drei';
import type { Plan } from '../types/plan';
import type { CatalogItem } from '../types/catalog';
import { getCatalogItem } from '../data/sources';
import { findItem, findOpening } from '../lib/edit';
import { isApartment } from '../lib/project';
import { OPENING_NAMES } from '../inspect/facts';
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
      <div className="film roombar">
        {coarse && <button onClick={onExit} aria-label="Изход от разходката"><X size={20} /></button>}
        <select aria-label="Отиди в стая" value={roomId ?? ''} onChange={(e) => { if (e.target.value) onSpawn(e.target.value); e.target.blur(); }}>
          <option value="">{isApartment(plan) ? 'Избери стая' : 'Навън'}</option>
          {plan.levels[0].rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <button aria-pressed={info} onClick={onInfo} aria-label="Размери" title="Размери (I)"><Ruler size={19} aria-hidden /><span>Размери</span></button>
        {coarse && <button aria-pressed={fly} onClick={onFly}>{fly ? 'Кацни' : 'Лети'}</button>}
        {coarse && <button onClick={onPhoto} aria-label="Фото"><Camera size={20} /></button>}
        {coarse && document.fullscreenEnabled && <button aria-pressed={full} onClick={toggleFull} aria-label="Цял екран"><Maximize size={19} /></button>}
        {!coarse && <button onClick={lock} aria-pressed={locked} title="Мишката върти погледа, Esc я освобождава"><Mouse size={19} aria-hidden />{locked ? 'Esc за изход' : 'Игрови режим'}</button>}
      </div>
      {(door || cat) && !busy && (
        <div className={fly ? 'prompt high' : 'prompt'} role="status">
          <span>{item?.placeholder ? `Холограма: ${cat!.name}` : door ? OPENING_NAMES[door.type] : cat!.name}</span>
          {canAct && <button onClick={onAct}>{!coarse && <kbd>E</kbd>}{verb(cat, on)}</button>}
          <button onClick={onSwap}>{!coarse && <kbd>F</kbd>}{item?.placeholder ? 'Избери модел' : 'Смени'}</button>
        </div>
      )}
      {help && coarse && !busy && <div className="hint">Ходи с левия палец, оглеждай се с десния</div>}
      {help && !coarse && <div className="hint"><kbd>W A S D</kbd>ходене <kbd>Shift</kbd>тичане <kbd>V</kbd>летене <kbd>F</kbd>боя на стената отсреща{fly && <> <kbd>Space</kbd>нагоре <kbd>C</kbd>надолу</>}</div>}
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
  return active && total > 3 ? <div className="loading" role="status">Зареждам дома, {loaded} от {total}<i><b style={{ width: `${(100 * loaded) / total}%` }} /></i></div> : null;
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
