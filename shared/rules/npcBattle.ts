/**
 * A batalha dos NPCs da Defesa de Áster: vida, golpes e como cada função se comporta. Regra pura, sem rede e sem relógio:
 * quem chama passa o tempo, e o sorteio sai da semente, então todo aparelho vê a mesma luta (ver GUERRA_DE_ASTER.md).
 *
 * Ninguém controla NPC um a um: cada um obedece à função da ficha (`duty`) e à ordem geral (`BattleOrder`), que um dia é
 * do Marechal. Comandantes têm aura (npcs.ts) e os engenheiros montam máquinas (machines.ts). Quem chega a zero cai ferido: sai da luta, mas não morre. Números são proposta, para ajustar jogando.
 */
import { mitigate } from './creatures.ts';
import { MACHINE_MATERIALS, machineCost, machineMissing, machineSalvage, machineSeconds, machineStats, type Machine, type MachineMaterial, type MachineStock } from './machines.ts';
import { COMMAND_AURAS, RANKS, type CommandAura, type Division, type NpcMilitary } from './npcs.ts';
import { growsTails, tailPower, tailsAt } from './tails.ts';
import { CRYSTAL_BASE_HP, warRng, type WarMonster } from './war.ts';

export interface FighterStats { hp: number; atk: number; def: number; /** alcance (m) */ range: number; /** s entre golpes */ every: number; /** m/s */ speed: number }

const DIVISION_STATS: Record<Division, FighterStats> = {
  guarda: { hp: 340, atk: 20, def: 24, range: 1.7, every: 1.4, speed: 2 },
  infantaria: { hp: 440, atk: 28, def: 28, range: 1.9, every: 2, speed: 1.7 },
  patrulha: { hp: 190, atk: 24, def: 10, range: 15, every: 1.6, speed: 2.5 },
  artilharia: { hp: 180, atk: 38, def: 8, range: 17, every: 4, speed: 1.5 },
  guardioes: { hp: 200, atk: 20, def: 12, range: 9, every: 2.2, speed: 1.8 },
  engenharia: { hp: 230, atk: 12, def: 14, range: 1.7, every: 1.8, speed: 2 },
  cavalaria: { hp: 300, atk: 26, def: 18, range: 1.9, every: 1.3, speed: 3.4 },
  'cavalaria-pesada': { hp: 420, atk: 34, def: 26, range: 2, every: 1.9, speed: 2.4 },
  comando: { hp: 650, atk: 34, def: 28, range: 2, every: 1.4, speed: 2.2 },
};
/** Atributos de um militar: a divisão dá a base, +8% por nível (como as criaturas) e +6% por patente acima de Recruta. */
export function npcStats(m: NpcMilitary): FighterStats {
  const b = DIVISION_STATS[m.division], k = (1 + 0.08 * (m.level - 1)) * (1 + 0.06 * RANKS[m.rank].order);
  // no Alto Comando cada um luta do seu jeito: o alcance vem da arma
  const range = m.division === 'comando' ? (m.weapon === 'arco' ? 15 : m.weapon === 'magia' || m.weapon === 'cajado' || m.weapon === 'varinha' ? 10 : b.range) : b.range;
  return { ...b, range, hp: m.hp || Math.round(b.hp * k), atk: Math.round(b.atk * k), def: Math.round((b.def + (m.shield ? 8 : 0)) * k) };
}
const MONSTER_STATS: Record<WarMonster, FighterStats> = {
  leve: { hp: 130, atk: 16, def: 8, range: 1.5, every: 1.3, speed: 2.1 },
  pesado: { hp: 480, atk: 34, def: 20, range: 2, every: 2.4, speed: 1.2 },
  distancia: { hp: 120, atk: 18, def: 6, range: 9, every: 2.2, speed: 1.6 },
};
export function monsterStats(kind: WarMonster, level: number): FighterStats {
  const b = MONSTER_STATS[kind], k = 1 + 0.08 * (level - 1);
  return { ...b, hp: Math.round(b.hp * k), atk: Math.round(b.atk * k), def: Math.round(b.def * k) };
}

