/**
 * Conserto do rig automático dos bichos (quadrúpede, ave, dragão, aranha, kaiju…), que não têm um corpo padrão como o
 * humano. O Mesh2Motion liga cada ponto ao osso mais próximo em linha reta, então um rabo caído gruda na pata de trás e
 * uma asa fechada gruda no corpo. Aqui a distância é medida andando PELA SUPERFÍCIE do modelo: da ponta do rabo até a
 * pata o caminho passa pelo quadril e é longo, mesmo que os dois quase se toquem.
 *
 * 1. Rabo: acha o rabo da malha (o que há de mais longe de todos os outros ossos) e, se os ossos do rabo estão fora
 *    dele, leva as juntas para o meio do rabo. Só a posição muda: as animações continuam valendo.
 * 2. Pele: cada ponto preso a um membro muito mais longe que outro, pela superfície, troca de membro.
 *
 * Modelo que já está certo não muda.
 */
import * as THREE from 'three';

export interface CreatureInput {
  positions: ArrayLike<number>;
  index: ArrayLike<number>;
  joints: ArrayLike<number>;
  weights: ArrayLike<number>;
  /** `parent` = índice do osso pai (-1 na raiz) */
  bones: { name: string; at: THREE.Vector3; parent: number }[];
}
export interface CreatureFix { joints: Uint16Array; weights: Float32Array; loosened: number; moved: Map<number, THREE.Vector3> }

const TRUNK = /^(root|armature|hips|pelvis|spine|neck|head|stomach|ribcage|nose|chin|ear|mouth|horn|teeth)|anchor/i;
const CORE = /^(hips|pelvis|spine|neck|head(?!.*tip))/i;
const TAIL = /^tail/i;
const LIMB = /leg|wing|hand/i;
/** troca de membro quando o caminho até o atual passa de AWAY × o melhor + MARGIN × tamanho do modelo */
const AWAY = 2, MARGIN = 0.07, SMOOTH_STEPS = 6;

type Weights = Map<number, number>;
const give = (w: Weights, bone: number, x: number) => { if (x > 0) w.set(bone, (w.get(bone) ?? 0) + x); };

/** Pontos em caixinhas, para achar o mais próximo sem comparar com todos. */
class Grid {
  private cells = new Map<string, number[]>();
  constructor(private p: Float32Array, private ids: number[], private cell: number) {
    for (const i of ids) { const k = this.key(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); const c = this.cells.get(k); if (c) c.push(i); else this.cells.set(k, [i]); }
  }
  private key(x: number, y: number, z: number, dx = 0, dy = 0, dz = 0) { const c = this.cell; return `${Math.floor(x / c) + dx},${Math.floor(y / c) + dy},${Math.floor(z / c) + dz}`; }
  nearest(x: number, y: number, z: number, ok: (i: number) => boolean = () => true, limit = Infinity): { i: number; d: number } | null {
    let best = -1, bd = limit;
    const look = (i: number) => { const d = Math.hypot(this.p[i * 3] - x, this.p[i * 3 + 1] - y, this.p[i * 3 + 2] - z); if (d < bd && ok(i)) { bd = d; best = i; } };
    for (let r = 0; (r - 1) * this.cell < bd; r++) {
      if (r > 8) { this.ids.forEach(look); break; } // longe de tudo: olhar ponto por ponto sai mais barato
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) for (let c = -r; c <= r; c++) {
        if (Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) !== r) continue;
        this.cells.get(this.key(x, y, z, a, b, c))?.forEach(look);
      }
    }
    return best < 0 ? null : { i: best, d: bd };
  }
}

