import { describe, expect, it } from 'vitest';
import {
  MACHINE_BASES, MACHINE_LIMIT, battleSalvage, loadMachine, machineBlock, machineCost, machineMissing, machineSalvage, machineStats, machineWeight, makeMachine, newBattle, npcStats, orderMachine, sanitizeNpc, stepBattle,
  type Battle, type CommandAura, type Division, type MachinePurpose, type MachineStock, type NpcMilitary,
} from '../rules/index.ts';

const P: MachinePurpose[] = ['rajada', 'impacto', 'gelo'], RICH: MachineStock = { 'pedra-de-ferro': 99, 'minerio-de-cobre': 99, 'cristal-safira': 99 };
const mil = (division: Division, over: Partial<NpcMilitary> = {}) => sanitizeNpc({ slug: 'abc', name: 'Abc', military: { division, ...over } })!.military!;
const lead = (aura: CommandAura, over: Partial<NpcMilitary> = {}) => mil('comando', { rank: 'comandante', aura, ...over });
const start = (units: NpcMilitary[], foes = 1, at = 999, stock = RICH) => newBattle({ seed: 5, units: units.map((m, i) => ({ id: 'u' + i, mil: m })), waves: [{ at, level: 10, kinds: Array(foes).fill('leve') }], gateHp: 3000, crystalHp: 3000, stock });
const run = (b: Battle, s: number) => { for (let i = 0; i < s * 10; i++) stepBattle(b, 0.1); return b; };
const mac = (b: Battle) => b.fighters.find((f) => f.machine)!;

describe('máquinas de engenharia', () => {
  it('a semente recria a mesma máquina; outra semente varia', () => {
    for (const p of P) { const m = makeMachine(p, 42); expect(makeMachine(p, 42)).toEqual(m); expect(loadMachine(JSON.parse(JSON.stringify(m)))).toEqual(m); }
    expect(new Set(Array.from({ length: 40 }, (_, i) => JSON.stringify({ ...makeMachine('rajada', i), seed: 0 }))).size).toBeGreaterThan(20);
  });
  it('guardada não vale o que foi mexido à mão', () => {
    const m = makeMachine('gelo', 7);
    expect(loadMachine({ ...m, tall: 99, extra: 'canhão' })).toEqual(m);
    for (const bad of [null, {}, { purpose: 'laser', seed: 1 }, { purpose: 'gelo', seed: -1 }, { purpose: 'gelo', seed: 1.5 }, { purpose: 'constructor', seed: 1 }]) expect(loadMachine(bad)).toBeNull();
  });
  it('a base sempre aguenta o peso, e a função escolhida é respeitada', () => {
    for (const p of P) for (let i = 0; i < 300; i++) { const m = makeMachine(p, i * 7919); expect(m.purpose).toBe(p); expect(machineWeight(m)).toBeLessThanOrEqual(MACHINE_BASES[m.base].carries); expect(machineStats(m, 10).hp).toBeGreaterThan(0); }
  });
  it('sem material, sem engenheiro ou no limite, não monta nem gasta', () => {
    const m = makeMachine('impacto', 1), poor = { ...machineCost(m), 'cristal-safira': 0 };
    expect(machineMissing(m, poor)).toEqual(['cristal-safira']);
    const a = start([mil('engenharia')], 1, 999, poor); expect(orderMachine(a, m)).toBe(false); expect(a.stock).toEqual(poor);
    const g = start([mil('guarda')]); expect(orderMachine(g, m)).toBe(false); expect(machineBlock(g, m)).toContain('engenheiro');
    const b = start([mil('engenharia')]); for (let i = 0; i < 6; i++) orderMachine(b, m);
    expect(b.fighters.filter((f) => f.machine)).toHaveLength(MACHINE_LIMIT);
    expect(b.stock['cristal-safira']).toBe(99 - MACHINE_LIMIT * machineCost(m)['cristal-safira']);
  });
  it('o engenheiro monta no campo; sem ele a obra para', () => {
    const b = start([mil('engenharia')]); orderMachine(b, makeMachine('rajada', 3)); const t = mac(b);
    run(b, 6); const half = t.built!; expect(half).toBeGreaterThan(0); expect(half).toBeLessThan(1);
    b.fighters[0].hp = 0; run(b, 10); expect(t.built).toBe(half);
    b.fighters[0].hp = b.fighters[0].max; run(b, 20); expect(t.built).toBe(1); expect(t.hp).toBeCloseTo(t.max, 0);
  });
  it('só atira depois de pronta; o gelo atrasa', () => {
    const b = start([mil('engenharia', { level: 1 })], 3, 30); orderMachine(b, makeMachine('gelo', 3)); run(b, 25);
    expect(mac(b).built).toBe(1); expect(mac(b).struck).toBe(-99);
    let slow = false; for (let i = 0; i < 300; i++) { stepBattle(b, 0.1); slow ||= b.fighters.some((f) => f.side === 'horda' && f.slow > 0); }
    expect(mac(b).struck).toBeGreaterThan(30); expect(slow).toBe(true);
  });
  it('recuperação: inteira volta toda, destruída perde o cristal', () => {
    const m = makeMachine('rajada', 9), c = machineCost(m);
    expect(machineSalvage(m, 1)).toEqual(c); expect(machineSalvage(m, 0)['cristal-safira']).toBe(0);
    expect(machineSalvage(m, 0.3)['pedra-de-ferro']).toBeLessThan(c['pedra-de-ferro']);
    const b = start([mil('engenharia')]); orderMachine(b, m); run(b, 2); expect(battleSalvage(b)).toEqual(c); // obra parada também volta
    mac(b).hp = 0; expect(battleSalvage(b)).toEqual(machineSalvage(m, 0));
  });
  it('a horda ataca a máquina, e a mesma semente dá a mesma luta', () => {
    const go = () => { const b = start([mil('engenharia'), mil('guarda')], 14, 5); for (const [i, p] of P.entries()) orderMachine(b, makeMachine(p, i)); return run(b, 60); };
    const a = go(); expect(a.fighters.some((f) => f.machine && f.hp < f.max)).toBe(true); expect(JSON.stringify(a.fighters)).toBe(JSON.stringify(go().fighters));
  });
});

