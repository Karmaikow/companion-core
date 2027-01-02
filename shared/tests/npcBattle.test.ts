import { describe, expect, it } from 'vitest';
import { barrier, newBattle, npcStats, sanitizeNpc, stepBattle, type Battle, type BattleDuty, type Division, type NpcMilitary, type WarMonster } from '../rules/index.ts';

const mil = (division: Division, over: Partial<NpcMilitary> = {}) => sanitizeNpc({ slug: 'abc', name: 'Abc', military: { division, ...over } })!.military!;
const team = (...ds: [Division, number][]) => ds.flatMap(([d, n]) => Array.from({ length: n }, (_, i) => ({ id: `${d}${i}`, mil: mil(d) })));
const wave = (at: number, n: number, kind: WarMonster = 'leve', level = 10) => ({ at, level, kinds: Array<WarMonster>(n).fill(kind) });
const run = (b: Battle, s: number, each?: (b: Battle) => void) => { for (let i = 0; i < s * 10 && !b.result; i++) { stepBattle(b, 0.1); each?.(b); } return b; };
const start = (units: { id: string; mil: NpcMilitary }[], waves = [wave(0, 6)], gateHp = 3000) => newBattle({ seed: 7, units, waves, gateHp, crystalHp: 2000 });

describe('batalha dos NPCs', () => {
  it('a vida sai da divisão, do nível e da patente, e pode ser fixada', () => {
    expect(npcStats(mil('infantaria')).hp).toBeGreaterThan(npcStats(mil('patrulha')).hp);
    expect(npcStats(mil('guarda', { level: 20 })).hp).toBeGreaterThan(npcStats(mil('guarda', { level: 10 })).hp);
    expect(npcStats(mil('guarda', { rank: 'capitao' })).hp).toBeGreaterThan(npcStats(mil('guarda')).hp);
    expect(npcStats(mil('guarda', { hp: 999 })).hp).toBe(999);
    expect(mil('guarda', { hp: -5 }).hp).toBe(0);
  });
  it('a mesma semente dá a mesma luta', () => {
    const go = () => JSON.stringify(run(start(team(['guarda', 3], ['patrulha', 2])), 30).fighters);
    expect(go()).toBe(go());
  });
  it('sem ninguém, o portão cai e o cristal também; com defesa, a cidade vence', () => {
    expect(run(start([], [wave(0, 8)], 1500), 600).result).toBe('derrota');
    const b = run(start(team(['guarda', 3], ['infantaria', 2], ['patrulha', 3], ['guardioes', 1], ['engenharia', 1])), 200);
    expect(b.result).toBe('vitoria'); expect(b.gate.hp).toBeGreaterThan(0);
  });
  it('quem chega a zero cai e não age mais', () => {
    const b = run(start(team(['patrulha', 1]), [wave(0, 12)]), 60), p = b.fighters[0], at = { x: p.x, z: p.z };
    expect(p.mood).toBe('caido'); stepBattle(b, 0.1); expect({ x: p.x, z: p.z }).toEqual(at);
  });
  it('ferido recua para dentro, se recupera e volta', () => {
    const b = start(team(['infantaria', 1]), [wave(300, 1)]), f = b.fighters[0];
    f.hp = f.max * 0.1; const seen = new Set<string>();
    run(b, 60, () => seen.add(f.mood));
    expect(seen).toContain('recuando'); expect(seen).toContain('curando');
    expect(f.hp / f.max).toBeGreaterThanOrEqual(0.69); expect(f.mood).toBe('posto'); expect(f.z).toBeGreaterThan(0);
  });
  it('patrulheiro não deixa encostar: cede terreno', () => {
    const b = start(team(['patrulha', 1]), [wave(0, 1, 'pesado')]), f = b.fighters[0], z = f.z;
    let low = z; run(b, 30, () => { low = Math.min(low, f.z); });
    expect(low).toBeLessThan(z - 3); expect(b.fighters[1].hp).toBeLessThan(b.fighters[1].max);
  });
  it('barreira diminui o dano no portão e engenheiro conserta', () => {
    const b = start(team(['guardioes', 5]));
    expect(barrier(b)).toBe(0.6); expect(barrier(start(team(['guarda', 2])))).toBe(0);
    const e = start(team(['engenharia', 2]), [wave(300, 1)]); e.gate.hp = 1000; run(e, 20);
    expect(e.gate.hp).toBeGreaterThan(1200); expect(e.fighters[0].mood).toBe('reparando');
  });
  it('guarda atrai a briga mesmo com outro mais perto', () => {
    const b = start(team(['guarda', 1], ['engenharia', 1]), [wave(0, 1)]), [g, e] = b.fighters;
    stepBattle(b, 0.1); const m = b.fighters[2];
    Object.assign(g, { x: 0, z: 3 }); Object.assign(e, { x: 4, z: 7 }); Object.assign(m, { x: 3, z: 7, wait: 0 });
    for (let i = 0; i < 20; i++) stepBattle(b, 0.1);
    expect(e.hp).toBe(e.max);
  });
  it('investida derruba em volta e demora a repetir; artilharia não atira de perto', () => {
    const b = start(team(['cavalaria-pesada', 1]), [wave(0, 5)]); let n = 0;
    run(b, 12, () => { n += b.events.filter((e) => e.kind === 'investida').length; });
    expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(2);
    const a = start(team(['artilharia', 1]), [wave(0, 1)]), f = a.fighters[0]; stepBattle(a, 0.1); a.gate.hp = 0;
    Object.assign(a.fighters[1], { x: f.x + 1, z: f.z, wait: 99, hp: 50 }); stepBattle(a, 0.1);
    expect(a.fighters[1].hp).toBe(50);
  });
  it('a ordem muda a linha: avançar leva para fora, recuar traz para dentro', () => {
    const far = (order: Battle['order']) => { const b = start(team(['guarda', 2]), [wave(300, 1)]); b.order = order; return run(b, 20).fighters[0].z; };
    expect(far('avancar')).toBeGreaterThan(far('defender')); expect(far('recuar')).toBeLessThan(0);
  });
  it('todas as funções aguentam uma luta sem sair do campo', () => {
    const duties: BattleDuty[] = ['segurar', 'proteger', 'reconhecer', 'bombardear', 'barreira', 'reparar', 'reforcar', 'romper'];
    const b = start(duties.map((duty, i) => ({ id: 'u' + i, mil: mil('guarda', { duty }) })), [wave(0, 10), wave(20, 6, 'distancia'), wave(30, 3, 'pesado')]);
    run(b, 200, () => { for (const f of b.fighters) { expect(Number.isFinite(f.x + f.z + f.hp)).toBe(true); expect(Math.hypot(f.x, f.z)).toBeLessThan(60); } });
  });
  it('formação: cavalaria na frente, infantaria e guarda no meio, arqueiros e magos atrás', () => {
    const b = start(team(['cavalaria', 2], ['cavalaria-pesada', 2], ['infantaria', 2], ['guarda', 2], ['patrulha', 2], ['guardioes', 2]), [wave(300, 1)]);
    const z = (id: string) => b.fighters.filter((f) => f.id.replace(/\d+$/, '') === id).map((f) => f.home.z);
    const front = Math.min(...z('cavalaria'), ...z('cavalaria-pesada')), mid = [...z('infantaria'), ...z('guarda')], back = Math.max(...z('patrulha'), ...z('guardioes'));
    expect(front).toBeGreaterThan(Math.max(...mid)); expect(Math.min(...mid)).toBeGreaterThan(back);
  });
  it('engenheiros ficam espalhados, perto das máquinas, e vêm consertar o portão', () => {
    const b = start(team(['engenharia', 3]), [wave(300, 1)]), xs = b.fighters.map((f) => f.home.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(12);
    b.gate.hp = 1000; run(b, 25); expect(b.gate.hp).toBeGreaterThan(1200);
    for (const f of b.fighters) expect(Math.abs(f.x)).toBeLessThan(5);
  });
  it('pressionado, o arqueiro recua pelo portão e segue atirando de dentro', () => {
    const b = start(team(['patrulha', 1]), [wave(0, 1, 'pesado')]), f = b.fighters[0]; let inside = false, hitFromInside = false;
    run(b, 60, () => { if (f.z < 0) { inside = true; hitFromInside ||= b.events.some((e) => e.kind === 'golpe' && e.from === f.id); } });
    expect(inside).toBe(true); expect(hitFromInside).toBe(true);
  });
  it('recuar traz arqueiros e magos para dentro também', () => {
    const b = start(team(['patrulha', 2], ['guardioes', 2]), [wave(300, 1)]); b.order = 'recuar'; run(b, 20);
    for (const f of b.fighters) expect(f.z).toBeLessThan(0);
  });
});
