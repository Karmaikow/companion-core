/**
 * O que está construído nos arredores de Áster: o Labirinto Prismático e as estruturas dos três anéis. Regra pura: o mesmo
 * traçado serve para desenhar, para a colisão e, na guerra, para o caminho da horda. Plano em docs/GUERRA_DE_ASTER.md.
 *
 * Os quatro setores são iguais, e cada um é espelhado na avenida do portão. Medidas em metros e ângulos em graus a partir
 * da avenida. Na paz a avenida passa reta; na guerra três barreiras de cristal a fecham e só resta o zigue-zague.
 */
import { CRATERS, DEAD_CRYSTALS, FIELDS_R, GATES, GATE_IDS, MOAT_OUT, OUT_ARRIVAL, ROAD_W, TRENCH_RINGS, type GateId } from './aster.ts';

const RAD = Math.PI / 180;
/** ponto a `r` do centro e `deg` para o lado da avenida do portão */
export function sectorPoint(g: GateId, r: number, deg: number): { x: number; z: number; a: number } {
  const a = Math.atan2(GATES[g].dz, GATES[g].dx) + deg * RAD;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, a };
}

export interface LabyrinthWall { x: number; z: number; len: number; rot: number }
export interface LabyrinthPillar { x: number; z: number }

/** os três anéis de parede: raio e as aberturas de cada meio setor (centro e meia largura, em graus) */
const MAZE: readonly { r: number; gaps: readonly (readonly [number, number])[] }[] = [
  { r: 104, gaps: [[17, 2], [38, 2]] },
  { r: 96, gaps: [[7.5, 2], [31, 2]] },
  { r: 88, gaps: [[15, 2.1], [41, 2.1]] },
];
/** paredes que cortam os corredores: ângulo e de que raio a que raio */
const SPOKES: readonly (readonly [number, number, number])[] = [[3.6, 96, 104], [21.5, 91.8, 96], [26, 88, 104], [36, 88, 96]];
/** meia largura livre da avenida onde as paredes encostam nela */
const AVENUE = ROAD_W + 1.3, MODULE = 6.2;

const built = (() => {
  const walls: LabyrinthWall[] = [], pillars: LabyrinthPillar[] = [];
  const post = (x: number, z: number) => { if (!pillars.some((p) => Math.hypot(p.x - x, p.z - z) < 1.2)) pillars.push({ x, z }); };
  for (const g of GATE_IDS) for (const s of [-1, 1]) {
    for (const { r, gaps } of MAZE) {
      let from = Math.asin(AVENUE / r) / RAD;
      for (const [mid, half] of [...gaps, [45, 0] as const]) {
        const to = mid - half, n = Math.max(1, Math.round(((to - from) * RAD * r) / MODULE)), step = (to - from) / n;
        for (let i = 0; i < n; i++) { const p = sectorPoint(g, r, s * (from + (i + 0.5) * step)); walls.push({ x: p.x, z: p.z, len: step * RAD * r, rot: -p.a + Math.PI / 2 }); }
        for (const d of half ? [from, to] : [from]) { const p = sectorPoint(g, r, s * d); post(p.x, p.z); }
        from = mid + half;
      }
    }
    for (const [d, r0, r1] of SPOKES) {
      const n = Math.max(1, Math.round((r1 - r0) / MODULE)), len = (r1 - r0) / n;
      for (let i = 0; i < n; i++) { const p = sectorPoint(g, r0 + (i + 0.5) * len, s * d); walls.push({ x: p.x, z: p.z, len, rot: -p.a }); }
      for (const r of [r0, r1]) { const p = sectorPoint(g, r, s * d); post(p.x, p.z); }
    }
  }
  return { walls, pillars };
})();
export const LABYRINTH_WALLS: readonly LabyrinthWall[] = built.walls;
/** pilares nas pontas e nos encontros das paredes */
export const LABYRINTH_PILLARS: readonly LabyrinthPillar[] = built.pillars;
/** barreiras de cristal que fecham as avenidas na guerra */
export const LABYRINTH_BARRIERS: readonly (LabyrinthWall & { gate: GateId })[] = GATE_IDS.flatMap((gate) => MAZE.map(({ r }) => {
  const p = sectorPoint(gate, r, 0); return { gate, x: p.x, z: p.z, len: AVENUE * 2, rot: -p.a + Math.PI / 2 };
}));
/** fundo dos becos: onde um baú pode aparecer */
export const LABYRINTH_NOOKS: readonly { x: number; z: number }[] = GATE_IDS.flatMap((g) => [-1, 1].flatMap((s) => [[92, 23.9], [92, 33.6]].map(([r, d]) => { const p = sectorPoint(g, r, s * d); return { x: p.x, z: p.z }; })));
/** lugares das máquinas dos engenheiros, ao lado do caminho da horda */
export const LABYRINTH_SLOTS: readonly { x: number; z: number; gate: GateId }[] = GATE_IDS.flatMap((gate) => [-1, 1].flatMap((s) => [[90.4, 10.8], [92, 19]].map(([r, d]) => { const p = sectorPoint(gate, r, s * d); return { x: p.x, z: p.z, gate }; })));

