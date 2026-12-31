/**
 * Dados e desenho de fundo dos três mapas (Companion World, arredores de Áster e a cidade). Sem React e sem three.
 * Coordenadas em metros, x para o leste e z para o sul: o norte fica no alto da folha.
 */
import {
  CITY_MARKERS, CITY_SCHOOLS, CRATERS, FIELDS_R, GATES, GATE_GAP, GATE_IDS, LABYRINTH_R, LABYRINTH_WALLS, MOAT_IN, MOAT_OUT,
  OUT_ARRIVAL, OUT_R, OUT_WALL_R, ROAD_W, SHOP_KINDS, TRENCH_R, TRENCH_RINGS, WORLD_R, outskirtsGatePoint, visibleIn,
  type CityLayout, type CityPiece, type CityState, type CompanionWorld,
} from '@rules';

export type MapKey = 'world' | 'arredores' | 'cidade';
export interface MapPlace {
  id: string; name: string; x: number; z: number; icon: string; color: string;
  /** passagem para outro mapa, lugar com nome, ou só o nome de uma área (não dá para marcar) */
  kind: 'passagem' | 'lugar' | 'area';
  /** pedra-guia ainda não encontrada: aparece apagada e sem o nome */
  hidden?: boolean;
  /** para onde leva ou o que tem lá (aparece na lista) */
  note?: string;
}
export interface MapSheet {
  key: MapKey;
  title: string;
  /** meia largura da folha inteira e do minimapa (m) */
  half: number;
  mini: number;
  places: MapPlace[];
  /** pinta o fundo; `n` = lado em pixels. Devolve null quando termina, ou uma função para continuar no próximo quadro. */
  paint: (g: CanvasRenderingContext2D, n: number) => (() => boolean) | null;
  /** muda quando o fundo precisa ser pintado de novo */
  stamp: unknown;
}

export const rgb = (h: string): [number, number, number] => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// Companion World
// ---------------------------------------------------------------------------

/** O Portal e a Estrada para Áster aparecem sempre; as outras pedras-guia ganham nome quando são encontradas. */
export function worldPlaces(world: CompanionWorld, discovered: ReadonlySet<string>): MapPlace[] {
  return world.sites.map((s) => {
    const id = s.i + ',' + s.j;
    if (s.home) return { id, name: 'Portal do Refúgio', x: s.x, z: s.z, icon: '⌂', color: '#cfc4ff', kind: 'passagem', note: 'volta para casa' };
    if (s.gate === 'aster') return { id, name: s.name, x: s.x, z: s.z, icon: '★', color: '#ffd98a', kind: 'passagem', note: 'leva aos arredores da cidade' };
    const known = discovered.has(s.name);
    return { id, name: known ? s.name : 'Lugar não descoberto', x: s.x, z: s.z, icon: '◆', color: known ? '#ffd56b' : '#5b5878', kind: 'lugar', hidden: !known, note: world.biomes[s.biome].name };
  });
}

const WORLD_PASSES = [64, 256];
export function worldSheet(world: CompanionWorld, discovered: ReadonlySet<string>): MapSheet {
  return {
    key: 'world', title: 'Companion World', half: WORLD_R * 1.03, mini: 110, stamp: world,
    places: worldPlaces(world, discovered),
    // ~0,4 s de conta no total: vai por linhas, até 6 ms por quadro, para não travar o jogo. Primeiro um rascunho
    // grosso do mapa inteiro (aparece quase na hora), depois a versão fina por cima.
    paint(g, n) {
      const half = WORLD_R * 1.03, passes = WORLD_PASSES.map((N) => { const c = document.createElement('canvas'); c.width = c.height = N; return { N, c, g: c.getContext('2d')! }; });
      let j = 0;
      return () => {
        const end = performance.now() + 6;
        while (passes.length && performance.now() < end) {
          const { N, c, g: sg } = passes[0], row = sg.createImageData(N, 1), z = ((j + 0.5) / N * 2 - 1) * half;
          for (let i = 0; i < N; i++) {
            const x = ((i + 0.5) / N * 2 - 1) * half, hit = world.regionAt(x, z), pal = world.biomes[hit.site.biome].palette;
            const edge = Math.max(Math.abs(x), Math.abs(z)) > WORLD_R - 18;
            const px = rgb(edge ? pal.rockSide : world.dirtAt(x, z) > 0.5 ? pal.dirt : world.forestAt(x, z) > 0.6 ? pal.grassDark : pal.grassLight);
            row.data.set([...px.map((v) => v * (hit.edge < 2.5 && !edge ? 0.82 : 1)), 255], i * 4);
          }
          sg.putImageData(row, 0, j++);
          if (j < N) continue;
          g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
          g.drawImage(c, 0, 0, n, n);
          passes.shift(); j = 0;
        }
        return !passes.length;
      };
    },
  };
}

// ---------------------------------------------------------------------------
// Arredores (zona de combate)
// ---------------------------------------------------------------------------

