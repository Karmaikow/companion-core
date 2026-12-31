/**
 * Pinta a folha ilustrada do Companion World (client/public/assets/mapas/mundo.webp) a partir do terreno de verdade:
 * regiões, trilhas e matas vêm de shared/rules/worldgen com os biomas publicados; os desenhos (copas, pedras, portal)
 * são recortados da arte limpa em scripts/assets/mapas. Também grava as folhas da cidade e dos arredores.
 * Rodar de novo quando mudar um bioma do mundo: node scripts/pintar-mapa-mundo.mjs [endereço do site]
 */
import { build } from 'esbuild';
import sharp from 'sharp';

const base = process.argv[2] ?? 'https://companion-core-two.vercel.app';
const bundled = await build({ entryPoints: ['shared/rules/index.ts'], bundle: true, format: 'esm', platform: 'node', write: false });
const { WORLD_R, WORLD_SEED, makeCompanionWorld, sanitizeBiome, worldBiomeList } = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const res = await fetch(base + '/api/catalog?t=biomes'); if (!res.ok) throw new Error('biomas: HTTP ' + res.status);
const all = (await res.json()).map(sanitizeBiome), world = makeCompanionWorld(WORLD_SEED, worldBiomeList(all.filter((b) => b.settings.world || b.slug === 'refugio')));

const IN = 'scripts/assets/mapas/', OUT = 'client/public/assets/mapas/';
// mesma conta de `mundo` em client/src/ui/mapArt.ts: x e z em metros → pontos da folha (o chão é visto inclinado)
const W = 1400, H = 1000, K = 1240 / (WORLD_R * 2), TILT = 0.7, CX = W / 2, CY = H / 2 + 24;
const toX = (x) => CX + x * K, toY = (z) => CY + z * K * TILT;

let seed = 11; const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const lattice = Float32Array.from({ length: 65536 }, rnd);
const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y); let u = x - xi, v = y - yi; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const L = (a, b) => lattice[((b & 255) << 8) | (a & 255)]; return (L(xi, yi) * (1 - u) + L(xi + 1, yi) * u) * (1 - v) + (L(xi, yi + 1) * (1 - u) + L(xi + 1, yi + 1) * u) * v; };
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.3 + noise(x * 4.3, y * 4.3) * 0.2;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Cores e desenhos de cada bioma na ilustração (claro, médio, sombra do chão; copas). */
const LOOK = {
  refugio: { ground: ['#a9b83a', '#7c9a2c', '#4f7424'], trees: ['verde'], dense: 0.55 },
  'campo-florido': { ground: ['#b9c446', '#8caa35', '#5c8229'], trees: ['rosa', 'verde', 'azul'], dense: 0.4 },
  'bosque-dos-pinheiros': { ground: ['#6f8c38', '#4c702c', '#2d5024'], trees: ['pinho'], dense: 0.95 },
  'floresta-densa': { ground: ['#54782a', '#355c22', '#1d3f1c'], trees: ['verde', 'pinho'], dense: 1.25 },
  'floresta-de-outono': { ground: ['#c79a3a', '#a07329', '#6d4c20'], trees: ['ambar'], dense: 0.8 },
  'charneca-morta': { ground: ['#8d8a72', '#6b6a60', '#45454b'], trees: ['pedra', 'seca'], dense: 0.55 },
};
const look = (b) => LOOK[b.slug] ?? { ground: [b.palette.grassLight, b.palette.grassDark, b.palette.rockBottom], trees: ['verde'], dense: 0.6 };
const looks = world.biomes.map((b) => { const l = look(b); return { ...l, ground: l.ground.map(hex) }; });

// ---- chão
let out = new Float32Array(W * H * 3);
for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
  const x = (px - CX) / K, z = (py - CY) / (K * TILT), hit = world.regionAt(x, z);
  const a = looks[hit.site.biome].ground, b = looks[hit.other.biome].ground, w = 0.5 + 0.5 * sm(0, 13, hit.edge + (fbm(px / 9, py / 7) - 0.5) * 9);
  const t = fbm(px / 46, py / 26) * 0.62 + fbm(px / 9 + 40, py / 4.5) * 0.38; // manchas largas + pinceladas deitadas
  const tone = (g) => (t > 0.5 ? mix(g[1], g[0], sm(0.5, 0.66, t)) : mix(g[2], g[1], sm(0.3, 0.5, t)));
  let c = mix(tone(b), tone(a), w);
  const d = world.dirtAt(x, z), dl = Math.max(d, world.dirtAt(x + 1, z), world.dirtAt(x - 1, z), world.dirtAt(x, z + 1.3), world.dirtAt(x, z - 1.3));
  if (dl > 0.92) c = mix(c, [92, 70, 38], 0.6);
  if (d > 0.92) c = mix(c, mix([214, 184, 120], [240, 219, 164], t), 0.94);
  for (let q = 0; q < 3; q++) out[(py * W + px) * 3 + q] = c[q];
}

