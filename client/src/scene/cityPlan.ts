/**
 * Estruturas de Áster que o código monta em volta do que o ADM pôs no Estúdio: lampiões, canteiros, estandartes, arcos,
 * espelho d'água, feirinha, pé da torre, Bar e Hotel (proposta 4, escolhida em 2027-01-01).
 *
 * Duas etapas: `planCity` decide ONDE vai cada coisa (sem 3D, testável: nada em cima de rua, porta ou prédio) e
 * `buildDecor` faz a geometria, tudo junto em poucas malhas com a cor no vértice.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BAR_BUILDING, HOTEL_BUILDING, MOAT_IN, visibleIn, type CityLayout, type CityPiece, type CityState } from '@rules';
import { AVENUE_HW, RING_ROAD, streetDistance } from './cityStreets';
import { mulberry32, type Circle } from './world';

const P = Math.PI;
type V3 = [number, number, number];
export const HOUSE_URL = '/assets/cidade/casa_padrao.glb';
const WOOD = '#8a5230', WOOD_D = '#5f3820', STONE = '#b9a889', STONE_D = '#8f8068', GOLD = '#e0a33a', NAVY = '#22409c', CREAM = '#f1e4c6', PURPLE = '#6a35a8', GREEN = '#5d8a34', PINK = '#d2479c', CYAN = '#58e0ff', LILAC = '#a98bff', WARM = '#ffc861', RED = '#b5372c';
const ROOFS = ['#2f55c4', '#b5482f', '#2b8a86', '#2f55c4', '#6a35a8', '#c07a2a'];
const FLOWERS = [PINK, '#f0c23c', '#b98cff'];

// ---------------------------------------------------------------------------
// Plano: o que vai onde
// ---------------------------------------------------------------------------

export type PropKind = 'lampiao' | 'canteiro' | 'estandarte' | 'banco' | 'pilar' | 'arco' | 'barraca' | 'caixote' | 'mastro';
export interface CityProp { kind: PropKind; x: number; z: number; rot: number; color?: string; goods?: string[]; w?: number }
export interface CityHouse { id: string; x: number; z: number; y: number; rot: number; s: number; /** altura (× a largura) */ h: number; roof: string }
export interface CityPlant { x: number; z: number; s: number }
export interface CityPlan {
  props: CityProp[]; houses: CityHouse[]; lines: [V3, V3][];
  trees: [CityPlant[], CityPlant[]]; bushes: CityPlant[]; flowers: CityPlant[];
  bar: boolean; hotel: boolean;
}

/** As peças que o código desenha no lugar do modelo solto: as casas (todas juntas) e as pedrinhas de rua (viraram calçamento). */
export const isHouse = (p: CityPiece) => p.url === HOUSE_URL && !p.wall;
export const isStreetTile = (p: CityPiece) => p.id.startsWith('rua-') && !p.wall;
const isBuilding = (p: CityPiece) => !p.wall && !isHouse(p) && !isStreetTile(p);
/** a Torre Central fica no meio da praça, e o pé dela é feito aqui */
const isTower = (p: CityPiece) => Math.hypot(p.x, p.z) < 4;
/** espaço que o prédio ocupa; os que estão sem colisão no Estúdio (Mercado, Casa dos Ecos) contam com 6 m */
const footprint = (p: CityPiece) => (isHouse(p) ? 3.2 : Math.max(p.solid, 6));
/** metade do espaço de cada enfeite, para não encostar em nada */
const SIZE: Record<PropKind, number> = { lampiao: 0.35, canteiro: 0.5, estandarte: 0.4, banco: 0.8, pilar: 0.9, arco: 0.9, barraca: 1.2, caixote: 0.6, mastro: 0.2 };
/** Bar e Hotel somem se o ADM puser um modelo próprio no lugar */
const own = (b: { x: number; z: number }, pieces: CityPiece[]) => pieces.some((p) => isBuilding(p) && Math.hypot(p.x - b.x, p.z - b.z) < 9);
/** casa do Estúdio no terreno do Bar ou do Hotel dá lugar a ele */
const inLot = (p: { x: number; z: number }, b: { x: number; z: number }) => Math.abs(p.x - b.x) < 8 && Math.abs(p.z - b.z) < 8;

