import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fixSkinWeights, patchGlbSkins } from '../../client/src/m2m/skinFix';

const v = (x: number, y: number) => new THREE.Vector3(x, y, 0);
const BONES = [
  ['pelvis', 0, 0.5], ['spine_01', 0, 0.55], ['spine_02', 0, 0.6], ['spine_03', 0, 0.65], ['neck_01', 0, 0.75], ['head', 0, 1],
  ['clavicle_l', 0.03, 0.7], ['upperarm_l', 0.1, 0.7], ['lowerarm_l', 0.25, 0.7], ['hand_l', 0.4, 0.7], ['hand_r', -0.4, 0.7], ['foot_l', 0.05, 0],
].map(([name, x, y]) => ({ name: name as string, at: v(x as number, y as number) }));
const id = (n: string) => BONES.findIndex((b) => b.name === n);
/** cada ponto isolado, preso 100% a um osso */
const run = (points: [number, number, string][], index: number[] = [], bones = BONES) => fixSkinWeights({
  positions: points.flatMap(([x, y]) => [x, y, 0]), index, bones,
  joints: points.flatMap(([, , b]) => [id(b), 0, 0, 0]), weights: points.flatMap(() => [1, 0, 0, 0]),
});
const of = (r: NonNullable<ReturnType<typeof run>>, i: number) => Object.fromEntries([0, 1, 2, 3].filter((c) => r.weights[i * 4 + c] > 0).map((c) => [BONES[r.joints[i * 4 + c]].name, r.weights[i * 4 + c]]));

describe('conserto da pele do rig automático', () => {
  it('cabelo preso à mão vai para a cabeça; o braço de verdade fica', () => {
    const r = run([[0.3, 1.1, 'hand_l'], [0.3, 0.72, 'lowerarm_l']])!;
    expect(r.loosened).toBe(1);
    expect(of(r, 0)).toEqual({ head: 1 });
    expect(of(r, 1)).toEqual({ lowerarm_l: 1 });
  });
  it('saia presa ao braço se divide entre os dois ossos do tronco na altura dela', () => {
    const w = of(run([[0.2, 0.525, 'lowerarm_l']])!, 0);
    expect(w.pelvis).toBeCloseTo(0.5, 5); expect(w.spine_01).toBeCloseTo(0.5, 5);
  });
  // 0–1–2 e 3–4–5 são dois triângulos; o ponto 3 repete o 1 (emenda da textura)
  const TRI = [0, 1, 2, 3, 4, 5];
  it('suaviza só em volta do que soltou; pontos repetidos ficam iguais e a soma é sempre 1', () => {
    const r = run([[0.2, 0.9, 'lowerarm_l'], [0.2, 0.75, 'upperarm_l'], [0.15, 0.72, 'upperarm_l'], [0.2, 0.75, 'upperarm_l'], [0.3, 0.7, 'lowerarm_l'], [0.3, 0.75, 'lowerarm_l']], TRI)!;
    expect(r.loosened).toBe(1);
    expect(of(r, 3)).toEqual(of(r, 1));
    expect(of(r, 1).head).toBeGreaterThan(0); expect(of(r, 0).upperarm_l).toBeGreaterThan(0);
    for (let i = 0; i < 6; i++) expect(Object.values(of(r, i)).reduce((x, y) => x + y, 0)).toBeCloseTo(1, 5);
  });
  it('corpo sem nada preso errado não muda', () => {
    const r = run([[0.2, 0.7, 'upperarm_l'], [0.25, 0.7, 'lowerarm_l'], [0.2, 0.75, 'upperarm_l'], [0.2, 0.7, 'upperarm_l'], [0.3, 0.7, 'lowerarm_l'], [0.25, 0.7, 'lowerarm_l']], TRI)!;
    expect(r.loosened).toBe(0);
    expect(of(r, 0)).toEqual({ upperarm_l: 1 }); expect(of(r, 1)).toEqual({ lowerarm_l: 1 });
  });
  it('esqueleto que não é o humano do Mesh2Motion fica de fora', () => {
    expect(run([[0, 0, 'pelvis']], [], BONES.map((b) => ({ ...b, name: 'mixamorig:' + b.name })))).toBeNull();
  });
  it('troca os pesos no .GLB: no mesmo lugar quando dá, no fim quando estava em outro formato', () => {
    const make = (weightType: number) => {
      const json = { asset: { version: '2.0' }, buffers: [{ byteLength: 28 }], bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: 16 }, { buffer: 0, byteOffset: 24, byteLength: 4 }],
        accessors: [{ bufferView: 0, componentType: 5123, count: 1, type: 'VEC4' }, { bufferView: 1, componentType: weightType, count: 1, type: 'VEC4' }], meshes: [{ primitives: [{ attributes: { JOINTS_0: 0, WEIGHTS_0: 1 } }] }] };
      const t = new TextEncoder().encode(JSON.stringify(json).padEnd(Math.ceil(JSON.stringify(json).length / 4) * 4));
      const b = new ArrayBuffer(28 + t.length + 28), d = new DataView(b);
      d.setUint32(0, 0x46546c67, true); d.setUint32(4, 2, true); d.setUint32(8, b.byteLength, true); d.setUint32(12, t.length, true); d.setUint32(16, 0x4e4f534a, true);
      new Uint8Array(b).set(t, 20); d.setUint32(20 + t.length, 28, true); d.setUint32(24 + t.length, 0x004e4942, true); d.setUint32(28 + t.length + 24, 0xabcdef, true);
      return b;
    };
    for (const [type, grows] of [[5126, false], [5121, true]] as const) {
      const src = make(type), out = patchGlbSkins(src, [{ mesh: 0, primitive: 0, joints: new Uint16Array([7, 0, 0, 0]), weights: new Float32Array([0.75, 0.25, 0, 0]) }]);
      const d = new DataView(out), len = d.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(out, 20, len)));
      const { JOINTS_0: J, WEIGHTS_0: W } = json.meshes[0].primitives[0].attributes, at = (n: number) => 28 + len + json.bufferViews[json.accessors[n].bufferView].byteOffset;
      expect(d.getUint32(8, true)).toBe(out.byteLength);
      expect(d.getUint16(at(J), true)).toBe(7);
      expect([d.getFloat32(at(W), true), d.getFloat32(at(W) + 4, true)]).toEqual([0.75, 0.25]);
      expect(d.getUint32(28 + len + 24, true)).toBe(0xabcdef); // o resto do arquivo não muda
      expect(json.buffers[0].byteLength > 28).toBe(grows);
    }
  });
});
