import { describe, expect, it } from 'vitest';
import { FIGHT_LINGER_MS, HUD_START, nextHud, type HudInput } from './hudMode';
import { HUD_IDS, HUD_SIZE, defaultPos } from './hudLayout';

const calm: HudInput = { now: 100_000, enemies: [], focus: null, lastAct: -1e9, node: null };
const foe = (over = {}) => ({ key: 'a', name: 'Lobo', level: 3, hp: 1, dist: 5, hostile: true, ...over });

describe('tela que se adapta (passeio, coleta, luta)', () => {
  it('sem nada por perto é passeio', () => expect(nextHud(HUD_START, calm).mode).toBe('passeio'));
  it('recurso ao alcance vira coleta, e guarda qual é', () => {
    const h = nextHud(HUD_START, { ...calm, node: 'n1' });
    expect([h.mode, h.node]).toEqual(['coleta', 'n1']);
  });
  it('monstro bravo por perto vira luta na hora, mesmo ao lado de um recurso', () => {
    const h = nextHud(HUD_START, { ...calm, node: 'n1', enemies: [foe()] });
    expect([h.mode, h.target?.name]).toEqual(['luta', 'Lobo']);
  });
  it('monstro bravo longe não conta', () => expect(nextHud(HUD_START, { ...calm, enemies: [foe({ dist: 30 })] }).mode).toBe('passeio'));
  it('monstro manso perto mostra a luta, mas não tira o botão de coletar', () => {
    const tame = foe({ hostile: false });
    expect(nextHud(HUD_START, { ...calm, enemies: [tame] }).mode).toBe('luta');
    expect(nextHud(HUD_START, { ...calm, enemies: [tame], node: 'n1' }).mode).toBe('coleta');
  });
  it('alvo travado e golpe recente contam como luta', () => {
    expect(nextHud(HUD_START, { ...calm, enemies: [foe({ dist: 20, hostile: false })], focus: 'a' }).mode).toBe('luta');
    expect(nextHud(HUD_START, { ...calm, lastAct: calm.now - 500 }).mode).toBe('luta');
  });
  it('a luta não pisca: só sai depois de um tempo sem motivo', () => {
    const inFight = nextHud(HUD_START, { ...calm, enemies: [foe()] });
    expect(nextHud(inFight, { ...calm, now: calm.now + FIGHT_LINGER_MS - 100 }).mode).toBe('luta');
    expect(nextHud(inFight, { ...calm, now: calm.now + FIGHT_LINGER_MS + 100 }).mode).toBe('passeio');
  });
  it('o alvo mostrado é o travado; sem ele, o bravo mais perto; caído não aparece', () => {
    const list = [foe({ key: 'a', dist: 6 }), foe({ key: 'b', name: 'Urso', dist: 3 }), foe({ key: 'c', name: 'Caído', dist: 1, hp: 0 })];
    expect(nextHud(HUD_START, { ...calm, enemies: list }).target?.name).toBe('Urso');
    expect(nextHud(HUD_START, { ...calm, enemies: list, focus: 'a' }).target?.name).toBe('Lobo');
  });
});

describe('posição padrão dos botões', () => {
  it.each([[667, 331], [740, 360], [844, 390], [932, 430]])('na tela %i×%i ninguém encosta, sai da tela ou cobre o mapa', (w, h) => {
    const at = HUD_IDS.map((id) => ({ id, s: HUD_SIZE[id], ...defaultPos(id, h) }));
    for (const a of at) {
      expect(a.r - a.s / 2, a.id).toBeGreaterThanOrEqual(4);
      expect(a.b - a.s / 2, a.id).toBeGreaterThanOrEqual(4);
      expect(h - a.b - a.s / 2, a.id + ' x mapa').toBeGreaterThanOrEqual(84);
      expect(w - a.r - a.s / 2, a.id + ' x joystick').toBeGreaterThan(w * 0.38);
      for (const b of at) if (a.id < b.id) expect(Math.hypot(a.r - b.r, a.b - b.b), `${a.id} e ${b.id}`).toBeGreaterThanOrEqual((a.s + b.s) / 2 + 3);
    }
  });
});
