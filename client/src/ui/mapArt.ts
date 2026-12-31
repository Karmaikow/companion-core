/**
 * Folhas ilustradas dos mapas e a conta que leva um ponto do jogo (metros) ao ponto certo do desenho. A arte é inclinada e
 * não segue a escala do jogo, então cada folha tem a sua conta. As imagens saem de scripts/pintar-mapa-mundo.mjs.
 */
import { WORLD_R } from '@rules';

/** Tamanho das três folhas (pontos da imagem). */
export const ART_W = 1400, ART_H = 1000;
export type Projection = (x: number, z: number) => [number, number];

/** Chão do mundo visto inclinado: mesmas constantes do script que pinta a folha. */
const K = 1240 / (WORLD_R * 2);
export const worldPoint: Projection = (x, z) => [ART_W / 2 + x * K, ART_H / 2 + 24 + z * K * 0.7];

// ---- cidade: pontos conhecidos (metros → ponto da arte original, 860 × 822)
const C: [number, number, number, number][] = [
  [0, 0, 481, 408], [0, -60, 482, 111], [60, 0, 827, 404], [0, 60, 483, 722], [-60, 0, 100, 405],
  [-24, -20.5, 254, 332], [21, -22.5, 711, 338], [36.5, 30, 683, 561], [-35.5, -33, 295, 230], [32, -39, 676, 230], [-38.5, 36.5, 235, 528], [-16.5, 48, 343, 636],
];
const S = ART_H / 822;
const plain = (x: number, z: number) => [481 + x * (x > 0 ? 346 / 60 : 381 / 60), 408 + z * (z > 0 ? 314 / 60 : 297 / 60)];
/** as quatro avenidas são retas na arte: prendem a deformação para quem anda por elas não sair da rua */
const ROADS = [-45, -30, -15, 15, 30, 45].flatMap((d) => [[d, 0], [0, d]]);
const PULL = [...C.map(([x, z, u, v]) => { const p = plain(x, z); return [x, z, u - p[0], v - p[1]]; }), ...ROADS.map(([x, z]) => [x, z, 0, 0])];
/** chapa fina: a deformação mais suave que passa por todos os pontos */
const bend = (x: number, z: number) => { const d2 = (x * x + z * z) / 3600; return d2 > 0 ? d2 * Math.log(d2) : 0; };
const WEIGHT = solve(PULL.map(([x, z], i) => [...PULL.map(([a, b]) => bend(x - a, z - b)), 1, x / 60, z / 60, PULL[i][2], PULL[i][3]])
  .concat([0, 1, 2].map((q) => [...PULL.map(([a, b]) => [1, a / 60, b / 60][q]), 0, 0, 0, 0, 0])));
/** Sistema linear com duas colunas de resultado (eliminação de Gauss). */
function solve(m: number[][]): [number, number][] {
  const n = m.length;
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = m[r][c] / m[c][c]; if (f) for (let k = c; k < n + 2; k++) m[r][k] -= f * m[c][k]; }
  }
  return m.map((row, i) => [row[n] / row[i], row[n + 1] / row[i]]);
}
export const cityPoint: Projection = (x, z) => {
  const n = PULL.length, p = plain(x, z), base = [1, x / 60, z / 60];
  WEIGHT.forEach(([a, b], i) => { const k = i < n ? bend(x - PULL[i][0], z - PULL[i][1]) : base[i - n]; p[0] += a * k; p[1] += b * k; });
  return [177 + p[0] * S, p[1] * S];
};

// ---- arredores: os anéis da arte são ovais; cada lado tem a sua régua (metros do centro → pontos da arte, 972 × 444)
const AT = [0, 73, 108, 150, 236, 262];
const RULE = { leste: [0, 116, 222, 340, 455, 478], oeste: [0, 119, 215, 330, 455, 478], sul: [0, 90, 145, 172, 205, 230], norte: [0, 106, 130, 180, 197, 202] };
const read = (rule: number[], r: number) => { let i = 1; while (i < AT.length - 1 && r > AT[i]) i++; return rule[i - 1] + ((rule[i] - rule[i - 1]) * (r - AT[i - 1])) / (AT[i] - AT[i - 1]); };
export const outskirtsPoint: Projection = (x, z) => {
  const r = Math.hypot(x, z), k = ART_W / 972; if (r < 1e-6) return [490 * k, 110 + 200 * k * 1.28];
  return [(490 + (x / r) * read(x > 0 ? RULE.leste : RULE.oeste, r)) * k, 110 + (200 + (z / r) * read(z > 0 ? RULE.sul : RULE.norte, r)) * k * 1.28];
};