// ---- desenhos recortados da arte: a máscara sai da cor do próprio desenho, não de uma forma geométrica
const art = Object.fromEntries(await Promise.all(['mundo', 'arredores'].map(async (n) => { const r = await sharp(IN + n + '.webp').raw().toBuffer({ resolveWithObject: true }); return [n, { d: r.data, w: r.info.width, h: r.info.height }]; })));
const hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m; return [d ? (M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l]; };
const KEEP = {
  ambar: (h, s, l) => (h < 52 && s > 0.45) || (h < 45 && l < 0.3), azul: (h, s, l) => (h > 175 && h < 235 && s > 0.3) || l < 0.14,
  rosa: (h, s, l) => h > 290 || (h < 30 && l < 0.45), verde: (h, s, l) => !(h > 178 && h < 230 && s > 0.3 && l > 0.32) && (l < 0.33 || (h > 84 && h < 178)), galho: (h, s, l) => l < 0.25, nuvem: (h, s, l) => l > 0.4 && h > 190 && h < 270, lilas: (h, s) => h > 235 && h < 320 && s > 0.2,
  pedra: (h, s, l) => (s < 0.4 && h < 60) || l < 0.24 || h > 200, tudo: () => true,
};
/** recorta (x, y, w, h) da arte, com os pontos que passam em `keep` e beirada macia; `foot` = quanto do pé fica na sombra */
function cut(sheet, x, y, w, h, keep) {
  const A = art[sheet], a = new Float32Array(w * h), px = new Float32Array(w * h * 3), f = KEEP[keep];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = ((y + j) * A.w + x + i) * 3, c = [A.d[k], A.d[k + 1], A.d[k + 2]], e = Math.hypot((i - w / 2 + 0.5) / (w / 2), (j - h / 2 + 0.5) / (h / 2));
    const lim = 1 - 0.16 * noise(i / 5 + x, j / 5 + y); px.set(c, (j * w + i) * 3);
    a[j * w + i] = f(...hsl(...c)) ? 1 - sm(lim - (keep === 'nuvem' ? 0.5 : 0.12), lim, e) : 0;
  }
  // fecha furinhos e tira pontos soltos
  const blur = (src) => { const o = new Float32Array(w * h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let s = 0, n = 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const X = i + u, Y = j + v; if (X < 0 || Y < 0 || X >= w || Y >= h) { n++; continue; } s += src[Y * w + X]; n++; } o[j * w + i] = s / n; } return o; };
  const soft = keep === 'nuvem', b = (soft ? blur(blur(blur(blur(a)))) : blur(blur(a))).map((v) => (soft ? sm(0.12, 0.85, v) * 0.92 : sm(0.32, 0.62, v)));
  return { w, h, a: b, px };
}
const SPR = {
  verde: [cut('mundo', 632, 144, 76, 44, 'verde'), cut('mundo', 692, 116, 90, 36, 'verde'), cut('mundo', 506, 76, 54, 38, 'verde'), cut('mundo', 584, 72, 62, 34, 'verde'), cut('mundo', 197, 202, 50, 38, 'verde')],
  pinho: [cut('mundo', 298, 200, 54, 48, 'verde'), cut('mundo', 372, 244, 30, 44, 'verde'), cut('mundo', 225, 273, 30, 32, 'verde'), cut('mundo', 300, 28, 26, 44, 'verde'), cut('mundo', 298, 156, 36, 32, 'verde'), cut('mundo', 482, 110, 26, 38, 'verde')],
  ambar: [cut('mundo', 372, 332, 58, 40, 'ambar'), cut('mundo', 460, 344, 52, 44, 'ambar'), cut('mundo', 572, 338, 48, 40, 'ambar'), cut('mundo', 262, 276, 56, 36, 'ambar')],
  rosa: [cut('mundo', 380, 86, 82, 50, 'rosa')], azul: [cut('mundo', 128, 116, 74, 44, 'azul'), cut('mundo', 202, 336, 62, 38, 'azul')],
  pedra: [cut('mundo', 158, 80, 66, 44, 'pedra'), cut('arredores', 118, 62, 34, 52, 'pedra'), cut('mundo', 14, 162, 66, 48, 'pedra'), cut('mundo', 542, 60, 32, 32, 'pedra')],
  seca: [cut('arredores', 20, 210, 74, 84, 'galho'), cut('arredores', 772, 314, 44, 46, 'galho')],
  nuvem: [cut('mundo', 0, 60, 74, 84, 'nuvem'), cut('mundo', 0, 252, 74, 56, 'nuvem'), cut('mundo', 0, 330, 66, 70, 'nuvem'), cut('mundo', 904, 272, 66, 66, 'nuvem'), cut('mundo', 130, 392, 72, 32, 'nuvem'), cut('mundo', 926, 116, 46, 54, 'nuvem')],
  portal: [cut('mundo', 502, 176, 132, 62, 'tudo')], ruina: [cut('mundo', 550, 106, 90, 64, 'tudo')],
};
/** carimba com o pé em (x, y); `s` = escala, `flip` espelha */
function stamp(S, x, y, s = 1, flip = false, shade = 1) {
  const w = S.w * s, h = S.h * s;
  // sombra no chão
  if (shade) for (let j = -h * 0.16; j <= h * 0.16; j++) for (let i = -w * 0.5; i <= w * 0.5; i++) { const X = Math.round(x + i + w * 0.06), Y = Math.round(y + j - h * 0.05), e = Math.hypot(i / (w * 0.5), j / (h * 0.16)); if (e < 1 && X >= 0 && Y >= 0 && X < W && Y < H) { const k = (Y * W + X) * 3, m = 1 - 0.42 * (1 - e * e) * shade; out[k] *= m; out[k + 1] *= m; out[k + 2] *= m + 0.03; } }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = Math.round(x - w / 2 + i), Y = Math.round(y - h + j); if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
    const u = Math.min(S.w - 1.001, Math.max(0, (flip ? w - 1 - i : i) / s)), v = Math.min(S.h - 1.001, j / s), a0 = u | 0, b0 = v | 0, fu = u - a0, fv = v - b0;
    const at = (arr, n, q) => (arr[(b0 * S.w + a0) * n + q] * (1 - fu) + arr[(b0 * S.w + a0 + 1) * n + q] * fu) * (1 - fv) + (arr[((b0 + 1) * S.w + a0) * n + q] * (1 - fu) + arr[((b0 + 1) * S.w + a0 + 1) * n + q] * fu) * fv;
    const a = at(S.a, 1, 0); if (a < 0.02) continue;
    const k = (Y * W + X) * 3; for (let q = 0; q < 3; q++) out[k + q] += (at(S.px, 3, q) - out[k + q]) * a;
  }
}