/** um ponto a `r` do centro na avenida `q` (leste, sul, oeste, norte), `o` metros para o lado */
const axis = (r: number, o: number, q: number): [number, number] => (q === 0 ? [r, o] : q === 1 ? [-o, r] : q === 2 ? [-r, -o] : [o, -r]);
const facing = (x: number, z: number) => Math.atan2(-x, -z);

export function planCity(layout: CityLayout, state: CityState): CityPlan {
  const dead = state === 'destruida', rnd = mulberry32(7), pieces = layout.pieces.filter((p) => visibleIn(p.show, state));
  const bar = !own(BAR_BUILDING, pieces), hotel = !own(HOTEL_BUILDING, pieces);
  const houses: CityHouse[] = [];
  const house = (id: string, x: number, z: number, rot: number, s: number, h: number, roof = ROOFS[houses.length % ROOFS.length], y = 0) => houses.push({ id, x, y, z, rot, s, h, roof });
  for (const p of pieces) if (isHouse(p) && !(bar && inLot(p, BAR_BUILDING)) && !(hotel && inLot(p, HOTEL_BUILDING))) house(p.id, p.x, p.z, p.rot, p.scale * (0.96 + rnd() * 0.2), 0.95 + rnd() * 0.25, undefined, p.y);

  const blocks = [
    ...pieces.filter((p) => !p.wall && !isStreetTile(p) && !isTower(p)).map((p) => ({ x: p.x, z: p.z, r: footprint(p) })),
    ...(bar ? [{ ...BAR_BUILDING, r: 6 }] : []), ...(hotel ? [{ ...HOTEL_BUILDING, r: 6 }] : []),
  ];
  const doors = layout.markers.filter((m) => visibleIn(m.show, state) && m.kind !== 'cristal' && m.kind !== 'chegada');
  const free = (x: number, z: number, r: number) => Math.hypot(x, z) + r < MOAT_IN[0] - 0.5 && streetDistance(x, z) >= r
    && blocks.every((b) => Math.hypot(b.x - x, b.z - z) >= b.r + r) && doors.every((m) => Math.hypot(m.x - x, m.z - z) >= 1.8 + r);

  // casas a mais: nas ruas de trás e nos vãos das avenidas
  ([[-10, -33, P / 2], [-10, 43, P / 2], [19, -47, P / 2], [-19, -47, -P / 2], [20, 47, P / 2], [48, -19.5, P], [39, -19.5, P], [48, 20, 0], [-48, -19.5, P], [-39, -19.5, P], [-48, 20, 0]] as V3[])
    .forEach(([x, z, rot], i) => { const s = 5.2 + rnd() * 1.1, h = 0.95 + rnd() * 0.25; if (free(x, z, 1.8)) { house('casa-extra-' + i, x, z, rot, s, h); blocks.push({ x, z, r: 3.2 }); } });
  // Bar e Hotel: três casas juntas, a do meio maior
  if (bar) { const { x, z } = BAR_BUILDING; house('bar-meio', x, z, -P / 2, 9.2, 1.02, RED); house('bar-sul', x + 0.7, z + 5.6, -P / 2, 6.6, 1, RED); house('bar-norte', x + 0.9, z - 5.4, -P / 2, 6.2, 1.1, RED); }
  if (hotel) { const { x, z } = HOTEL_BUILDING; house('hotel-meio', x, z, P, 9.6, 1.18, PURPLE); house('hotel-oeste', x - 6, z + 0.4, P, 6.8, 1.25, PURPLE); house('hotel-leste', x + 6, z + 0.4, P, 6.8, 1.25, PURPLE); }

  const props: CityProp[] = [], lines: [V3, V3][] = [];
  const put = (kind: PropKind, x: number, z: number, rot: number, more: Partial<CityProp> = {}) => { const ok = free(x, z, SIZE[kind]); if (ok) props.push({ kind, x, z, rot, ...more }); return ok; };
  const ring = (n: number, r: number, off: number, f: (x: number, z: number, i: number) => void) => { for (let i = 0; i < n; i++) { const a = ((i + off) / n) * 2 * P; f(Math.cos(a) * r, Math.sin(a) * r, i); } };
  for (let q = 0; q < 4; q++) {
    for (const s of [-1, 1]) {
      const [ax, az] = axis(27, s * 4.6, q); put('arco', ax, az, q % 2 ? 0 : P / 2);
      for (let r = 27 + 7.5; r < 57; r += 7.5) { const [x, z] = axis(r, s * 4.6, q); put('lampiao', x, z, 0); }
      if (dead) continue;
      for (let r = 30.7, i = 0; r < 57; r += 7.5, i++) { const [x, z] = axis(r, s * 4.9, q); put('estandarte', x, z, facing(x, z), { color: i % 2 ? PURPLE : NAVY }); }
      for (let r = 36.35, i = 0; r < 56; r += 7.5, i++) { const [x, z] = axis(r, s * 5.2, q); put('canteiro', x, z, q % 2 ? P / 2 : 0, { w: 2.4, color: FLOWERS[i % 3] }); }
    }
  }
  ring(8, 17.2, 0.5, (x, z) => put('pilar', x, z, 0));
  const trees: [CityPlant[], CityPlant[]] = [[], []], bushes: CityPlant[] = [], flowers: CityPlant[] = [];
  const tree = (x: number, z: number, s: number) => { if (!free(x, z, 1.3)) return; trees[(Math.round(x) & 1) as 0 | 1].push({ x, z, s }); blocks.push({ x, z, r: 0.6 }); };
  const low = (list: CityPlant[], x: number, z: number, s: number) => { if (!dead && free(x, z, 0.7)) list.push({ x, z, s }); };
  for (const [x, z] of [[26, 46], [46, 27], [-46, 28], [30, -18], [-30, -18], [16, -26], [-16, -26]]) { put('pilar', x, z, 0); low(bushes, x + 1.6, z, 0.8); low(bushes, x - 1.4, z + 1, 0.8); tree(x + 3.4, z + 2, 0.6); }
  for (const [x, z] of [[-46, -27], [27, -47], [-25, -50], [25, 15], [-25, 14], [16, -33], [54, 21], [-54, 21], [-28, 47], [41, 27], [-31, -16], [31, -16]]) { tree(x, z, 0.75 + rnd() * 0.3); low(bushes, x + 2, z + 1, 0.9); low(flowers, x - 1.5, z + 1.5, 0.45); }
  if (!dead) {
    ring(8, 14.6, 0, (x, z, i) => { if (i % 2) { put('banco', x, z, facing(x, z)); put('canteiro', x * 1.2, z * 1.2, facing(x, z), { w: 3, color: FLOWERS[i % 4 > 1 ? 2 : 0] }); } });
    // feirinha: dois pares de barracas na rua do Mercado (sudoeste), com bandeirinhas por cima
    const u = Math.SQRT1_2, cs = [NAVY, RED, PURPLE, '#2b8a86', '#c98a2a', NAVY], gs = [['#d23c2e', '#e6a02c', '#6fae3a'], ['#b98cff', '#58c0e0', '#d2479c'], ['#e9c46a', '#b5702c', '#f1e4c6']];
    [27.5, 32, 36.5].forEach((d, i) => { for (const s of [-1, 1]) {
      const x = -d * u + s * 3.4 * u, z = d * u + s * 3.4 * u, k = s > 0 ? 1 : 0;
      if (i === 2) put('caixote', x, z, 0.4 * s, { color: '#e6a02c' }); else put('barraca', x, z, Math.atan2(-s * u, -s * u), { color: cs[i * 2 + k], goods: gs[(i + k) % 3] });
    } });
    for (const d of [25.5, 30, 34.5]) {
      const a: V3 = [-d * u - 5 * u, 5, d * u - 5 * u], b: V3 = [-d * u + 5 * u, 5, d * u + 5 * u];
      if ([a, b].every((e) => free(e[0], e[2], SIZE.mastro))) { put('mastro', a[0], a[2], 0); put('mastro', b[0], b[2], 0); lines.push([a, b]); }
    }
  }
  return { props, houses, lines, trees, bushes, flowers, bar, hotel };
}

