import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Plan, Property } from '../types/plan';
import { WORLD_NAMES, createProject, worldFromWord } from '../lib/project';

const TYPES: [Property['type'], string, string][] = [
  ['apartment', 'Апартамент', 'Град около блока, разходка вътре'],
  ['house', 'Къща', 'Двор и панорама наоколо'],
  ['other', 'Друго', 'Напиши какво е и светът се нагажда'],
];

export function NewProject({ plans, onCreate, onClose }: { plans: Plan[]; onCreate: (p: Plan) => void; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const word = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<Property['type']>('apartment');
  const [label, setLabel] = useState('');
  const [tried, setTried] = useState(false);
  const [name, setName] = useState('');
  const [floor, setFloor] = useState(5);
  const [ghosts, setGhosts] = useState(true);
  const pick = (t: Property['type']) => plans.find((p) => (t === 'apartment') === (p.property?.type === 'apartment'))?.id ?? plans[0]?.id ?? '';
  const [base, setBase] = useState(pick('apartment'));
  useEffect(() => { dlg.current?.showModal(); }, []);
  const guess = label.trim().length >= 2 ? worldFromWord(label) : null;
  const missing = type === 'other' && label.trim().length < 2;

  const submit = () => {
    setTried(true);
    if (missing) return word.current?.focus();
    const src = plans.find((p) => p.id === base);
    if (!src) return;
    const property: Property = type === 'apartment' ? { type, floor } : type === 'other' ? { type, label: label.trim() } : { type };
    const auto = type === 'other' ? label.trim()[0].toUpperCase() + label.trim().slice(1) : TYPES.find((t) => t[0] === type)![1];
    onCreate(createProject(src, { name: name.trim() || `${auto} ${new Date().toLocaleDateString('bg-BG')}`, property, ghosts }));
  };

  return (
    <dialog ref={dlg} onClose={onClose} onClick={(e) => { if (e.target === dlg.current) dlg.current?.close(); }}>
      <form method="dialog" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="row"><h2>Нов проект</h2><button type="button" className="icon" onClick={() => dlg.current?.close()} aria-label="Затвори"><X size={20} /></button></div>
        <fieldset>
          <legend>Какъв е имотът?</legend>
          <div className="types">
            {TYPES.map(([id, n, d]) => (
              <label key={id} className={type === id ? 'on' : ''}>
                <input type="radio" name="type" checked={type === id} onChange={() => { setType(id); setBase(pick(id)); if (id === 'other') setTimeout(() => word.current?.focus()); }} />
                <b>{n}</b><span>{d}</span>
              </label>
            ))}
          </div>
        </fieldset>
        {type === 'other' && (
          <label className="field">
            Какво е? (задължително)
            <input id="other-word" ref={word} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Друго… хижа, офис, бунгало, ферма" aria-invalid={tried && missing} maxLength={40} />
            {tried && missing ? <em>Напиши поне една дума, за да знам какъв свят да направя.</em> : guess && <small>{guess.known ? `Свят: ${WORLD_NAMES[guess.world]}` : `Не познавам тази дума. Започваме с „${WORLD_NAMES[guess.world]}“, после светът се сменя от „Светлина“.`}</small>}
          </label>
        )}
        {type === 'apartment' && <label className="field">Етаж: {floor}<input id="floor" type="range" min={1} max={20} value={floor} onChange={(e) => setFloor(+e.target.value)} /></label>}
        <label className="field">План<select id="base-plan" value={base} onChange={(e) => setBase(e.target.value)}>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="field">Име (по избор)<input id="project-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
        <label className="sw"><span>Започни с холограми вместо готови мебели</span><input type="checkbox" checked={ghosts} onChange={(e) => setGhosts(e.target.checked)} /></label>
        <button className="primary">Създай</button>
      </form>
    </dialog>
  );
}
