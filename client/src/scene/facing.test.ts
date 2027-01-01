import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { facingYaw } from './companionGltf';

/** Corpo de caixas com ossos soltos nos lugares dados. */
function body(size: [number, number, number], bones: Record<string, [number, number, number]>) {
  const g = new THREE.Group(), m = new THREE.Mesh(new THREE.BoxGeometry(...size)); m.position.y = size[1] / 2; g.add(m);
  for (const [name, at] of Object.entries(bones)) { const b = new THREE.Bone(); b.name = name; b.position.set(...at); g.add(b); }
  g.updateMatrixWorld(true);
  return g;
}

describe('para onde o modelo olha', () => {
  it('pessoa de braços abertos, mais larga que alta, olha para +Z', () => {
    expect(facingYaw(body([1, 0.97, 0.35], { head: [0, 0.8, 0.02], hand_l: [0.38, 0.72, 0], hand_r: [-0.38, 0.72, 0] }))).toBe(0);
  });
  it('bicho comprido segue pela cabeça ou pelo comprimento', () => {
    expect(facingYaw(body([1, 0.5, 0.3], { head: [0.4, 0.4, 0] }))).toBeCloseTo(Math.PI / 2);
    expect(facingYaw(body([1, 0.5, 0.3], {}))).toBeCloseTo(Math.PI / 2);
    expect(facingYaw(body([1, 0.5, 0.3], { head: [0.4, 0.4, 0], hand_l: [0.3, 0.1, 0.1], hand_r: [0.3, 0.1, -0.1] }))).toBeCloseTo(Math.PI / 2);
  });
});
