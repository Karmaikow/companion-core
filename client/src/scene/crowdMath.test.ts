import { describe, expect, it } from 'vitest';
import { crowdFrame, pickFull } from './crowdMath';

describe('multidão', () => {
  const clip = { start: 10, frames: 4, seconds: 2 };
  it('dá a volta no clipe sem sair das linhas dele', () => {
    expect(crowdFrame(clip, 0)).toEqual([10, 11, 0]);
    expect(crowdFrame(clip, 0.75)).toEqual([11, 12, 0.5]);
    expect(crowdFrame(clip, 1.75)).toEqual([13, 10, 0.5]);
    expect(crowdFrame(clip, 2)).toEqual([10, 11, 0]);
    for (let t = -5; t < 50; t += 0.137) { const [a, b, k] = crowdFrame(clip, t); for (const r of [a, b]) expect(r >= 10 && r < 14).toBe(true); expect(k >= 0 && k < 1).toBe(true); }
  });
  it('corpo completo só para os mais perto, sem trocar na fronteira', () => {
    const at = (...d: number[]) => d.map((x, i) => ({ id: 'n' + i, d: x }));
    expect([...pickFull(at(3, 1, 2, 30), new Set(), 10, 2, 2)]).toEqual(['n1', 'n2']);
    expect(pickFull(at(11), new Set(['n0']), 10, 2, 8).has('n0')).toBe(true);
    expect(pickFull(at(11), new Set(), 10, 2, 8).has('n0')).toBe(false);
    expect([...pickFull(at(5, 4), new Set(['n0']), 10, 2, 1)]).toEqual(['n0']);
  });
});
