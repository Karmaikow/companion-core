/**
 * NPCs de Áster (Admin → Chamado à Áster): moradores e militares da Defesa de Áster. Plano em docs/CHAMADO_A_ASTER.md.
 * Funções puras. Quem está à vista sai do relógio e do clima, que são iguais para todos: nenhum servidor simula NPC.
 *
 * Conversa: cada NPC tem falas soltas (no balão) e uma conversa em árvore, escrita no Administrador, com respostas para
 * escolher. Uma resposta pode mudar a amizade, abrir uma missão (do catálogo de Missões) ou revelar a história do NPC.
 * O texto é fixo de propósito: não gasta IA por jogador e uma missão nunca depende do humor de um modelo.
 */
import { clampText } from './text.ts';
import { gameTime, type GameTime } from './clock.ts';
import { weatherAt, WEATHER_KINDS, DEFAULT_BIOME_WEATHER, type WeatherConfig, type WeatherKind } from './weather.ts';
import { WEAPON_KINDS } from './combat/skills.ts';
import { GATE_IDS, type GateId } from './aster.ts';

// ---------------------------------------------------------------------------
// Opções do Administrador
// ---------------------------------------------------------------------------

/** O que o NPC faz quando ninguém fala com ele. O peso diz com que frequência. */
export type NpcAction = 'caminhar' | 'observar' | 'conversar' | 'coletar' | 'trabalhar' | 'sentar' | 'comer';
export const NPC_ACTIONS: Record<NpcAction, { label: string; hint: string }> = {
  caminhar: { label: 'Caminhar', hint: 'anda pela área dele' },
  observar: { label: 'Observar', hint: 'para e olha em volta' },
  conversar: { label: 'Conversar', hint: 'procura um NPC conhecido por perto' },
  coletar: { label: 'Coletar', hint: 'colhe ou minera, só de enfeite: não tira recurso de ninguém' },
  trabalhar: { label: 'Trabalhar', hint: 'martela, varre, conserta' },
  sentar: { label: 'Sentar', hint: 'descansa no lugar' },
  comer: { label: 'Comer', hint: 'faz uma pausa para comer' },
};
export type NpcGreeting = 'ignora' | 'olha' | 'cumprimenta' | 'aproxima';
export const NPC_GREETINGS: Record<NpcGreeting, string> = { ignora: 'Segue a vida', olha: 'Vira e olha', cumprimenta: 'Acena e fala', aproxima: 'Vai até o jogador' };
export type NpcRelation = 'amizade' | 'familia' | 'rivalidade' | 'mestre' | 'aprendiz' | 'colega' | 'superior';
export const NPC_RELATIONS: Record<NpcRelation, string> = { amizade: 'Amizade', familia: 'Família', rivalidade: 'Rivalidade', mestre: 'Ensina', aprendiz: 'Aprende com', colega: 'Trabalha junto', superior: 'Comanda' };
export type NpcStay = 'fixo' | 'area' | 'visita';
export const NPC_STAYS: Record<NpcStay, { label: string; hint: string }> = {
  fixo: { label: 'Parado no lugar', hint: 'sempre no mesmo ponto' },
  area: { label: 'Anda pela área', hint: 'sempre por ali, passeando dentro do raio' },
  visita: { label: 'Aparece de vez em quando', hint: 'só quando a hora e o clima batem, por um tempo' },
};
export type DayPhase = GameTime['phase'];
export const DAY_PHASES: Record<DayPhase, string> = { madrugada: 'Madrugada (0h–5h)', manha: 'Manhã (5h–12h)', tarde: 'Tarde (12h–18h)', noite: 'Noite (18h–24h)' };

