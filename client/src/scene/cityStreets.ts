/** Ruas de Áster: o anel em volta da praça, as quatro avenidas e as ruas em diagonal. O chão (`cityGround`) desenha o mesmo traçado. */
export const RING_ROAD: readonly [number, number] = [20.6, 25];
/** meia largura da avenida e da rua em diagonal (m) */
export const AVENUE_HW = 3.6, LANE_HW = 1.7;
/** até onde vão as avenidas e as diagonais do norte e do sul */
export const AVENUE_END = 58.2, LANE_END_N = 46.8, LANE_END_S = 42.6;

/** Distância até a rua mais perto (negativa = em cima da rua). */
export function streetDistance(x: number, z: number): number {
  const r = Math.hypot(x, z), ax = Math.abs(x), az = Math.abs(z);
  const ring = Math.max(RING_ROAD[0] - r, r - RING_ROAD[1]);
  const along = Math.max(ax, az), avenue = Math.max(Math.min(ax, az) - AVENUE_HW, RING_ROAD[0] - along, along - AVENUE_END);
  const run = (ax + az) * Math.SQRT1_2, lane = Math.max(Math.abs(ax - az) * Math.SQRT1_2 - LANE_HW, RING_ROAD[0] - run, run - (z < 0 ? LANE_END_N : LANE_END_S));
  return Math.min(ring, avenue, lane);
}
