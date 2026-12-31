/**
 * Dados dos três mapas (Companion World, arredores de Áster e a cidade): lugares, textos e a folha ilustrada de cada um.
 * Sem React e sem three. Coordenadas em metros, x para o leste e z para o sul: o norte fica no alto da folha.
 */
import {
  CITY_MARKERS, CITY_SCHOOLS, FIELDS_R, GATES, GATE_IDS, LABYRINTH_R, MOAT_OUT, OUT_ARRIVAL, TRENCH_R, outskirtsGatePoint, visibleIn,
  type CityLayout, type CityMarkerKind, type CityState, type CompanionWorld,
} from '@rules';
import { cityPoint, outskirtsPoint, worldPoint, type Projection } from './mapArt';

export type MapKey = 'world' | 'arredores' | 'cidade';
export type MapIcon = 'portao' | 'portal' | 'estrela' | 'cristal' | 'livro' | 'bigorna' | 'frasco' | 'escudo' | 'espadas' | 'balanca' | 'folhas' | 'caneca' | 'cama' | 'pessoa' | 'anel';
export interface MapPlace {
  id: string; name: string; x: number; z: number; icon: MapIcon; color: string;
  /** passagem para outro mapa, lugar com nome, ou só o nome de uma área (não dá para marcar) */
  kind: 'passagem' | 'lugar' | 'area';
  /** pedra-guia ainda não encontrada: aparece apagada e sem o nome */
  hidden?: boolean;
  /** para onde leva ou o que tem lá (aparece na lista) */
  note?: string;
}
export interface MapSheet {
  key: MapKey;
  title: string; subtitle: string;
  /** título da lista de lugares */
  list: string;
  /** imagem da folha (ART_W × ART_H) e a conta que põe um ponto do jogo nela */
  art: string; point: Projection;
  /** meia largura do recorte do minimapa, em pontos da folha */
  mini: number;
  places: MapPlace[];
  /** cidade caída: a folha escurece */
  fallen?: boolean;
}
const ART = '/assets/mapas/';
const GOLD = '#f3d58e';

/** O Portal e a Estrada para Áster aparecem sempre; as outras pedras-guia ganham nome quando são encontradas. */
export function worldPlaces(world: CompanionWorld, discovered: ReadonlySet<string>): MapPlace[] {
  return world.sites.map((s) => {
    const id = s.i + ',' + s.j;
    if (s.home) return { id, name: 'Portal do Refúgio', x: s.x, z: s.z, icon: 'portal', color: '#c3b4ff', kind: 'passagem', note: 'Volta para casa' };
    if (s.gate === 'aster') return { id, name: s.name, x: s.x, z: s.z, icon: 'portao', color: GOLD, kind: 'passagem', note: 'Leva aos arredores da cidade' };
    const known = discovered.has(s.name);
    return { id, name: known ? s.name : 'Lugar não descoberto', x: s.x, z: s.z, icon: 'estrela', color: GOLD, kind: 'lugar', hidden: !known, note: world.biomes[s.biome].name };
  });
}
export const worldSheet = (world: CompanionWorld, discovered: ReadonlySet<string>): MapSheet => ({
  key: 'world', title: 'Companion World', subtitle: 'O mundo além dos muros de Áster', list: 'Locais do Companion World',
  art: ART + 'mundo.webp', point: worldPoint, mini: 215, places: worldPlaces(world, discovered),
});

export function outskirtsPlaces(): MapPlace[] {
  // cada nome num lado do seu anel (graus a partir do leste, no sentido do relógio), para não se amontoarem
  const area = (id: string, name: string, r: number, deg: number, note: string, color: string): MapPlace => ({ id, name, x: r * Math.cos(deg * Math.PI / 180), z: r * Math.sin(deg * Math.PI / 180), icon: 'anel', color, kind: 'area', note });
  return [
    { id: 'volta', name: 'Portal para o Companion World', x: OUT_ARRIVAL.x, z: OUT_ARRIVAL.z, icon: 'portal', color: '#a9c8ff', kind: 'passagem', note: 'Volta à Estrada para Áster' },
    ...GATE_IDS.map((g): MapPlace => ({ id: 'portao-' + g, name: GATES[g].label, ...outskirtsGatePoint(g, 1), icon: 'portao', color: GOLD, kind: 'passagem', note: 'Entrada de Áster' })),
    area('cidade', 'Áster', 0, 0, 'A Cidade-Farol, no centro dos anéis', '#8fd8ff'),
    area('labirinto', 'Labirinto Prismático', (MOAT_OUT[1] + LABYRINTH_R) / 2, 42, 'Anel de dentro, junto à muralha', '#c9a4ff'),
    area('trincheiras', 'Trincheiras Rúnicas', (LABYRINTH_R + TRENCH_R) / 2, -42, 'Anel do meio', '#f0b87a'),
    area('campos', 'Campos Cinzentos', (TRENCH_R + FIELDS_R) / 2, 206, 'Anel de fora, em volta de tudo', '#b9c2d8'),
  ];
}
export const outskirtsSheet = (): MapSheet => ({
  key: 'arredores', title: 'Arredores de Áster', subtitle: 'Os três anéis · as fronteiras da Cidade-Farol', list: 'Zonas e acessos',
  art: ART + 'arredores.webp', point: outskirtsPoint, mini: 200, places: outskirtsPlaces(),
});