export interface NpcChoice {
  text: string;
  /** id do próximo trecho; vazio = a conversa acaba */
  next: string;
  /** muda a amizade (−3 a +3) */
  bond: number;
  /** abre esta missão (slug do catálogo de Missões) */
  mission?: string;
  /** conta a história do NPC */
  reveals?: boolean;
  /** amizade mínima para a resposta aparecer */
  need: number;
}
export interface NpcNode { id: string; text: string; choices: NpcChoice[] }
export interface NpcPlace {
  /** 'cidade', 'arredores' ou o slug de uma região do Companion World */
  map: string;
  x: number; z: number;
  /** raio da área (m) */
  r: number;
  stay: NpcStay;
  /** visita: quando pode aparecer (vazio = qualquer) */
  phases: DayPhase[];
  weather: WeatherKind[];
  /** visita: minutos reais de cada aparição, pausa mínima depois dela e chance (0 a 1) */
  minutes: number; pause: number; chance: number;
}

/**
 * O que o NPC leva no corpo: cada coisa é um .GLB à parte, preso no osso (ver scene/npcGear.ts). `size` = tamanho num corpo
 * de 1 m; `hold` = onde a mão segura, de baixo (0) para cima (1) do objeto de pé; `flip` = o arquivo vem com a ponta para
 * baixo (as espadas do Tripo); `back` = quanto afasta das costas.
 */
export type NpcGearKind = 'espada' | 'martelo' | 'lanca' | 'cajado' | 'arco' | 'escudo' | 'mochila' | 'cauda';
export const NPC_GEAR: Record<NpcGearKind, { label: string; bone: 'mao_direita' | 'mao_esquerda' | 'peito' | 'quadril'; size: number; hold: number; flip: boolean; back: number }> = {
  espada: { label: 'Espada', bone: 'mao_direita', size: 0.75, hold: 0.1, flip: true, back: 0 },
  martelo: { label: 'Martelo, maça ou machado', bone: 'mao_direita', size: 0.65, hold: 0.33, flip: false, back: 0 },
  lanca: { label: 'Lança', bone: 'mao_direita', size: 1.3, hold: 0.4, flip: false, back: 0 },
  cajado: { label: 'Cajado', bone: 'mao_direita', size: 1.05, hold: 0.45, flip: false, back: 0 },
  arco: { label: 'Arco', bone: 'mao_esquerda', size: 0.8, hold: 0.5, flip: false, back: 0 },
  escudo: { label: 'Escudo', bone: 'mao_esquerda', size: 0.5, hold: 0.5, flip: false, back: 0 },
  mochila: { label: 'Mochila ou aljava', bone: 'peito', size: 0.36, hold: 0.5, flip: false, back: 0.16 },
  cauda: { label: 'Cauda (uma só; as outras o jogo cria)', bone: 'quadril', size: 0.62, hold: 0, flip: false, back: 0.07 },
};
export interface NpcGear { kind: NpcGearKind; url: string; path?: string; size: number; hold: number; flip: boolean; /** graus: inclina a ponta para fora (+) ou para o corpo (-) */ tilt?: number }

export interface NpcDef {
  slug: string;
  name: string;
  race: string;
  title: string;
  /** resumo que o jogador lê; `secret` só depois da pergunta especial */
  lore: { about: string; question: string; secret: string; need: number };
  lines: string[];
  talk: NpcNode[];
  missions: string[];
  actions: Partial<Record<NpcAction, number>>;
  greeting: NpcGreeting;
  relations: { npc: string; kind: NpcRelation; line: string }[];
  place: NpcPlace;
  /** altura em metros (um Companion tem 1 m) */
  size: number;
  model?: { url: string; path?: string; anims?: { url: string; path?: string } };
  /** arma, escudo, mochila: um por osso */
  gear: NpcGear[];
  /** só quem serve na Defesa de Áster */
  military?: NpcMilitary;
}

// ---------------------------------------------------------------------------
// Defesa de Áster (doutrina rev. 1.0)
// ---------------------------------------------------------------------------