// ---- matas, pedras e marcos, de trás para a frente
const items = [];
for (let z = -WORLD_R; z < WORLD_R; z += 7.2) for (let x = -WORLD_R; x < WORLD_R; x += 8) {
  const X = x + rnd() * 8, Z = z + rnd() * 7, hit = world.regionAt(X, Z), L = looks[hit.site.biome], f = world.forestAt(X, Z), pick = rnd(), kind = rnd(), size = rnd(), flip = rnd() < 0.5, which = rnd();
  if (pick > L.dense * sm(0.36, 0.6, f) * 0.95) continue;
  // não tapa trilha nem marco (a copa sobe na folha, então olha também o que está atrás dela)
  if ([[0, 0], [-6, 0], [6, 0], [0, -6], [0, -12], [-6, -8], [6, -8], [0, 4]].some(([u, v]) => world.dirtAt(X + u, Z + v) > 0.35) || world.sites.some((s) => Math.hypot(s.x - X, (s.z - Z) * 0.8) < (s.home || s.gate ? 30 : 12))) continue;
  const name = L.trees.length === 3 ? (kind < 0.16 ? 'rosa' : kind < 0.26 ? 'azul' : 'verde') : L.trees[kind < 0.7 ? 0 : L.trees.length - 1], set = SPR[name];
  items.push({ y: toY(Z), go: () => stamp(set[Math.floor(which * set.length)], toX(X), toY(Z) + 5, (name === 'seca' ? 0.5 : name === 'rosa' || name === 'azul' ? 0.62 : 0.78) + size * 0.3, flip) });
}
for (const s of world.sites) if (s.home || s.gate) items.push({ y: toY(s.z) + 4, go: () => stamp(SPR[s.home ? 'portal' : 'ruina'][0], toX(s.x), toY(s.z) + (s.home ? 26 : 20), s.home ? 1.05 : 0.95) });
// morros que fecham o mundo
for (let i = 0; i < 230; i++) {
  const side = i % 4, t = (rnd() * 2 - 1) * (WORLD_R + 14), r = WORLD_R + 2 + rnd() * 22, x = side === 0 ? t : side === 1 ? t : side === 2 ? -r : r, z = side === 0 ? -r : side === 1 ? r : t, which = rnd(), s = 0.75 + rnd() * 0.5, flip = rnd() < 0.5;
  items.push({ y: toY(z), go: () => stamp(which < 0.4 ? SPR.pedra[0] : which < 0.72 ? SPR.pedra[1 + Math.floor(which * 97) % 3] : SPR.verde[Math.floor(which * 91) % 5], toX(x), toY(z) + 6, s, flip) });
}
items.sort((a, b) => a.y - b.y).forEach((i) => i.go());

