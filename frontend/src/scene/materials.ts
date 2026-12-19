import * as THREE from 'three';

/**
 * Материали на сградата. v0.1 ползва текстури, нарисувани в canvas.
 * v0.4: тук се сменят с PBR текстури (color/normal/roughness) от ambientCG / Poly Haven,
 * без промени в останалия код: всички части искат материал по име.
 */

function canvasTexture(draw: (g: CanvasRenderingContext2D, s: number) => void, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const tileTexture = canvasTexture((g, s) => {
  g.fillStyle = '#dcd8cf';
  g.fillRect(0, 0, s, s);
  g.strokeStyle = '#b7b0a4';
  g.lineWidth = 4;
  g.strokeRect(0, 0, s, s);
});

const woodTexture = canvasTexture((g, s) => {
  const cols = ['#c79c6d', '#bd9161', '#cfa778', '#b88a5a', '#c59a69'];
  for (let i = 0; i < 5; i++) {
    g.fillStyle = cols[i];
    g.fillRect(0, (i * s) / 5, s, s / 5);
    g.fillStyle = 'rgba(80,50,20,.35)';
    g.fillRect(0, (i * s) / 5, s, 2);
    g.fillRect((i * 97) % s, (i * s) / 5, 2, s / 5);
  }
});

/** Повторение в метри: колко метра покрива едно копие на текстурата. */
const FLOOR_TEXTURES: Record<string, { tex: THREE.Texture; meters: number }> = {
  wood: { tex: woodTexture, meters: 1 },
  tile: { tex: tileTexture, meters: 0.5 },
  terrace: { tex: tileTexture, meters: 0.6 },
};

const cache = new Map<string, THREE.Material>();

/** UV на ShapeGeometry/ExtrudeGeometry са в метри, затова repeat = 1 / размер на плочката. */
export function floorMaterial(kind = 'wood'): THREE.Material {
  const key = 'floor:' + kind;
  if (!cache.has(key)) {
    const def = FLOOR_TEXTURES[kind] ?? FLOOR_TEXTURES.wood;
    const tex = def.tex.clone();
    tex.needsUpdate = true;
    tex.repeat.set(1 / def.meters, 1 / def.meters);
    cache.set(key, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 }));
  }
  return cache.get(key)!;
}

export const wallMaterials = {
  exterior: new THREE.MeshStandardMaterial({ color: '#f1ece3', roughness: 0.9 }),
  interior: new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.9 }),
};

export const doorMaterial = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.6 });

export const glassMaterial = new THREE.MeshStandardMaterial({
  color: '#9cc7e6',
  transparent: true,
  opacity: 0.35,
  roughness: 0.05,
  metalness: 0.1,
  depthWrite: false,
});

export const groundMaterial = (ground: string) =>
  new THREE.MeshStandardMaterial({
    color: ground === 'gravel' ? '#b7b2a6' : ground === 'soil' ? '#7a5d42' : '#6e9a48',
    roughness: 1,
  });