/** A ordem geral: `avancar` leva a linha para fora do portão, `recuar` traz todos para dentro. */
export type BattleOrder = 'defender' | 'avancar' | 'recuar';
export const BATTLE_ORDERS: Record<BattleOrder, string> = { defender: 'Defender', avancar: 'Avançar', recuar: 'Recuar' };
/** O que o lutador está fazendo (o que se lê na tela). */
export type FighterMood = 'posto' | 'andando' | 'lutando' | 'protegendo' | 'recuando' | 'curando' | 'reparando' | 'barreira' | 'investida' | 'montando' | 'caido';
export const MOOD_LABEL: Record<FighterMood, string> = {
  posto: 'no posto', andando: 'indo ao posto', lutando: 'lutando', protegendo: 'protegendo um ferido', recuando: 'recuando', curando: 'se recuperando',
  reparando: 'consertando o portão', barreira: 'mantendo a barreira', investida: 'na investida', montando: 'montando uma máquina', caido: 'caído',
};

export interface Fighter extends FighterStats {
  id: string; side: 'aster' | 'horda'; x: number; z: number; yaw: number; max: number;
  mood: FighterMood; moving: boolean;
  /** s até poder golpear, até poder investir e atordoado */
  wait: number; charge: number; stun: number;
  /** momento do último golpe (s da batalha) */
  struck: number;
  home: { x: number; z: number };
  /** s que ainda fica lento (gelo) */
  slow: number;
  /** máquina de engenharia e quanto dela já está montado (0 a 1) */
  machine?: Machine; built?: number;
  /** caudas de Shiori e há quanto tempo está de pé nesta batalha (s) */
  tails?: number; stood?: number;
  mil?: NpcMilitary; kind?: WarMonster;
}
export type BattleEvent =
  | { kind: 'golpe'; from: string; to: string; damage: number; far: boolean }
  | { kind: 'queda'; id: string } | { kind: 'investida'; id: string } | { kind: 'grito'; id: string; text: string }
  | { kind: 'horda'; index: number } | { kind: 'portao' } | { kind: 'montada'; id: string } | { kind: 'cauda'; id: string; tails: number };
/** O portão fica em (0, 0); +z é para fora, de onde a horda vem; a muralha é a linha z = 0. */
export interface Battle {
  /** quanto se espera que dure (s): dá o ritmo das caudas */
  length: number;
  t: number; order: BattleOrder; fighters: Fighter[];
  gate: { hp: number; max: number }; crystal: { hp: number; max: number; z: number };
  /** materiais que os engenheiros têm para montar máquinas */
  stock: MachineStock;
  waves: { at: number; kinds: WarMonster[]; level: number }[]; next: number;
  /** o que aconteceu no último passo */
  events: BattleEvent[]; rnd: () => number; result: 'vitoria' | 'derrota' | null;
}

const LIGHT_HEAL = 0.006;
/** s que a última horda costuma levar para cair */
const LAST_WAVE = 45;
/** monstro a esta distância faz o apoio recuar, e só volta quando ele está mais longe que a segunda (m) */
const SAFE_R = 4.2, SAFE_BACK = 6.5;
const GATE_HALF = 2.2, REST_Z = -6, TAUNT_R = 7, AGGRO_R = 6;
/** cada guardião tira 30% do dano do portão, até 60% */
const BARRIER = 0.3, BARRIER_MAX = 0.6, BARRIER_R = 9;
/** conserto por engenheiro: fração da vida do portão por segundo */
const REPAIR = 0.006, CHARGE_EVERY = 9, CHARGE_R = 13, REST_HEAL = 0.04;
/** quanto da vida cheia faz o ferido voltar ao posto */
const BACK_AT = 0.7;

