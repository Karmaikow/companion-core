import { describe, expect, it } from 'vitest';
import {
  CRATERS, GATE_IDS, LABYRINTH_BARRIERS, LABYRINTH_NOOKS, LABYRINTH_PILLARS, LABYRINTH_R, LABYRINTH_SLOTS, LABYRINTH_WALLS, MOAT_OUT, OUTPOSTS, OUTPOST_LIST, OUT_ARRIVAL, ROAD_W,
  outskirtsSolids, outskirtsWalk, roadDistance, sectorPoint,
} from '../rules/index.ts';

const outside = GATE_IDS.map((g) => sectorPoint(g, 114, 0)), gate = GATE_IDS.map((g) => sectorPoint(g, 84, 0));

describe('Labirinto Prismático', () => {
  it('as paredes ficam entre o fosso e as trincheiras e não invadem as avenidas', () => {
    for (const w of LABYRINTH_WALLS) { const r = Math.hypot(w.x, w.z); expect(r).toBeGreaterThan(MOAT_OUT[1] + 2); expect(r).toBeLessThan(LABYRINTH_R); expect(w.len).toBeGreaterThan(1.5); }
    for (const s of outskirtsSolids(false)) if (Math.hypot(s.x, s.z) < LABYRINTH_R) expect(roadDistance(s.x, s.z) - s.r).toBeGreaterThan(ROAD_W - 0.3);
  });
  it('na paz a avenida é reta; na guerra só resta o zigue-zague, que é bem mais longo mas sempre existe', () => {
    GATE_IDS.forEach((_, i) => {
      const [calm] = outskirtsWalk(false, gate[i], [outside[i]]), [war] = outskirtsWalk(true, gate[i], [outside[i]], 0.9);
      expect(calm).toBeLessThan(35); expect(war).toBeGreaterThan(calm * 2); expect(war).toBeLessThan(200);
    });
  });
  it('dá para chegar a todo beco, todo lugar de máquina e ao canto de apoio', () => {
    const spots = [...LABYRINTH_NOOKS, ...LABYRINTH_SLOTS, ...OUTPOST_LIST.filter((o) => o.kind === 'oficina' || o.kind === 'enfermaria').map((o) => { const r = Math.hypot(o.x, o.z), k = (r - 3.5) / r; return { x: o.x * k, z: o.z * k }; })];
    for (const war of [false, true]) for (const d of outskirtsWalk(war, outside[0], spots, 0.4)) expect(d).toBeLessThan(900);
  });
  it('as barreiras fecham a avenida inteira', () => {
    expect(LABYRINTH_BARRIERS).toHaveLength(12);
    for (const b of LABYRINTH_BARRIERS) expect(b.len / 2).toBeGreaterThan(ROAD_W);
    expect(LABYRINTH_PILLARS.length).toBeGreaterThan(60);
  });
});

describe('estruturas dos arredores', () => {
  it('todos os setores têm as mesmas peças, fora da estrada, das crateras e da chegada', () => {
    const kinds = (g: string) => OUTPOST_LIST.filter((o) => o.gate === g && o.kind !== 'oficina' && o.kind !== 'enfermaria').map((o) => o.kind).sort().join();
    for (const g of GATE_IDS) expect(kinds(g)).toBe(kinds('norte'));
    expect(new Set(OUTPOST_LIST.map((o) => o.kind)).size).toBe(Object.keys(OUTPOSTS).length);
    for (const o of OUTPOST_LIST) {
      expect(roadDistance(o.x, o.z)).toBeGreaterThan(ROAD_W); expect(Math.hypot(o.x - OUT_ARRIVAL.x, o.z - OUT_ARRIVAL.z)).toBeGreaterThan(14);
      if (o.kind !== 'parapeito') for (const c of CRATERS) expect(Math.hypot(c.x - o.x, c.z - o.z)).toBeGreaterThan(c.r);
    }
  });
  it('nenhuma estrutura fica em cima de outra', () => {
    for (const a of OUTPOST_LIST) for (const b of OUTPOST_LIST) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z), a.kind + b.kind).toBeGreaterThan(Math.min(OUTPOSTS[a.kind].w, OUTPOSTS[a.kind].d) / 2 + Math.min(OUTPOSTS[b.kind].w, OUTPOSTS[b.kind].d) / 2);
  });
});
