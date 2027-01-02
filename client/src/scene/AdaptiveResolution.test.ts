import { describe, expect, it } from 'vitest';
import { newControl, nextResolution, resolutionLimits } from './AdaptiveResolution';

const PHONE: [number, number] = [920, 414];

describe('resolutionLimits', () => {
  it('no computador (modo alto) nunca desenha abaixo de 1 pixel por pixel da tela', () => {
    expect(resolutionLimits(true, 1.25, false)).toEqual({ max: 1.25, min: 1 });
    expect(resolutionLimits(true, 1, false)).toEqual({ max: 1, min: 1 });
    expect(resolutionLimits(true, 3, false)).toEqual({ max: 1.75, min: 1 });
  });
  it('no celular a tela é pequena e densa: desenha bem mais que 1 ponto, nas duas qualidades', () => {
    for (const high of [true, false]) {
      const { max, min } = resolutionLimits(high, 2.8, true, ...PHONE);
      expect(min).toBeGreaterThanOrEqual(1.2);
      expect(max).toBeGreaterThanOrEqual(1.6);
      expect(max).toBeLessThanOrEqual(2);
    }
  });
  it('tela de toque grande (tablet) respeita o total de pixels e não passa da própria tela', () => {
    const t = resolutionLimits(true, 2, true, 1280, 800);
    expect(t.max * t.max * 1280 * 800).toBeLessThanOrEqual(1.6e6 + 1);
    expect(t.min).toBeLessThanOrEqual(t.max);
    expect(resolutionLimits(false, 1, true, 360, 640)).toEqual({ max: 1, min: 1 });
  });
  it('modo leve no computador continua como antes', () => {
    expect(resolutionLimits(false, 1, false)).toEqual({ max: 1, min: 0.6 });
  });
});

describe('nextResolution', () => {
  const lim = { max: 2, min: 1.25 };
  /** roda `n` janelas; `fps` diz quantos quadros o aparelho faz naquela resolução */
  const play = (fps: (dpr: number) => number, n: number, c = newControl(lim.max)) => { for (let i = 0; i < n; i++) nextResolution(c, fps(c.dpr), 0.75, lim); return c; };
  it('placa fraca: desce até segurar os quadros, sem passar do piso', () => {
    expect(play((d) => 80 / (d * d), 40).dpr).toBeLessThan(1.5);
    expect(play((d) => 20 / (d * d), 40).dpr).toBeGreaterThanOrEqual(lim.min);
  });
  it('quadros presos por outro motivo (economia de bateria a 30): não fica borrado à toa', () => {
    const c = newControl(lim.max); let low = 0;
    for (let i = 0; i < 200; i++) { nextResolution(c, 30, 0.75, lim); if (c.dpr < lim.max) low++; }
    expect(low).toBeLessThan(20);
  });
  it('uma travada solta (carregamento) não baixa', () => {
    const c = newControl(lim.max); nextResolution(c, 12, 0.75, lim); nextResolution(c, 58, 0.75, lim);
    expect(c.dpr).toBe(lim.max);
  });
  it('sobrou folga: volta a subir', () => {
    const c = play((d) => 80 / (d * d), 20), before = c.dpr;
    expect(play(() => 60, 80, c).dpr).toBeGreaterThan(before);
  });
});
