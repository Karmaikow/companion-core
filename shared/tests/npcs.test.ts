import { describe, it, expect } from 'vitest';
import { sanitizeNpc, npcIssues, npcChoices, npcHereUntil, alertLevel, gameTime, weatherAt, sanitizeWeather, DIVISIONS, type NpcDef } from '../rules/index';

const make = (o: object = {}) => sanitizeNpc({ slug: 'brasa', name: 'Dona Brasa', ...o })!;
const MIN = 60_000, T0 = Date.UTC(2027, 0, 1);

describe('NPCs de Áster', () => {
  it('recusa sem nome ou slug e completa o que falta', () => {
    expect(sanitizeNpc({ slug: 'x y', name: 'A' })).toBeNull();
    expect(sanitizeNpc({ slug: 'abc', name: '  ' })).toBeNull();
    const n = make();
    expect(n.place).toMatchObject({ map: 'cidade', stay: 'area', minutes: 40 });
    expect(n.military).toBeUndefined();
    expect(sanitizeNpc(n)).toEqual(n);
  });
  it('corta valores fora da faixa e chaves estranhas', () => {
    const n = make({ greeting: 'constructor', actions: { caminhar: 99, voar: 3 }, place: { x: 1e9, r: -4, weather: ['chuva', 'toString'] }, model: { url: 'javascript:alert(1)' } });
    expect(n.greeting).toBe('olha');
    expect(n.actions).toEqual({ caminhar: 5 });
    expect(n.place).toMatchObject({ x: 400, r: 1, weather: ['chuva'] });
    expect(n.model).toBeUndefined();
  });
  it('militar: a divisão dá o anel e a função, que podem ser trocados', () => {
    const e = make({ military: { division: 'engenharia' } }).military!;
    expect([e.ring, e.duty, e.sector]).toEqual([DIVISIONS.engenharia.ring, 'reparar', null]);
    expect(make({ military: { division: 'guarda', ring: 'campos', sector: 'sul' } }).military).toMatchObject({ ring: 'campos', sector: 'sul' });
  });
  it('conversa: trecho apagado vira fim, e os problemas aparecem', () => {
    const n = make({ missions: ['sumida'], talk: [{ id: 'inicio', text: 'Oi', choices: [{ text: 'E aí', next: 'nada', mission: 'primeiras-ervas' }] }, { id: 'solto', text: 'Ninguém chega aqui', choices: [] }] });
    expect(n.talk[0].choices[0].next).toBe('');
    const i = npcIssues(n, { missions: new Set(['primeiras-ervas']) });
    expect(i.find((x) => x.stop)!.text).toContain('sumida');
    expect(i.some((x) => x.text.includes('solto'))).toBe(true);
  });
  it('a pergunta especial só aparece com amizade, no primeiro trecho', () => {
    const n = make({ lore: { question: 'E essa cicatriz?', secret: 'Foi no cerco.', need: 3 }, talk: [{ id: 'a', text: 'Oi', choices: [{ text: 'Segredo', need: 5, next: 'b' }] }, { id: 'b', text: 'Hm', choices: [] }] });
    expect(npcChoices(n, 'a', 2)).toHaveLength(0);
    expect(npcChoices(n, 'a', 3).map((c) => c.text)).toEqual(['E essa cicatriz?']);
    expect(npcChoices(n, 'a', 5)).toHaveLength(2);
    expect(npcChoices(n, 'b', 9)).toHaveLength(0);
  });
  it('alerta segue a fase da guerra', () => {
    const s = { phase: 'descanso', fury: 0, gatesFallen: 0, crystal: 1 };
    expect([s, { ...s, fury: 0.5 }, { ...s, phase: 'anuncio' }, { ...s, phase: 'guerra' }, { ...s, phase: 'guerra', gatesFallen: 1 }, { ...s, phase: 'guerra', crystal: 0.1 }].map(alertLevel)).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('aparições de NPC', () => {
  const cfg = sanitizeWeather({});
  const visit = (o: object = {}): NpcDef => make({ place: { stay: 'visita', phases: ['noite'], weather: ['chuva'], minutes: 40, pause: 60, ...o } });
  /** varre 10 dias reais, de minuto em minuto, e junta as aparições */
  const runs = (n: NpcDef) => {
    const out: { from: number; to: number }[] = [];
    for (let t = T0; t < T0 + 10 * 86_400_000; t += MIN) {
      if (npcHereUntil(n, t, cfg) === null) continue;
      const last = out[out.length - 1];
      if (last && last.to === t) last.to = t + MIN; else out.push({ from: t, to: t + MIN });
    }
    return out.slice(1, -1);
  };
  it('quem mora ali está sempre à vista', () => expect(npcHereUntil(make(), T0, cfg)).toBe(Infinity));
  it('"na chuva, à noite, por 40 min": começa certo e dura 40 minutos', () => {
    const r = runs(visit());
    expect(r.length).toBeGreaterThan(2);
    for (const x of r) {
      expect(gameTime(x.from).phase).toBe('noite');
      expect(weatherAt(cfg, x.from, 'aster:cidade').kind).toBe('chuva');
      expect((x.to - x.from) / MIN).toBe(40);
    }
  });
  it('respeita a pausa, e a chance menor aparece menos', () => {
    const r = runs(visit({ weather: [], phases: [], pause: 60 }));
    for (let i = 1; i < r.length; i++) expect((r[i].from - r[i - 1].to) / MIN === 0 || (r[i].from - r[i - 1].to) / MIN >= 40).toBe(true);
    expect(runs(visit({ weather: [], chance: 0.3 })).length).toBeLessThan(runs(visit({ weather: [] })).length);
  });
  it('o que ele leva: um por osso, tamanho na faixa e só arquivo de verdade', () => {
    const g = (x: unknown) => sanitizeNpc({ slug: 'guarda', name: 'Guarda', gear: x })!.gear;
    expect(g(undefined)).toEqual([]);
    expect(g([{ kind: 'espada', url: '/e.glb' }, { kind: 'martelo', url: '/m.glb' }, { kind: 'escudo', url: '/s.glb', size: 99, flip: true }])).toEqual([
      { kind: 'espada', url: '/e.glb', size: 0.75, hold: 0.1, flip: true }, { kind: 'escudo', url: '/s.glb', size: 2.5, hold: 0.5, flip: true },
    ]);
    expect(g([{ kind: 'bazuca', url: '/x.glb' }, { kind: 'constructor', url: '/x.glb' }, { kind: 'arco', url: 'javascript:1' }, null])).toEqual([]);
  });
});