/** máquinas de pé ao mesmo tempo, onde cabem, quem está perto o bastante para montar e o conserto por segundo */
export const MACHINE_LIMIT = 3;
const SLOTS = [{ x: -5.2, z: 4.6 }, { x: 5.2, z: 4.6 }, { x: -9, z: 3.8 }, { x: 9, z: 3.8 }], BUILD_R = 1.5, MACHINE_REPAIR = 0.02, FREEZE = 2.5;
/** com quanto da vida a máquina já nasce no chão da obra */
const FRAME_HP = 0.25;

/**
 * Posto de cada função: linha (z) e largura entre vizinhos. De fora para dentro: cavalaria, infantaria, guarda e, atrás,
 * arqueiros e magos. Engenheiros se espalham pelos lados, junto das máquinas (pedido de Didi, 2027-01-02).
 */
const LINE: Record<NpcMilitary['duty'], { z: number; gap: number }> = {
  reforcar: { z: 8.6, gap: 3 }, romper: { z: 8.6, gap: 2.4 }, proteger: { z: 6.8, gap: 2.2 }, segurar: { z: 5.2, gap: 1.7 },
  reconhecer: { z: 3.4, gap: 2.4 }, barreira: { z: 1.7, gap: 2 }, reparar: { z: 3.8, gap: 6.5 }, bombardear: { z: -4, gap: 2.5 },
};

export function newBattle(opts: { seed: number; units: readonly { id: string; mil: NpcMilitary }[]; waves: Battle['waves']; gateHp: number; crystalHp?: number; stock?: MachineStock; length?: number }): Battle {
  const seats = new Map<string, number>(), total = new Map<string, number>();
  for (const u of opts.units) total.set(u.mil.duty, (total.get(u.mil.duty) ?? 0) + 1);
  const fighters = opts.units.map(({ id, mil }): Fighter => {
    const i = seats.get(mil.duty) ?? 0, l = LINE[mil.duty], per = 8, row = Math.floor(i / per), inRow = Math.min(per, total.get(mil.duty)! - row * per);
    seats.set(mil.duty, i + 1);
    const home = { x: (i % per - (inRow - 1) / 2) * l.gap, z: l.z + row * 1.5 * Math.sign(l.z) };
    const s = npcStats(mil);
    return { ...s, id, side: 'aster', max: s.hp, ...home, yaw: 0, mood: 'posto', moving: false, wait: 0, charge: 0, stun: 0, slow: 0, struck: -99, home, mil, ...(growsTails(mil) ? { tails: 1, stood: 0 } : {}) };
  });
  const crystal = opts.crystalHp ?? CRYSTAL_BASE_HP;
  return { length: opts.length ?? Math.max(0, ...opts.waves.map((w) => w.at)) + LAST_WAVE, t: 0, order: 'defender', fighters, gate: { hp: opts.gateHp, max: opts.gateHp }, crystal: { hp: crystal, max: crystal, z: -16 }, stock: { 'pedra-de-ferro': 0, 'minerio-de-cobre': 0, 'cristal-safira': 0, ...opts.stock }, waves: [...opts.waves], next: 0, events: [], rnd: warRng(opts.seed), result: null };
}

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (f: { x: number; z: number }, list: readonly Fighter[], r = Infinity): Fighter | null => {
  let best: Fighter | null = null, d = r;
  for (const o of list) { const k = dist(f, o); if (k < d) { d = k; best = o; } }
  return best;
};