describe('aura do Alto Comando', () => {
  it('só quem comanda tem aura', () => {
    expect(mil('guarda', { aura: 'farol' }).aura).toBeNull(); expect(lead('farol').aura).toBe('farol');
    expect(sanitizeNpc({ slug: 'abc', name: 'Abc', military: { rank: 'marechal', aura: 'constructor' } })!.military!.aura).toBeNull();
  });
  it('o alcance do comandante vem da arma', () => {
    expect(npcStats(lead('horizonte', { weapon: 'arco' })).range).toBeGreaterThan(9); expect(npcStats(lead('inverno', { weapon: 'magia' })).range).toBeGreaterThan(9); expect(npcStats(lead('montanha', { weapon: 'maca' })).range).toBeLessThan(3);
  });
  it('engenho monta mais rápido', () => {
    const t = (us: NpcMilitary[]) => { const b = start(us); orderMachine(b, makeMachine('impacto', 2)); let n = 0; while (mac(b).built! < 1 && n++ < 600) stepBattle(b, 0.1); return n; };
    expect(t([mil('engenharia'), lead('engenho', { duty: 'proteger' })])).toBeLessThan(t([mil('engenharia'), lead('montanha', { duty: 'proteger' })]));
  });
  it('farol cura quem está perto e não quem está longe; inverno atrasa a horda', () => {
    const b = start([lead('farol', { duty: 'proteger' }), mil('guarda', { retreatAt: 0 })]), g = b.fighters[1]; g.hp = 100; run(b, 5); expect(g.hp).toBeGreaterThan(105);
    g.hp = 100; g.home = { x: 60, z: 3 }; g.x = 60; run(b, 5); expect(g.hp).toBe(100);
    const walked = (a: CommandAura) => { const k = start([lead(a, { duty: 'barreira', weapon: 'magia' })], 1, 0); stepBattle(k, 0.1); const m = k.fighters[1]; Object.assign(k.fighters[0], { atk: 0 }); Object.assign(m, { x: 0, z: 5 }); const z = m.z; k.fighters[0].x = 0; k.fighters[0].z = -2.5; run(k, 1); return z - m.z; };
    expect(walked('inverno')).toBeLessThan(walked('montanha') * 0.8);
  });
});
