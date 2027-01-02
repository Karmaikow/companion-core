import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COMMAND_AURAS, GATE_IDS, npcIssues, sanitizeNpc, type NpcDef } from '../rules/index.ts';

type Raw = NpcDef & { arquivo: string; gear: { arquivo: string }[] };
const raw = JSON.parse(readFileSync(new URL('../../docs/npcs/alto-comando.json', import.meta.url), 'utf8')) as Raw[];
const url = (f: string) => `/modelos/${f}.glb`;
const list = raw.map((n) => sanitizeNpc({ ...n, model: { url: url(n.arquivo) }, gear: n.gear.map((g) => ({ ...g, url: url(g.arquivo) })) })!);

describe('fichas do Alto Comando', () => {
  it('são cinco, cada uma com a sua aura, e cada setor tem um comandante', () => {
    expect(list.map((n) => n.military!.aura).sort()).toEqual(Object.keys(COMMAND_AURAS).sort());
    expect(list.filter((n) => n.military!.rank === 'comandante').map((n) => n.military!.sector).sort()).toEqual([...GATE_IDS].sort());
    expect(list.filter((n) => n.military!.rank === 'marechal').map((n) => n.slug)).toEqual(['aurelion']);
  });
  it('nenhum texto é cortado e nada impede de ir ao jogo', () => {
    const npcs = new Set(list.map((n) => n.slug));
    list.forEach((n, i) => {
      for (const k of ['about', 'question', 'secret'] as const) expect(n.lore[k]).toBe(raw[i].lore[k]);
      expect(n.lines).toEqual(raw[i].lines); expect(n.military!.cries).toEqual(raw[i].military!.cries);
      expect(n.talk.map((t) => t.text)).toEqual(raw[i].talk.map((t) => t.text)); expect(n.relations).toEqual(raw[i].relations);
      expect(npcIssues(n, { npcs })).toEqual([]);
    });
  });
});