// ---------------------------------------------------------------------------
// Espelho d'água em volta da torre
// ---------------------------------------------------------------------------

/** borda de dentro e de fora da água (m) */
export const BASIN: readonly [number, number] = [9.3, 12.3];
/** a água se abre nas quatro avenidas, com passagem de ~3,4 m */
const basinOpen = (a: number) => Math.abs(Math.sin(a * 2)) < 0.36;
/** dentro da praça já se fala com a Torre: um canteiro ou pilar no caminho não pode deixar o clique sem resposta */
export const TOWER_TALK_R = 18.7;
/** de onde se fala com a Torre: o lado de fora da água, na direção de quem chega */
export function towerApproach(x: number, z: number): { x: number; z: number } {
  const r = Math.hypot(x, z), to = BASIN[1] + 1.1;
  return r <= to ? { x, z } : { x: (x / r) * to, z: (z / r) * to };
}

/** Obstáculos do que é fino ou baixo demais para medir na malha. */
export function decorColliders(plan: CityPlan): Circle[] {
  const out: Circle[] = [], row = (p: CityProp, half: number, r: number) => { for (let t = -half; t <= half + 1e-6; t += r * 1.3) out.push({ x: p.x + Math.cos(p.rot) * t, z: p.z - Math.sin(p.rot) * t, r }); };
  for (const p of plan.props) {
    if (p.kind === 'canteiro') row(p, (p.w ?? 2.4) / 2 - 0.4, 0.45);
    else if (p.kind === 'banco') row(p, 0.7, 0.35);
    else if (p.kind === 'barraca') row(p, 1.2, 0.6);
    else if (p.kind === 'caixote') row(p, 0.3, 0.4);
    else out.push({ x: p.x, z: p.z, r: { lampiao: 0.28, estandarte: 0.3, pilar: 0.72, arco: 0.8, mastro: 0.15 }[p.kind] });
  }
  for (const list of plan.trees) for (const t of list) out.push({ x: t.x, z: t.z, r: 0.4 });
  for (const r of BASIN) { const n = Math.ceil((2 * P * r) / 0.55); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 2 * P; if (!basinOpen(a)) out.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, r: 0.3 }); } }
  return out;
}

