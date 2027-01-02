import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { bodyBesideArms, refitArmor, type Joints } from './armorFit';

/** Corpo de 1 m em T: pernas, tronco com saia, cabeça e braços na altura 0,72. */
function body(armY: number, reach = 0.5, cape = 0): Float32Array {
  const p: number[] = [];
  const box = (x0: number, x1: number, y0: number, y1: number, z: number) => { for (let i = 0; i <= 10; i++) for (let j = 0; j <= 20; j++) for (const s of [-z, z]) p.push(x0 + (x1 - x0) * i / 10, y0 + (y1 - y0) * j / 20, s); };
  for (const s of [-1, 1]) { box(s * 0.06, s * 0.14, 0, 0.5, 0.05); box(s * 0.1, s * reach, armY - 0.03, armY + 0.03, 0.03); }
  box(-0.18, 0.18, 0.35, 0.5, 0.1); box(-0.12, 0.12, 0.5, 0.78, 0.08); box(-0.07, 0.07, 0.8, 1, 0.07);
  if (cape) box(-cape, cape, 0.15, 0.5, 0.1);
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
    const r = refitArmor(body(0.72), joints(0.34))!;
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
  it('em T, tira o ombro de perto da mão', () => {
    const j = joints(0.72); for (const [s, k] of [['l', 1], ['r', -1]] as const) { j.get('upperarm_' + s)!.x = 0.43 * k; j.get('hand_' + s)!.x = 0.47 * k; }
    const r = refitArmor(body(0.72), j)!;
    expect(r.get('upperarm_l')!.x).toBeCloseTo(0.14, 2); expect(r.get('hand_r')!.x).toBeLessThan(-0.36);
  });
  it('braço curto em T, com orelha alta e capa larga, também é braço aberto', () => {
    const r = refitArmor(body(0.75, 0.33, 0.21), joints(0.4))!;
    expect(r.get('upperarm_l')!.y).toBeCloseTo(0.75, 1); expect(r.get('hand_l')!.y).toBeCloseTo(0.75, 1);
    expect(r.get('hand_r')!.x).toBeLessThan(-0.22);
    expect(refitArmor(body(0.45, 0.33), joints(0.7))).toBeNull(); // mãos baixas: não é T
  });
  it('não mexe no que já está certo nem em braços para baixo', () => {
    expect(refitArmor(body(0.72), joints(0.7))).toBeNull();
    expect(refitArmor(body(0.4), joints(0.7))).toBeNull();
    expect(refitArmor(body(0.72), new Map())).toBeNull();
  });
  it('braços para baixo: vale o vão comprido do braço, não o da saia', () => {
    // caixas fechadas de verdade (com triângulos): pernas, tronco, placas da saia e braços caídos ao lado
    const p: number[] = [], ix: number[] = [];
    const box = (x0: number, x1: number, y0: number, y1: number, z: number) => {
      const o = p.length / 3; for (const y of [y0, y1]) for (const [x, zz] of [[x0, -z], [x1, -z], [x1, z], [x0, z]]) p.push(x, y, zz);
      for (let i = 0; i < 4; i++) { const a = o + i, b = o + (i + 1) % 4; ix.push(a, b, a + 4, b, b + 4, a + 4); }
    };
    for (let y = 0; y < 1; y += 0.02) {
      const hi = y + 0.02;
      if (y < 0.34) for (const s of [-1, 1]) box(s > 0 ? 0.06 : -0.13, s > 0 ? 0.13 : -0.06, y, hi, 0.05);
      else if (y < 0.8) box(-0.1, 0.1, y, hi, 0.07);
      else box(-0.06, 0.06, y, hi, 0.06);
      if (y > 0.3 && y < 0.34) for (const s of [-1, 1]) box(s > 0 ? 0.145 : -0.16, s > 0 ? 0.16 : -0.145, y, hi, 0.02); // placa
      if (y > 0.42 && y < 0.65) for (const s of [-1, 1]) box(s > 0 ? 0.13 : -0.2, s > 0 ? 0.2 : -0.13, y, hi, 0.03); // braço
      if (y >= 0.65 && y < 0.76) box(-0.2, 0.2, y, hi, 0.05);
    }
    const at = Float32Array.from(p), r = refitArmor(at, joints(0.35), ix)!;
    expect(r.get('upperarm_l')!.y).toBeGreaterThan(0.66); expect(r.get('upperarm_l')!.y).toBeLessThan(0.76);
    expect(r.get('hand_l')!.y).toBeGreaterThan(0.44); expect(r.get('hand_l')!.y).toBeLessThan(0.56);
    expect(r.get('hand_r')!.x).toBeLessThan(-0.12);
    const isBody = bodyBesideArms(at, ix)!; // saia ao lado e abaixo da mão é corpo; o braço não
    expect([isBody(0.09, 0.5), isBody(-0.15, 0.32), isBody(0.17, 0.5), isBody(0.15, 0.7)]).toEqual([true, true, false, false]);
    expect(refitArmor(at, joints(0.68), ix)).toBeNull();
    expect(refitArmor(at, joints(0.35))).toBeNull();
  });
});
