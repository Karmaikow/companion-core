import { describe, expect, it } from 'vitest';
import { HUD_IDS, HUD_SIZE, defaultPos, hudPos, type HudId, type HudPos } from './hudLayout';

const clash = (a: HudId, b: HudId, pos: Partial<Record<HudId, HudPos>>, size = 1) => {
  const p = hudPos(a, pos, size), q = hudPos(b, pos, size);
  return Math.hypot(p.r - q.r, p.b - q.b) < ((HUD_SIZE[a] + HUD_SIZE[b]) / 2) * size;
};
const others = (id: HudId) => HUD_IDS.filter((x) => x !== id);

describe('pulo e escudo no celular', () => {
  it('sem ajuste da pessoa, ficam no lugar de sempre', () => {
    expect(hudPos('jump', {}, 1)).toEqual(defaultPos('jump'));
    expect(hudPos('block', {}, 1)).toEqual(defaultPos('block'));
  });
  it('habilidade arrastada para cima do pulo (o caso do celular de Didi): o pulo sai para o lado', () => {
    const pos = { s5: { r: 249, b: 91 } };
    for (const o of others('jump')) expect(clash('jump', o, pos)).toBe(false);
    for (const o of others('block')) expect(clash('block', o, pos)).toBe(false);
    const p = hudPos('jump', pos, 1), d = defaultPos('jump');
    expect(Math.hypot(p.r - d.r, p.b - d.b)).toBeLessThan(70);
  });
  it('vale para qualquer lugar perto dali e com botões maiores', () => {
    for (const size of [1, 1.4]) for (let r = 200; r <= 300; r += 20) for (let b = 30; b <= 150; b += 20) {
      const pos = { s5: { r, b } };
      for (const id of ['jump', 'block'] as const) {
        for (const o of others(id)) expect(clash(id, o, pos, size), `${id} x ${o} em ${r},${b} tamanho ${size}`).toBe(false);
        expect(hudPos(id, pos, size).b).toBeGreaterThanOrEqual((HUD_SIZE[id] * size) / 2);
      }
    }
  });
  it('lugar escolhido pela pessoa é respeitado, mesmo encostado', () => {
    const pos = { jump: { r: 249, b: 91 }, s5: { r: 249, b: 91 } };
    expect(hudPos('jump', pos, 1)).toEqual({ r: 249, b: 91 });
  });
});
