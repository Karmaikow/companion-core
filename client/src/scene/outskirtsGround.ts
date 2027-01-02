/**
 * Chão dos arredores de Áster, um por anel: lajes no Labirinto, terra batida (com passarela de madeira no fundo dos fossos)
 * nas Trincheiras, cinza rachada e crateras queimadas nos Campos, e a estrada de pedra que se desfaz longe da cidade.
 *
 * Custo: nenhum arquivo. Reaproveita a textura da cidade (`cityGround.ts`) e acrescenta um mapa de 1024×1024 feito uma vez,
 * com a sombra ao pé das paredes (R) e as crateras (G).
 */
import * as THREE from 'three';
import { CRATERS, FIELDS_R, LABYRINTH_R, MOAT_OUT, OUT_R, ROAD_W, TRENCH_R, TRENCH_RINGS, outskirtsSolids, type Crater } from '@rules';
import { detailTexture } from './cityGround';

/** metros cobertos pelo mapa (centrado na cidade) */
export const MASK_SPAN = 500;
const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };
/** até onde vai a sombra além da parede, e até quantos raios vai o queimado da cratera */
const SHADE = 1.9, BURNT = 1.75;

/** Mapa de máscaras: 2 bytes por ponto (sombra ao pé das paredes, cratera), `n`×`n`, com z crescendo nas linhas. */
export function outskirtsMask(n: number, solids: readonly { x: number; z: number; r: number }[], craters: readonly Crater[]): Uint8Array {
  const out = new Uint8Array(n * n * 2), cell = MASK_SPAN / n;
  const stamp = (x: number, z: number, reach: number, c: 0 | 1, value: (d: number) => number) => {
    const col = (v: number) => Math.floor((v + MASK_SPAN / 2) / cell);
    for (let j = Math.max(0, col(z - reach)); j <= Math.min(n - 1, col(z + reach)); j++) for (let i = Math.max(0, col(x - reach)); i <= Math.min(n - 1, col(x + reach)); i++) {
      const d = Math.hypot((i + 0.5) * cell - MASK_SPAN / 2 - x, (j + 0.5) * cell - MASK_SPAN / 2 - z), k = (j * n + i) * 2 + c;
      out[k] = Math.max(out[k], Math.round(value(d) * 255));
    }
  };
  for (const s of solids) stamp(s.x, s.z, s.r + SHADE, 0, (d) => 1 - ease((d - s.r) / SHADE));
  for (const c of craters) stamp(c.x, c.z, c.r * BURNT, 1, (d) => 1 - ease((d / c.r - 0.35) / (BURNT - 0.35)));
  return out;
}

const f = (v: number) => v.toFixed(2);
const color = (h: string) => ({ value: new THREE.Color(h) });
let material: THREE.MeshLambertMaterial | null = null;