export type OutpostKind = 'torre' | 'arco' | 'oficina' | 'enfermaria' | 'plataforma' | 'abrigo' | 'marco' | 'parapeito' | 'vigia' | 'acampamento' | 'sirene' | 'ruina' | 'fenda';
/** altura de cada peça e o que ela ocupa no chão (largura de frente × fundo); `open`: dá para passar por dentro */
export const OUTPOSTS: Record<OutpostKind, { label: string; h: number; w: number; d: number; open?: boolean }> = {
  torre: { label: 'Torre de arqueiros', h: 6.6, w: 4.8, d: 4.8 }, arco: { label: 'Entrada do Labirinto', h: 6, w: 10, d: 2.1, open: true },
  oficina: { label: 'Oficina dos engenheiros', h: 4.8, w: 4.3, d: 4.1 }, enfermaria: { label: 'Enfermaria de campo', h: 4.8, w: 4.9, d: 4.3 },
  plataforma: { label: 'Plataforma de artilharia', h: 4.6, w: 6.3, d: 6 }, abrigo: { label: 'Abrigo', h: 3.2, w: 4.1, d: 3.2 },
  marco: { label: 'Marco rúnico', h: 3.2, w: 1.1, d: 1.1 }, parapeito: { label: 'Parapeito', h: 1.25, w: 4.6, d: 1.3 },
  vigia: { label: 'Posto de vigia', h: 10, w: 4, d: 4.2 }, acampamento: { label: 'Acampamento de patrulha', h: 2.8, w: 6.3, d: 4.7 },
  sirene: { label: 'Sirene mágica', h: 4.8, w: 3.6, d: 2.8 }, ruina: { label: 'Ruína', h: 3.6, w: 4.9, d: 4.1 }, fenda: { label: 'Fenda dos Distorcidos', h: 7, w: 6.4, d: 3 },
};
/** `rot`: a frente (+z do modelo) olha para fora da cidade; some ou aparece com a guerra em `war` */
export interface Outpost { kind: OutpostKind; gate: GateId; x: number; z: number; rot: number; war?: true }

/** estruturas de cada meio setor: tipo, raio, ângulo e para onde a frente olha */
const PLACES: readonly (readonly [OutpostKind, number, number, ('fora' | 'dentro')?])[] = [
  ['torre', 92, 5.5], ['torre', 100, 6.4], ['arco', 104, 17],
  ['plataforma', 127, 11], ['abrigo', 127.5, 27, 'dentro'],
  ['vigia', 190, 14], ['ruina', 176, 36], ['ruina', 214, 27, 'dentro'],
];
const clear = (x: number, z: number, r: number) => Math.hypot(x - OUT_ARRIVAL.x, z - OUT_ARRIVAL.z) > r + 14
  && !CRATERS.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + r) && !DEAD_CRYSTALS.some((c) => Math.hypot(c.x - x, c.z - z) < r + 0.8);
export const OUTPOST_LIST: readonly Outpost[] = (() => {
  const out: Outpost[] = [];
  const put = (kind: OutpostKind, gate: GateId, r: number, deg: number, look: 'fora' | 'dentro' = 'fora', war?: true) => {
    const o = OUTPOSTS[kind], body = Math.hypot(o.w, o.d) / 2;
    // fora do Labirinto, escorrega de lado até um lugar sem cratera nem cristal
    let d = deg;
    if (r > 110 && kind !== 'parapeito') for (let k = 0; k < 24; k++) { d = deg + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.8 * Math.sign(deg || 1); const p = sectorPoint(gate, r, d); if (clear(p.x, p.z, body) && Math.abs(Math.sin(d * RAD) * r) > ROAD_W + body) break; }
    const p = sectorPoint(gate, r, d);
    out.push({ kind, gate, x: p.x, z: p.z, rot: Math.PI / 2 - p.a + (look === 'dentro' ? Math.PI : 0), ...(war ? { war } : {}) });
  };
  GATE_IDS.forEach((g, i) => {
    for (const s of [-1, 1]) {
      for (const [kind, r, d, look] of PLACES) put(kind, g, r, s * d, look);
      // trincheiras: parapeitos na borda de dentro, com passagens, e marcos entre eles
      for (const t of TRENCH_RINGS) for (let k = 0; k < 9; k++) {
        const r = t - 4.4, d = 5 + k * 4.5;
        if (k % 3 === 2) put('marco', g, r, s * d); else put('parapeito', g, r, s * d);
      }
      put('fenda', g, FIELDS_R - 24, s * 7, 'dentro', true);
    }
    put('sirene', g, 160, 5); put('acampamento', g, 172, -11, 'dentro');
    // apoio no canto protegido entre dois setores, com saída só para o lado do fosso
    put(i % 2 ? 'enfermaria' : 'oficina', g, 93, 45, 'dentro');
  });
  return out;
})();

