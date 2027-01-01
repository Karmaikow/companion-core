import { describe, expect, it } from 'vitest';
import { BAR_BUILDING, BAR_MARKER, HOTEL_MARKER, MOAT_IN, sanitizeCityLayout } from '@rules';
import { BASIN, HOUSE_URL, buildDecor, decorColliders, planCity, towerApproach } from './cityPlan';
import { streetDistance } from './cityStreets';

/** A cidade publicada em 2027-01-01: prédios, casas ao longo das avenidas e as portas. */
const own = (id: string, x: number, z: number, solid: number, show = 'ambos') => ({ id, url: 'https://x.co/' + id + '.glb', x, z, solid, show });
const casa = (x: number, z: number, rot = 0) => ({ id: `casa-${x}-${z}`.replace(/-+/g, '-').replace('.', '_'), url: HOUSE_URL, x, z, rot, scale: 5.31, solid: 3 });
const RAW = {
  pieces: [
    own('pocoes', -25, -24.5, 4.16, 'normal'), own('equipamentos', 24.5, -25, 4.16, 'normal'), own('guilda', 35, 35, 4.14), own('forja', 39.5, -41, 7.49, 'normal'),
    own('veneno', -39.5, -40, 9.55, 'normal'), own('torre', 0, -0.5, 0), own('mercadao', -35, 35, 0), own('ecos', -18.5, 51.5, 0),
    casa(33, -10), casa(43, -10), casa(53, -10), casa(33, 10), casa(43, 10), casa(53, 10), casa(10, 33), casa(10, 43), casa(10, 53), casa(-10, 33),
    casa(-10, -43), casa(-10, -48), casa(-10, -53), casa(10, -33), casa(10, -43), casa(10, -53), casa(-33, -10), casa(-43, -10), casa(-53, -10), casa(-33, 11), casa(-40, 10), casa(-46.5, 10), casa(-53, 10),
    { id: 'rua-1', url: '/assets/rua.glb', x: 30, z: 0 },
  ],
  markers: [
    { kind: 'cristal', x: 0, z: 0 }, { kind: 'bar', id: 'bar-1', x: 0, z: 0 }, { kind: 'loja', x: -24, z: -20.5, show: 'normal' }, { kind: 'loja', x: 21, z: -22.5, show: 'normal' },
    { kind: 'guilda', x: 36.5, z: 30 }, { kind: 'escola', x: -35.5, z: -33 }, { kind: 'escola', x: 32, z: -39, show: 'normal' }, { kind: 'loja', x: -38.5, z: 36.5, show: 'normal' }, { kind: 'ecos', x: -16.5, z: 48 },
  ],
};
const city = sanitizeCityLayout(RAW);

describe('estruturas de Áster', () => {
  for (const state of ['normal', 'destruida'] as const) {
    const plan = planCity(city, state);
    const things = [...plan.props, ...plan.trees.flat(), ...plan.bushes, ...plan.flowers];

    it(`${state}: nada em cima de rua, de porta ou do fosso`, () => {
      expect(things.length).toBeGreaterThan(state === 'normal' ? 90 : 30);
      const doors = city.markers.filter((m) => m.kind !== 'cristal' && m.kind !== 'chegada' && (m.show === 'ambos' || m.show === state));
      for (const t of things) {
        expect(streetDistance(t.x, t.z)).toBeGreaterThan(0);
        expect(Math.hypot(t.x, t.z)).toBeLessThan(MOAT_IN[0]);
        for (const m of doors) expect(Math.hypot(m.x - t.x, m.z - t.z)).toBeGreaterThan(1.8);
      }
    });
    it(`${state}: obstáculo nenhum fecha avenida, anel ou rua em diagonal`, () => {
      const list = decorColliders(plan), body = 0.32, street: [number, number][] = [];
      for (let r = 26; r < 58; r += 0.5) street.push([r, 0], [-r, 0], [0, r], [0, -r]);
      for (let a = 0; a < Math.PI * 2; a += 0.05) street.push([Math.cos(a) * 22.8, Math.sin(a) * 22.8]);
      for (let r = 25; r < 42; r += 0.5) for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) street.push([u * r * Math.SQRT1_2, v * r * Math.SQRT1_2]);
      // e as quatro passagens do espelho d'água, até o pé da torre
      for (let r = BASIN[0] - 1; r < 20; r += 0.25) street.push([r, 0], [-r, 0], [0, r], [0, -r]);
      const shut = street.filter(([x, z]) => list.some((c) => Math.hypot(c.x - x, c.z - z) <= c.r + body));
      expect(shut).toEqual([]);
    });
  }

  it('casas do Estúdio continuam onde o ADM pôs; só as do terreno do Bar e do Hotel dão lugar', () => {
    const plan = planCity(city, 'normal'), ids = new Set(plan.houses.map((h) => h.id));
    const gone = city.pieces.filter((p) => p.url === HOUSE_URL && !ids.has(p.id)).map((p) => [p.x, p.z]);
    expect(gone).toEqual([[33, 10], [43, 10], [10, 33], [10, 43]]);
    for (const h of plan.houses) { const p = city.pieces.find((q) => q.id === h.id); if (p) expect([h.x, h.z, h.rot]).toEqual([p.x, p.z, p.rot]); }
  });
  it('modelo próprio no lugar do Bar tira o Bar montado e devolve o espaço', () => {
    const plan = planCity(sanitizeCityLayout({ ...RAW, pieces: [...RAW.pieces, own('meu-bar', BAR_BUILDING.x, BAR_BUILDING.z, 5)] }), 'normal');
    expect(plan.bar).toBe(false);
    expect(plan.hotel).toBe(true);
    expect(plan.houses.some((h) => h.id.startsWith('bar-'))).toBe(false);
  });
  it('destruída: sem feira, sem estandarte e sem nada que brilhe', () => {
    const plan = planCity(city, 'destruida');
    expect(plan.props.some((p) => p.kind === 'barraca' || p.kind === 'estandarte')).toBe(false);
    expect(buildDecor(plan, true).glow).toBeNull();
    expect(buildDecor(planCity(city, 'normal'), false).glow).not.toBeNull();
  });
  it('Bar esquecido no meio da praça vai para a porta, e o Hotel ganha marcador', () => {
    expect(city.markers.find((m) => m.kind === 'bar')).toMatchObject({ x: BAR_MARKER.x, z: BAR_MARKER.z });
    expect(city.markers.filter((m) => m.kind === 'hotel')).toEqual([HOTEL_MARKER]);
    // posicionado pelo ADM: fica onde ele pôs
    expect(sanitizeCityLayout({ markers: [{ kind: 'bar', x: 20, z: 5 }] }).markers.find((m) => m.kind === 'bar')).toMatchObject({ x: 20, z: 5 });
  });
  it('fala-se com a Torre da beira da água, no lado de quem chega', () => {
    const p = towerApproach(30, 40);
    expect(Math.hypot(p.x, p.z)).toBeCloseTo(BASIN[1] + 1.1);
    expect(p.x / p.z).toBeCloseTo(30 / 40);
    expect(towerApproach(3, 4)).toEqual({ x: 3, z: 4 });
  });
});