/** Um passo da batalha (`dt` em s; usar passos iguais, ~0,1). Altera e devolve a mesma batalha. */
export function stepBattle(b: Battle, dt: number): Battle {
  b.events = [];
  if (b.result) return b;
  b.t += dt;
  while (b.next < b.waves.length && b.t >= b.waves[b.next].at) {
    const w = b.waves[b.next], i = b.next++;
    w.kinds.forEach((kind, k) => {
      const s = monsterStats(kind, w.level), x = (b.rnd() - 0.5) * 22, z = 26 + b.rnd() * 9;
      b.fighters.push({ ...s, id: `m${i}-${k}`, side: 'horda', max: s.hp, x, z, yaw: Math.PI, mood: 'andando', moving: true, wait: b.rnd(), charge: 0, stun: 0, slow: 0, struck: -99, home: { x: 0, z: 0 }, kind });
    });
    b.events.push({ kind: 'horda', index: i });
  }
  const aster = b.fighters.filter((f) => f.side === 'aster' && f.hp > 0), horde = b.fighters.filter((f) => f.side === 'horda' && f.hp > 0);
  const lead = aster.filter((f) => f.mil?.aura);
  for (const f of b.fighters) {
    const ally = f.side === 'aster' && f.hp > 0, swift = ally ? (under(lead, f, 'horizonte') ? 1.2 : 1) * (f.machine && under(lead, f, 'engenho') ? 1.15 : 1) : 1;
    if (ally && !f.machine && under(lead, f, 'farol')) f.hp = Math.min(f.max, f.hp + f.max * LIGHT_HEAL * dt);
    if (ally && f.tails) { f.stood! += dt; const n = tailsAt(f.stood!, b.length); if (n > f.tails) { f.tails = n; b.events.push({ kind: 'cauda', id: f.id, tails: n }); } }
    f.slow = Math.max(0, f.slow - dt);
    f.wait = Math.max(0, f.wait - dt * swift); f.charge = Math.max(0, f.charge - dt); f.stun = Math.max(0, f.stun - dt); f.moving = false;
    if (f.hp <= 0 || f.stun > 0) continue;
    if (f.machine) turret(b, f, horde, dt); else if (f.side === 'aster') soldier(b, f, aster, horde, dt); else monster(b, f, aster, under(lead, f, 'inverno') ? dt * 0.7 : dt, dt);
  }
  // ninguém ocupa o lugar do outro
  const live = b.fighters.filter((f) => f.hp > 0);
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const p = live[i], q = live[j], dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), want = 0.9;
    if (d >= want) continue;
    const ux = d > 1e-3 ? dx / d : 1, uz = d > 1e-3 ? dz / d : 0, push = (want - d) * 0.25;
    for (const [o, s] of [[p, -1], [q, 1]] as const) { const was = o.z; o.x += ux * push * s; o.z += uz * push * s; if (was > 0 !== o.z > 0) o.z = was; }
  }
  // base fixa não sai do lugar com o empurrão
  for (const f of live) if (f.machine && !f.speed) { f.x = f.home.x; f.z = f.home.z; }
  if (b.crystal.hp <= 0) b.result = 'derrota';
  else if (b.next >= b.waves.length && !b.fighters.some((f) => f.side === 'horda' && f.hp > 0)) b.result = 'vitoria';
  if (b.result) for (const f of live) { f.moving = false; f.mood = 'posto'; }
  return b;
}

/** Anda até o ponto; para trocar de lado da muralha, passa pelo portão. Devolve se chegou. */
function walk(f: Fighter, to: { x: number; z: number }, dt: number, stop = 0.15, speed = f.speed): boolean {
  let tx = to.x, tz = to.z, end = stop;
  if ((f.z > 0) !== (tz > 0) && Math.abs(f.x) > GATE_HALF * 0.6) { tx = Math.sign(f.x) * GATE_HALF * 0.3; tz = f.z > 0 ? 0.6 : -0.6; end = 0; }
  const dx = tx - f.x, dz = tz - f.z, d = Math.hypot(dx, dz);
  if (d <= Math.max(end, 1e-3)) return end === stop;
  const s = Math.min(d, speed * dt);
  f.x += (dx / d) * s; f.z += (dz / d) * s; f.yaw = Math.atan2(dx, dz); f.moving = true;
  return false;
}
function hurt(b: Battle, from: Fighter, to: Fighter, mult = 1) {
  const lead = b.fighters.filter((f) => f.hp > 0 && f.mil?.aura);
  const power = from.side === 'aster' && under(lead, from, 'farol') ? 1.15 : 1, guard = to.side === 'aster' ? (under(lead, to, 'montanha') ? 0.85 : 1) * (under(lead, to, 'farol') ? 0.9 : 1) : 1;
  const damage = Math.max(1, Math.round(mitigate(from.atk * mult * power * tailPower(from.tails), to.def) * guard * (0.9 + b.rnd() * 0.2)));
  to.hp = Math.max(0, to.hp - damage);
  b.events.push({ kind: 'golpe', from: from.id, to: to.id, damage, far: from.range > 3 });
  if (to.hp <= 0) { to.mood = 'caido'; to.moving = false; b.events.push({ kind: 'queda', id: to.id }); }
}
/** Está dentro desta aura de alguém do Alto Comando que ainda está de pé? */
const under = (lead: readonly Fighter[], f: Fighter, aura: CommandAura) => lead.some((l) => l.hp > 0 && l.mil?.aura === aura && dist(l, f) <= COMMAND_AURAS[aura].r);