// ---------------------------------------------------------------------------
// Geometria
// ---------------------------------------------------------------------------

/** Junta tudo que é parado: partes foscas (cor no vértice) e partes que brilham. */
class Kit {
  parts = new Map<string, THREE.BufferGeometry[]>();
  glow: THREE.BufferGeometry[] = [];
  part = 'geral';
  private at = new THREE.Matrix4();
  constructor(private dead: boolean, readonly rnd: () => number) {}
  in(part: string) { this.part = part; return this; }
  place(x: number, z: number, rot = 0, y = 0) { this.at.makeRotationY(rot).setPosition(x, y, z); return this; }
  shift(x: number, y = 0, z = 0) { this.at.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; }
  add(g: THREE.BufferGeometry, color: string, p: V3, r: V3 = [0, 0, 0], s: V3 = [1, 1, 1], glow = 0) {
    const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv');
    n.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(...s))).applyMatrix4(this.at);
    const lit = glow > 0 && !this.dead;
    if (!lit) n.computeVertexNormals();
    const c = new THREE.Color(color), shade = lit ? glow : 0.9 + this.rnd() * 0.2;
    // cidade destruída: o brilho apaga e as cores ficam de fuligem
    if (this.dead) c.lerp(new THREE.Color(glow ? '#3c3748' : '#4a443d'), glow ? 0.85 : 0.6);
    c.multiplyScalar(shade);
    const k = n.attributes.position.count, a = new Float32Array(k * 3);
    for (let i = 0; i < k; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    n.setAttribute('color', new THREE.BufferAttribute(a, 3));
    if (lit) this.glow.push(n); else { const l = this.parts.get(this.part) ?? []; l.push(n); this.parts.set(this.part, l); }
    return this;
  }
  box(w: number, h: number, d: number, c: string, p: V3, r?: V3, glow = 0) { return this.add(new THREE.BoxGeometry(w, h, d), c, p, r, undefined, glow); }
  cyl(r0: number, r1: number, h: number, c: string, p: V3, n = 10, r?: V3, glow = 0) { return this.add(new THREE.CylinderGeometry(r0, r1, h, n), c, p, r, undefined, glow); }
  gem(w: number, h: number, c: string, p: V3, glow = 1.5) { return this.add(new THREE.OctahedronGeometry(1, 0), c, p, [0, 0.4, 0], [w, h, w], glow); }
  ball(r: number, c: string, p: V3) { return this.add(new THREE.IcosahedronGeometry(r, 0), c, p); }
  ring(r: number, t: number, c: string, p: V3, rot?: V3, n = 20) { return this.add(new THREE.TorusGeometry(r, t, 6, n), c, p, rot); }
}

