import { describe, expect, it } from 'vitest';
import { NOISE_PERIOD, simplexPeriodic } from '../../vendor/threejs-vfx/core/fastNoise.js';

describe('ruído pronto dos efeitos', () => {
  const pts = Array.from({ length: 4000 }, (_, i) => [(i * 0.731) % 12, (i * 1.377) % 12, (i * 2.113) % 12] as const);
  it('fica na faixa do simplex original e sem tendência', () => {
    const v = pts.map(([x, y, z]) => simplexPeriodic(x, y, z));
    const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
    expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(1.05);
    expect(Math.max(...v)).toBeGreaterThan(0.7);
    expect(Math.abs(mean)).toBeLessThan(0.04);
    expect(sd).toBeGreaterThan(0.25); expect(sd).toBeLessThan(0.45);
  });
  it('emenda sem costura a cada período', () => {
    for (const [x, y, z] of pts.slice(0, 200)) {
      const v = simplexPeriodic(x, y, z);
      expect(simplexPeriodic(x + NOISE_PERIOD, y, z)).toBeCloseTo(v, 9);
      expect(simplexPeriodic(x, y - NOISE_PERIOD, z + NOISE_PERIOD)).toBeCloseTo(v, 9);
    }
  });
  it('não salta (o simplex original, com raio 0,6, tem degraus de até ~0,004)', () => {
    for (const [x, y, z] of pts) expect(Math.abs(simplexPeriodic(x + 1e-4, y, z) - simplexPeriodic(x, y, z))).toBeLessThan(6e-3);
  });
});
