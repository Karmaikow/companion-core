import { describe, expect, it } from 'vitest';
import {
  ASTER_GATE, CHUNK, DEFAULT_CREATURES, GATE_IDS, REFUGE_BIOME, SPAWN_SAFE, WORLD_FALLBACK_BIOMES, WORLD_SEED,
  chunkSpawns, makeCompanionWorld, sanitizeCityLayout, spawnBlocked,
} from '../rules/index.ts';

describe('portais com chão seguro', () => {
  const cw = makeCompanionWorld(WORLD_SEED, [REFUGE_BIOME, ...WORLD_FALLBACK_BIOMES.slice(1)]);
  const biomeAt = (x: number, z: number) => cw.biomes[cw.regionAt(x, z).site.biome].slug;
  it('nenhuma criatura nasce perto do Refúgio nem da Estrada para Áster, de dia ou de noite', () => {
    let total = 0;
    for (const night of [false, true]) for (let cx = -18; cx <= 6; cx++) for (let cz = -18; cz <= 6; cz++) {
      for (const s of chunkSpawns(cw.seed + 17, cx, cz, CHUNK, DEFAULT_CREATURES, biomeAt, (x, z) => spawnBlocked(cw, x, z), night, 1)) {
        total++;
        // o bando se espalha até 3,4 m do líder
        expect(Math.hypot(s.x, s.z)).toBeGreaterThan(SPAWN_SAFE.home - 3.5);
        expect(Math.hypot(s.x - ASTER_GATE.x, s.z - ASTER_GATE.z)).toBeGreaterThan(SPAWN_SAFE.aster - 3.5);
      }
    }
    expect(total).toBeGreaterThan(200); // o resto do mundo continua povoado
  });
});

describe('portões de Áster', () => {
  it('portão esquecido no centro não vira saída; os quatro da muralha continuam', () => {
    const l = sanitizeCityLayout({ markers: [
      { id: 'a', kind: 'portao', name: 'Portão', x: 0, z: 0 }, { id: 'b', kind: 'portao', name: 'Portão', x: 0, z: 0, gate: 'norte' },
      { id: 's', kind: 'portao', name: 'Portão Sul', x: 0, z: 60, gate: 'sul' }, { id: 'c', kind: 'cristal', name: 'Cristal', x: 0, z: 0 },
    ] });
    const gates = l.markers.filter((m) => m.kind === 'portao');
    expect(gates.map((g) => g.gate).sort()).toEqual([...GATE_IDS].sort());
    expect(gates.every((g) => Math.hypot(g.x, g.z) > 20)).toBe(true);
    expect(l.markers.some((m) => m.kind === 'cristal')).toBe(true);
  });
});
