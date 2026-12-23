import { useEffect, useMemo, useState } from 'react';
import type { Plan } from '../types/plan';
import { doorName, factsOf, homeIssues, type HomeIssue, type Issue } from '../inspect/facts';
import type { MoveInput, MoveResult } from '../inspect/move';
import { card } from '../state/live';

/* „Минава ли?“ се смята в помощен процес; отговорите се помнят */
let worker: Worker | null = null;
const known = new Map<string, MoveResult>(), waiting = new Map<string, ((r: MoveResult) => void)[]>();
function ask(input: MoveInput): Promise<MoveResult> {
  const key = JSON.stringify(input), hit = known.get(key);
  if (hit) return Promise.resolve(hit);
  return new Promise((ok) => {
    const w = waiting.get(key);
    if (w) return void w.push(ok);
    waiting.set(key, [ok]);
    if (!worker) {
      worker = new Worker(new URL('../inspect/worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (e: MessageEvent<{ key: string; out: MoveResult }>) => { known.set(e.data.key, e.data.out); waiting.get(e.data.key)?.forEach((f) => f(e.data.out)); waiting.delete(e.data.key); };
    }
    worker.postMessage({ key, input });
  });
}
function say(plan: Plan, r: MoveResult): Issue | { state: 'ok'; text: string } {
  if (r.ok) {
    const how = `през ${r.viaName}${r.tilted ? ', обърнат на една страна' : ''}`;
    return (r.spare ?? 9) < 4 ? { state: 'warn', text: `Минава на косъм ${how}: луфт ${r.spare} cm` } : { state: 'ok', text: `Минава ${how}, луфт ${r.spare} cm` };
  }
  return r.why === 'turn' ? { state: 'bad', text: 'Не може да завие по пътя до стаята' } : { state: 'bad', text: `Не минава: ${doorName(plan, r.door)}${r.short ? `, не достигат ${Math.ceil(r.short)} cm` : ''}` };
}
function useMove(plan: Plan, input?: MoveInput) {
  const [r, set] = useState<MoveResult | null>(null), key = input ? JSON.stringify(input) : '';
  useEffect(() => {
    set(null);
    if (!input) return;
    let live = true;
    void ask(input).then((x) => live && set(x));
    return () => void (live = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return input ? (r ? say(plan, r) : { state: 'wait' as const, text: 'Пробвам да го внеса…' }) : null;
}

const MARK = { ok: '✓', warn: '!', bad: '✕', wait: '…' };

/** Полупрозрачно прозорче до предмета. Мести го scene/Measure.tsx. */
export function InfoCard({ plan, about }: { plan: Plan; about: { kind: 'item' | 'opening'; id: string } }) {
  const f = useMemo(() => factsOf(plan, about), [plan, about.kind, about.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = useMove(plan, f?.move);
  const [more, setMore] = useState(false);
  if (!f) return null;
  return (
    <aside className={`info${more ? ' more' : ''}`} ref={(el) => void (card.el = el)} aria-label={`Размери: ${f.title}`}>
      <button className="info-top" onClick={() => setMore(!more)} aria-expanded={more}><b>{f.title}</b><span>{f.rows[0].value}</span></button>
      <dl>{f.rows.map((r) => <div key={r.label}><dt>{r.label}</dt><dd className={r.state}>{r.value}</dd></div>)}{f.flat && <div><dt>Внасяне</dt><dd>на части</dd></div>}</dl>
      {(move || f.issues.length > 0) && (
        <ul>
          {move && <li className={move.state}><i aria-hidden>{MARK[move.state]}</i>{move.text}</li>}
          {f.issues.map((i) => <li key={i.text} className={i.state}><i aria-hidden>{MARK[i.state]}</i>{i.text}</li>)}
        </ul>
      )}
      {(f.note || f.move) && <p>{f.note ?? 'Като цял предмет в празен дом, с точност около 5 cm. Свалени крака или врата помагат.'}</p>}
    </aside>
  );
}

/** „Проверка на дома“: всичко, в което ще се спънеш, на едно място. */
export function HomeCheck({ plan, onPick }: { plan: Plan; onPick: (kind: 'item' | 'opening', id: string) => void }) {
  const [open, setOpen] = useState(false);
  const all = useMemo(() => (open ? homeIssues(plan) : null), [open, plan]);
  const [moves, setMoves] = useState<HomeIssue[]>([]), [left, setLeft] = useState(0);
  useEffect(() => {
    setMoves([]);
    if (!all) return;
    let live = true;
    setLeft(all.moves.length);
    for (const m of all.moves) void ask(m.input).then((r) => {
      if (!live) return;
      const s = say(plan, r);
      if (s.state !== 'ok') setMoves((x) => [...x, { ...s, kind: 'item', id: m.id, name: m.name } as HomeIssue]);
      setLeft((n) => n - 1);
    });
    return () => void (live = false);
  }, [all, plan]);
  const list = all ? [...moves, ...all.issues].sort((a, b) => +(a.state === 'warn') - +(b.state === 'warn')) : [];
  return (
    <details className="catalog check" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><h3>Проверка на дома</h3></summary>
      {all && (
        <>
          <p className="note" role="status">{left > 0 ? `Внасям мебелите… остават ${left}` : list.length ? `${list.filter((i) => i.state === 'bad').length} сериозни, ${list.filter((i) => i.state === 'warn').length} дребни` : 'Няма забележки.'}</p>
          <ul className="items">
            {list.map((i, k) => <li key={i.id + k}><button className={i.state} onClick={() => onPick(i.kind, i.id)}><span>{i.name}</span><small>{i.text}</small></button></li>)}
          </ul>
          <p className="note">Удобните разстояния са ориентири, не норматив. Точността е колкото на чертежа.</p>
        </>
      )}
    </details>
  );
}
