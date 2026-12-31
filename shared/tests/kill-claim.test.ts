import { describe, expect, it } from 'vitest';
import { DEFAULT_CREATURES, checkKillClaim } from '../rules/index.ts';

const musgo = DEFAULT_CREATURES.find((d) => d.slug === 'bruma-de-musgo')!; // níveis 1 a 3
const claim = (slug: unknown, level: unknown, free = false) => checkKillClaim(DEFAULT_CREATURES, slug, level, free);

describe('checkKillClaim (o servidor confere a derrota que o cliente diz)', () => {
  it('aceita os níveis em que o monstro aparece', () => {
    for (const l of [1, 2, 3]) expect(claim('bruma-de-musgo', l)).toEqual({ def: musgo, level: l });
  });
  it('nível inflado ou abaixo volta para a faixa do monstro', () => {
    expect(claim('bruma-de-musgo', 60)?.level).toBe(3);
    expect(claim('lobinho-de-geada', 1)?.level).toBe(3);
  });
  it('nível estragado vira o menor da faixa', () => {
    for (const l of [undefined, null, 'x', NaN, Infinity, {}, -5]) expect(claim('lobinho-de-geada', l)?.level).toBe(3);
  });
  it('monstro que não existe é recusado, até para o administrador', () => {
    for (const s of ['dragao-inventado', '', 'constructor', undefined, 7]) expect(claim(s, 1)).toBeNull();
    expect(claim('dragao-inventado', 1, true)).toBeNull();
  });
  it('administrador (Modo GOD) invoca em qualquer nível de 1 a 60', () => {
    expect(claim('bruma-de-musgo', 25, true)?.level).toBe(25);
    expect(claim('bruma-de-musgo', 999, true)?.level).toBe(60);
  });
});