/** toldo listrado: `n` faixas caindo para a frente. Vai numa parte só dele: a câmera desvia dos toldos (tapam quem passa embaixo). */
function awning(k: Kit, w: number, d: number, y: number, c: string, n = 8) {
  const was = k.part; k.in('toldo');
  for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * (w / n), col = i % 2 ? CREAM : c; k.box(w / n, 0.07, d, col, [x, y, 0], [0.28, 0, 0]).box(w / n, 0.32, 0.05, col, [x, y - d * 0.14 - 0.17, d * 0.48]); }
  k.in(was);
}
function barrel(k: Kit, x: number, z: number, y = 0) { k.place(x, z, k.rnd() * 6, y).cyl(0.34, 0.34, 0.9, WOOD, [0, 0.45, 0]).cyl(0.37, 0.37, 0.09, GOLD, [0, 0.22, 0]).cyl(0.37, 0.37, 0.09, GOLD, [0, 0.7, 0]); }
function planter(k: Kit, x: number, z: number, rot: number, w: number, tone: string) {
  k.place(x, z, rot).box(w, 0.45, 0.85, STONE, [0, 0.22, 0]).box(w + 0.12, 0.1, 0.97, STONE_D, [0, 0.45, 0]);
  // folhagem baixa e, por cima, as flores miúdas
  for (let i = 0, n = w * 5; i < n; i++) k.ball(0.19 + k.rnd() * 0.07, GREEN, [(i / n - 0.5) * (w - 0.3), 0.54 + k.rnd() * 0.1, (k.rnd() - 0.5) * 0.45]);
  for (let i = 0, n = w * 6; i < n; i++) k.ball(0.07 + k.rnd() * 0.05, k.rnd() < 0.2 ? CREAM : tone, [(i / n - 0.5) * (w - 0.25), 0.76 + k.rnd() * 0.12, (k.rnd() - 0.5) * 0.55]);
}

