import { describe, expect, it } from 'vitest';
import { DEFAULT_CITY_LAYOUT, GATE_IDS, OUT_ARRIVAL, sanitizeCityLayout, type CompanionWorld } from '@rules';
import { cityPlaces, directionOf, onDial, outskirtsPlaces, pieceShape, worldPlaces } from './mapData';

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
      { id: 'bar', kind: 'bar', name: 'Bar', x: 0, z: 0, rot: 0, show: 'ambos' },
      { id: 'loja', kind: 'loja', name: 'Loja de Poções', x: -24, z: -20, rot: 0, show: 'normal', shop: 'pocoes' }] });
    const names = (s: 'normal' | 'destruida') => cityPlaces(l, s).map((p) => p.name);
    expect(names('normal')).toEqual(expect.arrayContaining(['Torre Central', 'Loja de Poções', 'Casa dos Ecos', 'Portão Sul']));
    expect(names('normal')).not.toContain('Bar');
    expect(names('destruida')).not.toContain('Loja de Poções');
    const piece = { id: 'p', name: 'x', url: '/a.glb', x: -25, y: 0, z: -24, rot: 0, scale: 1, show: 'ambos' as const, solid: 4 }, places = cityPlaces(l, 'normal');
    expect(pieceShape(piece, places)).toMatchObject({ kind: 'casa', place: { name: 'Loja de Poções' } });
    expect(pieceShape({ ...piece, name: 'Rua · trilha' }, places)?.kind).toBe('rua');
    expect(pieceShape({ ...piece, wall: 'trecho' }, places)).toBeNull();
    expect(pieceShape({ ...piece, x: 40, solid: 0 }, places)).toBeNull();
  });
  it('destino longe fica na borda do minimapa, na direção certa', () => {
    expect(onDial(10, 0, 50, 100, 5)).toMatchObject({ x: 60, y: 50, off: false });
    const far = onDial(0, -500, 50, 100, 5);
    expect(far.off).toBe(true); expect(far.x).toBeCloseTo(50); expect(far.y).toBeCloseTo(5);
    expect([directionOf(0, -1), directionOf(1, 1), directionOf(-1, 0)]).toEqual(['norte', 'sudeste', 'oeste']);
  });
});
