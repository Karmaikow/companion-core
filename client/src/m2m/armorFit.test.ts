import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { refitOpenArms, type Joints } from './armorFit';

/** Corpo de 1 m em T: pernas, tronco com saia, cabeça e braços na altura 0,72. */
function body(armY: number): Float32Array {
  const p: number[] = [];
  const box = (x0: number, x1: number, y0: number, y1: number, z: number) => { for (let i = 0; i <= 10; i++) for (let j = 0; j <= 20; j++) for (const s of [-z, z]) p.push(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * j / 20, s); };
  for (const s of [-1, 1]) { box(s * 0.06, s * 0.14, 0, 0.5, 0.05); box(s * 0.1, s * 0.5, armY - 0.03, armY + 0.03, 0.03); }
  box(-0.18, 0.18, 0.35, 0.5, 0.1); box(-0.12, 0.12, 0.5, 0.78, 0.08); box(-0.07, 0.07, 0.8, 1, 0.07);
  return Float32Array.from(p);
}
const joints = (shoulder: number): Joints => {
  const m: Joints = new Map();
  for (const [s, k] of [['l', 1], ['r', -1]] as const) {
    m.set('upperarm_' + s, new Vector3(0.04 * k, shoulder, 0)); m.set('hand_' + s, new Vector3(0.38 * k, 0.6, 0));
    m.set('foot_' + s, new Vector3(0.1 * k, 0.07, 0)); m.set('index_01_' + s, new Vector3(0.42 * k, 0.64, 0));
  }
  return m;
};

describe('encaixe em armadura de braços abertos', () => {
  it('tira os ombros da saia e põe na altura do braço', () => {
    const r = refitOpenArms(body(0.72), joints(0.34))!;
    for (const [s, k] of [['l', 1], ['r', -1]] as const) {
      expect(r.get('upperarm_' + s)!.y).toBeCloseTo(0.72, 1);
      expect(r.get('upperarm_' + s)!.x * k).toBeCloseTo(0.14, 2);
      expect(r.get('hand_' + s)!.x * k).toBeGreaterThan(0.33);
      expect(r.get('index_01_' + s)!.x * k).toBeGreaterThan(r.get('hand_' + s)!.x * k);
      expect(r.get('calf_' + s)!.x * k).toBeCloseTo(0.1, 1);
    }
    expect(r.get('thigh_l')!.y).toBeGreaterThan(0.4);
    expect(r.get('pelvis')!.y).toBeLessThan(r.get('spine_01')!.y);
    expect(r.get('neck_01')!.y).toBeGreaterThan(0.72);
  });
  it('não mexe no que já está certo nem em braços para baixo', () => {
    expect(refitOpenArms(body(0.72), joints(0.7))).toBeNull();
    expect(refitOpenArms(body(0.4), joints(0.7))).toBeNull();
    expect(refitOpenArms(body(0.72), new Map())).toBeNull();
  });
});
