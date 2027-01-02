/**
 * Máquinas do Corpo de Engenheiros de Áster (docs/ENGENHARIA_DE_ASTER.md): cada uma nasce de uma função e de uma semente.
 * As peças são dados: chassi, base, arma, módulo extra, acabamento e comportamento. Função + semente bastam para guardar
 * e recriar a mesma máquina. Regra pura: o desenho fica em client/src/scene/machineBody.ts e a luta em npcBattle.ts.
 *
 * Primeira família: torreta rúnica. Números são proposta, para ajustar jogando.
 */
import type { FighterStats } from './npcBattle.ts';
import { warRng } from './war.ts';

/** Itens que já existem no jogo, com o nome que têm no Arsenal. */
export type MachineMaterial = 'pedra-de-ferro' | 'minerio-de-cobre' | 'cristal-safira';
export const MACHINE_MATERIALS: Record<MachineMaterial, { label: string }> = {
  'pedra-de-ferro': { label: 'Ferro' }, 'minerio-de-cobre': { label: 'Cobre' }, 'cristal-safira': { label: 'Cristal Safira' },
};
export type MachineStock = Record<MachineMaterial, number>;
const stock = (ferro = 0, cobre = 0, safira = 0): MachineStock => ({ 'pedra-de-ferro': ferro, 'minerio-de-cobre': cobre, 'cristal-safira': safira });
const KEYS = Object.keys(MACHINE_MATERIALS) as MachineMaterial[];

/** O que o jogador pede. Escolhe a arma; o resto sai da semente. */
export type MachinePurpose = 'rajada' | 'impacto' | 'gelo';
export type MachineChassis = 'torre' | 'casulo';
export type MachineBase = 'fixa' | 'patas';
export type MachineExtra = 'escudo' | 'placas' | 'nucleo';
export type MachineFinish = 'prata' | 'bronze' | 'madeira';
export type MachineTarget = 'guardar' | 'cacar';

interface Part { label: string; weight: number; cost: MachineStock }
export const MACHINE_PURPOSES: Record<MachinePurpose, Part & { hint: string; about: string }> = {
  rajada: { label: 'Lança-runas', hint: 'muitos tiros leves', about: 'Boa contra monstros leves; sofre contra armadura.', weight: 1, cost: stock(1, 3, 1) },
  impacto: { label: 'Canhão de impacto', hint: 'golpe em área', about: 'Acerta o grupo todo, mas demora a recarregar.', weight: 3, cost: stock(4, 2, 1) },
  gelo: { label: 'Emissor de gelo', hint: 'atrasa a horda', about: 'Pouco dano: deixa os monstros lentos.', weight: 2, cost: stock(1, 2, 2) },
};
export const MACHINE_CHASSIS: Record<MachineChassis, Part> = {
  torre: { label: 'Torre', weight: 4, cost: stock(4, 1) }, casulo: { label: 'Casulo', weight: 3, cost: stock(3, 1) },
};
/** `carries`: peso que a base aguenta */
export const MACHINE_BASES: Record<MachineBase, Part & { carries: number }> = {
  fixa: { label: 'Base fixa', weight: 0, carries: 10, cost: stock(2, 0) }, patas: { label: 'Patas articuladas', weight: 0, carries: 7, cost: stock(1, 3) },
};
export const MACHINE_EXTRAS: Record<MachineExtra, Part> = {
  escudo: { label: 'Escudo frontal', weight: 2, cost: stock(2, 0) }, placas: { label: 'Placas reforçadas', weight: 2, cost: stock(3, 0) }, nucleo: { label: 'Núcleo ampliado', weight: 1, cost: stock(0, 1, 1) },
};
export const MACHINE_FINISHES: Record<MachineFinish, string> = { prata: 'prata e safira', bronze: 'cobre rúnico', madeira: 'madeira reforçada' };
export const MACHINE_TARGETS: Record<MachineTarget, string> = { guardar: 'atira em quem está mais perto do portão', cacar: 'atira no mais forte ao alcance' };

export interface Machine {
  family: 'torreta'; purpose: MachinePurpose; seed: number;
  chassis: MachineChassis; base: MachineBase; extra: MachineExtra; finish: MachineFinish; target: MachineTarget;
  /** proporções do desenho: altura e largura (1 = padrão) e número de canos do lança-runas */
  tall: number; wide: number; barrels: number;
}