export interface Solid { x: number; z: number; r: number }
/** uma caixa no chão vira uma fila de círculos */
function boxSolids(x: number, z: number, w: number, d: number, rot: number, out: Solid[]) {
  const long = Math.max(w, d), r = Math.min(w, d) / 2, n = Math.max(1, Math.ceil((long - 2 * r) / (r * 1.3)) + 1), a = w >= d ? rot : rot - Math.PI / 2;
  for (let i = 0; i < n; i++) { const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * (long - 2 * r); out.push({ x: x + Math.cos(a) * t, z: z - Math.sin(a) * t, r }); }
}
export const WALL_THICK = 1.2;
/** Obstáculos do chão: paredes, pilares e estruturas; na guerra, também as barreiras e as fendas. */
export function outskirtsSolids(war: boolean): Solid[] {
  const out: Solid[] = [];
  for (const w of war ? [...LABYRINTH_WALLS, ...LABYRINTH_BARRIERS] : LABYRINTH_WALLS) boxSolids(w.x, w.z, w.len, WALL_THICK, w.rot, out);
  for (const p of LABYRINTH_PILLARS) out.push({ x: p.x, z: p.z, r: 0.8 });
  for (const o of OUTPOST_LIST) {
    if (o.war && !war) continue;
    const s = OUTPOSTS[o.kind];
    // o arco: dois pés, com ~4 m livres no meio
    if (s.open) { for (const k of [-1, 1]) boxSolids(o.x + Math.cos(o.rot) * k * 3.5, o.z - Math.sin(o.rot) * k * 3.5, s.w / 2 - 2, 1.4, o.rot, out); continue; }
    boxSolids(o.x, o.z, s.w, s.d, o.rot, out);
  }
  return out;
}

/**
 * Distância andando (m) de cada ponto de `from` até `to`, sem atravessar obstáculo (Infinity: não há caminho). Grade de 1 m,
 * para teste e, na guerra, para conferir o caminho da horda. `body`: raio de quem anda.
 */
export function outskirtsWalk(war: boolean, to: { x: number; z: number }, from: readonly { x: number; z: number }[], body = 0.5, R = 125): number[] {
  const N = R * 2 + 1, blocked = new Uint8Array(N * N), at = (x: number, z: number) => (Math.round(z) + R) * N + Math.round(x) + R;
  for (const s of outskirtsSolids(war)) {
    const k = s.r + body;
    for (let z = Math.ceil(s.z - k); z <= s.z + k; z++) for (let x = Math.ceil(s.x - k); x <= s.x + k; x++) if (Math.abs(x) <= R && Math.abs(z) <= R && Math.hypot(x - s.x, z - s.z) < k) blocked[at(x, z)] = 1;
  }
  for (let z = -R; z <= R; z++) for (let x = -R; x <= R; x++) if (Math.hypot(x, z) < MOAT_OUT[1] + 0.8 + body && Math.min(Math.abs(x), Math.abs(z)) > 2.5) blocked[at(x, z)] = 1;
  const dist = new Float32Array(N * N).fill(Infinity), queue = [at(to.x, to.z)]; dist[queue[0]] = 0;
  for (let i = 0; i < queue.length; i++) {
    const c = queue[i], x = c % N, z = Math.floor(c / N);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, n = nz * N + nx;
      if (nx < 0 || nz < 0 || nx >= N || nz >= N || blocked[n] || dist[n] < Infinity) continue;
      dist[n] = dist[c] + 1; queue.push(n);
    }
  }
  return from.map((p) => dist[at(p.x, p.z)]);
}
