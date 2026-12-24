import { useEffect, useRef, useState } from 'react';
import type { Plan } from '../types/plan';
import { startPhoto } from '../scene/photo';
import { download } from '../scene/exportGlb';

/** средната светлина, към която се стреми картината, и най-силната експозиция */
const KEY = 0.2, MAX = 14;

/** Екран „Фото“: картината се изчиства пред очите ти; може да се запази по всяко време. */
export function PhotoMode({ plan, indoor, onClose }: { plan: Plan; indoor: boolean; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const run = useRef<Awaited<ReturnType<typeof startPhoto>> | null>(null);
  const [n, setN] = useState(0);
  const [err, setErr] = useState('');
  const [exp, setExp] = useState(indoor ? 1.6 : 0.9);
  const own = useRef(false); // пипнал ли е човекът плъзгача
  const phone = matchMedia('(pointer: coarse)').matches;
  // ако видеопаметта не стигне, започва отначало с по-малки текстури
  const [size, setSize] = useState(phone || (import.meta.env.DEV && (window as { __photo?: number }).__photo) ? 512 : 1024);
  const goal = phone ? 150 : 400;

  useEffect(() => {
    let raf = 0, last = -1, dead = false;
    const box = canvas.current!.parentElement!.getBoundingClientRect(), test = import.meta.env.DEV && (window as { __photo?: number }).__photo;
    const w = test || Math.min(phone ? 900 : 1920, Math.round(box.width * Math.min(devicePixelRatio, 1.5)));
    const lost = (e: Event) => {
      if (dead) return;
      e.preventDefault();
      dead = true;
      if (size > 128) setSize(size / 2);
      else setErr('Видеопаметта не стига за „Фото“. Затвори другите раздели и опитай пак.');
    };
    const el = canvas.current!;
    el.addEventListener('webglcontextlost', lost);
    setN(0);
    // първо се показва съобщението, после тежката подготовка
    const t = setTimeout(async () => {
      try {
        const r = await startPhoto(canvas.current!, { plan, width: w, height: Math.round((w * box.height) / box.width), textures: size, bounces: 6, exposure: exp });
        if (dead) return r.stop();
        run.current = r;
      } catch (e) {
        return setErr((e as Error).message);
      }
      const loop = () => {
        if (dead || !run.current) return;
        const s = run.current.samples();
        if (s < goal) run.current.step();
        if (s !== last) {
          setN((last = s));
          // стая без прозорец: окото свиква с тъмното, фотоапаратът също
          if (indoor && !own.current && (s === 2 || s === 8 || s === 24)) {
            const e = Math.min(MAX, Math.max(1.6, KEY / Math.max(run.current.level(), 1e-3)));
            run.current.exposure(e);
            setExp(e);
          }
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    }, 60);
    return () => {
      el.removeEventListener('webglcontextlost', lost);
      dead = true;
      clearTimeout(t);
      cancelAnimationFrame(raf);
      run.current?.stop();
      run.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size]);

  return (
    <div className="photo">
      <canvas key={size} ref={canvas} />
      <div className="photobar">
        <div className="progress"><b style={{ width: `${Math.min(100, (n / goal) * 100)}%` }} /></div>
        <span role="status">{err || (n === 0 ? 'Подготвям сцената…' : n >= goal ? 'Готово' : `Изчиствам картината: ${Math.round((n / goal) * 100)}%`)}</span>
        <label>Светлина<input type="range" min={0.3} max={MAX} step={0.1} value={exp} onChange={(e) => { own.current = true; setExp(+e.target.value); run.current?.exposure(+e.target.value); }} /></label>
        <button className="primary" disabled={n < 1} onClick={() => canvas.current?.toBlob((b) => b && download(b, `${plan.name}.png`))}>Запази</button>
        <button onClick={onClose}>Затвори</button>
      </div>
    </div>
  );
}