// ---- nuvens em volta: o que está além dos morros some na névoa
const FOG = [[70, 86, 138], [128, 146, 192]];
/** névoa onde `depth(px, py)` (em pontos, para fora) passa de zero, com as nuvens da arte carimbadas na beirada */
function mist(depth, count, size = 1.5) {
  for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
    const q0 = depth(px, py) + (fbm(px / 74, py / 48) - 0.5) * 60, a = sm(0, 46, q0); if (a <= 0) continue;
    const c = mix(mix(FOG[0], FOG[1], sm(0.3, 0.7, fbm(px / 90 + 5, py / 44))), [30, 42, 88], sm(60, 150, q0) * 0.6), k = (py * W + px) * 3;
    for (let q = 0; q < 3; q++) out[k + q] += (c[q] - out[k + q]) * a;
  }
  const puffs = []; for (let t = 0; puffs.length < count && t < count * 60; t++) { const x = rnd() * W, y = rnd() * (H + 60), d = depth(x, Math.min(H - 1, y - 20)); if (d > 12 && d < 120) puffs.push([x, y, rnd(), rnd()]); }
  puffs.sort((a, b) => a[1] - b[1]).forEach(([x, y, a, b]) => stamp(SPR.nuvem[Math.floor(a * SPR.nuvem.length)], x, y, size * (0.75 + b * 0.8), b < 0.5, 0));
}
mist((px, py) => { const x = Math.abs((px - CX) / K), z = Math.abs((py - CY) / (K * TILT)); return (Math.hypot(Math.max(0, x - WORLD_R + 50), Math.max(0, z - WORLD_R + 50)) - 58) * K; }, 150);
const save = (name) => sharp(Buffer.from(Uint8ClampedArray.from(out)), { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 84 }).toFile(OUT + name + '.webp').then((m) => console.log(name, m.width + 'x' + m.height, Math.round(m.size / 1024) + ' KB'));
await save('mundo');

// ---- cidade e arredores: a arte limpa numa folha do mesmo tamanho; a sobra é a própria arte espelhada, sumindo na névoa
/** `x0`/`y0` = canto da arte na folha, `sx`/`sy` = escala (as mesmas contas de mapArt.ts) */
async function sheet(name, x0, y0, sx, sy, puffs, seam) {
  const m = await sharp(IN + name + '.webp').metadata(), w = Math.round(m.width * sx), h = Math.round(m.height * sy);
  const a = await sharp(IN + name + '.webp').resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).sharpen({ sigma: 0.8, m1: 0.5, m2: 1.2 }).raw().toBuffer();
  out = new Float32Array(W * H * 3);
  const PAD = 6, fold = (v, n) => { const lo = PAD, hi = n - 1 - PAD; while (v < lo || v > hi) v = v < lo ? 2 * lo - v : 2 * hi - v; return v; }; // a beirada da arte tem o filete da moldura: pula
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = (fold(y - y0, h) * w + fold(x - x0, w)) * 3; for (let q = 0; q < 3; q++) out[(y * W + x) * 3 + q] = a[k + q]; }
  mist((px, py) => Math.max(x0 - px - 55, px - (x0 + w) - 6, y0 - py - 10, py - (y0 + h) + 6, seam(px, py)), puffs, 1.7);
  await save(name);
}
await sheet('cidade', 177, 0, 1000 / 822, 1000 / 822, 45, (x, y) => (y < 190 && x < 600 ? Math.min(190 - y, (Math.hypot(x - 765, y - 500) - 470) * 0.8) : -99));
await sheet('arredores', 0, 110, W / 972, (W / 972) * 1.28, 60, (x, y) => (y < 260 ? Math.min(260 - y, (Math.hypot((x - 705) / 505, (y - 480) / 350) - 1) * 300) : -99));