const weight = (purpose: MachinePurpose, chassis: MachineChassis, extra: MachineExtra) => MACHINE_PURPOSES[purpose].weight + MACHINE_CHASSIS[chassis].weight + MACHINE_EXTRAS[extra].weight;

/** A máquina desta semente. Só entram combinações que a base aguenta. */
export function makeMachine(purpose: MachinePurpose, seed: number): Machine {
  const s = seed >>> 0, rnd = warRng(s), fits: [MachineChassis, MachineBase, MachineExtra][] = [];
  for (const c of Object.keys(MACHINE_CHASSIS) as MachineChassis[]) for (const b of Object.keys(MACHINE_BASES) as MachineBase[]) for (const e of Object.keys(MACHINE_EXTRAS) as MachineExtra[]) if (weight(purpose, c, e) <= MACHINE_BASES[b].carries) fits.push([c, b, e]);
  const one = <T,>(list: readonly T[]): T => list[Math.floor(rnd() * list.length)];
  const [chassis, base, extra] = one(fits);
  return {
    family: 'torreta', purpose, seed: s, chassis, base, extra, finish: one(Object.keys(MACHINE_FINISHES) as MachineFinish[]), target: one(Object.keys(MACHINE_TARGETS) as MachineTarget[]),
    tall: 0.92 + rnd() * 0.2, wide: 0.92 + rnd() * 0.18, barrels: 2 + Math.floor(rnd() * 3),
  };
}
/** Recria a máquina guardada (só função e semente valem; o resto é refeito). null = não é uma máquina conhecida. */
export function loadMachine(saved: unknown): Machine | null {
  const m = (saved ?? {}) as Partial<Machine>;
  return typeof m.purpose === 'string' && Object.hasOwn(MACHINE_PURPOSES, m.purpose) && Number.isInteger(m.seed) && m.seed! >= 0 && m.seed! <= 0xffffffff ? makeMachine(m.purpose, m.seed!) : null;
}
export const machineWeight = (m: Machine) => weight(m.purpose, m.chassis, m.extra);

export function machineCost(m: Machine): MachineStock {
  const out = stock();
  for (const p of [MACHINE_PURPOSES[m.purpose], MACHINE_CHASSIS[m.chassis], MACHINE_BASES[m.base], MACHINE_EXTRAS[m.extra]]) for (const k of KEYS) out[k] += p.cost[k];
  return out;
}
/** O que falta para pagar; vazio = dá. */
export const machineMissing = (m: Machine, have: MachineStock): MachineMaterial[] => { const c = machineCost(m); return KEYS.filter((k) => have[k] < c[k]); };
/** Segundos de montagem com um engenheiro. */
export const machineSeconds = (m: Machine) => 6 + machineWeight(m);

const ARMS: Record<MachinePurpose, { atk: number; every: number; range: number }> = { rajada: { atk: 15, every: 0.7, range: 11 }, impacto: { atk: 46, every: 2.8, range: 12 }, gelo: { atk: 12, every: 1.8, range: 9 } };
export function machineStats(m: Machine, level: number): FighterStats {
  const a = ARMS[m.purpose], k = 1 + 0.08 * (level - 1);
  const hp = (m.chassis === 'torre' ? 300 : 240) * (m.base === 'fixa' ? 1.2 : 1) * (m.extra === 'placas' ? 1.35 : 1), def = (m.chassis === 'casulo' ? 24 : 16) + (m.extra === 'escudo' ? 12 : 0);
  return { hp: Math.round(hp * k), atk: Math.round(a.atk * k), def: Math.round(def * k), range: a.range * (m.extra === 'nucleo' ? 1.2 : 1), every: a.every, speed: m.base === 'patas' ? 1.3 : 0 };
}
/** O que volta depois da batalha: inteira devolve tudo, danificada 60%, destruída só um quarto e sem o cristal. */
export function machineSalvage(m: Machine, life: number): MachineStock {
  const c = machineCost(m), k = life >= 0.6 ? 1 : life > 0 ? 0.6 : 0.25;
  return { 'pedra-de-ferro': Math.floor(c['pedra-de-ferro'] * k), 'minerio-de-cobre': Math.floor(c['minerio-de-cobre'] * k), 'cristal-safira': life > 0 ? Math.floor(c['cristal-safira'] * k) : 0 };
}
