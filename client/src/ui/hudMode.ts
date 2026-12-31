/**
 * Tela que se adapta (celular deitado): passeando fica quase vazia, perto de um recurso o botão grande vira "Coletar",
 * e na luta aparecem as habilidades e a vida do alvo. Aqui mora só a decisão (sem React e sem 3D, testada em
 * hudMode.test.ts); quem olha o jogo e avisa a tela é o HudModeWatcher (AdaptiveHud.tsx).
 */
import { create } from 'zustand';

export type HudMode = 'passeio' | 'coleta' | 'luta';
export interface HudEnemy { key: string; name: string; level: number; /** 0–1 */ hp: number; dist: number; /** brigando com o Companion */ hostile: boolean }
export interface HudInput {
  now: number;
  enemies: HudEnemy[];
  /** alvo travado pela pessoa */
  focus: string | null;
  /** último golpe dado ou levado, ou toque em ataque/habilidade (mesmo relógio de `now`) */
  lastAct: number;
  /** recurso ao alcance, com algo para coletar */
  node: string | null;
}
export interface HudState { mode: HudMode; /** a luta fica na tela até aqui, para não piscar */ until: number; target: HudEnemy | null; node: string | null }

/** monstro bravo até esta distância (m) põe a tela de luta; manso, só bem perto */
export const HOSTILE_R = 16, TAME_R = 8;
/** quanto a tela de luta demora a sair depois do último motivo (ms) */
export const FIGHT_LINGER_MS = 4000;

export const HUD_START: HudState = { mode: 'passeio', until: -1e9, target: null, node: null };

export function nextHud(prev: HudState, i: HudInput): HudState {
  const alive = i.enemies.filter((e) => e.hp > 0).sort((a, b) => a.dist - b.dist);
  const locked = i.focus ? alive.find((e) => e.key === i.focus) ?? null : null;
  const angry = alive.find((e) => e.hostile && e.dist <= HOSTILE_R) ?? null;
  // manso por perto: as habilidades já aparecem para começar a caçada, mas sem tomar o lugar do "Coletar"
  const tame = !i.node && alive[0] && alive[0].dist <= TAME_R ? alive[0] : null;
  const recent = i.lastAct + FIGHT_LINGER_MS;
  const until = locked || angry ? i.now + FIGHT_LINGER_MS : Math.max(prev.until, recent);
  const fight = i.now < until || !!tame;
  return { mode: fight ? 'luta' : i.node ? 'coleta' : 'passeio', until, target: fight ? locked ?? angry ?? tame : null, node: i.node };
}

/** O que a tela mostra agora. `showSkills` abre as habilidades fora da luta (curar, treinar). */
interface HudView { mode: HudMode; node: string | null; target: { name: string; level: number; hp: number } | null }
export const useHudMode = create<HudView>(() => ({ mode: 'passeio', node: null, target: null }));
export const hudPeek = { at: -1e9 };
export const showSkills = () => { hudPeek.at = performance.now(); };