const BUILD: Record<PropKind, (k: Kit, p: CityProp) => void> = {
  lampiao: (k) => { k.cyl(0.26, 0.36, 0.35, STONE, [0, 0.17, 0], 8).cyl(0.07, 0.1, 2.9, WOOD_D, [0, 1.7, 0], 8).cyl(0.2, 0.08, 0.16, GOLD, [0, 3.15, 0], 8).gem(0.24, 0.55, CYAN, [0, 3.75, 0]).ring(0.34, 0.04, GOLD, [0, 3.7, 0], [P / 2, 0, 0], 16); },
  canteiro: (k, p) => planter(k, p.x, p.z, p.rot, p.w ?? 2.4, p.color ?? PINK),
  estandarte: (k, p) => {
    const h = 5, c = p.color ?? NAVY;
    k.cyl(0.3, 0.4, 0.4, STONE, [0, 0.2, 0], 8).cyl(0.08, 0.1, h, WOOD_D, [0, h / 2, 0], 8).cyl(0.05, 0.05, 1.3, GOLD, [0, h - 0.3, 0], 6, [0, 0, P / 2]).gem(0.13, 0.3, GOLD, [0, h + 0.2, 0], 1);
    k.box(1.05, 2.1, 0.05, c, [0, h - 1.4, 0.06]).add(new THREE.CylinderGeometry(0.61, 0.61, 0.05, 3), c, [0, h - 2.48, 0.06], [P / 2, 0, 0], [0.86, 1, 0.9]);
    for (const s of [-0.5, 0.5]) k.box(0.06, 2.1, 0.07, GOLD, [s, h - 1.4, 0.06]);
    for (const f of [-1, 1]) k.add(new THREE.OctahedronGeometry(1, 0), GOLD, [0, h - 1.35, 0.06 + f * 0.04], [0, 0, 0], [0.24, 0.4, 0.03]);
  },
  banco: (k) => { k.box(1.9, 0.1, 0.55, WOOD, [0, 0.5, 0]).box(1.9, 0.45, 0.09, WOOD, [0, 0.88, -0.26], [-0.15, 0, 0]); for (const s of [-0.8, 0.8]) k.box(0.16, 0.5, 0.5, STONE_D, [s, 0.25, 0]); },
  pilar: (k) => { k.cyl(0.7, 0.9, 0.5, STONE_D, [0, 0.25, 0], 8).cyl(0.45, 0.6, 1.3, STONE, [0, 1.1, 0], 8).cyl(0.62, 0.5, 0.2, GOLD, [0, 1.8, 0], 8).gem(0.36, 1.1, CYAN, [0, 3.1, 0]); for (let i = 0; i < 3; i++) k.gem(0.13, 0.38, LILAC, [Math.cos(i * 2.1) * 0.55, 2.3, Math.sin(i * 2.1) * 0.55], 1.2); },
  // só o pé: as pedras de cima são feitas uma vez por par (ver buildDecor)
  arco: (k) => { k.box(1.5, 0.6, 1.5, STONE_D, [0, 0.3, 0]).box(1.05, 5, 1.05, STONE, [0, 3, 0]).box(1.35, 0.3, 1.35, GOLD, [0, 5.6, 0]).add(new THREE.ConeGeometry(0.8, 1.7, 8), NAVY, [0, 6.6, 0]).gem(0.14, 0.35, CYAN, [0, 7.6, 0]); for (const f of [-1, 1]) k.box(0.7, 2.2, 0.06, NAVY, [0, 3.5, f * 0.56]).box(0.5, 0.06, 0.08, GOLD, [0, 2.5, f * 0.57]); },
  barraca: (k, p) => {
    k.box(3, 0.85, 1, WOOD, [0, 0.42, 0]).box(3.2, 0.1, 1.2, WOOD_D, [0, 0.9, 0]);
    for (const sx of [-1.45, 1.45]) k.cyl(0.07, 0.07, 2.46, WOOD_D, [sx, 1.23, 0.75], 6).cyl(0.07, 0.07, 2.88, WOOD_D, [sx, 1.44, -0.75], 6);
    awning(k, 3.4, 2.3, 2.75, p.color ?? NAVY);
    (p.goods ?? []).forEach((g, j) => { for (let i = 0; i < 9; i++) k.ball(0.13, g, [-1 + j + (i % 3) * 0.24 - 0.24, 1.05 + (i % 2) * 0.05, Math.floor(i / 3) * 0.26 - 0.26]); });
    k.gem(0.1, 0.16, WARM, [0, 2.15, 0.7], 1.4);
  },
  caixote: (k, p) => { k.box(0.9, 0.5, 0.7, WOOD, [0, 0.25, 0]); for (let i = 0; i < 7; i++) k.ball(0.15, p.color ?? GOLD, [(i % 4) * 0.22 - 0.32, 0.55, Math.floor(i / 4) * 0.28 - 0.14]); },
  mastro: (k) => { k.cyl(0.09, 0.12, 5.2, WOOD_D, [0, 2.6, 0], 8); },
};

