import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Builder } from './builders';

/**
 * Допълнителни процедурни обекти: вази, картини, камъни, храсти, аквариум, стълби, лампи.
 * Същите правила като в builders.tsx: метри, дъното на y = 0, лицето към +z.
 */

/* ---------- общи материали ---------- */
const matCache = new Map<string, THREE.Material>();
function finishMaterial(color: string, finish = 'matte'): THREE.Material {
  const key = color + finish;
  let m = matCache.get(key);
  if (!m) {
    m =
      finish === 'glass'
        ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.04, transmission: 1, thickness: 0.02, ior: 1.5, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
        : finish === 'gloss'
          ? new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide })
          : new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide });
    matCache.set(key, m);
  }
  return m;
}

/* ---------- 3D шум за камъни и храсти ---------- */
function hash3(x: number, y: number, z: number, seed: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + seed * 19.19) * 43758.5453;
  return s - Math.floor(s);
}
function noise3(x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const f = (t: number) => t * t * (3 - 2 * t);
  const xf = f(x - xi), yf = f(y - yi), zf = f(z - zi);
  let v = 0;
  for (let dz = 0; dz < 2; dz++)
    for (let dy = 0; dy < 2; dy++)
      for (let dx = 0; dx < 2; dx++)
        v += hash3(xi + dx, yi + dy, zi + dz, seed) * (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
  return v;
}

/** Неправилна „буца“: икосфера, деформирана с шум. amp = колко е неправилна. */
function lumpGeometry(seed: number, detail = 3, amp = 0.28, freq = 1.6, flatten = 0.65) {
  // mergeVertices: общи върхове → гладки нормали (иначе всяка стена е плоска)
  const ico = new THREE.IcosahedronGeometry(1, detail);
  ico.deleteAttribute('normal');
  ico.deleteAttribute('uv');
  const g = mergeVertices(ico);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = noise3(v.x * freq, v.y * freq, v.z * freq, seed) * 0.7 + noise3(v.x * freq * 3, v.y * freq * 3, v.z * freq * 3, seed + 3) * 0.3;
    v.multiplyScalar(1 + (n - 0.5) * 2 * amp);
    v.y *= flatten;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const rand = (seed: number) => {
  let s = (seed * 9301 + 49297) % 233280 || 1;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
};

/* ---------- вази ---------- */
function lathe(profile: [number, number][], w: number, h: number) {
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * (w / 2), y * h)), 48);
}
const TALL: [number, number][] = [[0, 0], [0.55, 0], [0.6, 0.03], [0.78, 0.25], [0.8, 0.45], [0.62, 0.7], [0.36, 0.86], [0.33, 0.95], [0.4, 1], [0.35, 1]];
const ROUND: [number, number][] = [[0, 0], [0.5, 0], [0.86, 0.18], [1, 0.45], [0.9, 0.72], [0.55, 0.9], [0.46, 1], [0.41, 1]];

const vase_tall: Builder = ({ w, h, c }) => <mesh geometry={lathe(TALL, w, h)} material={finishMaterial(c.body, c.finish)} castShadow receiveShadow />;
const vase_round: Builder = ({ w, h, c }) => <mesh geometry={lathe(ROUND, w, h)} material={finishMaterial(c.body, c.finish)} castShadow receiveShadow />;

