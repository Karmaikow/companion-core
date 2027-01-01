/** Contas da multidão (ver crowd.ts), separadas para testar sem placa de vídeo. */

/** Um clipe gravado: linhas da textura de ossos, uma por amostra. */
export interface ClipRows { start: number; frames: number; seconds: number }
/** Amostras por segundo: entre duas, a placa mistura as poses. */
export const CROWD_FPS = 15;

/** As duas linhas da textura e quanto misturar no instante `t` (s) de um clipe que se repete. */
export function crowdFrame(c: ClipRows, t: number): [number, number, number] {
  const u = (((t / c.seconds) % 1) + 1) % 1 * c.frames, i = Math.min(c.frames - 1, Math.floor(u));
  return [c.start + i, c.start + (i + 1) % c.frames, u - i];
}

/**
 * Quem ganha o corpo completo: os mais perto, até `max`. Quem já tem só perde depois de se afastar um pouco mais
 * (`slack`), para não ficar trocando na fronteira.
 */
export function pickFull<T extends { id: string; d: number }>(list: readonly T[], had: ReadonlySet<string>, radius: number, slack: number, max: number): Set<string> {
  return new Set(list.filter((o) => o.d < radius + (had.has(o.id) ? slack : 0)).sort((a, b) => (a.d - (had.has(a.id) ? slack : 0)) - (b.d - (had.has(b.id) ? slack : 0))).slice(0, max).map((o) => o.id));
}