export type DefenseRing = 'campos' | 'trincheiras' | 'labirinto' | 'cidade';
export const DEFENSE_RINGS: Record<DefenseRing, { label: string; duty: string }> = {
  campos: { label: 'Campos Cinzentos', duty: 'vigilância e reconhecimento' },
  trincheiras: { label: 'Trincheiras Rúnicas', duty: 'contenção' },
  labirinto: { label: 'Labirinto Prismático', duty: 'defesa das aproximações' },
  cidade: { label: 'Cidade e portões', duty: 'última linha' },
};
/** O que a unidade faz na batalha. Uma ordem por unidade, para dar para entender só de olhar. */
export type BattleDuty = 'segurar' | 'proteger' | 'reconhecer' | 'bombardear' | 'barreira' | 'reparar' | 'reforcar' | 'romper';
export const BATTLE_DUTIES: Record<BattleDuty, { label: string; hint: string }> = {
  segurar: { label: 'Segurar o portão', hint: 'não sai do posto; chama os monstros para si' },
  proteger: { label: 'Proteger aliados', hint: 'fica na frente de quem está ferido' },
  reconhecer: { label: 'Reconhecer e recuar', hint: 'avisa da horda antes, atira e volta ao anel de dentro' },
  bombardear: { label: 'Apoio de longe', hint: 'dano em área da plataforma; indefeso de perto' },
  barreira: { label: 'Manter a barreira', hint: 'reduz o dano que o portão ou o cristal levam' },
  reparar: { label: 'Reparar', hint: 'devolve vida a portões e torres; não ataca' },
  reforcar: { label: 'Reforço rápido', hint: 'corre para o portão mais fraco' },
  romper: { label: 'Carga pesada', hint: 'investida que derruba; demora a repetir' },
};
export type Division = 'guarda' | 'infantaria' | 'patrulha' | 'artilharia' | 'guardioes' | 'engenharia' | 'cavalaria' | 'cavalaria-pesada' | 'comando';
export const DIVISIONS: Record<Division, { label: string; ring: DefenseRing; duty: BattleDuty; about: string }> = {
  guarda: { label: 'Guarda de Áster', ring: 'cidade', duty: 'segurar', about: 'Segurança da cidade, dos portões e das muralhas.' },
  infantaria: { label: 'Infantaria Pesada', ring: 'trincheiras', duty: 'proteger', about: 'Sustenta a linha onde a pressão é maior.' },
  patrulha: { label: 'Patrulheiros', ring: 'labirinto', duty: 'reconhecer', about: 'Vigiam os anéis e dão o alerta.' },
  artilharia: { label: 'Artilharia', ring: 'trincheiras', duty: 'bombardear', about: 'Apoio de longo alcance nas plataformas.' },
  guardioes: { label: 'Guardiões Arcanos', ring: 'labirinto', duty: 'barreira', about: 'Cuidam de cristais, barreiras e runas.' },
  engenharia: { label: 'Engenharia', ring: 'trincheiras', duty: 'reparar', about: 'Constrói e conserta as defesas.' },
  cavalaria: { label: 'Cavalaria', ring: 'campos', duty: 'reforcar', about: 'Resposta rápida ao setor sob pressão.' },
  'cavalaria-pesada': { label: 'Cavalaria Pesada', ring: 'trincheiras', duty: 'romper', about: 'Força de choque nas horas críticas.' },
  comando: { label: 'Alto Comando', ring: 'cidade', duty: 'proteger', about: 'Marechal, comandantes e líderes das instituições.' },
};
/** Patentes, da menor para a maior. Marechal, comandante e capitão vêm da doutrina; as de baixo são proposta. */
export type Rank = 'recruta' | 'soldado' | 'cabo' | 'sargento' | 'tenente' | 'capitao' | 'comandante' | 'marechal';
export const RANKS: Record<Rank, { label: string; order: number; unique: boolean }> = {
  recruta: { label: 'Recruta', order: 0, unique: false }, soldado: { label: 'Soldado', order: 1, unique: false },
  cabo: { label: 'Cabo', order: 2, unique: false }, sargento: { label: 'Sargento', order: 3, unique: false },
  tenente: { label: 'Tenente', order: 4, unique: false }, capitao: { label: 'Capitão', order: 5, unique: false },
  comandante: { label: 'Comandante de Setor', order: 6, unique: true }, marechal: { label: 'Grande Marechal', order: 7, unique: true },
};
export const DEFENSE_WEAPONS = [...WEAPON_KINDS, 'magia', 'maquina', 'ferramenta', 'nenhuma'] as const;
export type DefenseWeapon = (typeof DEFENSE_WEAPONS)[number];
export const WEAPON_LABEL: Record<DefenseWeapon, string> = { espada: 'Espada', faca: 'Faca', maca: 'Maça', lanca: 'Lança', cajado: 'Cajado', varinha: 'Varinha', arco: 'Arco', magia: 'Magia nas mãos', maquina: 'Máquina de cerco', ferramenta: 'Ferramenta', nenhuma: 'Nenhuma' };

