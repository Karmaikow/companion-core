/**
 * Conversa de balcão do Bar de Áster: os rumores do dia. Tudo o que se ouve aqui é verdade — sai do que o jogo tem agora
 * (criaturas publicadas, regiões do mundo, Mercadão de hoje, estado da cidade). Fraquezas e itens que os monstros soltam
 * ficam de fora: isso se descobre no Bestiário.
 */
import type { CityState, CreatureDef } from '@rules';

export interface Rumor { id: string; who: string; text: string }
export interface RumorWorld {
  /** dia do jogo (shopDay): os mesmos rumores para todos até a meia-noite */
  day: string;
  state: CityState;
  creatures: CreatureDef[];
  /** regiões do mundo: slug → nome */
  regions: Record<string, string>;
  /** o que o Mercadão vende hoje */
  market: string[];
}

const WHO = ['Um caçador de botas enlameadas', 'Uma carroceira', 'O moço da mesa do canto', 'Uma guarda de folga', 'Um cartógrafo', 'Uma colhedora de ervas'];
// sem "ele/ela": o nome da criatura não diz
const TEMPER: Record<CreatureDef['temperament'], string> = {
  agressivo: 'Viu alguém, ataca: não dá tempo de conversar.',
  territorial: 'Só briga com quem chega perto do seu canto.',
  passivo: 'Não mexe com quem não mexe.',
  medroso: 'Foge assim que alguém chega perto.',
};
const OPEN: ((name: string, where: string, lv: string) => string)[] = [
  (name, where, lv) => `Se for atrás de ${name}, procure ${where}: ${lv}.`,
  (name, where, lv) => `Ontem só se falava de ${name} nesta mesa. Vive ${where}, ${lv}.`,
  (name, where, lv) => `Cruzei com ${name} voltando para cá. Aparece ${where}, ${lv}.`,
];
/** coisas da cidade que nem todo mundo sabe: uma por dia */
const TIPS = [
  'Está com a mochila cheia de material comum? Na Casa dos Ecos eles juntam tudo e devolvem um refinado.',
  'Poção Grande você não acha na prateleira: só quem estuda na Escola do Veneno sabe preparar.',
  'Guarde os Cristais Ápice que saem dos baús. Se a Torre cair um dia, é com eles que a cidade se levanta.',
];

function seeded(seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; }
const join = (list: string[]) => (list.length < 2 ? list.join('') : list.slice(0, -1).join(', ') + ' e ' + list[list.length - 1]);

/** Onde a criatura aparece: null = em nenhuma região do mundo de hoje (não vira rumor). */
function whereOf(c: CreatureDef, regions: Record<string, string>): string | null {
  if (!c.biomes.length) return 'em qualquer canto do Companion World';
  const names = c.biomes.filter((b) => b.weight > 0 && regions[b.slug]).sort((a, b) => b.weight - a.weight).slice(0, 2).map((b) => regions[b.slug]);
  return names.length ? 'na região ' + join(names) : null;
}

/** `k` escolhe o jeito de contar. */
export function creatureRumor(c: CreatureDef, regions: Record<string, string>, k = 0): string | null {
  const where = whereOf(c, regions);
  if (!where) return null;
  const when = c.time === 'noite' ? ', e só à noite' : c.time === 'dia' ? ', e só de dia' : '';
  const [a, b] = c.level, lv = a === b ? `nível ${a}` : `do nível ${a} ao ${b}`;
  return [OPEN[k % OPEN.length](c.name, where + when, lv), c.rarity <= 0.25 ? 'É difícil de ver.' : '', c.group[1] > 1 ? `Anda em bando de até ${c.group[1]}.` : '', TEMPER[c.temperament]].filter(Boolean).join(' ');
}

/** Os rumores de hoje: a cidade, o Mercadão, até três monstros e uma dica, sorteados pelo dia. */
export function rumorsOf(w: RumorWorld): Rumor[] {
  const rnd = seeded('bar:' + w.day), who = [...WHO], out: Rumor[] = [];
  const say = (id: string, text: string) => out.push({ id, text, who: who.splice(Math.floor(rnd() * who.length), 1)[0] });
  if (w.state === 'destruida') say('cidade', 'A Torre apagou. Cristais Ápice, materiais e Lumes: entregue no pé dela o que puder, que a cidade se levanta.');
  if (w.market.length) say('mercadao', `O Mercadão tem hoje ${join(w.market)}. À meia-noite muda tudo.`);
  const pool = [...w.creatures].sort((a, b) => (a.slug < b.slug ? -1 : 1));
  let k = 0;
  while (pool.length && k < 3) {
    const c = pool.splice(Math.floor(rnd() * pool.length), 1)[0], text = creatureRumor(c, w.regions, k);
    if (text) { say('monstro-' + c.slug, text); k++; }
  }
  say('dica', TIPS[Math.floor(rnd() * TIPS.length)]);
  return out;
}
