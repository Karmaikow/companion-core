/**
 * Chão de Áster: ruas calçadas (traçado em `cityStreets.ts`), calçada em volta dos prédios, terra com capim entre elas e
 * lajes em anel na Praça do Cristal. As cores saem do que o ADM escolheu no Estúdio da Cidade (`layout.ground`); aqui só entram o
 * desenho das pedras e as misturas.
 *
 * Custo: UMA textura de 512×512 feita uma vez (quatro desenhos em tons de cinza, um por canal) e o mapa de contato
 * (`groundContact.ts`), também feito uma vez quando os prédios carregam. Nada é recalculado a cada quadro.
 */
import * as THREE from 'three';
import { AVENUE_END, AVENUE_HW, LANE_END_N, LANE_END_S, LANE_HW, RING_ROAD } from './cityStreets';

/** a textura se repete a cada tantos metros */
export const CITY_DETAIL_PERIOD = 6;
/** raio da praça de lajes (m) */
export const PLAZA_R = 19;
const SIZE = 512, COBBLES = 15;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const ramp = (a: number, b: number, v: number) => ease(clamp01((v - a) / (b - a)));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const mod = (a: number, n: number) => ((a % n) + n) % n;

function hash(a: number, b: number, seed: number) {
  let v = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(seed, 1442695041);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
}
/** sorteios de uma grade n×n guardados em tabela (a textura consulta cada um milhares de vezes) */
const table = (n: number, seed: number) => Float32Array.from({ length: n * n }, (_, i) => hash(i % n, Math.floor(i / n), seed));

/** ruído que se repete a cada `n` células (a textura emenda nas bordas) */
function tileNoise(n: number, seed: number) {
  const T = table(n, seed);
  return (u: number, v: number) => {
    const x = mod(u, 1) * n, y = mod(v, 1) * n, x0 = Math.floor(x), y0 = Math.floor(y), x1 = (x0 + 1) % n, y1 = (y0 + 1) % n, fx = ease(x - x0), fy = ease(y - y0);
    return mix(mix(T[y0 * n + x0], T[y0 * n + x1], fx), mix(T[y1 * n + x0], T[y1 * n + x1], fx), fy);
  };
}
const grainN = tileNoise(128, 11), pebbleN = tileNoise(56, 17), earthN = tileNoise(24, 13), bladeN = tileNoise(90, 19), tuftN = tileNoise(30, 23),
  patchA = tileNoise(4, 29), patchB = tileNoise(9, 31), patchC = tileNoise(21, 37);
const stoneX = table(COBBLES, 3), stoneY = table(COBBLES, 5), stoneId = table(COBBLES, 7);

/** Pedra de calçada: distância até a junta mais perto (em células) e o número da pedra. */
function cobble(u: number, v: number) {
  const x = u * COBBLES, y = v * COBBLES, ix = Math.floor(x), iy = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const c = mod(iy + j, COBBLES) * COBBLES + mod(ix + i, COBBLES);
    const px = ix + i + 0.5 + (stoneX[c] - 0.5) * 0.62 - x, py = iy + j + 0.5 + (stoneY[c] - 0.5) * 0.62 - y, d = Math.sqrt(px * px + py * py);
    if (d < d1) { d2 = d1; d1 = d; id = stoneId[c]; } else if (d < d2) d2 = d;
  }
  return { edge: d2 - d1, id };
}

/** Os quatro desenhos num ponto (u, v em [0, 1)): calçada, terra, capim e manchas grandes, todos de 0 a 1. */
export function cityDetailAt(u: number, v: number): [number, number, number, number] {
  const { edge, id } = cobble(u, v), grain = grainN(u, v);
  const stone = (0.72 + id * 0.2) * (0.93 + grain * 0.07) + ramp(0.12, 0.3, edge) * 0.08;
  const pave = mix(0.36, stone, ramp(0.03, 0.15, edge));
  const earth = 0.7 + earthN(u, v) * 0.1 + grain * 0.08 + ramp(0.8, 0.9, pebbleN(u, v)) * 0.12;
  const grass = 0.5 + bladeN(u, v) * 0.28 + tuftN(u, v) * 0.2;
  const patch = patchA(u, v) * 0.55 + patchB(u, v) * 0.3 + patchC(u, v) * 0.15;
  return [clamp01(pave), clamp01(earth), clamp01(grass), clamp01(patch)];
}

let cached: { tex: THREE.DataTexture; mean: THREE.Vector3 } | null = null;
export function detailTexture() {
  if (cached) return cached;
  const data = new Uint8Array(SIZE * SIZE * 4), sum = [0, 0, 0];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const d = cityDetailAt((x + 0.5) / SIZE, (y + 0.5) / SIZE), i = (y * SIZE + x) * 4;
    for (let c = 0; c < 4; c++) data[i + c] = Math.round(d[c] * 255);
    sum[0] += d[0]; sum[1] += d[1]; sum[2] += d[2];
  }
  const tex = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.anisotropy = 8; tex.needsUpdate = true;
  const n = SIZE * SIZE;
  cached = { tex, mean: new THREE.Vector3(sum[0] / n, sum[1] / n, sum[2] / n) };
  return cached;
}

