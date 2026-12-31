/**
 * Tira os letreiros da arte de referência dos mapas (o jogo escreve os nomes por cima, ao vivo) e grava as três folhas
 * limpas em scripts/assets/mapas. Preenche os buracos com pedaços parecidos da própria imagem (PatchMatch).
 * Uso: node scripts/limpar-arte-mapa.mjs <arte-cidade.png> <arte-mundo-e-arredores.png>
 */
import sharp from 'sharp';

const [, , CIDADE, OUTROS, SO] = process.argv;
const OUT = 'scripts/assets/mapas/';
/** letreiro: placa centrada em (x, y) com meia largura w, e o ícone redondo em cima */
const tag = (x, y, w, icon = 31, hh = 21, r = 27) => [{ x0: x - w - 4, x1: x + w + 4, y0: y - hh, y1: y + hh }, ...(icon ? [{ x, y: y - icon, r }] : [])];
const NEAR = 95;
const box = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const JOBS = [
  { out: 'cidade', title: { w: 500, h: 118, cx: 483 }, src: CIDADE, cut: { left: 252, top: 84, width: 860, height: 822 }, holes: [
    box(0, 0, 500, 78), box(0, 0, 108, 118), box(836, 0, 860, 24), box(0, 796, 26, 822), box(834, 796, 860, 822),
    ...tag(483, 142, 76), ...tag(296, 259, 66), ...tag(676, 259, 84), ...tag(257, 363, 70), ...tag(711, 369, 92), ...tag(103, 435, 73),
    ...tag(812, 435, 62), ...tag(481, 445, 80), ...tag(235, 561, 63), ...tag(683, 592, 98), ...tag(343, 668, 70), ...tag(486, 754, 77)] },
  { out: 'arredores', title: { w: 420, h: 74, cx: 489.5 }, src: OUTROS, cut: { left: 210, top: 544, width: 972, height: 444 }, holes: [
    box(0, 0, 420, 54), box(0, 0, 70, 74), box(946, 0, 972, 24), box(0, 424, 18, 444), box(950, 424, 972, 444),
    ...tag(489.5, 113, 50, 19, 14, 20), ...tag(635, 120, 77, 0, 15), ...tag(716, 78, 74, 0, 15), ...tag(802, 34, 73, 0, 15),
    ...tag(371, 213, 47, 19, 14, 20), ...tag(607, 213, 46, 19, 14, 20), ...tag(491, 221, 40, 0, 16), ...tag(489.5, 309, 50, 19, 14, 20), ...tag(495, 434, 95, 0, 15)] },
  { out: 'mundo', src: OUTROS, cut: { left: 210, top: 46, width: 972, height: 424 }, holes: [
    box(0, 0, 290, 56), box(0, 0, 66, 68), box(946, 0, 972, 24), box(876, 336, 972, 424), box(0, 404, 18, 424), box(330, 86, 358, 110),
    ...[[340, 66, 57], [639, 62.5, 60], [747, 103, 62], [267, 123, 61], [765.5, 213, 58], [416, 215, 58], [901, 247.5, 57], [448, 294.5, 60], [707, 292, 58], [177.5, 299, 50],
      [332, 324, 60], [800, 341, 54], [116, 351, 61], [283, 388, 55], [565, 382.5, 63], [748, 388.5, 55]].flatMap(([x, y, w]) => tag(x, y, w, 21, 14, 20)),
    ...tag(420, 146, 55, 0, 14), ...tag(166, 176.5, 55, 0, 14), ...tag(103, 232.5, 73, 0, 14), ...tag(558.5, 247, 66, 0, 15)] },
];

for (const job of JOBS.filter((j) => !SO || j.out === SO)) {
  const { data, info } = await sharp(job.src).extract(job.cut).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (job.holes.some((h) => (h.r ? Math.hypot(x - h.x, y - h.y) <= h.r : x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1))) mask[y * W + x] = 1;
  const t = Date.now(), patch = fill(Float32Array.from(data), mask, W, H);
  // atrás do título: o outro lado da folha, espelhado (as duas artes são simétricas)
  if (job.title) for (let y = 0; y < job.title.h; y++) for (let x = 0; x < job.title.w; x++) {
    if (!mask[y * W + x]) continue;
    let X = Math.round(job.title.cx * 2 - x); if (X > W - 26) X = 2 * (W - 26) - X; // passou da beirada: volta (e pula a moldura do canto)
    if (X > x) for (let q = 0; q < 3; q++) patch[(y * W + x) * 3 + q] = patch[(y * W + X) * 3 + q];
  }
  const rgb = blend(Float32Array.from(data), patch, mask, W, H);
  await sharp(Buffer.from(Uint8ClampedArray.from(rgb)), { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 95 }).toFile(OUT + job.out + '.webp');
  console.log(job.out, W + 'x' + H, ((Date.now() - t) / 1000).toFixed(1) + ' s');
}