/** varal de bandeirinhas entre dois pontos */
function bunting(k: Kit, a: V3, b: V3) {
  const len = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.round(len / 0.75), rot = -Math.atan2(b[2] - a[2], b[0] - a[0]), cs = [NAVY, CREAM, GOLD, PURPLE];
  k.place(0, 0);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, y = a[1] + (b[1] - a[1]) * t - Math.sin(t * P) * len * 0.09, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
    k.box((len / n) * 1.05, 0.03, 0.03, WOOD_D, [x, y, z], [0, rot, -Math.cos(t * P) * 0.28]).add(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 3), cs[i % 4], [x, y - 0.22, z], [P / 2, 0, rot], [1, 1, 1.1]);
  }
}
/** pé da Torre Central: o modelo termina numa ponta fina, que ficava solta no ar */
function towerBase(k: Kit) {
  k.in('torre').place(0, -0.5);
  [[7.2, 0.3], [6.3, 0.6], [5.4, 0.9]].forEach(([r, y], i) => k.cyl(r, r + 0.1, 0.32, i % 2 ? STONE_D : STONE, [0, y - 0.16, 0], 32).ring(r, 0.05, GOLD, [0, y, 0], [P / 2, 0, 0], 48));
  k.cyl(2.5, 3.3, 1.9, STONE, [0, 1.85, 0], 8).cyl(2.75, 2.6, 0.3, GOLD, [0, 2.9, 0], 8);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * 2 * P, x = Math.cos(a) * 4.2, z = Math.sin(a) * 4.2; k.cyl(0.42, 0.5, 0.3, GOLD, [x, 1.05, z], 8).cyl(0.28, 0.34, 1.5, CREAM, [x, 1.9, z], 8).cyl(0.44, 0.3, 0.25, GOLD, [x, 2.75, z], 8).gem(0.2, 0.5, CYAN, [x, 3.4, z]); }
}
function basin(k: Kit) {
  const [r0, r1] = BASIN, n = 72, m = (r0 + r1) / 2; k.in('geral').place(0, 0);
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * 2 * P, rot: V3 = [0, -a + P / 2, 0]; if (basinOpen(a)) continue;
    for (const r of [r0, r1]) k.box(((2 * P * r) / n) * 1.04, 0.55, 0.4, i % 2 ? STONE : '#c6b696', [Math.cos(a) * r, 0.27, Math.sin(a) * r], rot);
    // a beirada que fecha a água em cada passagem
    for (const e of [-1, 1]) if (basinOpen(a + (e * 2 * P) / n)) { const b = a + (e * P) / n; k.box(r1 - r0, 0.55, 0.4, STONE_D, [Math.cos(b) * m, 0.27, Math.sin(b) * m], [0, -b, 0]); }
  }
}
/** Bar, de frente para a avenida sul */
function bar(k: Kit) {
  const X = BAR_BUILDING.x - 1, Z = BAR_BUILDING.z, front = () => k.place(X - 5.6, Z, -P / 2);
  k.in('bar'); front().box(11, 0.28, 3.6, WOOD, [0, 0.14, 0]); for (let i = 0; i < 11; i++) k.box(0.06, 0.02, 3.6, WOOD_D, [i - 5, 0.29, 0]);
  for (const sx of [-5.2, -2.6, 2.6, 5.2]) k.cyl(0.1, 0.1, 2.78, WOOD_D, [sx, 1.39, 1.6], 8);
  for (const s of [-3.9, 3.9]) { front().shift(s); awning(k, 3.4, 3.8, 3.3, RED, 6); }
  for (const s of [-3.8, 3.8]) {
    k.place(X - 5.5, Z + s, k.rnd() * 3, 0.28).cyl(0.62, 0.62, 0.09, WOOD, [0, 0.82, 0], 12).cyl(0.1, 0.2, 0.8, WOOD_D, [0, 0.4, 0], 8);
    for (let i = 0; i < 3; i++) { const a = i * 2.1, c = Math.cos(a), d = Math.sin(a); k.cyl(0.25, 0.2, 0.5, WOOD_D, [c * 1.05, 0.25, d * 1.05], 8).cyl(0.08, 0.07, 0.2, GOLD, [c * 0.35, 0.96, d * 0.35], 8); }
  }
  barrel(k, X - 3.4, Z + 6.6); barrel(k, X - 2.6, Z + 6.9); barrel(k, X - 3, Z + 6.7, 0.9); barrel(k, X - 3.4, Z - 6.6);
  // placa: uma caneca
  k.place(X - 6.9, Z + 6.3, -P / 2).cyl(0.1, 0.13, 4.6, WOOD_D, [0, 2.3, 0], 8).cyl(0.06, 0.06, 1.8, WOOD_D, [0.75, 4.3, 0], 6, [0, 0, P / 2]).cyl(0.48, 0.42, 1, GOLD, [1, 3.4, 0], 12).ring(0.3, 0.08, GOLD, [1.52, 3.4, 0], undefined, 12).cyl(0.52, 0.5, 0.22, CREAM, [1, 3.98, 0], 10);
}
/** Hotel, de frente para a avenida leste */
function hotel(k: Kit) {
  const X = HOTEL_BUILDING.x, Z = HOTEL_BUILDING.z - 0.8;
  k.in('hotel').place(X, Z - 6.2, P).box(4, 0.2, 3, STONE, [0, 0.1, 0]).box(1.6, 0.03, 3.1, PURPLE, [0, 0.22, 0]); for (const s of [-1.8, 1.8]) k.cyl(0.13, 0.15, 3.08, GOLD, [s, 1.54, 1.2], 8);
  awning(k, 4.4, 3, 3.5, PURPLE, 8);
  for (const s of [-4.6, 4.6]) planter(k, X + s, Z - 6.4, P, 3, '#b98cff');
  // placa: uma lua
  k.place(X - 7.6, Z - 7.2, P).cyl(0.1, 0.13, 4.6, WOOD_D, [0, 2.3, 0], 8).cyl(0.06, 0.06, 1.8, WOOD_D, [-0.75, 4.3, 0], 6, [0, 0, P / 2]).box(1.5, 1.1, 0.12, NAVY, [-1, 3.5, 0]).add(new THREE.TorusGeometry(0.3, 0.09, 6, 14, 4.2), WARM, [-1, 3.5, 0.1], [0, 0, 1], undefined, 1.2);
}