const GRASS = new THREE.Color('#7d9a58'), ROAD = new THREE.Color('#c9b692');
const f = (v: number) => v.toFixed(3);

/** Material do chão. `contact`: mapa de contato (R sombra, G perto de prédio, B rua), cobrindo `span` metros. */
export function cityGroundMaterial(ground: { color: string; plaza: string }, contact: THREE.Texture, span: number): THREE.MeshLambertMaterial {
  const { tex, mean } = detailTexture();
  const base = new THREE.Color(ground.color), plaza = new THREE.Color(ground.plaza), earth = base.clone().lerp(plaza, 0.42);
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tDetail: { value: tex }, tContact: { value: contact }, uMean: { value: mean }, uSpan: { value: span },
      // a terra leva um pouco da cor da praça: o chão liso de antes já misturava as duas até a beira da cidade
      cBase: { value: earth }, cPlaza: { value: plaza }, cPave: { value: base.clone().lerp(plaza, 0.8) }, cGrass: { value: earth.clone().lerp(GRASS, 0.65) }, cRoad: { value: ROAD },
    });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCity;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCity = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vCity;
uniform sampler2D tDetail, tContact;
uniform vec3 uMean, cBase, cPlaza, cPave, cGrass, cRoad;
uniform float uSpan;
// distância até a rua mais perto (a mesma conta de streetDistance)
float cityStreet(vec2 p) {
  float r = length(p); vec2 q = abs(p);
  float ring = max(${f(RING_ROAD[0])} - r, r - ${f(RING_ROAD[1])});
  float along = max(q.x, q.y), avenue = max(min(q.x, q.y) - ${f(AVENUE_HW)}, max(${f(RING_ROAD[0])} - along, along - ${f(AVENUE_END)}));
  float run = (q.x + q.y) * 0.70711, lane = max(abs(q.x - q.y) * 0.70711 - ${f(LANE_HW)}, max(${f(RING_ROAD[0])} - run, run - (p.y < 0.0 ? ${f(LANE_END_N)} : ${f(LANE_END_S)})));
  return min(ring, min(avenue, lane));
}
float cityHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `
{
  vec4 d = texture2D(tDetail, vCity / ${CITY_DETAIL_PERIOD.toFixed(1)});
  float big = texture2D(tDetail, vCity / 47.0).a, mid = texture2D(tDetail, vCity / 13.0).a;
  vec2 cuv = vec2(vCity.x, -vCity.y) / uSpan + 0.5;
  vec3 k = texture2D(tContact, cuv).rgb;
  float r = length(vCity), street = cityStreet(vCity);
  // terra; capim em manchas, longe das ruas e dos prédios
  vec3 col = cBase * (d.g / uMean.y) * (0.9 + big * 0.2);
  float grass = smoothstep(0.47, 0.6, big * 0.65 + mid * 0.35 + (d.b - 0.7) * 0.25) * (1.0 - smoothstep(0.1, 0.5, k.b)) * smoothstep(0.2, 1.4, street);
  col = mix(col, cGrass * (d.b / uMean.z), grass * 0.8);
  // calçada em volta dos prédios, com a beirada comida
  float pave = smoothstep(0.2, 0.34, k.g + (mid - 0.5) * 0.3);
  vec3 stone = (d.r / uMean.x) * mix(vec3(1.0), vec3(1.04, 1.0, 0.94), big);
  col = mix(col, cPave * stone, pave);
  // rua calçada
  float aa = max(fwidth(street), 0.02);
  col = mix(col, cRoad * d.r, 1.0 - smoothstep(-aa, aa, street));
  // praça: lajes em anéis em volta do cristal
  float inPlaza = 1.0 - smoothstep(0.0, 0.25, r - ${PLAZA_R.toFixed(1)});
  if (inPlaza > 0.0) {
    float ringW = 1.6, ring = floor(r / ringW), n = max(6.0, floor(6.2832 * (ring + 0.5) * ringW / 2.1));
    float a = (atan(vCity.y, vCity.x) / 6.2832 + 0.5) * n + mod(ring, 2.0) * 0.5;
    float along = abs(fract(a) - 0.5), across = abs(fract(r / ringW) - 0.5);
    float edge = min((0.5 - along) * 6.2832 * max(r, 0.5) / n, (0.5 - across) * ringW);
    float px = max(length(fwidth(vCity)), 0.012);
    float joint = 1.0 - smoothstep(0.035, 0.035 + px * 1.5, edge);
    joint *= clamp(0.05 / px, 0.25, 1.0);
    float tone = 0.9 + 0.17 * cityHash(vec2(ring, mod(floor(a), n)));
    float worn = 0.93 + 0.14 * mid;
    vec3 slab = cPlaza * tone * worn * mix(1.0, d.g / uMean.y, 0.6) * (1.0 - joint * 0.5);
    slab *= 1.0 - 0.22 * step(11.0, ring);
    col = mix(col, slab, inPlaza);
  }
  // sombra de contato: escurece ao pé das paredes
  col *= 1.0 - 0.62 * k.r;
  diffuseColor.rgb *= col;
}`);
  };
  mat.customProgramCacheKey = () => 'chao-aster-2';
  return mat;
}