export function outskirtsPlaces(): MapPlace[] {
  const area = (id: string, name: string, r: number): MapPlace => ({ id, name, x: r * Math.SQRT1_2, z: -r * Math.SQRT1_2, icon: '', color: '#fff3d6', kind: 'area' });
  return [
    ...GATE_IDS.map((g): MapPlace => ({ id: 'portao-' + g, name: GATES[g].label, ...outskirtsGatePoint(g, 1), icon: '⛩', color: '#9fd8ff', kind: 'passagem', note: 'entra em Áster' })),
    { id: 'volta', name: 'Portal para o Companion World', x: OUT_ARRIVAL.x, z: OUT_ARRIVAL.z, icon: '★', color: '#ffd98a', kind: 'passagem', note: 'volta à Estrada para Áster' },
    area('cidade', 'Áster', 0),
    area('labirinto', 'Labirinto Prismático', (MOAT_OUT[1] + LABYRINTH_R) / 2),
    area('trincheiras', 'Trincheiras Rúnicas', (LABYRINTH_R + TRENCH_R) / 2),
    area('campos', 'Campos Cinzentos', (TRENCH_R + FIELDS_R) / 2),
  ];
}

export function outskirtsSheet(water: string): MapSheet {
  const half = OUT_R + 6;
  return {
    key: 'arredores', title: 'Arredores de Áster', half, mini: 80, places: outskirtsPlaces(), stamp: water,
    paint(g, n) {
      const { disc, ring } = pen(g, n, half);
      g.fillStyle = '#5f5c54'; g.fillRect(-half, -half, half * 2, half * 2);
      disc(0, 0, OUT_R, '#787469'); disc(0, 0, FIELDS_R, '#8b8a83'); disc(0, 0, TRENCH_R, '#75695a'); disc(0, 0, LABYRINTH_R, '#c3c7cf');
      for (const c of CRATERS) { disc(c.x, c.z, c.r * 1.2, '#77736a'); disc(c.x, c.z, c.r * 0.85, '#4a4640'); }
      for (const r of TRENCH_RINGS) ring(r, 5, '#3d342b');
      // paredes do labirinto
      g.strokeStyle = '#7d86a0'; g.lineWidth = 1.6;
      for (const w of LABYRINTH_WALLS) { g.save(); g.translate(w.x, w.z); g.rotate(-w.rot); g.beginPath(); g.moveTo(-w.len / 2, 0); g.lineTo(w.len / 2, 0); g.stroke(); g.restore(); }
      ring((MOAT_OUT[0] + MOAT_OUT[1]) / 2, MOAT_OUT[1] - MOAT_OUT[0], water);
      // estradas (passam por cima do fosso: são as pontes)
      g.fillStyle = '#d8c79c';
      for (const id of GATE_IDS) { const G = GATES[id]; g.save(); g.rotate(Math.atan2(G.dz, G.dx)); g.fillRect(OUT_WALL_R, -ROAD_W * 0.8, (id === 'sul' ? OUT_ARRIVAL.z : FIELDS_R) - OUT_WALL_R, ROAD_W * 1.6); g.restore(); }
      disc(0, 0, OUT_WALL_R, '#a59d8d');
      wall(g);
      disc(0, 0, 9, '#b9a5ff');
      return null;
    },
  };
}

// ---------------------------------------------------------------------------
// Cidade
// ---------------------------------------------------------------------------

/** Marcador deixado no centro sem posicionar (o Bar, por exemplo) cairia em cima da Torre: fica fora do mapa. */
const UNPLACED_R = 3;
export function cityPlaces(layout: CityLayout, state: CityState): MapPlace[] {
  const seen = layout.markers.filter((m) => visibleIn(m.show, state) && m.kind !== 'chegada');
  const crystal = seen.find((m) => m.kind === 'cristal');
  return seen
    .filter((m) => m.kind === 'cristal' || !crystal || Math.hypot(m.x - crystal.x, m.z - crystal.z) >= UNPLACED_R)
    .map((m) => {
      const info = CITY_MARKERS[m.kind];
      const base = { id: m.id, x: m.x, z: m.z, color: info.color, icon: info.icon };
      if (m.kind === 'portao') return { ...base, name: m.name, kind: 'passagem' as const, note: 'sai para os arredores' };
      if (m.kind === 'cristal') return { ...base, name: 'Torre Central', kind: 'lugar' as const, note: 'Cristal Ápice' };
      return {
        ...base, name: m.name, kind: 'lugar' as const,
        icon: m.kind === 'loja' && m.shop ? SHOP_KINDS[m.shop].icon : m.kind === 'escola' && m.school ? CITY_SCHOOLS[m.school].icon : info.icon,
      };
    });
}