/**
 * Aura de quem comanda: ajuda os aliados em volta (`r` metros) e brilha no chão. Uma por comandante; a do Grande Marechal
 * é maior e mais forte. Só vale para Comandante de Setor e Marechal. Os números moram em npcBattle.ts.
 */
export type CommandAura = 'inverno' | 'montanha' | 'engenho' | 'horizonte' | 'farol';
export const COMMAND_AURAS: Record<CommandAura, { label: string; about: string; r: number; color: string; accent: string }> = {
  inverno: { label: 'Vigília de Inverno', about: 'monstros por perto andam 30% mais devagar', r: 8, color: '#1fa8ff', accent: '#d8f4ff' },
  montanha: { label: 'Pele de Montanha', about: 'aliados por perto levam 15% menos dano', r: 8, color: '#007a3d', accent: '#ffd257' },
  engenho: { label: 'Mãos Ligeiras', about: 'engenheiros montam e consertam 30% mais rápido, e as máquinas atiram 15% mais rápido', r: 9, color: '#1667ff', accent: '#ffb52e' },
  horizonte: { label: 'Vento do Horizonte', about: 'aliados por perto golpeiam 20% mais rápido', r: 8, color: '#8a3dff', accent: '#ffc4fb' },
  farol: { label: 'Farol Inabalável', about: 'aliados batem 15% mais forte, levam 10% menos dano e recuperam vida aos poucos', r: 13, color: '#ff9f0a', accent: '#fff0b8' },
};

export interface NpcMilitary {
  division: Division;
  rank: Rank;
  weapon: DefenseWeapon;
  shield: boolean;
  /** slugs da Forja, na ordem de preferência */
  skills: string[];
  duty: BattleDuty;
  ring: DefenseRing;
  /** setor que defende; null = reserva, vai para o portão mais fraco */
  sector: GateId | null;
  /** nível de combate */
  level: number;
  /** vida fixada à mão; 0 = a da divisão, no nível e na patente (npcBattle.ts) */
  hp: number;
  aura: CommandAura | null;
  /** recua para o anel de dentro com esta fração da vida (0 = nunca) */
  retreatAt: number;
  /** gritos de batalha */
  cries: string[];
}

/** Níveis de alerta da doutrina, com a fase da guerra (war.ts) que acende cada um. */
export const ALERTS = [
  { level: 0, label: 'Vigília', when: 'rotina normal' },
  { level: 1, label: 'Suspeita', when: 'a Fúria passa da metade' },
  { level: 2, label: 'Alerta', when: 'guerra anunciada, alistamento aberto' },
  { level: 3, label: 'Cerco', when: 'guerra em andamento' },
  { level: 4, label: 'Ruptura', when: 'algum portão caiu' },
  { level: 5, label: 'Último Farol', when: 'cristal abaixo de um quarto da vida' },
] as const;
export function alertLevel(s: { phase: string; fury: number; gatesFallen: number; crystal: number }): number {
  if (s.phase === 'guerra') return s.crystal < 0.25 ? 5 : s.gatesFallen > 0 ? 4 : 3;
  return s.phase === 'anuncio' ? 2 : s.phase === 'descanso' && s.fury >= 0.5 ? 1 : 0;
}

// ---------------------------------------------------------------------------
// Limpeza do que vem do Administrador
// ---------------------------------------------------------------------------