/** O que impede de montar agora, ou null. */
export function machineBlock(b: Battle, m: Machine): string | null {
  const mine = b.fighters.filter((f) => f.machine && f.hp > 0);
  if (b.result) return 'A batalha acabou.';
  if (!b.fighters.some((f) => f.hp > 0 && f.mil?.duty === 'reparar')) return 'Nenhum engenheiro de pé.';
  if (mine.length >= MACHINE_LIMIT) return `Limite de ${MACHINE_LIMIT} máquinas de pé.`;
  const miss = machineMissing(m, b.stock);
  return miss.length ? `Falta ${miss.map((k: MachineMaterial) => MACHINE_MATERIALS[k].label).join(' e ')}.` : null;
}
/** Encomenda: gasta os materiais e deixa a obra no primeiro lugar livre. Os engenheiros montam. Devolve se começou. */
export function orderMachine(b: Battle, m: Machine): boolean {
  if (machineBlock(b, m)) return false;
  const slot = SLOTS.find((s) => !b.fighters.some((f) => f.machine && f.hp > 0 && f.home.x === s.x && f.home.z === s.z));
  if (!slot) return false;
  const cost = machineCost(m), s = machineStats(m, Math.max(...b.fighters.filter((f) => f.hp > 0 && f.mil?.duty === 'reparar').map((f) => f.mil!.level)));
  for (const k of Object.keys(cost) as MachineMaterial[]) b.stock[k] -= cost[k];
  b.fighters.push({ ...s, id: `maquina#${b.fighters.filter((f) => f.machine).length}`, side: 'aster', max: s.hp, hp: Math.round(s.hp * FRAME_HP), ...slot, yaw: 0, mood: 'montando', moving: false, wait: 0, charge: 0, stun: 0, slow: 0, struck: -99, home: { ...slot }, machine: m, built: 0 });
  return true;
}
/** Materiais que voltam das máquinas no fim da batalha. */
export function battleSalvage(b: Battle): MachineStock {
  const out: MachineStock = { 'pedra-de-ferro': 0, 'minerio-de-cobre': 0, 'cristal-safira': 0 };
  for (const f of b.fighters) if (f.machine) { const s = machineSalvage(f.machine, f.hp / f.max / (f.built! < 1 ? FRAME_HP + (1 - FRAME_HP) * f.built! : 1)); for (const k of Object.keys(out) as MachineMaterial[]) out[k] += s[k]; }
  return out;
}
function turret(b: Battle, f: Fighter, horde: readonly Fighter[], dt: number) {
  if (f.built! < 1) { f.mood = 'montando'; return; }
  const foes = horde.filter((o) => o.hp > 0 && (o.z > 0 || b.gate.hp <= 0)), near = foes.filter((o) => dist(o, f) <= f.range);
  const first = f.machine!.target === 'cacar' ? (p: Fighter, q: Fighter) => q.max - p.max || dist(p, f) - dist(q, f) : (p: Fighter, q: Fighter) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z);
  const t = near.sort(first)[0];
  if (t) {
    const ready = f.wait <= 0;
    strike(b, f, t, foes, f.machine!.purpose === 'impacto' ? 2.3 : f.machine!.purpose === 'gelo' ? 1.9 : 0);
    if (ready && f.machine!.purpose === 'gelo') for (const o of foes) if (dist(o, t) <= 1.9) o.slow = FREEZE;
    return;
  }
  // com patas, dá uns passos para alcançar e depois volta ao lugar
  const far = f.speed ? nearest(f, foes, f.range + 4) : null;
  if (far && dist(f, f.home) < 3) { f.mood = 'andando'; walk(f, far, dt, f.range * 0.9); return; }
  if (f.speed && !walk(f, f.home, dt)) f.mood = 'andando'; else f.mood = 'posto';
}

