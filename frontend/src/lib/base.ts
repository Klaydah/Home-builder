import { useEffect, useState } from 'react';
import * as THREE from 'three';

/**
 * Каталогът е с пътища от корена („/catalog/…“). Когато приложението стои в подпапка (vite build --base ./), те тръгват от нея.
 * На страница, която приема само текст и картинки, моделите са в пакети packs/<име>.json (път → base64), а packs/index.json казва кой файл в кои пакети е;
 * прави ги tools/page/pack.py. Пакет се тегли чак когато нещо от него потрябва.
 */
const BASE = import.meta.env.BASE_URL, here = (path: string) => new URL(BASE + path.replace(/^\//, ''), document.baseURI).href;
const packed = import.meta.env.VITE_PACKS === '1';
let index: Record<string, string> = {};
const packs = new Map<string, Promise<Record<string, string>>>();

/** Мобилната мрежа къса връзки: три опита, с пауза между тях. */
async function json(path: string, tries = 3): Promise<Record<string, string>> {
  try {
    const r = await fetch(here(path));
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return await r.json();
  } catch (e) {
    if (tries < 2) throw e;
    await new Promise((ok) => setTimeout(ok, 1500));
    return json(path, tries - 1);
  }
}
async function pack(name: string) {
  if (!packs.has(name)) {
    const p = json(`packs/${name}.json`);
    packs.set(name, p);
    // Половин минута стига на съседните файлове; после пакетът не държи паметта на телефона
    p.finally(() => setTimeout(() => packs.delete(name), 30000)).catch(() => {});
  }
  return packs.get(name)!;
}
/** Голям файл е разделен на части в няколко пакета („worlds02 worlds03“). */
async function bytes(path: string) {
  const parts = (await Promise.all(index[path].split(' ').map(pack))).map((p) => atob(p[path]));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) for (let i = 0; i < p.length; i++) out[o++] = p.charCodeAt(i);
  return out;
}
const blobUrl = async (path: string) => URL.createObjectURL(new Blob([await bytes(path)], { type: path.endsWith('.webp') ? 'image/webp' : 'application/octet-stream' }));

/** Преди първата рамка: само списъкът на пакетите. */
export async function prepare() {
  if (BASE !== '/') THREE.DefaultLoadingManager.setURLModifier((u) => (u.startsWith('/catalog/') ? here(u) : u));
  if (!packed) return;
  index = await json('packs/index.json');
  const file = THREE.FileLoader.prototype.load, image = THREE.ImageLoader.prototype.load;
  THREE.FileLoader.prototype.load = function (this: THREE.FileLoader, url, onLoad, onProgress, onError) {
    if (!index[url]) return file.call(this, url, onLoad, onProgress, onError);
    this.manager.itemStart(url);
    bytes(url).then((b) => onLoad?.(this.responseType === 'arraybuffer' ? b.buffer : new TextDecoder().decode(b))).catch((e) => { onError?.(e); this.manager.itemError(url); }).finally(() => this.manager.itemEnd(url));
  } as typeof file;
  THREE.ImageLoader.prototype.load = function (this: THREE.ImageLoader, url, onLoad, onProgress, onError) {
    if (!index[url]) return image.call(this, url, onLoad, onProgress, onError);
    const img = document.createElement('img');
    blobUrl(url).then((u) => image.call(this, u, (i) => { onLoad?.(i); URL.revokeObjectURL(u); }, undefined, (e) => { URL.revokeObjectURL(u); onError?.(e); })).catch((e) => onError?.(e));
    return img;
  } as typeof image;
}

/** Адресът на картинка от каталога за <img>. */
export function useAsset(path: string) {
  const [src, setSrc] = useState(packed ? '' : BASE === '/' ? path : here(path));
  useEffect(() => {
    if (!packed) { setSrc(BASE === '/' ? path : here(path)); return; }
    let live = true, url = '';
    if (index[path]) blobUrl(path).then((u) => { url = u; if (live) setSrc(u); else URL.revokeObjectURL(u); }).catch(() => {});
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [path]);
  return src;
}

type Host = { claude?: { use?: (name: string) => Promise<{ save: (f: { filename: string; data: Blob }) => Promise<unknown> } | null> } };
/** Дава файл на човека. Личната страница в claude.ai не пуска обикновено теглене, има си свое. */
export async function download(blob: Blob, name: string) {
  const host = await (window as Host).claude?.use?.('downloads');
  if (host) { await host.save({ filename: name, data: blob }).catch(() => {}); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
