import { describe, expect, it } from 'vitest';
import { cityDetailAt } from './cityGround';

describe('desenho do chão de Áster', () => {
  it('emenda nas bordas: o ponto de um lado é o mesmo do outro', () => {
    let worst = 0;
    for (let i = 0; i < 200; i++) {
      const t = i / 200, a = cityDetailAt(0, t), b = cityDetailAt(1, t), c = cityDetailAt(t, 0), d = cityDetailAt(t, 1);
      for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs(a[k] - b[k]), Math.abs(c[k] - d[k]));
    }
    expect(worst).toBeLessThan(1e-6);
  });

  it('fica entre 0 e 1, e a calçada tem pedra clara e junta escura', () => {
    let lo = 1, hi = 0, joints = 0, out = 0;
    const N = 96;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const d = cityDetailAt((x + 0.5) / N, (y + 0.5) / N);
      if (d.some((v) => !(v >= 0 && v <= 1))) out++;
      lo = Math.min(lo, d[0]); hi = Math.max(hi, d[0]); if (d[0] < 0.5) joints++;
    }
    expect(out).toBe(0);
    expect(lo).toBeLessThan(0.45);
    expect(hi).toBeGreaterThan(0.85);
    expect(joints / (N * N)).toBeGreaterThan(0.03);
    expect(joints / (N * N)).toBeLessThan(0.3);
  });
});