/** Junta o remendo sem degrau de cor: mantém os contrastes do trecho copiado e acerta o tom pela borda (Poisson). */
function blend(orig, patch, mask, W, H) {
  const out = new Float32Array(patch), hole = []; for (let k = 0; k < W * H; k++) if (mask[k]) hole.push(k); else for (let q = 0; q < 3; q++) out[k * 3 + q] = orig[k * 3 + q];
  // correção = diferença de tom na borda, espalhada para dentro (Laplace)
  const cor = new Float32Array(W * H * 3), edge = new Uint8Array(W * H);
  for (const k of hole) { const x = k % W, y = (k / W) | 0; let n = 0; const c = [0, 0, 0];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, p = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || mask[p]) continue; n++; for (let q = 0; q < 3; q++) c[q] += orig[p * 3 + q] - patch[k * 3 + q]; }
    if (n) { edge[k] = 1; for (let q = 0; q < 3; q++) cor[k * 3 + q] = Math.max(-60, Math.min(60, c[q] / n)) * 0.8; } }
  for (let it = 0; it < 220; it++) for (const k of hole) if (!edge[k]) { const x = k % W, y = (k / W) | 0; for (let q = 0; q < 3; q++) { let s = 0, n = 0; if (x) { s += cor[(k - 1) * 3 + q]; n++; } if (x < W - 1) { s += cor[(k + 1) * 3 + q]; n++; } if (y) { s += cor[(k - W) * 3 + q]; n++; } if (y < H - 1) { s += cor[(k + W) * 3 + q]; n++; } cor[k * 3 + q] = s / n; } }
  for (const k of hole) for (let q = 0; q < 3; q++) out[k * 3 + q] += cor[k * 3 + q];
  return out;
}