const CITY_ICON: Record<CityMarkerKind, MapIcon> = { portao: 'portao', chegada: 'estrela', cristal: 'cristal', loja: 'balanca', forja: 'bigorna', bar: 'caneca', guilda: 'espadas', escola: 'livro', ecos: 'folhas', hotel: 'cama', npc: 'pessoa' };
const SHOP: Record<string, { icon: MapIcon; note: string }> = {
  pocoes: { icon: 'frasco', note: 'Poções e comidas' }, equipamentos: { icon: 'escudo', note: 'Ferramentas de trabalho' }, rotacao: { icon: 'balanca', note: 'O estoque muda com o tempo' },
};
/** Marcador deixado no centro sem posicionar (o Bar, por exemplo) cairia em cima da Torre: fica fora do mapa. */
const UNPLACED_R = 3;
export function cityPlaces(layout: CityLayout, state: CityState): MapPlace[] {
  const seen = layout.markers.filter((m) => visibleIn(m.show, state) && m.kind !== 'chegada');
  const crystal = seen.find((m) => m.kind === 'cristal');
  return seen
    .filter((m) => m.kind === 'cristal' || !crystal || Math.hypot(m.x - crystal.x, m.z - crystal.z) >= UNPLACED_R)
    .map((m): MapPlace => {
      const p: MapPlace = { id: m.id, name: m.name, x: m.x, z: m.z, color: GOLD, icon: CITY_ICON[m.kind], kind: 'lugar' };
      if (m.kind === 'portao') return { ...p, kind: 'passagem', note: 'Saída para os arredores' };
      if (m.kind === 'cristal') return { ...p, name: 'Torre Central', color: '#b9a5ff', note: 'Cristal Ápice' };
      if (m.kind === 'loja' && m.shop) return { ...p, ...SHOP[m.shop] };
      // o nome do prédio escolhe o desenho: "Academia de Forja" é bigorna, uma escola qualquer é livro
      if (m.kind === 'escola') return { ...p, icon: /forja/i.test(m.name) ? 'bigorna' : 'livro', note: m.school ? CITY_SCHOOLS[m.school].label : undefined };
      if (m.kind === 'ecos') return { ...p, color: '#9fe08a', note: 'O ofício da coleta' };
      return m.name === CITY_MARKERS[m.kind].label ? p : { ...p, note: CITY_MARKERS[m.kind].label };
    });
}
export const citySheet = (layout: CityLayout, state: CityState): MapSheet => ({
  key: 'cidade', title: state === 'destruida' ? 'Áster, destruída' : 'Áster, a Cidade-Farol', subtitle: 'Coração da Sinfonia · Núcleo dos Caminhos', list: 'Locais de Áster',
  art: ART + 'cidade.webp', point: cityPoint, mini: 190, places: cityPlaces(layout, state), fallen: state === 'destruida',
});

/** Onde pôr um ponto no minimapa redondo: dentro dele, ou na borda quando está longe (com o ângulo da seta). */
export function onDial(dx: number, dy: number, half: number, size: number, pad: number): { x: number; y: number; off: boolean; angle: number } {
  const k = size / (half * 2), d = Math.hypot(dx, dy) * k, max = size / 2 - pad, f = d > max ? max / d : 1;
  return { x: size / 2 + dx * k * f, y: size / 2 + dy * k * f, off: d > max, angle: Math.atan2(dy, dx) };
}
/** Quais nomes cabem na folha sem encostar uns nos outros (os primeiros da lista têm prioridade). Medidas em px de tela. */
export function fitLabels(items: { id: string; x: number; y: number; w: number; must?: boolean }[], h: number, icon: number): Set<string> {
  const icons = items.map((p) => [p.id, p.x - icon * 0.6, p.y - icon * 0.6, p.x + icon * 0.6, p.y + icon * 0.6] as const), boxes: (readonly [string, number, number, number, number])[] = [], shown = new Set<string>();
  for (const p of items) {
    const b = [p.id, p.x - p.w / 2, p.y + icon * 0.7, p.x + p.w / 2, p.y + icon * 0.7 + h] as const;
    const hit = [...boxes, ...icons].some((o) => o[0] !== p.id && b[1] < o[3] && b[3] > o[1] && b[2] < o[4] && b[4] > o[2]);
    if (hit && !p.must) continue;
    boxes.push(b); shown.add(p.id);
  }
  return shown;
}
const DIRS = ['leste', 'sudeste', 'sul', 'sudoeste', 'oeste', 'noroeste', 'norte', 'nordeste'];
export const directionOf = (dx: number, dz: number) => DIRS[((Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) % 8) + 8) % 8];
