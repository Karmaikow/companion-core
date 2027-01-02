import { describe, expect, it } from 'vitest';
import { CRATERS, LABYRINTH_WALLS, OUTPOST_LIST, outskirtsSolids } from '@rules';
import { MASK_SPAN, outskirtsMask } from './outskirtsGround';

describe('mapa do chão dos arredores', () => {
  const N = 512, m = outskirtsMask(N, outskirtsSolids(false), CRATERS);
  const at = (x: number, z: number, c: number) => m[(Math.floor((z / MASK_SPAN + 0.5) * N) * N + Math.floor((x / MASK_SPAN + 0.5) * N)) * 2 + c];
  it('escurece ao pé de toda parede e deixa a estrada limpa', () => {
    for (const w of LABYRINTH_WALLS) expect(at(w.x, w.z, 0)).toBeGreaterThan(180);
    for (let z = 86; z < 230; z += 3) expect(at(0, z, 0)).toBe(0);
  });
  it('marca todas as crateras e cobre todas as estruturas', () => {
    for (const c of CRATERS) expect(at(c.x, c.z, 1)).toBeGreaterThan(200);
    for (const o of OUTPOST_LIST) expect(Math.max(Math.abs(o.x), Math.abs(o.z))).toBeLessThan(MASK_SPAN / 2);
  });
});