/** Menor caminho pela superfície a partir de vários pontos de partida (Dijkstra com fila em árvore). */
function walk(n: number, start: Int32Array, to: Int32Array, len: Float32Array, seeds: Iterable<[number, number]>): Float32Array {
  const dist = new Float32Array(n).fill(Infinity);
  const heap: number[] = [], cost: number[] = [];
  const push = (v: number, d: number) => {
    let i = heap.length; heap.push(v); cost.push(d);
    while (i) { const p = (i - 1) >> 1; if (cost[p] <= d) break; heap[i] = heap[p]; cost[i] = cost[p]; i = p; }
    heap[i] = v; cost[i] = d;
  };
  for (const [v, d] of seeds) if (d < dist[v]) { dist[v] = d; push(v, d); }
  while (heap.length) {
    const v = heap[0], d = cost[0], lv = heap.pop()!, ld = cost.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && cost[c + 1] < cost[c]) c++; if (cost[c] >= ld) break; heap[i] = heap[c]; cost[i] = cost[c]; i = c; }
      heap[i] = lv; cost[i] = ld;
    }
    if (d > dist[v] + 1e-6) continue;
    for (let e = start[v]; e < start[v + 1]; e++) { const u = to[e], nd = d + len[e]; if (nd < dist[u] - 1e-7) { dist[u] = nd; push(u, dist[u]); } }
  }
  return dist;
}