const floor_vase: Builder = ({ w, h, c, seed = 1 }) => {
  const r = rand(seed);
  const branches = useMemo(
    () =>
      Array.from({ length: 6 }, () => {
        const a = r() * Math.PI * 2, lean = 0.12 + r() * 0.25, len = h * (0.45 + r() * 0.25);
        const pts = [0, 0.33, 0.66, 1].map((t) => new THREE.Vector3(Math.cos(a) * lean * t * len * 0.6, h * 0.5 + t * len, Math.sin(a) * lean * t * len * 0.6));
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.006, 5);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [h, seed],
  );
  return (
    <group>
      <mesh geometry={lathe(TALL, w, h * 0.5)} material={finishMaterial(c.body, c.finish)} castShadow receiveShadow />
      {branches.map((g, i) => (
        <mesh key={i} geometry={g} castShadow>
          <meshStandardMaterial color={c.branch} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
};

/* ---------- картини ---------- */
const artCache = new Map<string, THREE.Texture>();
function artTexture(name: string, aspect: number): THREE.Texture {
  const key = name + aspect.toFixed(2);
  const hit = artCache.get(key);
  if (hit) return hit;
  const W = 512, H = Math.round(512 / aspect);
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const r = rand(name.length * 31 + 7);
  const lin = (stops: [number, string][], x0 = 0, y0 = 0, x1 = 0, y1 = H) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([t, col]) => gr.addColorStop(t, col));
    return gr;
  };
  switch (name) {
    case 'mist_forest': {
      g.fillStyle = lin([[0, '#c9d3d8'], [1, '#eef0ee']]);
      g.fillRect(0, 0, W, H);
      ['#5d6f6e', '#7f908d', '#a3b0ab', '#c4ccc7'].reverse().forEach((col, layer) => {
        g.fillStyle = col;
        const base = H * (0.55 + layer * 0.12);
        for (let x = -20; x < W + 20; x += 14 + r() * 18) {
          const th = H * (0.18 + r() * 0.22) * (1 - layer * 0.12);
          g.beginPath();
          g.moveTo(x - 14, base);
          g.lineTo(x, base - th);
          g.lineTo(x + 14, base);
          g.fill();
        }
        g.fillRect(0, base, W, H);
      });
      break;
    }
    case 'sunset_sea': {
      g.fillStyle = lin([[0, '#f6b26b'], [0.45, '#f4a6a0'], [0.55, '#e88d8d']]);
      g.fillRect(0, 0, W, H * 0.58);
      g.fillStyle = '#fff2c4';
      g.beginPath();
      g.arc(W * 0.62, H * 0.5, H * 0.09, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = lin([[0, '#5e7fa3'], [1, '#22385a']], 0, H * 0.58, 0, H);
      g.fillRect(0, H * 0.58, W, H);
      g.fillStyle = 'rgba(255,235,190,.55)';
      for (let i = 0; i < 40; i++) g.fillRect(W * 0.62 - (20 + r() * 80) / 2, H * 0.6 + r() * H * 0.35, 20 + r() * 80, 2);
      break;
    }
    case 'minimal_lines': {
      g.fillStyle = '#ece4d6';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#c7784f';
      g.beginPath();
      g.arc(W * 0.38, H * 0.42, Math.min(W, H) * 0.18, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#1d1e21';
      g.lineWidth = 6;
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(W * 0.6, H * 0.75, Math.min(W, H) * (0.25 + i * 0.09), Math.PI * 1.05, Math.PI * 1.75);
        g.stroke();
      }
      break;
    }
    case 'botanical': {
      g.fillStyle = '#f1ebdd';
      g.fillRect(0, 0, W, H);
      g.strokeStyle = '#46613a';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(W * 0.5, H * 0.92);
      g.bezierCurveTo(W * 0.42, H * 0.6, W * 0.6, H * 0.35, W * 0.5, H * 0.08);
      g.stroke();
      for (let i = 0; i < 14; i++) {
        const t = 0.1 + i * 0.06, y = H * (0.92 - t * 0.85), side = i % 2 ? 1 : -1;
        g.save();
        g.translate(W * (0.5 + Math.sin(t * 6) * 0.04), y);
        g.rotate(side * (0.7 + r() * 0.3));
        g.fillStyle = ['#5d7d4c', '#6f915a', '#4a6a3c'][i % 3];
        g.beginPath();
        g.ellipse(0, -H * 0.06, W * 0.035, H * 0.07, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
      break;
    }
    default: {
      // abstract_blue
      g.fillStyle = '#f2efe8';
      g.fillRect(0, 0, W, H);
      const cols = ['#1f4e79', '#3f7cb0', '#8fb8d8', '#c9a56b', '#0e2a47'];
      for (let i = 0; i < 9; i++) {
        const x = r() * W, y = r() * H, rad = (0.15 + r() * 0.35) * Math.max(W, H);
        const gr = g.createRadialGradient(x, y, 0, x, y, rad);
        gr.addColorStop(0, cols[i % cols.length] + 'cc');
        gr.addColorStop(1, cols[i % cols.length] + '00');
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
      }
      g.strokeStyle = '#c9a56b';
      g.lineWidth = 3;
      for (let i = 0; i < 4; i++) {
        g.beginPath();
        g.moveTo(r() * W, r() * H);
        g.bezierCurveTo(r() * W, r() * H, r() * W, r() * H, r() * W, r() * H);
        g.stroke();
      }
    }
  }
  // лека текстура на платното
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  artCache.set(key, t);
  return t;
}

/** Картина: size = [ширина, дебелина, височина]; закача се на стена (лицето към +z). */
const painting: Builder = ({ w, d, h, c }) => {
  const f = Math.min(w, h) * 0.045;
  const mat = c.frame === '#f2f0ea' ? Math.min(w, h) * 0.08 : 0; // бяла рамка → с паспарту
  return (
    <group position={[0, 0, -d / 2]}>
      <mesh position={[0, h / 2, d / 2]} castShadow>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={c.frame} roughness={0.45} metalness={c.frame === '#c9a56b' ? 0.6 : 0} />
      </mesh>
      {mat > 0 && (
        <mesh position={[0, h / 2, d + 0.001]}>
          <planeGeometry args={[w - 2 * f, h - 2 * f]} />
          <meshStandardMaterial color="#fbfaf6" roughness={0.9} />
        </mesh>
      )}
      <mesh position={[0, h / 2, d + 0.002]}>
        <planeGeometry args={[w - 2 * f - 2 * mat, h - 2 * f - 2 * mat]} />
        <meshStandardMaterial map={artTexture(c.art, (w - 2 * f - 2 * mat) / (h - 2 * f - 2 * mat))} roughness={0.8} />
      </mesh>
    </group>
  );
};

/* ---------- камъни ---------- */
const rocks: Builder = ({ w, d, h, c, seed = 1 }) => {
  const parts = useMemo(() => {
    const r = rand(seed);
    const n = 3 + Math.floor(r() * 3);
    return Array.from({ length: n }, (_, i) => {
      const s = h * (i === 0 ? 1 : 0.45 + r() * 0.4);
      return {
        geo: lumpGeometry(seed * 10 + i, 3, 0.3, 1.4, 0.7),
        pos: [(r() - 0.5) * (w - s), s * 0.45, (r() - 0.5) * (d - s)] as [number, number, number],
        scale: [s * (0.9 + r() * 0.5), s, s * (0.8 + r() * 0.4)] as [number, number, number],
        rot: r() * Math.PI * 2,
        tint: 0.85 + r() * 0.3,
      };
    });
  }, [w, d, h, seed]);
  return (
    <group>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={p.pos} scale={p.scale} rotation-y={p.rot} castShadow receiveShadow>
          <meshStandardMaterial color={new THREE.Color(c.body).multiplyScalar(p.tint)} roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
};

/** Поле от камъчета: един модел, много копия (instancing) с различен мащаб, завъртане и оттенък. */
const pebbles: Builder = ({ w, d, c, seed = 1 }) => {
  const ref = useRef<THREE.InstancedMesh>(null);
  const geo = useMemo(() => lumpGeometry(seed, 1, 0.2, 2, 0.45), [seed]);
  const N = Math.min(600, Math.max(40, Math.round(w * d * 260)));
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    const r = rand(seed + 5), o = new THREE.Object3D(), col = new THREE.Color();
    for (let i = 0; i < N; i++) {
      const s = 0.018 + r() * 0.03;
      o.position.set((r() - 0.5) * w, s * 0.3, (r() - 0.5) * d);
      o.rotation.set(0, r() * Math.PI * 2, 0);
      o.scale.set(s * (1 + r() * 0.6), s, s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, col.set(c.body).multiplyScalar(0.75 + r() * 0.45));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [w, d, c.body, seed, N]);
  return (
    <instancedMesh ref={ref} args={[geo, undefined, N]} castShadow receiveShadow key={N}>
      <meshStandardMaterial color="#ffffff" roughness={0.6} />
    </instancedMesh>
  );
};

/* ---------- храсти ---------- */
const bush: Builder = ({ w, d, h, c, seed = 1 }) => {
  const isGrass = c.style === 'grass';
  const blobs = useMemo(() => {
    if (isGrass) return [];
    const r = rand(seed);
    const n = 5 + Math.floor(r() * 4);
    return Array.from({ length: n }, (_, i) => {
      const s = Math.min(w, d) * (0.3 + r() * 0.15);
      return {
        geo: lumpGeometry(seed * 7 + i, 3, 0.22, 3.2, 1),
        pos: [(r() - 0.5) * (w - s * 1.6), h * (0.35 + r() * 0.3) * (i === 0 ? 1.15 : 1), (r() - 0.5) * (d - s * 1.6)] as [number, number, number],
        scale: [s, Math.min(s, h * 0.55), s] as [number, number, number],
        tint: 0.8 + r() * 0.35,
      };
    });
  }, [w, d, h, seed, isGrass]);

  const flowersRef = useRef<THREE.InstancedMesh>(null);
  const bladesRef = useRef<THREE.InstancedMesh>(null);
  const FN = c.flower ? 160 : 0;
  const BN = isGrass ? 420 : 0;
  useLayoutEffect(() => {
    const r = rand(seed + 11), o = new THREE.Object3D(), col = new THREE.Color();
    if (flowersRef.current && FN) {
      for (let i = 0; i < FN; i++) {
        const b = blobs[Math.floor(r() * blobs.length)];
        const th = r() * Math.PI * 2, ph = r() * Math.PI * 0.45;
        o.position.set(b.pos[0] + Math.sin(ph) * Math.cos(th) * b.scale[0], b.pos[1] + Math.cos(ph) * b.scale[1], b.pos[2] + Math.sin(ph) * Math.sin(th) * b.scale[2]);
        o.scale.setScalar(0.02 + r() * 0.025);
        o.updateMatrix();
        flowersRef.current.setMatrixAt(i, o.matrix);
        flowersRef.current.setColorAt(i, col.set(c.flower).multiplyScalar(0.85 + r() * 0.3));
      }
      flowersRef.current.instanceMatrix.needsUpdate = true;
    }
    if (bladesRef.current && BN) {
      for (let i = 0; i < BN; i++) {
        const a = r() * Math.PI * 2, rr = r() * 0.25;
        o.position.set(Math.cos(a) * rr * w, 0, Math.sin(a) * rr * d);
        o.rotation.set(Math.cos(a) * (0.2 + r() * 0.5), r() * Math.PI, Math.sin(a) * (0.2 + r() * 0.5));
        o.scale.set(1, h * (0.6 + r() * 0.5), 1);
        o.updateMatrix();
        bladesRef.current.setMatrixAt(i, o.matrix);
        bladesRef.current.setColorAt(i, col.set(c.leaf).multiplyScalar(0.8 + r() * 0.4));
      }
      bladesRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [blobs, FN, BN, c.flower, c.leaf, w, d, h, seed]);

  const blade = useMemo(() => {
    const g = new THREE.PlaneGeometry(0.012, 1, 1, 3);
    g.translate(0, 0.5, 0);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i)));
    return g;
  }, []);

  return (
    <group>
      {blobs.map((b, i) => (
        <mesh key={i} geometry={b.geo} position={b.pos} scale={b.scale} castShadow receiveShadow>
          <meshStandardMaterial color={new THREE.Color(c.leaf).multiplyScalar(b.tint)} roughness={0.95} />
        </mesh>
      ))}
      {FN > 0 && (
        <instancedMesh ref={flowersRef} args={[undefined, undefined, FN]} castShadow>
          <icosahedronGeometry args={[1, 1]} />
          <meshStandardMaterial color="#ffffff" roughness={0.8} />
        </instancedMesh>
      )}
      {BN > 0 && (
        <instancedMesh ref={bladesRef} args={[blade, undefined, BN]} castShadow>
          <meshStandardMaterial color="#ffffff" roughness={0.9} side={THREE.DoubleSide} />
        </instancedMesh>
      )}
    </group>
  );
};

/* ---------- аквариум ---------- */
const aquarium: Builder = ({ w, d, h, c, seed = 3 }) => {
  const stand = 0.75, tank = h - stand - 0.04;
  const r = rand(seed);
  const fish = Array.from({ length: 7 }, () => ({
    x: (r() - 0.5) * (w - 0.2), y: stand + 0.12 + r() * (tank - 0.25), z: (r() - 0.5) * (d - 0.15),
    rot: r() > 0.5 ? 0 : Math.PI, col: ['#ff7a1a', '#ffb020', '#2b7bd8', '#e8e8e8'][Math.floor(r() * 4)],
  }));
  const plants = Array.from({ length: 9 }, () => ({ x: (r() - 0.5) * (w - 0.1), z: (r() - 0.2) * (d - 0.1) * 0.6, hh: tank * (0.35 + r() * 0.5) }));
  return (
    <group>
      <mesh position={[0, stand / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, stand, d]} />
        <meshStandardMaterial color={c.body} roughness={0.5} />
      </mesh>
      <mesh position={[0, stand + tank / 2, 0]}>
        <boxGeometry args={[w, tank, d]} />
        <meshPhysicalMaterial color="#e6f2f4" roughness={0.02} transmission={1} thickness={0.01} transparent opacity={0.25} depthWrite={false} />
      </mesh>
      <mesh position={[0, stand + (tank - 0.06) / 2 + 0.04, 0]}>
        <boxGeometry args={[w - 0.02, tank - 0.08, d - 0.02]} />
        <meshStandardMaterial color="#4f9fb3" transparent opacity={0.28} roughness={0.1} depthWrite={false} />
      </mesh>
      <mesh position={[0, stand + 0.025, 0]} receiveShadow>
        <boxGeometry args={[w - 0.02, 0.05, d - 0.02]} />
        <meshStandardMaterial color="#d8c8a6" roughness={1} />
      </mesh>
      {plants.map((p, i) => (
        <mesh key={i} position={[p.x, stand + 0.05 + p.hh / 2, p.z]}>
          <coneGeometry args={[0.03, p.hh, 5]} />
          <meshStandardMaterial color={i % 2 ? '#3f8a3a' : '#5aa84a'} roughness={0.8} />
        </mesh>
      ))}
      {fish.map((f, i) => (
        <group key={i} position={[f.x, f.y, f.z]} rotation-y={f.rot}>
          <mesh scale={[0.045, 0.022, 0.012]}>
            <sphereGeometry args={[1, 12, 8]} />
            <meshStandardMaterial color={f.col} roughness={0.4} />
          </mesh>
          <mesh position={[-0.05, 0, 0]} rotation-z={Math.PI / 2} scale={[1, 1, 0.3]}>
            <coneGeometry args={[0.018, 0.03, 4]} />
            <meshStandardMaterial color={f.col} roughness={0.4} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, stand + tank + 0.02, 0]} castShadow>
        <boxGeometry args={[w, 0.04, d]} />
        <meshStandardMaterial color="#1d1e21" roughness={0.4} />
      </mesh>
    </group>
  );
};

/* ---------- стълби ---------- */
/** Права стълба: долното стъпало е към +z, качва се към -z. size = [ширина, дължина, височина]. */
const stairs: Builder = ({ w, d, h, c }) => {
  const n = Math.max(3, Math.round(h / 0.175));
  const rise = h / n, run = d / n;
  const ang = Math.atan2(h, d);
  const glass = c.rail === 'glass';
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const z = d / 2 - (i + 0.5) * run, top = (i + 1) * rise;
        return (
          <group key={i}>
            <mesh position={[0, (top - 0.04) / 2, z]} castShadow receiveShadow>
              <boxGeometry args={[w, top - 0.04, run]} />
              <meshStandardMaterial color={c.body} roughness={0.8} />
            </mesh>
            <mesh position={[0, top - 0.02, z + 0.015]} castShadow receiveShadow>
              <boxGeometry args={[w + 0.02, 0.04, run + 0.03]} />
              <meshStandardMaterial color={c.tread} roughness={0.5} />
            </mesh>
          </group>
        );
      })}
      {/* парапет от страната +x */}
      <group position={[w / 2 - 0.03, h / 2 + 0.9, 0]} rotation-x={ang}>
        {glass ? (
          <mesh position={[0, -0.45, 0]}>
            <boxGeometry args={[0.012, 0.9, Math.hypot(d, h)]} />
            <meshPhysicalMaterial color="#e3f0f2" roughness={0.03} transmission={1} transparent opacity={0.35} />
          </mesh>
        ) : (
          <mesh castShadow>
            <boxGeometry args={[0.05, 0.05, Math.hypot(d, h)]} />
            <meshStandardMaterial color={c.rail} roughness={0.4} />
          </mesh>
        )}
      </group>
      {!glass &&
        Array.from({ length: Math.max(2, Math.round(d / 0.9)) + 1 }, (_, i) => {
          const posts = Math.max(2, Math.round(d / 0.9));
          const t = i / posts, z = d / 2 - t * d, y0 = t * h;
          return (
            <mesh key={'p' + i} position={[w / 2 - 0.03, y0 + 0.45, z]} castShadow>
              <boxGeometry args={[0.035, 0.9, 0.035]} />
              <meshStandardMaterial color={c.rail} roughness={0.4} />
            </mesh>
          );
        })}
    </group>
  );
};

/* ---------- лампи ---------- */
const glow = new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffd48a', emissiveIntensity: 2.2, side: THREE.DoubleSide });

const floor_lamp: Builder = ({ w, h, c }) => (
  <group>
    <mesh position={[0, 0.01, 0]} castShadow>
      <cylinderGeometry args={[w * 0.4, w * 0.42, 0.02, 32]} />
      <meshStandardMaterial color={c.body} roughness={0.35} metalness={0.6} />
    </mesh>
    <mesh position={[0, h * 0.42, 0]} castShadow>
      <cylinderGeometry args={[0.012, 0.012, h * 0.84, 10]} />
      <meshStandardMaterial color={c.body} roughness={0.35} metalness={0.6} />
    </mesh>
    <mesh position={[0, h - 0.14, 0]} castShadow>
      <cylinderGeometry args={[w * 0.38, w * 0.5, 0.28, 32, 1, true]} />
      <meshStandardMaterial color={c.shade} roughness={0.8} side={THREE.DoubleSide} />
    </mesh>
    <mesh position={[0, h - 0.2, 0]} material={glow}>
      <sphereGeometry args={[0.04, 12, 8]} />
    </mesh>
  </group>
);

/** Висяща лампа: окачването е на y = h (таван), абажурът виси надолу. */
const pendant_lamp: Builder = ({ w, h, c }) => (
  <group>
    <mesh position={[0, h - (h - 0.2) / 2, 0]}>
      <cylinderGeometry args={[0.004, 0.004, h - 0.2, 6]} />
      <meshStandardMaterial color="#111" />
    </mesh>
    <mesh position={[0, 0.1, 0]} castShadow>
      <coneGeometry args={[w / 2, 0.2, 32, 1, true]} />
      <meshStandardMaterial color={c.body} roughness={0.4} metalness={0.3} side={THREE.DoubleSide} />
    </mesh>
    <mesh position={[0, 0.03, 0]} material={glow}>
      <sphereGeometry args={[0.045, 12, 8]} />
    </mesh>
  </group>
);

/* ---------- дърво ---------- */
const tree: Builder = ({ w, h, c, seed = 1 }) => {
  const parts = useMemo(() => {
    const r = rand(seed);
    return Array.from({ length: 7 }, (_, i) => {
      const s = (w / 2) * (i === 0 ? 0.85 : 0.45 + r() * 0.3);
      const a = r() * Math.PI * 2, rr = i === 0 ? 0 : (w / 2) * (0.35 + r() * 0.3);
      return {
        geo: lumpGeometry(seed * 13 + i, 3, 0.25, 2.6, 0.85),
        pos: [Math.cos(a) * rr, h * (0.62 + (i === 0 ? 0.08 : (r() - 0.4) * 0.2)), Math.sin(a) * rr] as [number, number, number],
        s,
        tint: 0.75 + r() * 0.4,
      };
    });
  }, [w, h, seed]);
  return (
    <group>
      <mesh position={[0, h * 0.3, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.17, h * 0.6, 10]} />
        <meshStandardMaterial color={c.bark} roughness={0.95} />
      </mesh>
      {parts.map((p, i) => (
        <mesh key={i} geometry={p.geo} position={p.pos} scale={p.s} castShadow receiveShadow>
          <meshStandardMaterial color={new THREE.Color(c.leaf).multiplyScalar(p.tint)} roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
};

export const extraBuilders: Record<string, Builder> = {
  tree,
  vase_tall, vase_round, floor_vase, painting, rocks, pebbles, bush, aquarium, stairs, floor_lamp, pendant_lamp,
};