/** O que uma peça do layout vira no mapa: rua (o piso de pedra), construção ou nada (enfeite sem colisão). */
export function pieceShape(p: CityPiece, places: MapPlace[]): { kind: 'rua' | 'casa'; r: number; place?: MapPlace } | null {
  if (p.wall) return null;
  if (/^rua\b/i.test(p.name) || /rockpath/i.test(p.url)) return { kind: 'rua', r: /small/i.test(p.url) ? 1.3 : 2.1 };
  const place = places.filter((k) => k.kind === 'lugar').map((k) => ({ k, d: Math.hypot(k.x - p.x, k.z - p.z) })).sort((a, b) => a.d - b.d)[0];
  // a casa comum tem 3 m de colisão; os prédios com nome ficam a poucos metros do marcador da porta
  if (place && place.d < 9 && (p.solid === 0 || p.solid > 3.5)) return { kind: 'casa', r: Math.min(8, Math.max(5, p.solid)), place: place.k };
  return p.solid > 0 ? { kind: 'casa', r: Math.min(8, p.solid) } : null;
}

export function citySheet(layout: CityLayout, state: CityState): MapSheet {
  const half = OUT_WALL_R + 7, places = cityPlaces(layout, state);
  return {
    key: 'cidade', title: state === 'destruida' ? 'Áster (destruída)' : 'Áster, a Cidade-Farol', half, mini: 34, places, stamp: layout.pieces.length + state + layout.ground.color + layout.pieces.map((p) => p.x + p.z).reduce((a, b) => a + b, 0),
    paint(g, n) {
      const { disc } = pen(g, n, half);
      const shapes = layout.pieces.filter((p) => visibleIn(p.show, state)).map((p) => ({ p, s: pieceShape(p, places) }));
      g.fillStyle = '#4b5a4a'; g.fillRect(-half, -half, half * 2, half * 2);
      disc(0, 0, OUT_WALL_R, '#8d8573');
      disc(0, 0, MOAT_IN[1], layout.ground.water);
      disc(0, 0, MOAT_IN[0], '#7d786d');
      disc(0, 0, 19, layout.ground.plaza);
      // pontes de dentro, nos quatro portões
      g.fillStyle = '#d8c79c';
      for (const id of GATE_IDS) { const G = GATES[id]; g.save(); g.rotate(Math.atan2(G.dz, G.dx)); g.fillRect(MOAT_IN[0] - 2, -3, OUT_WALL_R - MOAT_IN[0] + 3, 6); g.restore(); }
      for (const { p, s } of shapes) if (s?.kind === 'rua') disc(p.x, p.z, s.r + 0.6, '#cdbf9d');
      for (const { p, s } of shapes) {
        if (s?.kind !== 'casa') continue;
        g.save(); g.translate(p.x, p.z); g.rotate(-p.rot);
        g.fillStyle = s.place ? s.place.color : '#a8553f'; g.strokeStyle = '#2a2233'; g.lineWidth = s.place ? 0.9 : 0.6;
        if (s.place?.id && Math.hypot(p.x, p.z) < 6) { g.beginPath(); g.arc(0, 0, 6, 0, TAU); g.fill(); g.stroke(); }
        else { g.fillRect(-s.r, -s.r, s.r * 2, s.r * 2); g.strokeRect(-s.r, -s.r, s.r * 2, s.r * 2); }
        g.restore();
      }
      wall(g);
      return null;
    },
  };
}

// ---------------------------------------------------------------------------

/** Passa a desenhar em metros, com o centro do mapa no meio. */
function pen(g: CanvasRenderingContext2D, n: number, half: number) {
  g.setTransform(n / (half * 2), 0, 0, n / (half * 2), n / 2, n / 2);
  return {
    disc(x: number, z: number, r: number, c: string) { g.fillStyle = c; g.beginPath(); g.arc(x, z, r, 0, TAU); g.fill(); },
    ring(r: number, w: number, c: string) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); },
  };
}
/** Muralha de Áster com as aberturas dos quatro portões. */
function wall(g: CanvasRenderingContext2D) {
  const gap = GATE_GAP / OUT_WALL_R;
  for (const [c, w] of [['#2a2233', 5], ['#efe3c6', 3]] as const) {
    g.strokeStyle = c; g.lineWidth = w;
    for (let q = 0; q < 4; q++) { g.beginPath(); g.arc(0, 0, OUT_WALL_R, q * Math.PI / 2 + gap, (q + 1) * Math.PI / 2 - gap); g.stroke(); }
  }
}

/** Onde pôr um ponto no minimapa redondo: dentro dele, ou na borda quando está longe (com o ângulo da seta). */
export function onDial(dx: number, dz: number, half: number, size: number, pad: number): { x: number; y: number; off: boolean; angle: number } {
  const k = size / (half * 2), d = Math.hypot(dx, dz) * k, max = size / 2 - pad, f = d > max ? max / d : 1;
  return { x: size / 2 + dx * k * f, y: size / 2 + dz * k * f, off: d > max, angle: Math.atan2(dz, dx) };
}
const DIRS = ['leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste', 'norte', 'nordeste'];
export const directionOf = (dx: number, dz: number) => DIRS[((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 8];
