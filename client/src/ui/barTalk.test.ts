import { describe, expect, it } from 'vitest';
import { DEFAULT_CREATURES, sanitizeCreature, type CreatureDef } from '@rules';
import { creatureRumor, rumorsOf, type RumorWorld } from './barTalk';

const wolf = sanitizeCreature({ ...DEFAULT_CREATURES[0], slug: 'lobo', name: 'Lobo', biomes: [{ slug: 'prados', weight: 1 }, { slug: 'gelo', weight: 3 }, { slug: 'apagado', weight: 9 }], time: 'noite', level: [3, 6], temperament: 'agressivo' }) as CreatureDef;
const regions = { prados: 'Prados', gelo: 'Geleira' };
const world = (o: Partial<RumorWorld> = {}): RumorWorld => ({ day: '2027-01-01', state: 'normal', creatures: [wolf, ...DEFAULT_CREATURES], regions, market: ['Machado', 'Torta'], ...o });

describe('rumores do Bar', () => {
  it('diz onde, quando e o nível, e não conta o que é do Bestiário', () => {
    const t = creatureRumor(wolf, regions)!;
    expect(t).toContain('na região Geleira e Prados, e só à noite');
    expect(t).toContain('do nível 3 ao 6');
    for (const d of wolf.drops) expect(t).not.toContain(d.item);
  });
  it('criatura que não vive em nenhuma região de hoje não vira rumor', () => {
    expect(creatureRumor(wolf, {})).toBeNull();
    expect(rumorsOf(world({ creatures: [wolf], regions: {}, market: [] })).map((r) => r.id)).toEqual(['dica']);
  });
  it('o mesmo dia conta o mesmo para todos, em qualquer ordem do catálogo; outro dia muda', () => {
    const a = rumorsOf(world());
    expect(rumorsOf(world({ creatures: [...DEFAULT_CREATURES, wolf] }))).toEqual(a);
    const days = ['02', '03', '04', '05', '06'].map((d) => JSON.stringify(rumorsOf(world({ day: '2027-01-' + d }))));
    expect(new Set([JSON.stringify(a), ...days]).size).toBeGreaterThan(1);
  });
  it('no máximo três monstros, sem repetir rumor nem quem conta', () => {
    const r = rumorsOf(world({ state: 'destruida' }));
    expect(r.filter((x) => x.id.startsWith('monstro-')).length).toBeLessThanOrEqual(3);
    expect(new Set(r.map((x) => x.id)).size).toBe(r.length);
    expect(new Set(r.map((x) => x.who)).size).toBe(r.length);
  });
  it('cidade caída puxa o assunto; Mercadão vazio não é citado', () => {
    expect(rumorsOf(world({ state: 'destruida' }))[0].id).toBe('cidade');
    expect(rumorsOf(world({ market: [] })).some((r) => r.id === 'mercadao')).toBe(false);
  });
});
