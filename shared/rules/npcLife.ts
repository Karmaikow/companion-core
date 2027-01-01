/**
 * A rotina dos NPCs no jogo (plano em docs/CHAMADO_A_ASTER.md). Funções puras: aonde cada um vai e o que faz lá sai do
 * nome dele e do relógio, então todo jogador vê o mesmo passeio sem servidor nenhum. A cena só cuida de desviar.
 *
 * O tempo de cada NPC é dividido em trechos: no começo ele vai de um ponto a outro, e no resto faz uma ação ali.
 */
import type { NpcAction, NpcDef } from './npcs.ts';

/** m/s andando */
export const NPC_SPEED = 0.9;
/** o tempo mínimo da ação no fim de cada trecho (s) */
const REST = 12;
/** de quantos em quantos trechos o passeio recomeça de um ponto sorteado (limita a conta para trás) */
const ANCHOR = 4;

export interface NpcLeg {
  /** número do trecho (muda quando ele escolhe outra coisa) */
  k: number;
  from: { x: number; z: number };
  to: { x: number; z: number };
  /** ms: começo e fim do trecho */
  start: number; end: number;
  /** o que faz depois de chegar */
  act: NpcAction;
  /** conversar: com quem */
  with?: string;
}
type Who = Pick<NpcDef, 'slug' | 'place' | 'actions' | 'relations'>;

const roll = (slug: string, k: number, salt: number) => {
  let h = 2166136261 ^ Math.imul(k, 374761393) ^ Math.imul(salt, 668265263);
  for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 1274126177); h = Math.imul(h ^ (h >>> 13), 1911520717);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const still = (n: Who) => n.place.stay === 'fixo';
/** Duração de um trecho (ms): atravessar a área e ainda ter tempo de fazer alguma coisa. */
export const npcLegMs = (n: Who) => Math.round((REST + (still(n) ? 0 : (2 * n.place.r) / NPC_SPEED)) * 1000);

/** A ação do trecho k, sorteada pelos pesos do Administrador. Sem peso nenhum, ele passeia e observa. */
function actionAt(n: Who, k: number): NpcAction {
  const w = Object.entries(n.actions).filter(([a, v]) => (v ?? 0) > 0 && !(still(n) && a === 'caminhar')) as [NpcAction, number][];
  if (!w.length) return still(n) ? 'observar' : 'caminhar';
  if (k % ANCHOR === 0 && !still(n) && n.actions.caminhar) return 'caminhar';
  let x = roll(n.slug, k, 1) * w.reduce((s, [, v]) => s + v, 0);
  for (const [a, v] of w) { x -= v; if (x < 0) return a; }
  return w[w.length - 1][0];
}
/** O ponto em que ele está no fim do trecho k (sem contar visita a outro NPC). */
function spot(n: Who, k: number): { x: number; z: number } {
  const p = n.place;
  for (let j = k; !still(n) && j > k - ANCHOR; j--) {
    if (actionAt(n, j) !== 'caminhar') continue;
    const a = roll(n.slug, j, 2) * Math.PI * 2, r = Math.sqrt(roll(n.slug, j, 3)) * p.r;
    return { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r };
  }
  return { x: p.x, z: p.z };
}
/** Com quem dá para conversar: o conhecido mais perto, no mesmo mapa e a uma caminhada curta. */
function friendOf(n: Who, all: readonly Who[]): Who | undefined {
  const d = (o: Who) => Math.hypot(o.place.x - n.place.x, o.place.z - n.place.z);
  return n.relations.map((r) => all.find((o) => o.slug === r.npc)).filter((o): o is Who => !!o && o.place.map === n.place.map && d(o) <= n.place.r + o.place.r + 8).sort((a, b) => d(a) - d(b))[0];
}
function goal(n: Who, k: number, all: readonly Who[]): { to: { x: number; z: number }; act: NpcAction; with?: string } {
  const act = actionAt(n, k), home = spot(n, k);
  if (act !== 'conversar') return { to: home, act };
  const o = friendOf(n, all);
  if (!o) return { to: home, act: 'observar' };
  if (still(n)) return { to: home, act, with: o.slug };
  const len = npcLegMs(n), at = spot(o, Math.floor((k + 0.75) * len / npcLegMs(o)));
  const a = Math.atan2(home.z - at.z, home.x - at.x);
  return { to: { x: at.x + Math.cos(a) * 1.3, z: at.z + Math.sin(a) * 1.3 }, act, with: o.slug };
}

/** O trecho em que o NPC está agora. `all`: os NPCs à vista no mesmo mapa (para as conversas). */
export function npcLeg(n: Who, now: number, all: readonly Who[] = []): NpcLeg {
  const len = npcLegMs(n), k = Math.floor(now / len), g = goal(n, k, all);
  return { k, from: goal(n, k - 1, all).to, start: k * len, end: (k + 1) * len, ...g };
}
/** Onde ele está agora em linha reta: é onde aparece para quem acabou de chegar ao mapa. */
export function npcPoint(leg: NpcLeg, now: number): { x: number; z: number; arrived: boolean } {
  const dx = leg.to.x - leg.from.x, dz = leg.to.z - leg.from.z, d = Math.hypot(dx, dz), t = d < 0.01 ? 1 : Math.min(1, ((now - leg.start) / 1000 * NPC_SPEED) / d);
  return { x: leg.from.x + dx * t, z: leg.from.z + dz * t, arrived: t >= 1 };
}
