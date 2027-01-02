/**
 * Posição dos botões de ação no celular deitado (ataque, pular, defender e as 9 habilidades; sentar mora no menu).
 * Cada botão guarda o CENTRO a partir do canto de baixo à direita (px). Sem ajuste da pessoa, vale o arco padrão:
 * duas voltas de habilidades em volta do ataque, com folga entre os botões. O CSS lê tudo por variáveis
 * (--ui-<id>-r, --ui-<id>-b, --ui-s), então o jogo não precisa re-renderizar para mover um botão.
 */
import { create } from 'zustand';

export const HUD_SLOTS = [1, 2, 3, 4, 5, 6, 7, 8, 9] as const;
export type HudId = 'attack' | 'jump' | 'block' | `s${(typeof HUD_SLOTS)[number]}`;
export const HUD_IDS: HudId[] = ['attack', 'jump', 'block', ...HUD_SLOTS.map((n) => `s${n}` as HudId)];

/** Tamanho (px, antes do ajuste de tamanho) e nome de cada botão. */
export const HUD_SIZE: Record<HudId, number> = {
  attack: 78, jump: 40, block: 40,
  s1: 46, s2: 46, s3: 46, s4: 46, s5: 42, s6: 42, s7: 42, s8: 42, s9: 42,
};
export const HUD_LABEL: Record<HudId, string> = {
  attack: 'Atacar', jump: 'Pular', block: 'Defender',
  s1: '1', s2: '2', s3: '3', s4: '4', s5: '5', s6: '6', s7: '7', s8: '8', s9: '9',
};

export interface HudPos { r: number; b: number }
export const SIZE_MIN = 0.8, SIZE_MAX = 1.4;
const KEY = 'companion-core:hud:v1';

interface Saved { pos: Partial<Record<HudId, HudPos>>; size: number }
function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (v && typeof v === 'object') {
      const pos: Saved['pos'] = {};
      for (const id of HUD_IDS) { const p = v.pos?.[id]; if (p && Number.isFinite(p.r) && Number.isFinite(p.b)) pos[id] = { r: p.r, b: p.b }; }
      const size = Number.isFinite(v.size) ? Math.min(SIZE_MAX, Math.max(SIZE_MIN, v.size)) : 1;
      return { pos, size };
    }
  } catch { /* padrão */ }
  return { pos: {}, size: 1 };
}

/** Arco padrão: o ataque no canto; 4 habilidades na volta de dentro, 5 na de fora; pular e defender do lado de fora. */
export function defaultPos(id: HudId, h = typeof innerHeight === 'number' ? innerHeight : 390): HudPos {
  const cx = 62, cy = 60; // centro do ataque
  if (id === 'attack') return { r: cx, b: cy };
  const k = Math.min(1, Math.max(0.9, (h - 130) / 215)); // telas baixas apertam o arco
  const at = (radius: number, deg: number) => { const a = (deg * Math.PI) / 180; return { r: Math.round(cx + radius * k * Math.cos(a)), b: Math.round(cy + radius * k * Math.sin(a)) }; };
  if (id === 'block') return at(204, -3);
  if (id === 'jump') return at(204, 12);
  const n = Number(id.slice(1));
  return n <= 4 ? at(98, -4 + (n - 1) * 32.6) : at(152, -3 + (n - 5) * 23.2);
}

interface HudState extends Saved {
  /** editor de posição aberto */
  editing: boolean;
  setPos: (id: HudId, p: HudPos, save?: boolean) => void;
  setSize: (n: number) => void;
  edit: (on: boolean) => void;
  reset: () => void;
  persist: () => void;
}

export const useHud = create<HudState>((set, get) => ({
  ...load(),
  editing: false,
  setPos: (id, p, save = false) => { set({ pos: { ...get().pos, [id]: p } }); if (save) get().persist(); },
  setSize: (n) => { set({ size: Math.min(SIZE_MAX, Math.max(SIZE_MIN, n)) }); get().persist(); },
  edit: (on) => set({ editing: on }),
  reset: () => { set({ pos: {}, size: 1 }); try { localStorage.removeItem(KEY); } catch { /* ok */ } },
  persist: () => { try { const { pos, size } = get(); localStorage.setItem(KEY, JSON.stringify({ pos, size })); } catch { /* só nesta sessão */ } },
}));

/** folga entre o pulo/escudo e os outros botões (px) */
const GAP = 5;
/**
 * Posição de agora de um botão: a da pessoa ou a padrão. O pulo e o escudo sem lugar escolhido desviam do que a pessoa
 * arrastou: vão para o espaço livre mais perto do lugar padrão (antes ficavam por cima de uma habilidade).
 */
export function hudPos(id: HudId, pos: Saved['pos'] = useHud.getState().pos, size = useHud.getState().size): HudPos {
  const own = pos[id];
  if (own) return own;
  const home = defaultPos(id);
  if (id !== 'jump' && id !== 'block') return home;
  // o escudo escolhe primeiro; o pulo desvia também dele
  const taken = HUD_IDS.filter((o) => o !== id && (id === 'jump' || o !== 'jump' || !!pos.jump)).map((o) => ({ ...hudPos(o, pos, size), d: ((HUD_SIZE[id] + HUD_SIZE[o]) / 2) * size + GAP }));
  const half = (HUD_SIZE[id] * size) / 2 + 2;
  const free = (p: HudPos) => p.b >= half && p.r >= half && taken.every((o) => Math.hypot(p.r - o.r, p.b - o.b) >= o.d);
  if (free(home)) return home;
  for (let far = 4; far <= 260; far += 4) for (let i = 0; i < 24; i++) {
    const a = (i / 24) * 2 * Math.PI, p = { r: Math.round(home.r + Math.cos(a) * far), b: Math.round(home.b + Math.sin(a) * far) };
    if (free(p)) return p;
  }
  return home;
}

/** Escreve as variáveis de CSS na raiz. */
function apply() {
  if (typeof document === 'undefined') return;
  const st = document.documentElement.style, { pos, size } = useHud.getState();
  for (const id of HUD_IDS) { const p = hudPos(id, pos); st.setProperty(`--ui-${id}-r`, p.r + 'px'); st.setProperty(`--ui-${id}-b`, p.b + 'px'); }
  st.setProperty('--ui-s', String(size));
  // passeio: o pulo vem para perto do botão grande (a não ser que a pessoa tenha escolhido o lugar dele), e ao lado o de abrir as habilidades
  const main = hudPos('attack', pos), walk = pos.jump ?? { r: main.r + 82 * size, b: Math.max(24, main.b - 20) };
  const spots: HudPos[] = [{ r: walk.r + 50 * size, b: walk.b }, { r: main.r, b: main.b + 72 * size }, { r: main.r, b: main.b - 72 * size }, { r: main.r + 72 * size, b: main.b + 36 * size }];
  const free = spots.find((p) => p.b >= 24 && [{ ...main, d: 62 }, { ...walk, d: 44 }].every((o) => Math.hypot(p.r - o.r, p.b - o.b) >= o.d * size)) ?? spots[1];
  st.setProperty('--ui-jump-walk-r', walk.r + 'px'); st.setProperty('--ui-jump-walk-b', walk.b + 'px');
  st.setProperty('--ui-peek-r', free.r + 'px'); st.setProperty('--ui-peek-b', free.b + 'px');
}
apply();
useHud.subscribe(apply);
if (typeof window !== 'undefined') window.addEventListener('resize', apply);
