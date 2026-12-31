/**
 * O golpe da coleta: em que instante da animação a mão acerta o recurso, e como o recurso balança depois.
 *
 * O instante é medido na própria animação (altura da mão ao longo de uma volta), então vale para qualquer clipe que o
 * Administrador escolha. Dois jeitos de trabalhar:
 *  - "golpe" (machado, picareta): a mão despenca; o instante é quando ela chega embaixo;
 *  - "puxao" (colher, recolher): a mão desce devagar e trabalha no chão; o instante é quando ela começa a subir.
 */
import * as THREE from 'three';
import { gatherSlot, type ToolKey } from '@rules';

export interface Strike { /** segundos desde o começo da volta */ at: number; kind: 'golpe' | 'puxao' }

/** velocidade média da descida (m/s, corpo de 1 m) a partir da qual o movimento é uma pancada */
const FAST = 1.2;

/** `heights`: altura da mão em instantes igualmente espaçados de uma volta (a volta emenda no começo). */
export function findStrike(heights: number[], duration: number): Strike | null {
  const n = heights.length;
  if (n < 4 || !(duration > 0) || heights.some((h) => !Number.isFinite(h))) return null;
  const top = heights.indexOf(Math.max(...heights)), low = heights.indexOf(Math.min(...heights));
  const lo = heights[low], range = heights[top] - lo;
  if (range < 0.05) return null; // a mão quase não sai do lugar: não há golpe para marcar
  const dt = duration / n, h = (i: number) => heights[i % n];
  let start = top, hit = top;
  while (h(hit) > lo + range * 0.12) { if (h(hit) > lo + range * 0.8) start = hit; hit++; }
  const speed = (h(start) - h(hit)) / ((hit - start) * dt);
  if (speed >= FAST) return { at: (hit % n) * dt, kind: 'golpe' };
  let pull = low;
  while (h(pull) < lo + range * 0.2) pull++;
  return { at: (pull % n) * dt, kind: 'puxao' };
}

/** O instante `at` passou entre dois quadros? (`prev` negativo = a animação acabou de começar) */
export function crossed(prev: number, now: number, at: number): boolean {
  if (prev < 0) return now >= at;
  return now >= prev ? prev < at && at <= now : at > prev || at <= now;
}

/** Balanço do recurso `t` segundos depois do golpe: −1..1, começa e termina em zero. */
export function sway(t: number): number {
  return t < 0 || t > 0.9 ? 0 : Math.sin(t * 26) * Math.exp(-t * 6) * (1 - t / 0.9);
}

/** Papel da animação: só machado e picareta golpeiam; com foice, cinzel ou a mão ela colhe (extrair seiva não é machadada). */
export function gatherAct(category: string, tool: ToolKey | null): ReturnType<typeof gatherSlot> {
  const slot = gatherSlot(category);
  return tool !== 'machado' && tool !== 'picareta' && (slot === 'chop' || slot === 'mine') ? 'gather' : slot;
}

/** Mede o golpe de uma animação tocando uma volta dela no próprio modelo (na montagem, antes de aparecer). */
export function measureStrike(mixer: THREE.AnimationMixer, action: THREE.AnimationAction, hand: THREE.Object3D, scale: number): Strike | null {
  const duration = action.getClip().duration, n = 40, p = new THREE.Vector3(), heights: number[] = [];
  mixer.stopAllAction();
  action.reset().setEffectiveWeight(1).play();
  for (let i = 0; i < n; i++) { action.time = (duration * i) / n; mixer.update(0); heights.push(hand.getWorldPosition(p).y * scale); }
  action.stop();
  return findStrike(heights, duration);
}

/** O último golpe da Companion na coleta: quem desenha o recurso lê daqui (`id` novo = golpe novo). */
export const gatherHit = { id: 0, kind: 'golpe' as Strike['kind'] };
