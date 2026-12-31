import { describe, expect, it } from 'vitest';
import { CAMERA_PRESETS, cameraModeOf, clamp, clearView, nextCameraMode, turnBehind } from './cameraMode';

const walk = (az: number, heading: (az: number) => number, seconds: number, speed = 4) => {
  for (let t = 0; t < seconds; t += 1 / 60) az = turnBehind(az, heading(az), speed, 1.1, 1 / 60);
  return az;
};

describe('modos de câmera', () => {
  it('T passa pelos três e volta ao primeiro', () => {
    expect(nextCameraMode('livre')).toBe('aventura');
    expect(nextCameraMode('aventura')).toBe('tatica');
    expect(nextCameraMode('tatica')).toBe('livre');
  });
  it('ajuste desconhecido vira livre', () => {
    expect(cameraModeOf('tatica')).toBe('tatica');
    for (const v of [undefined, null, 'x', 3]) expect(cameraModeOf(v)).toBe('livre');
  });
  it('a livre continua como era', () => {
    expect(CAMERA_PRESETS.livre).toMatchObject({ dist: 15, portrait: 21, zoom: [-6, 8], polar: 0.92, fov: 34, up: 0.9, behind: 0, follow: [3, 3.6] });
  });
  it('a roda nunca encosta a câmera no Companion', () => {
    for (const p of Object.values(CAMERA_PRESETS)) expect(p.dist + p.zoom[0]).toBeGreaterThan(3);
    expect(clamp(9, [-3, 4.5])).toBe(4.5);
  });
});

describe('voltar para trás do Companion', () => {
  it('num destino fixo, termina atrás dele', () => {
    const az = walk(0.3, () => Math.PI / 2, 8);
    expect(Math.cos(az - (Math.PI / 2 + Math.PI))).toBeGreaterThan(0.99);
  });
  it('andar para a frente ou vir para a câmera não gira', () => {
    expect(walk(0.7, (az) => az + Math.PI, 5)).toBeCloseTo(0.7);
    expect(walk(0.7, (az) => az, 5)).toBeCloseTo(0.7);
  });
  it('parado ou com o giro desligado, fica onde está', () => {
    expect(turnBehind(1, 0, 0, 1.1, 0.1)).toBe(1);
    expect(turnBehind(1, 0, 5, 0, 0.1)).toBe(1);
  });
});

describe('prédio na frente', () => {
  it('sem nada na frente, não muda', () => expect(clearView(0.92, 15, 15, () => null)).toEqual({ polar: 0.92, dist: 15 }));
  it('de cima (livre): sobe até enxergar, sem chegar mais perto', () => {
    const v = clearView(0.92, 15, 15, (p) => (p > 0.6 ? 5 : null));
    expect(v.dist).toBe(15); expect(v.polar).toBeCloseTo(0.52);
  });
  it('aventura: chega mais perto antes de subir', () => {
    expect(clearView(1.2, 7.5, 3.2, () => 5)).toEqual({ polar: 1.2, dist: 4.6 });
  });
  it('aventura com a parede colada: sobe', () => {
    const v = clearView(1.2, 7.5, 3.2, (p) => (p > 0.9 ? 1 : null));
    expect(v.dist).toBe(7.5); expect(v.polar).toBeCloseTo(0.8);
  });
  it('tudo tapado: fica com a visão mais longe possível, fora da parede', () => {
    const v = clearView(0.92, 15, 15, (p) => (p < 0.4 ? 6 : 3));
    expect(v.dist).toBeCloseTo(5.6); expect(v.polar).toBeCloseTo(0.32);
  });
  it('debaixo de um toldo, de cima: não cola a câmera na cabeça', () => {
    expect(clearView(0.92, 15, 15, () => 1.5)).toEqual({ polar: 0.92, dist: 15 });
    expect(clearView(1.2, 7.5, 3.2, () => 2.4).dist).toBeCloseTo(2);
  });
});
