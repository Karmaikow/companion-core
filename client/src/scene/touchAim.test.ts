import { describe, expect, it } from 'vitest';
import { stickYaw, touchAim } from './touchAim';

const me = { x: 10, z: -4 };
const at = (deg: number, d: number, key = '') => { const a = (deg * Math.PI) / 180; return { x: me.x + Math.sin(a) * d, z: me.z + Math.cos(a) * d, r: 0.5, key }; };
const deg = (a: number) => Math.round((a * 180) / Math.PI);

describe('mira no toque', () => {
  it('direcional: frente é para onde a câmera olha e a direita é a direita da tela', () => {
    expect(stickYaw({ x: 0, y: 1, on: true }, 0)).toBeCloseTo(0);
    expect(deg(stickYaw({ x: 1, y: 0, on: true }, 0)!)).toBe(-90); // olhando para +Z, a direita é -X
    expect(stickYaw({ x: 0.05, y: 0, on: true }, 0)).toBeNull();
    expect(stickYaw({ x: 1, y: 0, on: false }, 0)).toBeNull();
  });
  it('solto: mira no mais perto, em qualquer direção', () => {
    for (const a of [0, 45, 90, 135, -135, -90, -45]) expect(deg(touchAim(me, null, [at(a, 5), at(a + 100, 9)], 16)!.yaw)).toBe(a);
  });
  it('solto: o monstro travado pela pessoa vem primeiro', () => {
    expect(touchAim(me, null, [at(0, 3, 'a'), at(90, 8, 'b')], 16, 'b')!.target!.key).toBe('b');
  });
  it('direcional inclinado manda, e o monstro perto dessa direção puxa a mira', () => {
    const list = [at(0, 2), at(100, 8)];
    expect(deg(touchAim(me, Math.PI / 2, list, 16)!.yaw)).toBe(100);
    expect(deg(touchAim(me, -Math.PI / 2, list, 16)!.yaw)).toBe(-90);
  });
  it('ignora quem caiu e quem está longe; sem nada, não muda a direção', () => {
    expect(touchAim(me, null, [{ ...at(0, 3), r: -1 }, at(0, 30)], 16)).toBeNull();
  });
});
