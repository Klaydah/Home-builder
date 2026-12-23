import { useSyncExternalStore } from 'react';

/** Живо състояние на разходката: не е част от плана и не се записва в plan.json. */
function createStore<T>(value: T) {
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set: (v: T) => {
      if (Object.is(v, value)) return;
      value = v;
      subs.forEach((f) => f());
    },
    sub: (f: () => void) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}

/* кое е отворено или включено: ключ = id на предмет или отвор */
const active = createStore<ReadonlySet<string>>(new Set());
export const isActive = (id: string) => active.get().has(id);
export const useActive = (id: string) => useSyncExternalStore(active.sub, () => active.get().has(id));
export function toggleActive(id: string) {
  const next = new Set(active.get());
  if (!next.delete(id)) next.add(id);
  active.set(next);
}
/** Кои от изброените са включени, като текст: за тежките сметки, които зависят само от лампите. */
export const useActiveOf = (ids: string[]) => useSyncExternalStore(active.sub, () => ids.filter((i) => active.get().has(i)).join('|'));
/** Включва или изключва много наведнъж. */
export function setActiveAll(ids: string[], on: boolean) {
  const next = new Set(active.get());
  for (const i of ids) if (on) next.add(i); else next.delete(i);
  active.set(next);
}
/** Ново жилище: свети и е отворено само това, което планът иска. */
export const resetActive = (ids: string[] = []) => active.set(new Set(ids));

/* какво гледа героят в момента */
export interface Target {
  id: string;
  kind: 'item' | 'opening';
}
const target = createStore<Target | null>(null);
export const getTarget = target.get;
export const setTarget = (t: Target | null) => {
  const c = target.get();
  if (c?.id !== t?.id) target.set(t);
};
export const useTarget = () => useSyncExternalStore(target.sub, target.get);

/* в коя стая е героят */
const room = createStore<string | null>(null);
export const setCurrentRoom = room.set;
export const useCurrentRoom = () => useSyncExternalStore(room.sub, room.get);

/* заключена мишка („игрови режим“) */
const locked = createStore(false);
export const setLocked = locked.set;
export const isLocked = locked.get;
export const useLocked = () => useSyncExternalStore(locked.sub, locked.get);

/* екранен джойстик: сам на телефон, по избор навсякъде */
const TOUCH = 'stroygen:touch';
const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const saved = (() => { try { return localStorage.getItem(TOUCH); } catch { return null; } })();
const touch = createStore(saved ? saved === '1' : phone);
export const setTouch = (v: boolean) => { touch.set(v); try { localStorage.setItem(TOUCH, v ? '1' : '0'); } catch { /* без запис */ } };
export const useTouch = () => useSyncExternalStore(touch.sub, touch.get);

/** Вход от екранния джойстик (телефон): пише го HUD-ът, чете го Walker. */
export const stick = { x: 0, y: 0, lift: 0 };

/** Картата с размери: сцената я мести всеки кадър, без да минава през React. */
export const card: { el: HTMLElement | null } = { el: null };
