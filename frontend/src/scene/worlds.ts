import * as THREE from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import type { WorldName } from '../types/plan';
import site from '../data/citypark.json';

/** turn = допълнително завъртане, за да е хубавата гледка откъм двора */
/** Истински 360° снимки от Poly Haven (CC0). u = къде по ширина е слънцето; земя = линеен цвят на тревата/пясъка в снимката. */
export const PANO: Record<WorldName, { u: number; turn?: number; /** ползва снимката на друг свят */ sky?: WorldName; ground: [number, number, number] }> = {
  suburb: { u: 0.5996, turn: 0.3, ground: [0.087, 0.132, 0.034] },
  city: { u: 0.5996, ground: [0.234, 0.196, 0.142] },
  beach: { u: 0.6006, ground: [0.58, 0.459, 0.376] },
  mountain: { u: 0.5996, ground: [0.162, 0.161, 0.075] },
  forest: { u: 0.5996, ground: [0.09, 0.112, 0.041] },
  field: { u: 0.5996, ground: [0.213, 0.171, 0.057] },
  // само небето е от плажа; слънцето в снимката е завъртяно зад сградата. Земята, сградите и градът са в CityPark.tsx
  citypark: { u: 0.6006, turn: -0.21, sky: 'beach', ground: [0.2, 0.2, 0.16] },
};
export const skyOf = (w: WorldName) => PANO[w].sky ?? w;
export const DEFAULT_HOUR = 15;

/** Светлините, за които е снет City Park. */
export type Light = 'day' | 'noon' | 'gold' | 'night';
export const lightOf = (hour: number): Light => (hour >= 19.75 ? 'night' : hour >= 17.6 ? 'gold' : hour >= 13.4 ? 'noon' : 'day');

/** След 19:45 лампите светят сами. */
export const isNight = (hour: number) => hour >= 19.75;
const MOON = new THREE.Color('#8ea6d6');

/** Истинското слънце над Варна в началото на септември, лятно часово време; осите са на плана на апартамента в City Park. */
function varna(hour: number) {
  const st = hour - 3 + 27.878 / 15, H = ((st - 12) * Math.PI) / 12, d = (8 * Math.PI) / 180, f = (43.2193 * Math.PI) / 180;
  const E = -Math.cos(d) * Math.sin(H), N = Math.sin(d) * Math.cos(f) - Math.cos(d) * Math.sin(f) * Math.cos(H), y = Math.max(0.06, Math.sin(f) * Math.sin(d) + Math.cos(f) * Math.cos(d) * Math.cos(H));
  return new THREE.Vector3(E * site.u[0] + N * site.u[1], y, E * site.v[0] + N * site.v[1]).normalize();
}

export function sunAt(hour: number, world?: WorldName) {
  const f = (hour - 6) / 14, az = Math.PI * f, real = world === 'citypark' ? varna(hour) : null, el = real ? Math.asin(real.y) : Math.max(0.06, Math.sin(Math.PI * f) * 1.1), s = Math.sin(el);
  const dir = real ?? new THREE.Vector3(-Math.cos(az) * Math.cos(el), s, 0.47 * Math.cos(el) + 0.2).normalize();
  const color = new THREE.Color(real ? '#ffb680' : '#ff9a50').lerp(new THREE.Color('#fff1de'), Math.min(1, s * (real ? 2 : 1.4)));
  /** power: сила на слънцето (W/m² в условни единици); day: колко е светло небето */
  const night = Math.min(1, Math.max(0, (hour - 19.4) / 1.2)); // слънцето залязва, луната е слаба и висока
  if (night) { dir.y += night * 0.7; dir.normalize(); color.lerp(MOON, night); }
  return { dir, s, color, night, power: 4.6 * Math.min(1, s * 1.6) * (1 - night) + (real ? 0.04 : 0.16) * night, day: (0.12 + 0.88 * Math.min(1, s * 1.5)) * (1 - night) + (real ? 0.012 : 0.032) * night };
}
/** Завъртане на снимката, така че слънцето в нея да е там, откъдето идват сенките в 15:00. */
export const shiftOf = (w: WorldName) => {
  const d = sunAt(DEFAULT_HOUR).dir;
  return Math.atan2(d.z, d.x) / (2 * Math.PI) + 0.5 - PANO[w].u + (PANO[w].turn ?? 0);
};

export interface Sky { env: THREE.DataTexture; low: Float32Array }
const cache = new Map<WorldName, Promise<Sky>>();
/** Зарежда HDR снимката, завърта я и прави малкото ѝ копие 64×32 за изчисляване на светлината. */
export function loadSky(world: WorldName): Promise<Sky> {
  let p = cache.get(world);
  if (!p) {
    p = new RGBELoader().setDataType(THREE.FloatType).loadAsync(`/catalog/worlds/${skyOf(world)}.hdr`).then((t) => {
      const { width: W, height: H } = t.image, src = t.image.data as unknown as Float32Array, k = Math.round((((shiftOf(world) % 1) + 1) % 1) * W);
      const px = new Float32Array(src.length), low = new Float32Array(64 * 32 * 3), S = W / 64;
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const a = (y * W + ((x - k + W) % W)) * 4, b = (y * W + x) * 4;
          // слънцето е отделна светлина; тук остава само небето
          const m = Math.max(src[a], src[a + 1], src[a + 2]), q = m > 4 ? 4 / m : 1, l = (Math.floor(y / S) * 64 + Math.floor(x / S)) * 3;
          const g = src[a] * 0.3 + src[a + 1] * 0.6 + src[a + 2] * 0.1; // тревата свети в стаята по-слабо зелена
          for (let c = 0; c < 3; c++) { px[b + c] = src[a + c] * q; low[l + c] += ((y > H / 2 ? src[a + c] * 0.45 + g * 0.55 : src[a + c]) * q) / (S * S); }
          px[b + 3] = 1;
        }
      t.dispose();
      const half = new Uint16Array(px.length);
      for (let i = 0; i < px.length; i++) half[i] = THREE.DataUtils.toHalfFloat(px[i]);
      const env = new THREE.DataTexture(half, W, H, THREE.RGBAFormat, THREE.HalfFloatType, THREE.EquirectangularReflectionMapping);
      env.minFilter = env.magFilter = THREE.LinearFilter;
      env.wrapS = THREE.RepeatWrapping;
      env.flipY = true;
      env.needsUpdate = true;
      return { env, low };
    });
    cache.set(world, p);
  }
  return p;
}
