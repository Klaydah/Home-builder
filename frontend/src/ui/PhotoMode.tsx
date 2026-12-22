import { useEffect, useRef, useState } from 'react';
import type { Plan } from '../types/plan';
import { startPhoto } from '../scene/photo';
import { download } from '../scene/exportGlb';

/** Екран „Фото“: картината се изчиства пред очите ти; може да се запази по всяко време. */
export function PhotoMode({ plan, indoor, onClose }: { plan: Plan; indoor: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<Awaited<ReturnType<typeof startPhoto>> | null>(null);
  const [n, setN] = useState(0);
  const [err, setErr] = useState('');
  const [exp, setExp] = useState(indoor ? 1.6 : 0.9);
  const phone = matchMedia('(pointer: coarse)').matches;
  const goal = phone ? 150 : 400;

  useEffect(() => {
    let raf = 0, last = -1, dead = false;
    const box = canvas.current!.parentElement!.getBoundingClientRect(), test = import.meta.env.DEV && (window as { __photo?: number }).__photo;
    const w = test || Math.min(phone ? 900 : 1920, Math.round(box.width * Math.min(devicePixelRatio, 1.5)));
    // първо се показва съобщението, после тежката подготовка
    const t = setTimeout(async () => {
      try {
        const r = await startPhoto(canvas.current!, { plan, width: w, height: Math.round((w * box.height) / box.width), textures: test || phone ? 512 : 1024, bounces: 6, exposure: exp });
        if (dead) return r.stop();
        run.current = r;
      } catch (e) {
        return setErr((e as Error).message);
      }
      const loop = () => {
        if (dead || !run.current) return;
        const s = run.current.samples();
        if (s < goal) run.current.step();
        if (s !== last) setN((last = s));
        raf = requestAnimationFrame(loop);
      };
      loop();
    }, 60);
    return () => {
      dead = true;
      clearTimeout(t);
      cancelAnimationFrame(raf);
      run.current?.stop();
      run.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="photo">
      <canvas ref={canvas} />
      <div className="photobar">
        <div className="progress"><b style={{ width: `${Math.min(100, (n / goal) * 100)}%` }} /></div>
        <span role="status">{err || (n === 0 ? 'Подготвям сцената…' : n >= goal ? 'Готово' : `Изчиствам картината: ${Math.round((n / goal) * 100)}%`)}</span>
        <label>Светлина<input type="range" min={0.3} max={6} step={0.1} value={exp} onChange={(e) => { setExp(+e.target.value); run.current?.exposure(+e.target.value); }} /></label>
        <button className="primary" disabled={n < 1} onClick={() => canvas.current?.toBlob((b) => b && download(b, `${plan.name}.png`))}>Запази</button>
        <button onClick={onClose}>Затвори</button>
      </div>
    </div>
  );
}
