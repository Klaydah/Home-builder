import { useMemo, useRef, useState, type PointerEvent as PE } from 'react';
import type { Item, Plan, Pt } from '../types/plan';
import type { Selection } from '../scene/Viewer';
import { getCatalogItem } from '../data/sources';
import { itemSize } from '../lib/collision';
import { centroid, polygonAreaM2 } from '../lib/geometry';
import { getMaterialDef, swatch } from '../materials/library';

interface Props {
  plan: Plan;
  selection: Selection;
  onSelect: (s: Selection) => void;
  onMove: (id: string, p: Pt) => void;
}
const poly = (p: Pt[]) => p.map((q) => q.join(',')).join(' ');

/** Архитектурен 2D план: мащаб 1 единица = 1 cm. Мебелите се влачат, стъпката е 5 cm. */
export function Plan2D({ plan, selection, onSelect, onMove }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Pt>([0, 0]);
  const [drag, setDrag] = useState<{ id: string; p: Pt } | null>(null);
  const grab = useRef<{ kind: 'item' | 'pan'; id: string; from: Pt; at: Pt; moved: boolean } | null>(null);
  const lvl = plan.levels[0];

  const box = useMemo(() => {
    const pts = [...lvl.walls.flatMap((w) => [w.start, w.end]), ...(plan.site?.surfaces ?? []).flatMap((s) => s.polygon)];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { x: Math.min(...xs) - 130, y: Math.min(...ys) - 130, w: Math.max(...xs) - Math.min(...xs) + 260, h: Math.max(...ys) - Math.min(...ys) + 260 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id]);
  const vw = box.w / zoom, vh = box.h / zoom;
  const view = `${box.x + (box.w - vw) / 2 + pan[0]} ${box.y + (box.h - vh) / 2 + pan[1]} ${vw} ${vh}`;

  const at = (e: PE): Pt => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };
  const down = (kind: 'item' | 'pan', id: string, from: Pt) => (e: PE) => {
    e.stopPropagation();
    svg.current!.setPointerCapture(e.pointerId);
    grab.current = { kind, id, from, at: kind === 'pan' ? [e.clientX, e.clientY] : at(e), moved: false };
  };
  const move = (e: PE) => {
    const g = grab.current;
    if (!g) return;
    if (g.kind === 'pan') {
      const k = vw / svg.current!.clientWidth, dx = e.clientX - g.at[0], dy = e.clientY - g.at[1];
      if (Math.hypot(dx, dy) > 4) g.moved = true;
      if (g.moved) setPan([g.from[0] - dx * k, g.from[1] - dy * k]);
      return;
    }
    const p = at(e), dx = p[0] - g.at[0], dy = p[1] - g.at[1];
    if (Math.hypot(dx, dy) > 4) g.moved = true;
    if (g.moved) setDrag({ id: g.id, p: [Math.round((g.from[0] + dx) / 5) * 5, Math.round((g.from[1] + dy) / 5) * 5] });
  };
  const up = () => {
    const g = grab.current;
    grab.current = null;
    if (!g) return;
    if (g.kind === 'item') {
      if (g.moved && drag) onMove(g.id, drag.p);
      onSelect({ kind: 'item', id: g.id });
      setDrag(null);
    } else if (!g.moved) onSelect(g.id ? { kind: 'room', id: g.id } : null);
  };

  const fill = (id?: string) => swatch(getMaterialDef(id)!.id);
  const item = (it: Item) => {
    const cat = getCatalogItem(it.catalog_id);
    if (!cat || cat.model.builder === 'hose' || cat.placement === 'ceiling') return null;
    const [w, d] = itemSize(it), k = it.scale ?? 1, p = drag?.id === it.id ? drag.p : it.position;
    const on = selection?.kind === 'item' && selection.id === it.id, round = /round|tree|bush|vase|lamp|plant|pouf|barrel|fern|shrub|dandelion/.test(cat.id);
    return (
      <g key={it.id} transform={`translate(${p[0]} ${p[1]}) rotate(${-(it.rotation ?? 0)})`} className={`p2-item${it.placeholder ? ' ghost' : ''}${on ? ' on' : ''}`} onPointerDown={down('item', it.id, it.position)}>
        <title>{cat.name}</title>
        {round ? <ellipse rx={(w * k) / 2} ry={(d * k) / 2} /> : <rect x={(-w * k) / 2} y={(-d * k) / 2} width={w * k} height={d * k} rx={4} />}
        {!round && <line x1={(-w * k) / 2 + 6} x2={(w * k) / 2 - 6} y1={(d * k) / 2 - 5} y2={(d * k) / 2 - 5} />}
      </g>
    );
  };
  const xs = lvl.walls.flatMap((w) => [w.start[0], w.end[0]]), ys = lvl.walls.flatMap((w) => [w.start[1], w.end[1]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];

  return (
    <div className="plan2d">
      <svg ref={svg} style={{ fontSize: Math.max(18, vw / 62) }} viewBox={view} onPointerDown={down('pan', '', pan)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = null; setDrag(null); }} onWheel={(e) => setZoom((z) => Math.min(6, Math.max(0.6, z * (e.deltaY > 0 ? 0.9 : 1.11))))}>
        {(plan.site?.surfaces ?? []).map((s) => <polygon key={s.id} points={poly(s.polygon)} fill={s.type === 'pool' ? '#8cc9dc' : fill(s.material ?? 'stone_paving')} opacity={0.55} />)}
        {plan.site?.items?.map(item)}
        {lvl.rooms.map((r) => (
          <polygon key={r.id} points={poly(r.polygon)} fill={fill(r.floor_material)} className={selection?.kind === 'room' && selection.id === r.id ? 'p2-room on' : 'p2-room'} onPointerDown={down('pan', r.id, pan)} />
        ))}
        {[...(lvl.items ?? [])].sort((a, b) => (a.elevation ?? 0) - (b.elevation ?? 0)).map(item)}
        {lvl.walls.map((w) => <line key={w.id} x1={w.start[0]} y1={w.start[1]} x2={w.end[0]} y2={w.end[1]} strokeWidth={w.thickness} className="p2-wall" />)}
        {lvl.walls.flatMap((w) => {
          const L = Math.hypot(w.end[0] - w.start[0], w.end[1] - w.start[1]) || 1, a = (Math.atan2(w.end[1] - w.start[1], w.end[0] - w.start[0]) * 180) / Math.PI;
          return (w.openings ?? []).map((o) => {
            const swing = o.type === 'door' || o.type === 'entrance' || o.type === 'balcony_door', on = selection?.kind === 'opening' && selection.id === o.id;
            const px = w.start[0] + ((w.end[0] - w.start[0]) * o.offset) / L, py = w.start[1] + ((w.end[1] - w.start[1]) * o.offset) / L;
            const mid: Pt = [px + (Math.cos((a * Math.PI) / 180) * o.width) / 2 - Math.sin((a * Math.PI) / 180) * 40, py + (Math.sin((a * Math.PI) / 180) * o.width) / 2 + Math.cos((a * Math.PI) / 180) * 40];
            const s = lvl.rooms.some((r) => inside(mid, r.polygon)) ? 1 : -1;
            return (
              <g key={o.id} transform={`translate(${px} ${py}) rotate(${a})`} className={on ? 'p2-open on' : 'p2-open'} onPointerDown={(e) => { e.stopPropagation(); onSelect({ kind: 'opening', id: o.id }); }}>
                <rect x={0} y={-w.thickness / 2 - 1} width={o.width} height={w.thickness + 2} />
                {swing ? <path d={`M0 0 V${s * o.width} A${o.width} ${o.width} 0 0 ${s > 0 ? 0 : 1} ${o.width} 0`} /> : <path d={`M0 -4 H${o.width} M0 4 H${o.width}`} />}
              </g>
            );
          });
        })}
        {lvl.rooms.map((r) => { const c = r.label_at ?? centroid(r.polygon); return <text key={r.id} x={c[0]} y={c[1]} className="p2-label"><tspan>{r.name}</tspan><tspan x={c[0]} dy="1.25em" className="p2-sub">{(r.area_plan_m2 ?? polygonAreaM2(r.polygon)).toFixed(1)} m²</tspan></text>; })}
        <g className="p2-dim">
          <path d={`M${x0} ${y0 - 60} H${x1} M${x0} ${y0 - 75} v30 M${x1} ${y0 - 75} v30`} /><text x={(x0 + x1) / 2} y={y0 - 72}>{((x1 - x0) / 100).toFixed(2)} m</text>
          <path d={`M${x0 - 60} ${y0} V${y1} M${x0 - 75} ${y0} h30 M${x0 - 75} ${y1} h30`} /><text transform={`translate(${x0 - 72} ${(y0 + y1) / 2}) rotate(-90)`}>{((y1 - y0) / 100).toFixed(2)} m</text>
        </g>
      </svg>
      <div className="zoom">
        <button onClick={() => setZoom((z) => Math.min(6, z * 1.3))} aria-label="Приближи">+</button>
        <button onClick={() => setZoom((z) => Math.max(0.6, z / 1.3))} aria-label="Отдалечи">−</button>
        <button onClick={() => { setZoom(1); setPan([0, 0]); }}>Цял план</button>
      </div>
    </div>
  );
}
function inside([x, y]: Pt, p: Pt[]) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
}