/** Encara e golpeia, se já pode. `splash`: raio do dano em volta do alvo. */
function strike(b: Battle, f: Fighter, t: Fighter, near: readonly Fighter[], splash = 0, mult = 1) {
  f.yaw = Math.atan2(t.x - f.x, t.z - f.z); f.mood = 'lutando';
  if (f.wait > 0) return;
  f.wait = f.every; f.struck = b.t;
  const hit = splash ? near.filter((o) => o.hp > 0 && dist(o, t) <= splash) : [t];
  for (const o of hit) hurt(b, f, o, o === t ? mult : mult * 0.6);
  cry(b, f, 0.06);
}
function cry(b: Battle, f: Fighter, chance: number) {
  const c = f.mil?.cries;
  if (c?.length && b.rnd() < chance) b.events.push({ kind: 'grito', id: f.id, text: c[Math.floor(b.rnd() * c.length)] });
}

function soldier(b: Battle, f: Fighter, aster: readonly Fighter[], horde: readonly Fighter[], dt: number) {
  const m = f.mil!, gateUp = b.gate.hp > 0, foes = horde.filter((o) => o.hp > 0), inside = !gateUp && foes.some((o) => o.z < 0);
  // ferido: volta para dentro, recupera e retorna. Com a cidade invadida ninguém recua: é a última linha.
  const tired = f.mood === 'recuando' || f.mood === 'curando';
  if (!inside && ((m.retreatAt > 0 && f.hp / f.max <= m.retreatAt) || (tired && f.hp / f.max < BACK_AT))) {
    if (!tired) cry(b, f, 1);
    if (f.z < -4 || walk(f, { x: f.home.x * 0.6, z: REST_Z }, dt)) { f.mood = 'curando'; f.hp = Math.min(f.max, f.hp + f.max * REST_HEAL * dt); } else f.mood = 'recuando';
    return;
  }
  const post = b.order === 'recuar' ? { x: f.home.x, z: f.home.z < 0 ? f.home.z : -f.home.z * 0.4 - 1.5 } : b.order === 'avancar' && m.duty !== 'bombardear' && m.duty !== 'barreira' && m.duty !== 'reparar' ? { x: f.home.x, z: f.home.z + 7 } : f.home;
  const hold = () => { if (walk(f, post, dt)) { f.mood = 'posto'; f.yaw = 0; } else f.mood = 'andando'; };
  /** pode sair atrás de alguém até `leash` do posto */
  const chase = (t: Fighter | null, leash: number) => {
    if (!t || (!inside && dist(t, post) > leash + f.range)) return false;
    if (dist(f, t) <= f.range) { strike(b, f, t, foes); return true; }
    f.mood = 'lutando'; walk(f, t, dt, f.range * 0.9); return true;
  };
  const foe = nearest(f, foes), leash = b.order === 'recuar' ? 1.5 : 5;

  // apoio não fica na briga: com monstro em cima, vai para trás da muralha até a linha limpar
  if (!inside && gateUp && foe && (m.duty === 'reparar' || m.duty === 'barreira') && dist(f, foe) < (f.z < 0 ? SAFE_BACK : SAFE_R)) {
    const shot = m.duty === 'barreira' && dist(f, foe) <= f.range && f.wait <= 0;
    if (f.z > -2 && !walk(f, { x: f.home.x * 0.3, z: -2.5 }, dt)) f.mood = 'recuando';
    else f.mood = m.duty === 'barreira' ? 'barreira' : 'posto';
    if (shot) strike(b, f, foe, foes);
    return;
  }

  switch (m.duty) {
    case 'reparar': {
      // obra primeiro, depois o portão, depois máquina avariada; quem comanda os engenheiros vale por dois
      const pace = (RANKS[m.rank].unique ? 2 : 1) * (under(aster, f, 'engenho') ? 1.3 : 1), own = aster.filter((o) => o.machine && o.hp > 0);
      const job = b.order === 'recuar' ? null : nearest(f, own.filter((o) => o.built! < 1)) ?? (b.gate.hp >= b.gate.max || !gateUp ? nearest(f, own.filter((o) => o.hp < o.max * 0.98)) : null);
      if (job && !inside) {
        if (walk(f, job, dt, BUILD_R)) {
          f.mood = job.built! < 1 ? 'montando' : 'reparando'; f.yaw = Math.atan2(job.x - f.x, job.z - f.z);
          if (job.built! < 1) {
            const add = Math.min(1 - job.built!, dt * pace / machineSeconds(job.machine!)); job.built! += add; job.hp = Math.min(job.max, job.hp + job.max * (1 - FRAME_HP) * add);
            if (job.built! >= 1 - 1e-9) { job.built = 1; b.events.push({ kind: 'montada', id: job.id }); }
          } else job.hp = Math.min(job.max, job.hp + job.max * MACHINE_REPAIR * pace * dt);
        } else f.mood = 'andando';
        return;
      }
      if (gateUp && b.gate.hp < b.gate.max && b.order !== 'recuar') {
        if (walk(f, { x: Math.max(-2.6, Math.min(2.6, f.home.x)), z: 1.1 }, dt)) { f.mood = 'reparando'; f.yaw = Math.PI; b.gate.hp = Math.min(b.gate.max, b.gate.hp + b.gate.max * REPAIR * pace * dt); } else f.mood = 'andando';
        return;
      }
      if (inside && chase(foe, leash)) return;
      return hold();
    }
    case 'barreira':
      if (foe && dist(f, foe) <= f.range) return strike(b, f, foe, foes);
      if (inside && chase(foe, leash)) return;
      hold(); if (!f.moving && gateUp && foes.length) f.mood = 'barreira';
      return;
    case 'bombardear': {
      // de perto a máquina não atira: o alvo é o primeiro além da distância mínima
      const t = nearest(f, foes.filter((o) => dist(o, f) > 4), f.range);
      if (t && !f.moving) return strike(b, f, t, foes, 2.6);
      return hold();
    }
    case 'reconhecer':
      // atira de longe; se encostam, cede terreno e continua de dentro do portão
      if (foe && dist(f, foe) < 4.5 && f.z > REST_Z && !inside) { walk(f, { x: f.x * 0.9, z: Math.max(REST_Z, f.z - 3) }, dt); f.mood = 'lutando'; if (f.wait <= 0) strike(b, f, foe, foes); return; }
      if (foe && dist(f, foe) <= f.range) return strike(b, f, foe, foes);
      if (inside && chase(foe, leash)) return;
      return hold();
    case 'proteger': {
      const hurtOne = aster.filter((o) => o !== f && o.hp > 0 && o.hp / o.max < 0.6 && dist(o, f) < 12 && o.mood !== 'curando').sort((p, q) => p.hp / p.max - q.hp / q.max)[0];
      const threat = hurtOne && nearest(hurtOne, foes, 6);
      if (hurtOne && threat && b.order !== 'recuar') {
        const d = Math.max(0.1, dist(hurtOne, threat)), k = Math.min(1.3, d * 0.6) / d;
        if (dist(f, threat) <= f.range) { strike(b, f, threat, foes); f.mood = 'protegendo'; return; }
        walk(f, { x: hurtOne.x + (threat.x - hurtOne.x) * k, z: hurtOne.z + (threat.z - hurtOne.z) * k }, dt); f.mood = 'protegendo'; return;
      }
      if (chase(foe, leash)) return;
      return hold();
    }
    case 'romper': {
      const t = f.charge <= 0 && b.order !== 'recuar' ? nearest(f, foes, CHARGE_R) : null;
      if (f.mood === 'investida' || (t && dist(f, t) > 3)) {
        const aim = t ?? foe;
        if (!aim) return hold();
        if (f.mood !== 'investida') { f.mood = 'investida'; b.events.push({ kind: 'investida', id: f.id }); cry(b, f, 0.5); }
        if (dist(f, aim) > f.range) { walk(f, aim, dt, f.range * 0.8, f.speed * 2.6); f.mood = 'investida'; return; }
        f.wait = 0; strike(b, f, aim, foes, 2.4, 1.8); f.charge = CHARGE_EVERY;
        for (const o of foes) if (dist(o, aim) <= 2.4) o.stun = 1.5;
        return;
      }
      if (chase(foe, leash)) return;
      return hold();
    }
    case 'reforcar': {
      // vai a quem está mais perto de entrar
      const t = foes.reduce<Fighter | null>((p, o) => (o.z < 13 && (!p || o.z < p.z) ? o : p), null);
      if (b.order !== 'recuar' && t) { if (dist(f, t) <= f.range) strike(b, f, t, foes); else { f.mood = 'lutando'; walk(f, t, dt, f.range * 0.9); } return; }
      if (chase(foe, leash)) return;
      return hold();
    }
    default:
      if (chase(foe, leash)) return;
      return hold();
  }
}