/** A água, em quatro arcos (o material dela se mexe: fica fora da malha de enfeites). */
export function basinWater(): THREE.BufferGeometry {
  const edge = P / 18; // onde a beirada fecha cada passagem
  return mergeGeometries([0, 1, 2, 3].map((q) => new THREE.RingGeometry(BASIN[0], BASIN[1], 24, 1, q * P / 2 + edge, P / 2 - edge * 2)))!.rotateX(-P / 2).translate(0, 0.4, 0);
}

export interface DecorGeometry { /** tudo que é fosco, por parte (torre, Bar e Hotel são medidos para a colisão; os toldos, para a câmera) */ parts: Map<string, THREE.BufferGeometry>; glow: THREE.BufferGeometry | null }

export function buildDecor(plan: CityPlan, dead: boolean): DecorGeometry {
  const k = new Kit(dead, mulberry32(11));
  for (const p of plan.props) { k.place(p.x, p.z, p.rot); BUILD[p.kind](k, p); }
  // arcos: só onde os dois pés couberam
  for (let q = 0; q < 4; q++) {
    const feet = [-1, 1].map((s) => axis(27, s * 4.6, q)); if (!feet.every(([x, z]) => plan.props.some((p) => p.kind === 'arco' && p.x === x && p.z === z))) continue;
    const [x, z] = axis(27, 0, q); k.place(x, z, q % 2 ? 0 : P / 2);
    for (let i = 0; i < 13; i++) { if (dead && i > 3 && i < 9) continue; const a = ((i + 0.5) / 13) * P; k.box(1.2, i % 2 ? 0.75 : 0.66, i % 2 ? 0.9 : 0.8, i % 2 ? STONE : STONE_D, [Math.cos(a) * 4.3, 5.2 + Math.sin(a) * 1.7, 0], [0, 0, Math.atan2(Math.cos(a) * 1.7, -Math.sin(a) * 4.3)]); }
    if (!dead) k.gem(0.5, 1, CYAN, [0, 8.2, 0]).ring(0.85, 0.08, GOLD, [0, 8.2, 0]);
  }
  for (const [a, b] of plan.lines) bunting(k, a, b);
  // meio-fio das avenidas
  for (let q = 0; q < 4; q++) for (const s of [-1, 1]) for (let r = RING_ROAD[1]; r < 58; r += 1.25) { const [x, z] = axis(r, s * (AVENUE_HW + 0.1), q); k.place(x, z, q % 2 ? P / 2 : 0).box(1.18, 0.18, 0.34, k.rnd() > 0.5 ? STONE : STONE_D, [0, 0.07, 0]); }
  basin(k); towerBase(k);
  if (plan.bar) bar(k);
  if (plan.hotel) hotel(k);
  const parts = new Map<string, THREE.BufferGeometry>();
  k.parts.forEach((l, name) => { parts.set(name, mergeGeometries(l)!); l.forEach((g) => g.dispose()); });
  return { parts, glow: k.glow.length ? mergeGeometries(k.glow) : null };
}