export const NPC_LIMITS = { lines: 12, nodes: 30, choices: 4, missions: 12, relations: 12, skills: 4, cries: 6, bond: 20 } as const;
const SLUG = /^[a-z0-9][a-z0-9-]{1,40}$/, NODE = /^[a-z0-9-]{1,24}$/, URL_OK = /^(https:\/\/|\/)/;
const num = (v: unknown, lo: number, hi: number, d: number) => { const x = Number(v); return v !== null && v !== '' && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
const pick = <T extends string>(v: unknown, set: Record<T, unknown>, d: T): T => (typeof v === 'string' && Object.hasOwn(set, v) ? (v as T) : d);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const texts = (v: unknown, max: number, len: number) => arr(v).map((x) => clampText(x, len).trim()).filter(Boolean).slice(0, max);
const slugList = (v: unknown, max: number) => [...new Set(arr(v).filter((x): x is string => typeof x === 'string' && SLUG.test(x)))].slice(0, max);
const keys = <T extends string>(v: unknown, set: Record<T, unknown>): T[] => [...new Set(arr(v).filter((x): x is T => typeof x === 'string' && Object.hasOwn(set, x)))];
const file = (v: unknown): { url: string; path?: string } | undefined => {
  const f = (v ?? {}) as { url?: unknown; path?: unknown };
  return typeof f.url === 'string' && URL_OK.test(f.url) ? { url: f.url, ...(typeof f.path === 'string' ? { path: f.path } : {}) } : undefined;
};
const WEATHER_SET = Object.fromEntries(WEATHER_KINDS.map((k) => [k, 1])) as Record<WeatherKind, 1>;
const WEAPON_SET = Object.fromEntries(DEFENSE_WEAPONS.map((k) => [k, 1])) as Record<DefenseWeapon, 1>;

function cleanMilitary(v: unknown): NpcMilitary {
  const m = (v ?? {}) as Partial<NpcMilitary>, division = pick(m.division, DIVISIONS, 'guarda'), d = DIVISIONS[division], rank = pick(m.rank, RANKS, 'soldado');
  return {
    division, rank, aura: RANKS[rank].unique && typeof m.aura === 'string' && Object.hasOwn(COMMAND_AURAS, m.aura) ? m.aura : null, weapon: pick(m.weapon, WEAPON_SET, 'espada'), shield: m.shield === true,
    skills: slugList(m.skills, NPC_LIMITS.skills), duty: pick(m.duty, BATTLE_DUTIES, d.duty), ring: pick(m.ring, DEFENSE_RINGS, d.ring),
    sector: GATE_IDS.includes(m.sector as GateId) ? (m.sector as GateId) : null,
    level: Math.round(num(m.level, 1, 60, 10)), hp: Math.round(num(m.hp, 0, 100_000, 0)), retreatAt: num(m.retreatAt, 0, 0.9, 0.2), cries: texts(m.cries, NPC_LIMITS.cries, 100),
  };
}

export function sanitizeNpc(input: unknown): NpcDef | null {
  const n = (input ?? {}) as Partial<NpcDef>;
  if (typeof n.slug !== 'string' || !SLUG.test(n.slug)) return null;
  const name = clampText(n.name, 60).trim();
  if (!name) return null;
  const lore = (n.lore ?? {}) as Partial<NpcDef['lore']>, p = (n.place ?? {}) as Partial<NpcPlace>;
  const seen = new Set<string>(), talk: NpcNode[] = [];
  for (const raw of arr(n.talk).slice(0, NPC_LIMITS.nodes)) {
    const t = (raw ?? {}) as Partial<NpcNode>;
    if (typeof t.id !== 'string' || !NODE.test(t.id) || seen.has(t.id)) continue;
    seen.add(t.id);
    talk.push({ id: t.id, text: clampText(t.text, 400), choices: arr(t.choices).slice(0, NPC_LIMITS.choices).map((x) => {
      const c = (x ?? {}) as Partial<NpcChoice>;
      return { text: clampText(c.text, 120), next: typeof c.next === 'string' ? c.next : '', bond: Math.round(num(c.bond, -3, 3, 0)), need: Math.round(num(c.need, 0, NPC_LIMITS.bond, 0)),
        ...(typeof c.mission === 'string' && SLUG.test(c.mission) ? { mission: c.mission } : {}), ...(c.reveals === true ? { reveals: true } : {}) };
    }) });
  }
  // resposta que leva a um trecho apagado vira fim de conversa
  for (const t of talk) for (const c of t.choices) if (!seen.has(c.next)) c.next = '';
  const actions: NpcDef['actions'] = {};
  for (const k of Object.keys(NPC_ACTIONS) as NpcAction[]) { const w = Math.round(num(n.actions?.[k], 0, 5, 0)); if (w) actions[k] = w; }
  const body = file(n.model), anims = file(n.model?.anims);
  const gear: NpcGear[] = [];
  for (const raw of arr(n.gear)) {
    const g = (raw ?? {}) as Partial<NpcGear>, f = file(g), kind = typeof g.kind === 'string' && Object.hasOwn(NPC_GEAR, g.kind) ? g.kind : null;
    if (!f || !kind || gear.some((o) => NPC_GEAR[o.kind].bone === NPC_GEAR[kind].bone)) continue;
    gear.push({ kind, ...f, size: num(g.size, 0.1, 2.5, NPC_GEAR[kind].size), hold: num(g.hold, 0, 1, NPC_GEAR[kind].hold), flip: typeof g.flip === 'boolean' ? g.flip : NPC_GEAR[kind].flip, ...(num(g.tilt, -60, 60, 0) ? { tilt: num(g.tilt, -60, 60, 0) } : {}) });
  }
  return {
    slug: n.slug, name, race: clampText(n.race, 40).trim(), title: clampText(n.title, 60).trim(),
    lore: { about: clampText(lore.about, 600), question: clampText(lore.question, 160), secret: clampText(lore.secret, 1200), need: Math.round(num(lore.need, 0, NPC_LIMITS.bond, 3)) },
    lines: texts(n.lines, NPC_LIMITS.lines, 140), talk, missions: slugList(n.missions, NPC_LIMITS.missions), actions,
    greeting: pick(n.greeting, NPC_GREETINGS, 'olha'),
    relations: arr(n.relations).map((x) => (x ?? {}) as Partial<NpcDef['relations'][number]>)
      .filter((x, i, all) => typeof x.npc === 'string' && SLUG.test(x.npc) && x.npc !== n.slug && all.findIndex((y) => y.npc === x.npc) === i)
      .slice(0, NPC_LIMITS.relations).map((x) => ({ npc: x.npc!, kind: pick(x.kind, NPC_RELATIONS, 'amizade'), line: clampText(x.line, 140) })),
    place: {
      map: typeof p.map === 'string' && SLUG.test(p.map) ? p.map : 'cidade', x: num(p.x, -400, 400, 0), z: num(p.z, -400, 400, 0), r: num(p.r, 1, 80, 6),
      stay: pick(p.stay, NPC_STAYS, 'area'), phases: keys(p.phases, DAY_PHASES), weather: keys(p.weather, WEATHER_SET),
      minutes: Math.round(num(p.minutes, 5, 240, 40)), pause: Math.round(num(p.pause, 0, 1440, 60)), chance: num(p.chance, 0.05, 1, 1),
    },
    size: num(n.size, 0.3, 6, 1.1), gear,
    ...(body ? { model: { ...body, ...(anims ? { anims } : {}) } } : {}),
    ...(n.military ? { military: cleanMilitary(n.military) } : {}),
  };
}

/** O que falta para o NPC poder ir ao jogo (`stop`) e o que só merece um aviso. `missions`/`npcs` = slugs que existem. */
export function npcIssues(n: NpcDef, known: { missions?: ReadonlySet<string>; npcs?: ReadonlySet<string> } = {}): { text: string; stop: boolean }[] {
  const out: { text: string; stop: boolean }[] = [], all = n.talk.flatMap((t) => t.choices);
  const say = (text: string, stop = false) => { out.push({ text, stop }); };
  if (n.talk.some((t) => !t.text.trim())) say('Há trecho de conversa sem texto.', true);
  if (all.some((c) => !c.text.trim())) say('Há resposta sem texto.', true);
  if (!n.model) say('Sem modelo 3D: não aparece no jogo.');
  if (!n.lines.length && !n.talk.length) say('Ele não tem nenhuma fala.');
  const reach = new Set<string>(), todo = n.talk.length ? [n.talk[0].id] : [];
  while (todo.length) { const id = todo.pop()!; if (reach.has(id)) continue; reach.add(id); for (const c of n.talk.find((t) => t.id === id)?.choices ?? []) if (c.next) todo.push(c.next); }
  const lost = n.talk.filter((t) => !reach.has(t.id));
  if (lost.length) say(`Nenhuma resposta leva a: ${lost.map((t) => t.id).join(', ')}.`);
  if (n.lore.secret && !n.lore.question && !all.some((c) => c.reveals)) say('A história secreta não tem pergunta que a revele.');
  const gone = [...new Set([...n.missions, ...all.flatMap((c) => (c.mission ? [c.mission] : []))])].filter((m) => known.missions && !known.missions.has(m));
  if (gone.length) say(`Missão que não existe: ${gone.join(', ')}.`, true);
  const nobody = n.relations.filter((r) => known.npcs && !known.npcs.has(r.npc));
  if (nobody.length) say(`Relação com NPC que não existe: ${nobody.map((r) => r.npc).join(', ')}.`);
  return out;
}

// ---------------------------------------------------------------------------
// Conversa e presença
// ---------------------------------------------------------------------------

/** As respostas que aparecem para quem tem esta amizade. A pergunta especial entra no primeiro trecho. */
export function npcChoices(n: NpcDef, nodeId: string, bond: number): NpcChoice[] {
  const i = n.talk.findIndex((t) => t.id === nodeId), list = (n.talk[i]?.choices ?? []).filter((c) => bond >= c.need);
  return i <= 0 && n.lore.question && n.lore.secret && bond >= n.lore.need ? [...list, { text: n.lore.question, next: '', bond: 0, need: n.lore.need, reveals: true }] : list;
}

/** A chave do sorteio do clima de um mapa: tem de ser a mesma que o jogo usa (App.tsx), senão a chuva do NPC é outra. */
export const weatherKey = (map: string) => (map === 'cidade' || map === 'arredores' ? 'aster:' : 'mundo:') + map;

const STEP = 5 * 60_000, DAY = 8 * 3_600_000, EPOCH = Date.UTC(2026, 0, 1);
const roll = (slug: string, t: number) => { let h = 2166136261 ^ Math.floor(t / STEP); for (let i = 0; i < slug.length; i++) h = Math.imul(h ^ slug.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/**
 * O NPC está à vista agora? Devolve até quando (ms; Infinity = sempre) ou null.
 * Visita: começa quando a hora e o clima batem e dura os minutos marcados, mesmo que a chuva pare antes. A conta
 * recomeça todo meio-dia do jogo, para todo aparelho chegar ao mesmo resultado sem guardar nada.
 */
export function npcHereUntil(n: Pick<NpcDef, 'slug' | 'place'>, now: number, weather: WeatherConfig, biome: Record<WeatherKind, number> = DEFAULT_BIOME_WEATHER): number | null {
  const p = n.place;
  if (p.stay !== 'visita') return Infinity;
  const noon = EPOCH + DAY / 2, start = noon + Math.floor((now - noon) / DAY) * DAY;
  for (let t = start; t <= now;) {
    const fits = (!p.phases.length || p.phases.includes(gameTime(t).phase)) && (!p.weather.length || p.weather.includes(weatherAt(weather, t, weatherKey(p.map), biome).kind));
    if (!fits) { t += STEP; continue; }
    const end = Math.min(t + p.minutes * 60_000, start + DAY);
    if (now < end && roll(n.slug, t) < p.chance) return end;
    if (now < end) return null;
    t += Math.ceil((p.minutes + p.pause) * 60_000 / STEP) * STEP;
  }
  return null;
}