/** `dt` já vem menor para quem anda na aura de inverno */
function monster(b: Battle, f: Fighter, aster: readonly Fighter[], slowed: number, full: number) {
  const dt = f.slow > 0 ? Math.min(slowed, full * 0.5) : slowed;
  const gateUp = b.gate.hp > 0;
  // com o portão de pé, quem está do outro lado da muralha está a salvo (menos de quem atira)
  const seen = aster.filter((o) => o.hp > 0 && (!gateUp || (f.z > 0) === (o.z > 0) || f.range > 3));
  // quem segura o portão chama a briga para si
  const t = nearest(f, seen.filter((o) => o.mil?.duty === 'segurar'), TAUNT_R) ?? nearest(f, seen, Math.max(AGGRO_R, f.range));
  if (t) { if (dist(f, t) <= f.range) strike(b, f, t, aster); else { f.mood = 'lutando'; walk(f, t, dt, f.range * 0.9); } return; }
  const goal = gateUp ? { x: Math.max(-GATE_HALF, Math.min(GATE_HALF, f.x)), z: 0.3 } : { x: 0, z: b.crystal.z };
  if (dist(f, goal) > f.range + (gateUp ? 0 : 0.8)) { f.mood = 'andando'; walk(f, goal, dt, f.range * 0.8); return; }
  f.mood = 'lutando'; f.yaw = Math.atan2(goal.x - f.x, goal.z - f.z);
  if (f.wait > 0) return;
  f.wait = f.every; f.struck = b.t;
  if (!gateUp) { b.crystal.hp = Math.max(0, b.crystal.hp - f.atk); return; }
  b.gate.hp = Math.max(0, b.gate.hp - f.atk * (1 - barrier(b)));
  if (b.gate.hp <= 0) b.events.push({ kind: 'portao' });
}
/** Quanto do dano no portão a barreira segura agora (0 a 0,6). */
export const barrier = (b: Battle) => Math.min(BARRIER_MAX, BARRIER * b.fighters.filter((f) => f.hp > 0 && f.mil?.duty === 'barreira' && f.mood !== 'recuando' && f.mood !== 'curando' && Math.hypot(f.x, f.z) < BARRIER_R).length);
