import { describe, expect, it } from 'vitest';
import { NPC_SPEED, npcLeg, npcLegMs, npcPoint, sanitizeNpc } from '../rules/index.ts';

const T = Date.UTC(2027, 0, 1, 12);
const npc = (slug: string, o: object = {}) => sanitizeNpc({ slug, name: slug, actions: { caminhar: 3, observar: 1 }, place: { map: 'cidade', x: 20, z: -5, r: 6 }, ...o })!;

describe('rotina dos NPCs', () => {
  it('é igual para todo mundo e muda de um NPC para outro', () => {
    const a = npc('ana');
    expect(npcLeg(a, T)).toEqual(npcLeg(npc('ana'), T));
    expect(npcLeg(a, T).to).not.toEqual(npcLeg(npc('bia'), T).to);
  });
  it('não sai da área, não dá salto entre trechos e sempre sobra tempo para a ação', () => {
    const a = npc('ana'), len = npcLegMs(a), acts = new Set<string>();
    for (let i = 0; i < 400; i++) {
      const l = npcLeg(a, T + i * len), next = npcLeg(a, T + (i + 1) * len);
      acts.add(l.act);
      expect(Math.hypot(l.to.x - 20, l.to.z + 5)).toBeLessThanOrEqual(6.001);
      expect(next.from).toEqual(l.to);
      expect(Math.hypot(l.to.x - l.from.x, l.to.z - l.from.z) / NPC_SPEED).toBeLessThan((l.end - l.start) / 1000 - 10);
      expect(npcPoint(l, l.end - 1).arrived).toBe(true);
    }
    expect([...acts].sort()).toEqual(['caminhar', 'observar']);
  });
  it('parado no lugar não sai dele, mesmo com "caminhar" marcado', () => {
    const g = npc('guarda', { place: { map: 'cidade', x: 1, z: 2, r: 30, stay: 'fixo' } });
    for (let i = 0; i < 50; i++) { const l = npcLeg(g, T + i * npcLegMs(g)); expect(l.to).toEqual({ x: 1, z: 2 }); expect(l.act).toBe('observar'); }
  });
  it('conversa só com conhecido por perto e no mesmo mapa, e vai até ele', () => {
    const talk = { actions: { conversar: 5 }, relations: [{ npc: 'bia', kind: 'amizade', line: 'Oi!' }] };
    const a = npc('ana', talk), bia = npc('bia', { place: { map: 'cidade', x: 26, z: -5, stay: 'fixo' } });
    const l = npcLeg(a, T, [a, bia]);
    expect(l.with).toBe('bia');
    expect(Math.hypot(l.to.x - 26, l.to.z + 5)).toBeCloseTo(1.3, 3);
    expect(npcLeg(a, T, [a]).with).toBeUndefined();
    expect(npcLeg(a, T, [a, npc('bia', { place: { map: 'arredores', x: 26, z: -5 } })]).act).toBe('observar');
    expect(npcLeg(a, T, [a, npc('bia', { place: { map: 'cidade', x: -50, z: 0 } })]).with).toBeUndefined();
  });
});