/** Um só material para o jogo e o Estúdio (o traçado é fixo). */
export function outskirtsGroundMaterial(): THREE.MeshLambertMaterial {
  if (material) return material;
  const { tex, mean } = detailTexture(), N = 1024;
  const mask = new THREE.DataTexture(outskirtsMask(N, outskirtsSolids(false), CRATERS), N, N, THREE.RGFormat);
  mask.magFilter = mask.minFilter = THREE.LinearFilter; mask.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, {
      tDetail: { value: tex }, tMask: { value: mask }, uMean: { value: mean },
      cSlab: color('#a3a7b4'), cPrism: color('#8fc4e6'), cEarth: color('#75685b'), cMud: color('#463c34'), cWood: color('#84725e'),
      cAsh: color('#8b8880'), cAshDark: color('#66645f'), cBurnt: color('#4a423c'), cRoad: color('#b9a98c'), cHill: color('#787469'),
    });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vOut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOut = (modelMatrix * vec4(position, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vOut;
uniform sampler2D tDetail, tMask;
uniform vec3 uMean, cSlab, cPrism, cEarth, cMud, cWood, cAsh, cAshDark, cBurnt, cRoad, cHill;
float outHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`)
      .replace('#include <color_fragment>', `
{
  float r = length(vOut), px = max(length(fwidth(vOut)), 0.012);
  vec4 d = texture2D(tDetail, vOut / 6.0);
  float big = texture2D(tDetail, vOut / 53.0).a, mid = texture2D(tDetail, vOut / 15.0).a;
  vec2 mk = texture2D(tMask, vOut / ${f(MASK_SPAN)} + 0.5).rg;
  float grain = d.g / uMean.y, far = (big - 0.5) * 9.0 + (mid - 0.5) * 7.0;   // as bordas dos anéis ficam irregulares

  // Campos: cinza clara e escura em manchas, com rachaduras largas
  vec2 cr = texture2D(tDetail, vOut / 31.0 + 0.37).rg;
  float crack = (1.0 - smoothstep(0.38, 0.5, cr.r)) * smoothstep(0.42, 0.6, mid * 0.6 + big * 0.4);
  // rachaduras finas entre as grandes
  crack = max(crack, (1.0 - smoothstep(0.38, 0.5, texture2D(tDetail, vOut / 12.0 + 0.71).r)) * smoothstep(0.46, 0.64, big) * 0.55);
  vec3 col = mix(cAshDark, cAsh, smoothstep(0.3, 0.7, big * 0.5 + mid * 0.5)) * grain;
  col *= 1.0 - crack * 0.5;
  // cratera: fundo queimado e borda de terra revirada
  float scar = mk.g + (mid - 0.5) * 0.5 + (texture2D(tDetail, vOut / 7.0 + 0.2).a - 0.5) * 0.7;
  float burnt = smoothstep(0.3, 0.62, scar) * step(0.01, mk.g);
  col = mix(col, cBurnt * (0.5 + 0.8 * d.g) * (1.0 - crack * 0.35) * mix(1.25, 0.8, mk.g), burnt * 0.88);

  // Trincheiras: terra batida; lama no fundo dos fossos, com a passarela de tábuas
  float inTrench = 1.0 - smoothstep(${f(TRENCH_R - 3)}, ${f(TRENCH_R + 5)}, r + far);
  if (inTrench > 0.0) {
    float ditch = min(abs(r - ${f(TRENCH_RINGS[0])}), abs(r - ${f(TRENCH_RINGS[1])}));
    float ring = abs(r - ${f(TRENCH_RINGS[0])}) < abs(r - ${f(TRENCH_RINGS[1])}) ? ${f(TRENCH_RINGS[0])} : ${f(TRENCH_RINGS[1])};
    vec3 dirt = mix(cEarth * grain * (0.86 + big * 0.28), cMud * (0.7 + 0.45 * d.g), 1.0 - smoothstep(1.6, 4.2, ditch + (mid - 0.5) * 2.0));
    float n = floor(6.28319 * ring / 0.46), a = (atan(vOut.y, vOut.x) / 6.28319 + 0.5) * n, id = mod(floor(a), n);
    float hw = 0.95 + 0.16 * outHash(vec2(id, ring)), gone = step(0.86, outHash(vec2(id, ring + 3.0)));
    float gap = (0.5 - abs(fract(a) - 0.5)) * 0.46;
    float board = (1.0 - smoothstep(hw - px, hw + px, ditch)) * smoothstep(0.03, 0.03 + px, gap) * (1.0 - gone) * clamp(0.3 / px, 0.0, 1.0);
    vec3 wood = cWood * (0.72 + 0.4 * outHash(vec2(id, ring + 7.0))) * (0.8 + 0.3 * d.b);
    col = mix(col, mix(dirt, wood, board), inTrench);
  }

  // Labirinto: lajes em anéis, algumas de prisma azulado, quebradas onde a guerra chega
  float inMaze = 1.0 - smoothstep(${f(LABYRINTH_R - 2)}, ${f(LABYRINTH_R + 3)}, r + far * 0.5);
  if (inMaze > 0.0) {
    float w = 1.7, k = floor(r / w), n = floor(6.28319 * (k + 0.5) * w / 2.6), a = (atan(vOut.y, vOut.x) / 6.28319 + 0.5) * n + mod(k, 2.0) * 0.5;
    float id = mod(floor(a), n), edge = min((0.5 - abs(fract(a) - 0.5)) * 6.28319 * r / n, (0.5 - abs(fract(r / w) - 0.5)) * w);
    float joint = (1.0 - smoothstep(0.04, 0.04 + px * 1.5, edge)) * clamp(0.06 / px, 0.25, 1.0);
    float pick = outHash(vec2(k, id));
    vec3 slab = mix(cSlab, cPrism, step(0.94, pick) * 0.55) * (0.88 + 0.2 * outHash(vec2(id, k + 9.0))) * (0.9 + 0.2 * mid) * mix(1.0, grain, 0.6);
    slab *= 1.0 - 0.42 * joint;
    // areia que o vento juntou, tampando parte das juntas
    slab = mix(slab, cRoad * 0.92 * grain, smoothstep(0.5, 0.68, big * 0.6 + mid * 0.4) * 0.45);
    col = mix(col, slab, inMaze);
  }

  // Estrada: calçada perto da cidade, cada vez mais comida pela cinza
  float road = min(abs(vOut.x), abs(vOut.y)) + (mid - 0.5) * 1.6;
  float onRoad = (1.0 - smoothstep(${f(ROAD_W - 0.5)}, ${f(ROAD_W + 0.1)}, road)) * step(${f(MOAT_OUT[1] - 1)}, r);
  if (onRoad > 0.0) {
    float lost = smoothstep(0.34, 0.62, mid * 0.7 + big * 0.3 + (r - 170.0) * 0.0016) * smoothstep(${f(LABYRINTH_R)}, ${f(TRENCH_R)}, r);
    col = mix(col, mix(cRoad * d.r * 1.08, cRoad * 0.8 * grain, lost), onRoad);
  }

  col = mix(col, cHill * grain, smoothstep(${f(OUT_R - 22)}, ${f(OUT_R)}, r));
  col *= 1.0 - 0.5 * mk.r * step(r, ${f(FIELDS_R)});
  diffuseColor.rgb *= col;
}`);
  };
  mat.customProgramCacheKey = () => 'chao-arredores-1';
  material = mat;
  return mat;
}
