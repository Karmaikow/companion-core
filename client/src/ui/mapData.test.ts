import { describe, expect, it } from 'vitest';
import { DEFAULT_CITY_LAYOUT, GATE_IDS, OUT_ARRIVAL, sanitizeCityLayout, type CompanionWorld } from '@rules';
import { cityPoint, outskirtsPoint, worldPoint, ART_H, ART_W } from './mapArt';
import { cityPlaces, directionOf, fitLabels, onDial, outskirtsPlaces, worldPlaces } from './mapData';

const site = (i: number, name: string, extra = {}) => ({ i, j: 0, x: i * 90, z: 0, biome: 0, name, home: false, ...extra });
const world = { sites: [site(0, 'Portal do Refúgio', { home: true }), site(-3, 'Estrada para Áster', { gate: 'aster' }), site(1, 'Vale Lumina'), site(2, 'Pedra Serena')], biomes: [{ name: 'Prados' }] } as unknown as CompanionWorld;

describe('mapas', () => {
  it('mundo: portal e estrada sempre aparecem; pedra-guia só mostra o nome depois de descoberta', () => {
    const p = worldPlaces(world, new Set(['Vale Lumina']));
    expect(p.filter((k) => k.kind === 'passagem').map((k) => k.name)).toEqual(['Portal do Refúgio', 'Estrada para Áster']);
    expect(p.find((k) => k.x === 90)).toMatchObject({ name: 'Vale Lumina', hidden: false });
    expect(p.find((k) => k.x === 180)).toMatchObject({ name: 'Lugar não descoberto', hidden: true });
  });
  it('arredores: quatro portões e o portal de volta', () => {
    const p = outskirtsPlaces().filter((k) => k.kind === 'passagem');
    expect(p).toHaveLength(GATE_IDS.length + 1);
    expect(p.find((k) => k.id === 'volta')).toMatchObject({ x: OUT_ARRIVAL.x, z: OUT_ARRIVAL.z });
    expect(p.find((k) => k.id === 'portao-norte')!.z).toBeLessThan(0);
  });
  it('cidade: respeita o estado e deixa de fora marcador esquecido no centro', () => {
    const l = sanitizeCityLayout({ ...DEFAULT_CITY_LAYOUT, markers: [...DEFAULT_CITY_LAYOUT.markers,
      { id: 'guilda', kind: 'guilda', name: 'Guilda', x: 0, z: 0, rot: 0, show: 'ambos' },
      { id: 'loja', kind: 'loja', name: 'Loja de Poções', x: -24, z: -20, rot: 0, show: 'normal', shop: 'pocoes' }] });
    const names = (s: 'normal' | 'destruida') => cityPlaces(l, s).map((p) => p.name);
    expect(names('normal')).toEqual(expect.arrayContaining(['Torre Central', 'Loja de Poções', 'Casa dos Ecos', 'Portão Sul', 'Bar', 'Hotel']));
    expect(names('normal')).not.toContain('Guilda');
    expect(names('destruida')).not.toContain('Loja de Poções');
    expect(cityPlaces(l, 'normal').find((p) => p.name === 'Loja de Poções')).toMatchObject({ icon: 'frasco' });
  });
  it('destino longe fica na borda do minimapa, na direção certa', () => {
    expect(onDial(10, 0, 50, 100, 5)).toMatchObject({ x: 60, y: 50, off: false });
    const far = onDial(0, -500, 50, 100, 5);
    expect(far.off).toBe(true); expect(far.x).toBeCloseTo(50); expect(far.y).toBeCloseTo(5);
    expect([directionOf(0, -1), directionOf(1, 1), directionOf(-1, 0)]).toEqual(['norte', 'sudeste', 'oeste']);
  });
  // andar para o leste tem de levar a seta para a direita, e para o sul, para baixo: a arte é deformada, mas não pode dobrar
  it.each([['cidade', cityPoint, 60], ['arredores', outskirtsPoint, 236], ['mundo', worldPoint, 300]] as const)('%s: a folha não dobra e cabe na imagem', (_, point, r) => {
    const step = r / 40;
    for (let x = -r; x <= r; x += step) for (let z = -r; z <= r; z += step) {
      if (Math.hypot(x, z) > r) continue;
      const [u, v] = point(x, z);
      expect(u > 0 && u < ART_W && v > 0 && v < ART_H, `${x},${z} fora`).toBe(true);
      const e = point(x + 0.5, z), s = point(x, z + 0.5), turn = (e[0] - u) * (s[1] - v) - (e[1] - v) * (s[0] - u);
      expect(turn > 0, `${x.toFixed(1)},${z.toFixed(1)} dobrou`).toBe(true);
    }
  });
  it('nomes: quem encosta em outro some, a não ser os obrigatórios', () => {
    const at = (id: string, x: number, must = false) => ({ id, x, y: 50, w: 80, must });
    expect([...fitLabels([at('a', 100), at('b', 155), at('c', 300)], 20, 10)]).toEqual(['a', 'c']);
    expect(fitLabels([at('a', 100), at('b', 155, true)], 20, 10).has('b')).toBe(true);
  });
});
