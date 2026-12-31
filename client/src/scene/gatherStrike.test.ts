import { describe, expect, it } from 'vitest';
import { crossed, findStrike, gatherAct, sway } from './gatherStrike';

// alturas medidas no jogo (mão direita, uma volta de cada animação)
const chop = [0.63, 0.67, 0.69, 0.7, 0.71, 0.72, 0.73, 0.74, 0.75, 0.74, 0.69, 0.52, 0.48, 0.48, 0.48, 0.49, 0.51, 0.55, 0.59];
const harvest = [0.38, 0.41, 0.43, 0.44, 0.45, 0.44, 0.42, 0.36, 0.28, 0.2, 0.17, 0.17, 0.18, 0.17, 0.15, 0.15, 0.22, 0.28, 0.29, 0.33];

describe('golpe da coleta', () => {
  it('machado: acerta quando a mão chega embaixo', () => {
    const s = findStrike(chop, 0.95)!;
    expect(s.kind).toBe('golpe');
    expect(s.at).toBeCloseTo((12 / 19) * 0.95, 2);
  });
  it('planta: o instante é o puxão, quando a mão começa a subir', () => {
    const s = findStrike(harvest, 2.5)!;
    expect(s.kind).toBe('puxao');
    expect(s.at).toBeCloseTo((16 / 20) * 2.5, 2);
  });
  it('acha o golpe mesmo quando a descida atravessa a emenda da volta', () => {
    const turned = [...chop.slice(11), ...chop.slice(0, 11)];
    expect(findStrike(turned, 0.95)).toEqual({ at: expect.closeTo((1 / 19) * 0.95, 2), kind: 'golpe' });
  });
  it('mão parada ou medida inválida: não há golpe', () => {
    expect(findStrike([0.5, 0.5, 0.51, 0.5], 1)).toBeNull();
    expect(findStrike([], 1)).toBeNull();
    expect(findStrike(chop, 0)).toBeNull();
    expect(findStrike([0.1, NaN, 0.4, 0.2], 1)).toBeNull();
  });
  it('um golpe por volta, seja qual for o fps', () => {
    for (const dt of [1 / 144, 1 / 60, 1 / 20, 0.3]) {
      let hits = 0, prev = -1;
      for (let t = 0; t < 9.5; t += dt) { const now = t % 0.95; if (crossed(prev, now, 0.6)) hits++; prev = now; }
      expect(hits).toBe(10);
    }
  });
  it('o balanço começa parado, morre sozinho e não passa do limite', () => {
    expect(sway(0)).toBe(0); expect(sway(1)).toBe(0); expect(sway(-1)).toBe(0);
    for (let t = 0; t < 1; t += 0.01) expect(Math.abs(sway(t))).toBeLessThanOrEqual(1);
  });
  it('só machado e picareta golpeiam; foice, cinzel e mão colhem', () => {
    expect(gatherAct('madeira', 'faca')).toBe('gather');
    expect(gatherAct('madeira', 'machado')).toBe('chop');
    expect(gatherAct('gema', 'cinzel')).toBe('gather');
    expect(gatherAct('minerio', 'picareta')).toBe('mine');
    expect(gatherAct('planta', 'faca')).toBe('gather');
    expect(gatherAct('caca', null)).toBe('pickup');
  });
});
