/**
 * Evolução das caudas de Shiori, a Senhora do Horizonte (GDD do Alto Comando, 7.2): começa cada guerra com uma e, enquanto
 * está de pé, ganha outras até nove. Regra pura: quem chama passa o tempo. Números são proposta, para ajustar jogando.
 */
import type { NpcMilitary } from './npcs.ts';

export const MAX_TAILS = 9;
/** nome de cada estágio, de uma a nove caudas */
export const TAIL_STAGES = ['Inicial', 'Despertar', 'Aperfeiçoamento', 'Ascensão', 'Maestria', 'Harmonia', 'Ilusão Superior', 'Lenda', 'Nove Caudas'] as const;
/** a nona chega com esta fração da guerra: na de 38 min, uma nova a cada ~4 min e a última no combate com o chefe */
const FULL_AT = 0.85;
/** ataque a mais por cauda além da primeira */
export const TAIL_POWER = 0.04;

/** Quem tem caudas que crescem: quem carrega a aura do horizonte (só Shiori). */
export const growsTails = (m?: Pick<NpcMilitary, 'aura'>) => m?.aura === 'horizonte';
/** Caudas depois de `stood` s de pé numa guerra de `length` s. */
export function tailsAt(stood: number, length: number): number {
  if (!(stood > 0) || !(length > 0)) return 1;
  return Math.min(MAX_TAILS, 1 + Math.floor((stood / (length * FULL_AT)) * (MAX_TAILS - 1) + 1e-6));
}
export const tailPower = (tails = 1) => 1 + TAIL_POWER * (Math.max(1, Math.min(MAX_TAILS, tails)) - 1);
