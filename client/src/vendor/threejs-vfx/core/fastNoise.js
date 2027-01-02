/**
 * Companion Core: ruído pronto para aparelhos de toque.
 *
 * Quase todos os efeitos chamam `snoise` (simplex 3D) várias vezes por pixel, e na placa de um celular essa conta é o que
 * mais pesa. Aqui o mesmo ruído é calculado uma vez, num cubo de 64³ que se repete a cada 12 unidades, e o shader só lê.
 * O simplex é tabelado de verdade (mesma malha, mesmos pesos), só os gradientes são outros: muda o desenho exato das
 * manchas, não o jeito delas. Medidas em docs/NITIDEZ.md.
 */
import { Data3DTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RepeatWrapping } from 'three';

const q = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
/** `?ruido=cheio` volta ao cálculo original (comparar); `?ruido=pronto` liga no computador. */
export const FAST_NOISE = q.get('ruido') === 'pronto' || (q.get('ruido') !== 'cheio' && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);

export const NOISE_PERIOD = 12;
const SIZE = 64;

/** 64 gradientes espalhados na esfera (espiral de Fibonacci) */
const G = Array.from({ length: 64 }, (_, i) => { const y = 1 - (2 * i + 1) / 64, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
// a malha do simplex se repete a cada 3 unidades por eixo; em sextos de unidade a posição de cada vértice é inteira
const M = NOISE_PERIOD * 6;
const wrap = (n) => ((n % M) + M) % M;
function gradient(x6, y6, z6) {
  let h = Math.imul(wrap(x6) + 1, 374761393) ^ Math.imul(wrap(y6) + 1, 668265263) ^ Math.imul(wrap(z6) + 1, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return G[h & 63];
}

/** Simplex 3D igual ao `snoise` do GLSL (normalização 42), periódico em NOISE_PERIOD. */
export function simplexPeriodic(x, y, z) {
  const s = (x + y + z) / 3, i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s), t = (i + j + k) / 6;
  const x0 = x - i + t, y0 = y - j + t, z0 = z - k + t;
  const gx = x0 >= y0 ? 1 : 0, gy = y0 >= z0 ? 1 : 0, gz = z0 > x0 ? 1 : 0; // ordem dos eixos
  const lx = 1 - gx, ly = 1 - gy, lz = 1 - gz;
  const c = [[0, 0, 0], [Math.min(gx, lz), Math.min(gy, lx), Math.min(gz, ly)], [Math.max(gx, lz), Math.max(gy, lx), Math.max(gz, ly)], [1, 1, 1]];
  let n = 0;
  for (const [a, b, d] of c) {
    const I = i + a, J = j + b, K = k + d, sum = I + J + K, px = I - sum / 6, py = J - sum / 6, pz = K - sum / 6;
    const dx = x - px, dy = y - py, dz = z - pz, m = 0.6 - dx * dx - dy * dy - dz * dz;
    if (m <= 0) continue;
    const g = gradient(Math.round(6 * I - sum), Math.round(6 * J - sum), Math.round(6 * K - sum));
    n += m * m * m * m * (g[0] * dx + g[1] * dy + g[2] * dz);
  }
  return 42 * n;
}

let texture = null;
function build() {
  const data = new Uint16Array(SIZE ** 3), step = NOISE_PERIOD / SIZE;
  let o = 0;
  for (let z = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) data[o++] = DataUtils.toHalfFloat(simplexPeriodic((x + 0.5) * step, (y + 0.5) * step, (z + 0.5) * step));
  const t = new Data3DTexture(data, SIZE, SIZE, SIZE);
  t.format = RedFormat; t.type = HalfFloatType; t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}
/** a caixa compartilhada do uniforme; o cubo só é calculado se alguém for usar */
export const noiseUniform = { get value() { return FAST_NOISE ? (texture ??= build()) : null; }, set value(_) { /* fixo */ } };