/** Preenche `mask` do nível mais grosso para o mais fino, copiando os trechos mais parecidos de fora do buraco. */
function fill(img, mask, W, H) {
  let seed = 7; const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const levels = [{ img, mask, W, H }];
  while (Math.min(levels[0].W, levels[0].H) > 60) {
    const a = levels[0], w = a.W >> 1, h = a.H >> 1, im = new Float32Array(w * h * 3), m = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let n = 0; const c = [0, 0, 0];
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (y * 2 + dy) * a.W + x * 2 + dx; if (a.mask[k]) continue; n++; for (let q = 0; q < 3; q++) c[q] += a.img[k * 3 + q]; }
      if (n) for (let q = 0; q < 3; q++) im[(y * w + x) * 3 + q] = c[q] / n; else m[y * w + x] = 1;
    }
    levels.unshift({ img: im, mask: m, W: w, H: h });
  }
  const R = 3; let nnf = null, prev = null;
  for (const [li, L] of levels.entries()) {
    const { W: w, H: h, mask: m } = L, im = L.img;
    // fonte válida: trecho inteiro fora do buraco; alvo: trecho que encosta no buraco
    const bad = new Uint8Array(w * h), target = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let hit = 0; for (let dy = -R; dy <= R && !hit; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && m[Y * w + X]) { hit = 1; break; } }
      if (hit) target.push(y * w + x);
      bad[y * w + x] = hit || x < R || y < R || x >= w - R || y >= h - R ? 1 : 0;
    }
    const valid = (k) => !bad[k], f = w / W;
    // a fonte fica perto do buraco (o título, no canto, precisa ir mais longe): assim o assunto do trecho combina
    const reach = (k) => ((k / w | 0) < 125 * f && k % w < 510 * f ? 260 : NEAR) * f + 2;
    const near = (k, c) => valid(c) && Math.abs((c % w) - (k % w)) <= reach(k) && Math.abs(((c / w) | 0) - ((k / w) | 0)) <= reach(k);
    const any = (k) => { for (let r = reach(k), t = 1; ; t++) { if (t % 300 === 0) r *= 1.5; const X = Math.round((k % w) + (rnd() * 2 - 1) * r), Y = Math.round(((k / w) | 0) + (rnd() * 2 - 1) * r); if (X >= 0 && Y >= 0 && X < w && Y < h && valid(Y * w + X)) return Y * w + X; } };
    const nn = new Int32Array(w * h).fill(-1), nd = new Float32Array(w * h).fill(Infinity);
    if (prev) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) {
      const k = (Math.min(prev.h - 1, y >> 1) * prev.w + Math.min(prev.w - 1, x >> 1)) * 3; for (let q = 0; q < 3; q++) im[(y * w + x) * 3 + q] = prev.im[k + q];
    }
    if (!prev) { // chute inicial: espalha as cores da borda para dentro
      const done = Uint8Array.from(m, (v) => 1 - v);
      for (let more = true; more;) { more = false; const nx = []; for (let k = 0; k < w * h; k++) if (!done[k]) { const x = k % w, y = (k / w) | 0, c = [0, 0, 0]; let n = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h || !done[Y * w + X]) continue; n++; for (let q = 0; q < 3; q++) c[q] += im[(Y * w + X) * 3 + q]; } if (n) nx.push([k, c.map((v) => v / n)]); }
        for (const [k, c] of nx) { done[k] = 1; more = true; im.set(c, k * 3); } }
    }
    for (const k of target) {
      let c = -1; if (nnf) { const x = k % w, y = (k / w) | 0, p = nnf.nn[Math.min(nnf.h - 1, y >> 1) * nnf.w + Math.min(nnf.w - 1, x >> 1)]; if (p >= 0) c = Math.min(h - 1, ((p / nnf.w) | 0) * 2 + (y & 1)) * w + Math.min(w - 1, (p % nnf.w) * 2 + (x & 1)); }
      nn[k] = c >= 0 && near(k, c) ? c : any(k);
    }
    const dist = (a, b, cap) => { const ax = a % w, ay = (a / w) | 0; let d = 0, n = 0;
      for (let dy = -R; dy <= R; dy++) { const Y = ay + dy; if (Y < 0 || Y >= h) continue; for (let dx = -R; dx <= R; dx++) { const X = ax + dx; if (X < 0 || X >= w) continue;
        const i = (Y * w + X) * 3, j = (b + dy * w + dx) * 3, u = im[i] - im[j], v = im[i + 1] - im[j + 1], z = im[i + 2] - im[j + 2]; d += u * u + v * v + z * z; n++; } if (d > cap * 49) return Infinity; }
      return d / n; };
    const ems = li < 2 ? 14 : li === levels.length - 1 ? 4 : 7;
    for (let e = 0; e < ems; e++) {
      for (const k of target) nd[k] = dist(k, nn[k], Infinity);
      for (let it = 0; it < 4; it++) {
        const s = it % 2 ? -1 : 1, list = it % 2 ? target.slice().reverse() : target;
        for (const k of list) {
          const x = k % w, tryAt = (c) => { if (c < 0 || c >= w * h || !near(k, c) || c === nn[k]) return; const d = dist(k, c, nd[k]); if (d < nd[k]) { nd[k] = d; nn[k] = c; } };
          for (const o of [s, s * w]) { const p = k - o; if (p >= 0 && p < w * h && nn[p] >= 0 && Math.abs((p % w) - x) <= 1) tryAt(nn[p] + o); }
          for (let r = Math.max(w, h); r > 1; r /= 2) { const X = Math.round((nn[k] % w) + (rnd() * 2 - 1) * r), Y = Math.round(((nn[k] / w) | 0) + (rnd() * 2 - 1) * r); if (X >= 0 && Y >= 0 && X < w && Y < h) tryAt(Y * w + X); }
        }
      }
      // cada ponto do buraco vira a média (com peso) dos trechos que o cobrem; no fim, só o melhor deles (nítido)
      const last = li === levels.length - 1 && e === ems - 1, next = new Float32Array(im);
      for (let k = 0; k < w * h; k++) if (m[k]) {
        const x = k % w, y = (k / w) | 0; let sw = 0, best = Infinity; const c = [0, 0, 0];
        for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const p = Y * w + X; if (nn[p] < 0) continue;
          const j = (nn[p] - dy * w - dx) * 3, d = nd[p] * (1 + (dx * dx + dy * dy) * 0.12);
          if (last) { if (d < best) { best = d; sw = 1; for (let q = 0; q < 3; q++) c[q] = im[j + q]; } }
          else { const g = Math.exp(-nd[p] / 260) + 1e-6; sw += g; for (let q = 0; q < 3; q++) c[q] += im[j + q] * g; } }
        if (sw) for (let q = 0; q < 3; q++) next[k * 3 + q] = c[q] / sw;
      }
      im.set(next);
    }
    prev = { im, w, h }; nnf = { nn, w, h };
  }
  return prev.im;
}
