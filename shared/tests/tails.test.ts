import { describe, expect, it } from 'vitest';
import { DEFAULT_WAR, MAX_TAILS, TAIL_STAGES, newBattle, sanitizeNpc, stepBattle, tailPower, tailsAt, warLengthSec } from '../rules/index.ts';

const mil = (aura: string) => sanitizeNpc({ slug: 'abc', name: 'Abc', military: { division: 'comando', rank: 'comandante', aura, weapon: 'arco', duty: 'reconhecer' } } as never)!.military!;

describe('caudas de Shiori', () => {
  it('começa com uma, só cresce e chega a nove antes do fim da guerra', () => {
    const len = warLengthSec(DEFAULT_WAR); let last = 1;
    expect(tailsAt(0, len)).toBe(1); expect(tailsAt(-5, len)).toBe(1); expect(tailsAt(NaN, len)).toBe(1); expect(tailsAt(10, 0)).toBe(1);
    for (let t = 0; t <= len; t += 10) { const n = tailsAt(t, len); expect(n - last === 0 || n - last === 1).toBe(true); last = n; }
    expect(last).toBe(MAX_TAILS); expect(tailsAt(len * 0.5, len)).toBeLessThan(MAX_TAILS); expect(tailsAt(len * 9, len)).toBe(MAX_TAILS);
    expect(TAIL_STAGES).toHaveLength(MAX_TAILS);
  });
  it('cada cauda dá um pouco mais de ataque', () => {
    expect(tailPower(undefined)).toBe(1); expect(tailPower(1)).toBe(1); expect(tailPower(9)).toBeCloseTo(1.32); expect(tailPower(99)).toBe(tailPower(9));
  });
  it('na batalha crescem uma a uma, avisam, e param quando ela cai; ninguém mais tem', () => {
    const b = newBattle({ seed: 3, units: [{ id: 's', mil: mil('horizonte') }, { id: 'e', mil: mil('inverno') }], waves: [{ at: 999, level: 1, kinds: ['leve'] }], gateHp: 100, length: 100 }), seen: number[] = [];
    const go = (s: number) => { for (let i = 0; i < s * 10; i++) { stepBattle(b, 0.1); for (const e of b.events) if (e.kind === 'cauda') seen.push(e.tails); } };
    expect(b.fighters.map((f) => f.tails)).toEqual([1, undefined]);
    go(45); const at = b.fighters[0].tails!; expect(at).toBeGreaterThan(3);
    b.fighters[0].hp = 0; go(20); expect(b.fighters[0].tails).toBe(at);
    b.fighters[0].hp = 1; go(45); expect(seen).toEqual([2, 3, 4, 5, 6, 7, 8, 9]);
  });
});
