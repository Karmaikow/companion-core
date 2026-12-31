/**
 * Modos de câmera (Ajustes → Tela, ou a tecla T). Aqui fica só a conta, sem React e sem cena, testada em
 * cameraMode.test.ts; quem move a câmera é o CameraRig (Biome.tsx).
 *
 * - livre: a de sempre, de cima, gira só quando a pessoa arrasta.
 * - aventura: baixa e perto, atrás do ombro; vai se ajeitando atrás do Companion enquanto ele anda.
 * - tatica: alta e afastada, para enxergar os monstros em volta.
 */
export type CameraMode = 'livre' | 'aventura' | 'tatica';
export const CAMERA_MODES: CameraMode[] = ['livre', 'aventura', 'tatica'];
export const CAMERA_LABEL: Record<CameraMode, string> = { livre: 'Livre', aventura: 'Aventura', tatica: 'Tática' };

export interface CameraPreset {
  /** distância (m) com a tela deitada e em pé, e quanto a roda/pinça tira ou põe */
  dist: number; portrait: number; zoom: [number, number];
  /** inclinação: 0 = bem de cima, π/2 = na altura do chão; `tilt` = até onde arrastar para cima/baixo leva */
  polar: number; tilt: [number, number];
  fov: number;
  /** altura do ponto olhado, e quanto ele vai para a direita (o Companion fica um pouco à esquerda) */
  up: number; shoulder: number;
  /** rapidez para acompanhar (alvo, posição) */
  follow: [number, number];
  /** rad/s para voltar para trás do Companion andando (0 = nunca) */
  behind: number;
  /** balanço lento de lado */
  sway: number;
  /** com um prédio na frente, aceita chegar mais perto até esta distância antes de subir */
  near: number;
}

export const CAMERA_PRESETS: Record<CameraMode, CameraPreset> = {
  livre: { dist: 15, portrait: 21, zoom: [-6, 8], polar: 0.92, tilt: [0.92, 0.92], fov: 34, up: 0.9, shoulder: 0, follow: [3, 3.6], behind: 0, sway: 0.08, near: 15 },
  aventura: { dist: 7.5, portrait: 10.5, zoom: [-3, 4.5], polar: 1.2, tilt: [0.75, 1.42], fov: 46, up: 1.05, shoulder: 0.5, follow: [7, 9], behind: 0.9, sway: 0, near: 3.2 },
  tatica: { dist: 20, portrait: 27, zoom: [-5, 8], polar: 0.55, tilt: [0.55, 0.55], fov: 34, up: 0.4, shoulder: 0, follow: [3.5, 4], behind: 0, sway: 0, near: 20 },
};

/** Ajuste guardado pode vir de uma versão velha ou mexido à mão: o que não existe vira "livre". */
export const cameraModeOf = (v: unknown): CameraMode => (CAMERA_MODES.includes(v as CameraMode) ? (v as CameraMode) : 'livre');
export const nextCameraMode = (m: CameraMode): CameraMode => CAMERA_MODES[(CAMERA_MODES.indexOf(m) + 1) % CAMERA_MODES.length];

export const clamp = (v: number, [a, b]: [number, number]) => Math.min(b, Math.max(a, v));

/**
 * Giro da câmera (`az`) voltando para trás de quem anda na direção `heading`. Usa o seno da diferença: andar para a
 * frente não mexe, andar de lado vira aos poucos e vir na direção da câmera também não mexe (senão "para trás" no
 * teclado, que é relativo à câmera, faria tudo rodar sem parar).
 */
export function turnBehind(az: number, heading: number, speed: number, rate: number, dt: number): number {
  if (!rate || speed < 0.4) return az;
  return az + Math.sin(heading + Math.PI - az) * rate * Math.min(1, speed / 3) * dt;
}

/** Quanto a câmera sobe, em ordem de preferência, para fugir do que tapa a visão. */
const RAISE = [0, 0.2, 0.4, 0.6];
/**
 * Escolhe inclinação e distância com o Companion à vista. `hit(polar, dist)` diz a que distância do Companion algo
 * tapa aquela visão (null = livre). Preferência: como está → mais perto (até `near`) → mais de cima → o menos ruim.
 */
export function clearView(polar: number, dist: number, near: number, hit: (polar: number, dist: number) => number | null): { polar: number; dist: number } {
  let best = { polar, dist: 0 };
  for (const r of RAISE) {
    const p = Math.max(0.12, polar - r), h = hit(p, dist);
    if (h === null) return { polar: p, dist };
    const d = Math.max(1.6, h - 0.4);
    if (d >= near) return { polar: p, dist: d };
    if (d > best.dist) best = { polar: p, dist: d };
  }
  // debaixo de um toldo, visto de cima: colar a câmera na cabeça dele é pior que ver o toldo
  return best.dist < Math.min(near / 2, 5) ? { polar, dist } : best;
}