export function fixCreatureWeights({ positions, index, joints, weights, bones }: CreatureInput): CreatureFix | null {
  if (!bones.some((b) => TAIL.test(b.name) || LIMB.test(b.name))) return null;
  const n = positions.length / 3, P = Float32Array.from(positions);
  const box = new THREE.Box3().setFromArray(P), dim = box.getSize(new THREE.Vector3()), size = dim.length();
  if (!(size > 0)) return null;

  // emendas da textura repetem o ponto: vira um só
  const step = size * 1e-4, seen = new Map<string, number>(), rep = new Int32Array(n), ids: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[i * 3] / step)},${Math.round(P[i * 3 + 1] / step)},${Math.round(P[i * 3 + 2] / step)}`;
    const s = seen.get(k);
    if (s === undefined) { seen.set(k, i); rep[i] = i; ids.push(i); } else rep[i] = s;
  }
  const near = new Map<number, Set<number>>();
  const link = (a: number, b: number) => { if (a !== b) { (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b); (near.get(b) ?? near.set(b, new Set()).get(b)!).add(a); } };
  const root = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = rep[index[t]], b = rep[index[t + 1]], c = rep[index[t + 2]];
    link(a, b); link(b, c); link(c, a); root[find(a)] = find(b); root[find(b)] = find(c);
  }
  const grid = new Grid(P, ids, size / 64);
  // tufos soltos (pelo, chifre, pena) se ligam ao pedaço mais perto, senão ninguém chega neles andando
  for (let round = 0; round < 12; round++) {
    const parts = new Map<number, number[]>();
    for (const i of ids) { const r = find(i), p = parts.get(r); if (p) p.push(i); else parts.set(r, [i]); }
    if (parts.size < 2) break;
    const main = [...parts].reduce((a, b) => (b[1].length > a[1].length ? b : a))[0];
    for (const [r, part] of parts) {
      if (r === main) continue;
      let best: { a: number; b: number; d: number } | null = null;
      const every = Math.max(1, Math.floor(part.length / 60)), own = find(r);
      for (let k = 0; k < part.length; k += every) {
        const a = part[k], hit = grid.nearest(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], (i) => find(i) !== own, best?.d);
        if (hit) best = { a, b: hit.i, d: hit.d };
      }
      if (best) { link(best.a, best.b); root[find(best.a)] = find(best.b); }
    }
  }
  const start = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) start[i + 1] = start[i] + (near.get(i)?.size ?? 0);
  const to = new Int32Array(start[n]), len = new Float32Array(start[n]);
  for (const [i, set] of near) { let e = start[i]; for (const j of set) { to[e] = j; len[e++] = Math.hypot(P[i * 3] - P[j * 3], P[i * 3 + 1] - P[j * 3 + 1], P[i * 3 + 2] - P[j * 3 + 2]); } }
  const spread = (seeds: Iterable<[number, number]>) => walk(n, start, to, len, seeds);

  // tronco, rabo e cada membro: o membro é nomeado pelo primeiro osso que sai do tronco (ou do rabo, nas nadadeiras)
  const kids = bones.map((_, i) => bones.flatMap((b, j) => (b.parent === i ? [j] : [])));
  const limbOf = bones.map((b, i) => {
    if (TRUNK.test(b.name)) return 'trunk';
    if (TAIL.test(b.name)) return 'tail';
    let k = i;
    while (bones[k].parent >= 0 && !TRUNK.test(bones[bones[k].parent].name) && !TAIL.test(bones[bones[k].parent].name)) k = bones[k].parent;
    return bones[k].name;
  });
  const at = bones.map((b) => b.at.clone());
  const lines = (limb: string) => bones.flatMap((_, i) => (limbOf[i] !== limb || (limb === 'trunk' && !CORE.test(bones[i].name)) ? [] : kids[i].filter((j) => limbOf[j] === limb && (limb !== 'trunk' || CORE.test(bones[j].name))).map((j) => ({ bone: i, next: j }))));
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  const seedsOf = (limb: string) => {
    const out: [number, number][] = [];
    for (const l of lines(limb)) for (let k = 0; k < 5; k++) { p.lerpVectors(at[l.bone], at[l.next], k / 4); const hit = grid.nearest(p.x, p.y, p.z); if (hit) out.push([hit.i, hit.d]); }
    return out;
  };
  const limbs = [...new Set(limbOf)].filter((l) => lines(l).length);
  const far = new Map(limbs.filter((l) => l !== 'tail').map((l) => [l, spread(seedsOf(l))]));

  const moved = new Map<number, THREE.Vector3>();
  const fresh = new Map<number, Weights>(); // pontos que mudaram de dono
  const chain: number[] = [];
  const hips = bones.findIndex((b) => /^(hips|pelvis)/i.test(b.name));
  for (let i = hips >= 0 ? kids[hips].find((j) => TAIL.test(bones[j].name)) : undefined; i !== undefined; i = kids[i].find((j) => TAIL.test(bones[j].name))) chain.push(i);

  if (chain.length >= 3 && limbs.some((l) => LIMB.test(l))) {
    // a ponta do rabo é o ponto mais longe de todos os outros ossos, do lado para onde o rabo do esqueleto aponta
    const aim = at[chain[chain.length - 1]].clone().sub(at[chain[0]]).normalize();
    const away = (i: number) => { let d = Infinity; for (const f of far.values()) if (f[i] < d) d = f[i]; return d; };
    const U = new Float32Array(n);
    let tip = -1;
    for (const i of ids) { U[i] = away(i); p.fromArray(P, i * 3).sub(at[hips]); if (Number.isFinite(U[i]) && p.dot(aim) > 0 && (tip < 0 || U[i] > U[tip])) tip = i; }
    const D = tip >= 0 ? spread([[tip, 0]]) : U;
    // o rabo vai da ponta até o primeiro ponto do corpo que já tem um osso dele por baixo (quadril ou coxa)
    let long = Infinity;
    if (tip >= 0) for (const l of far.keys()) for (const [v, d] of seedsOf(l)) if (d < size * 0.08 && D[v] < long) long = D[v];
    if (Number.isFinite(long) && long > size * 0.12) {
      const tail = ids.filter((i) => D[i] < long);
      // o meio do rabo, fatia por fatia, da raiz à ponta
      const SLICES = 16, sum = Array.from({ length: SLICES }, () => ({ v: new THREE.Vector3(), k: 0 }));
      const place = (i: number) => Math.min(0.9999, Math.max(0, 1 - D[i] / long));
      for (const i of tail) { const s = sum[Math.floor(place(i) * SLICES)]; s.v.add(p.fromArray(P, i * 3)); s.k++; }
      const mid = sum.filter((s) => s.k).map((s) => s.v.divideScalar(s.k));
      mid.push(new THREE.Vector3().fromArray(P, tip * 3));
      if (mid.length >= 4) {
        const curve = new THREE.CatmullRomCurve3(mid.map((v, i) => (i === 0 || i === mid.length - 1 ? v : v.clone().add(mid[i - 1]).add(mid[i + 1]).divideScalar(3))));
        // as juntas do rabo estão fora dele?
        const gap = chain.reduce((s, b) => s + Math.min(...curve.getPoints(40).map((c) => c.distanceTo(at[b]))), 0) / chain.length;
        if (gap > size * 0.05) {
          const cuts = [0];
          for (let k = 1; k < chain.length; k++) cuts.push(cuts[k - 1] + at[chain[k]].distanceTo(at[chain[k - 1]]));
          const total = cuts[cuts.length - 1] || 1;
          cuts.forEach((c, k) => { const v = curve.getPointAt(c / total); moved.set(chain[k], v); at[chain[k]].copy(v); });
          for (const i of tail) {
            const s = place(i) * total;
            let k = 0;
            while (k < chain.length - 2 && cuts[k + 1] < s) k++;
            const t = (s - cuts[k]) / (cuts[k + 1] - cuts[k] || 1), w: Weights = new Map();
            const side = t < 0.5 ? (k ? chain[k - 1] : hips) : k < chain.length - 2 ? chain[k + 1] : chain[k];
            const x = Math.abs(t - 0.5);
            give(w, chain[k], 1 - x); give(w, side, x);
            fresh.set(i, w);
          }
        }
      }
    }
  }
  if (lines('tail').length) far.set('tail', spread(seedsOf('tail')));

  const cur = new Map<number, Weights>();
  const seg = new THREE.Line3();
  for (const i of ids) {
    const old: Weights = new Map(), by = new Map<string, number>();
    for (let c = 0; c < 4; c++) { const b = joints[i * 4 + c], x = weights[i * 4 + c]; if (x > 0 && bones[b]) { give(old, b, x); by.set(limbOf[b], (by.get(limbOf[b]) ?? 0) + x); } }
    if (!old.size) old.set(Math.max(0, hips), 1);
    if (fresh.has(i)) { cur.set(i, fresh.get(i)!); continue; }
    let best = '', bd = Infinity;
    for (const [l, f] of far) if (f[i] < bd) { bd = f[i]; best = l; }
    let lost = 0;
    const w: Weights = new Map();
    for (const [b, x] of old) { const d = far.get(limbOf[b])?.[i]; if (best && d !== undefined && limbOf[b] !== best && d > AWAY * bd + MARGIN * size) lost += x; else give(w, b, x); }
    if (lost > 0) {
      p.fromArray(P, i * 3);
      let hit = { bone: -1, next: -1, t: 0 }, hd = Infinity;
      for (const l of lines(best)) {
        const t = seg.set(at[l.bone], at[l.next]).closestPointToPointParameter(p, true), d = seg.at(t, q).distanceTo(p);
        if (d < hd) { hd = d; hit = { ...l, t }; }
      }
      const end = lines(best).some((l) => l.bone === hit.next) ? hit.t : 0; // a ponta do membro não move nada
      give(w, hit.bone, lost * (1 - end)); give(w, hit.next, lost * end);
      fresh.set(i, w);
    }
    cur.set(i, w);
  }

  // suaviza só em volta do que mudou
  const soft = new Set(fresh.keys());
  let rim = [...soft];
  for (let k = 0; k < SMOOTH_STEPS; k++) { const out: number[] = []; for (const i of rim) for (const j of near.get(i) ?? []) if (!soft.has(j)) { soft.add(j); out.push(j); } rim = out; }
  for (let k = 0; k < SMOOTH_STEPS; k++) {
    const next: [number, Weights][] = [];
    for (const i of soft) {
      const ring = near.get(i);
      if (!ring) continue;
      const o: Weights = new Map();
      for (const [b, x] of cur.get(i)!) give(o, b, x * 0.5);
      for (const j of ring) for (const [b, x] of cur.get(j)!) give(o, b, (x * 0.5) / ring.size);
      next.push([i, o]);
    }
    for (const [i, w] of next) cur.set(i, w);
  }

  const outJ = new Uint16Array(n * 4), outW = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const top = [...cur.get(rep[i])!].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, [, x]) => s + x, 0);
    top.forEach(([b, x], c) => { outJ[i * 4 + c] = b; outW[i * 4 + c] = x / sum; });
  }
  return { joints: outJ, weights: outW, loosened: fresh.size, moved };
}
