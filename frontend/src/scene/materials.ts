import * as THREE from 'three';
import { getMaterial } from '../materials/library';

/**
 * Материали на сградата. Подовете, терасите и плотовете идват от catalog/materials.json
 * (виж materials/library.ts). Тук са само общите материали на стени, стъкло и врати.
 */

/** UV на ShapeGeometry/ExtrudeGeometry са в метри, затова библиотеката сама слага repeat = 1 / tile_m. */
export const floorMaterial = (id?: string) => getMaterial(id);

export const wallMaterials = {
  exterior: new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.95 }),
  interior: new THREE.MeshStandardMaterial({ color: '#efece5', roughness: 0.9 }),
};

export const glassMaterial = new THREE.MeshPhysicalMaterial({
  color: '#dfeef7',
  metalness: 0,
  roughness: 0.03,
  transmission: 0.92,
  thickness: 0.01,
  ior: 1.5,
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
});

export const skirtingMaterial = new THREE.MeshPhysicalMaterial({ color: '#f4f2ed', roughness: 0.45, clearcoat: 0.2 });

export const frameMaterial = new THREE.MeshStandardMaterial({ color: '#3b3f45', roughness: 0.4, metalness: 0.5 });

export const groundMaterial = (ground: string) =>
  new THREE.MeshStandardMaterial({
    color: ground === 'gravel' ? '#b7b2a6' : ground === 'soil' ? '#6d5038' : ground === 'sand' ? '#dcc596' : '#5d8a3a',
    roughness: 1,
  });
