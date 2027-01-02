import { expect, it } from 'vitest';
import { tailFan } from './foxTails';

it('o leque abre para os dois lados por igual e não dá a volta no corpo', () => {
  expect(tailFan(1)).toEqual([0]);
  for (let n = 2; n <= 9; n++) {
    const f = tailFan(n);
    expect(f).toHaveLength(n); expect(f[0]).toBeCloseTo(-f[n - 1]); expect(f[n - 1]).toBeLessThan(1.5);
    for (let i = 1; i < n; i++) expect(f[i] - f[i - 1]).toBeGreaterThan(0.3);
  }
});
