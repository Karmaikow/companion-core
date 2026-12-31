import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fixCreatureWeights, type CreatureInput } from '../../client/src/m2m/creatureSkin';

type P3 = [number, number, number];
const BONES: [string, P3, string | null][] = [
  ['root', [0, 0, 0], null], ['Hips', [0, 1, 0], 'root'], ['Spine_1', [0, 1, 0.5], 'Hips'], ['Spine_2', [0, 1, 1], 'Spine_1'], ['Head', [0, 1, 1.5], 'Spine_2'],
  ['Tail_Base', [0, 1, -0.2], 'Hips'], ['Tail_Mid', [0, 1, -0.6], 'Tail_Base'], ['Tail_End', [0, 1, -1], 'Tail_Mid'], ['Tail_Tip', [0, 1, -1.4], 'Tail_End'],
  ...(['L', 'R'] as const).flatMap((s): [string, P3, string][] => { const x = s === 'L' ? 0.2 : -0.2; return [[`Back_Leg_Upper_${s}`, [x, 0.9, 0], 'Hips'], [`Back_Leg_Lower_${s}`, [x, 0.45, 0], `Back_Leg_Upper_${s}`], [`Back_Leg_Tip_${s}`, [x, 0, 0], `Back_Leg_Lower_${s}`]]; }),
];
const id = (n: string) => BONES.findIndex((b) => b[0] === n);
const bones = BONES.map(([name, p, up]) => ({ name, at: new THREE.Vector3(...p), parent: up ? id(up) : -1 }));

/** Um cão de tubos (corpo, duas patas, rabo), com cada ponto preso ao osso mais próximo em linha reta. */
function dog(tail: P3[]): CreatureInput & { part: string[] } {
  const positions: number[] = [], index: number[] = [], part: string[] = [];
  const tube = (name: string, path: P3[], r: number) => {
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(curve, 24, r, 8), base = positions.length / 3;
    positions.push(...(g.getAttribute('position').array as Float32Array)); index.push(...Array.from(g.index!.array, (i) => i + base));
    for (let i = 0; i < g.getAttribute('position').count; i++) part.push(name);
  };
  tube('corpo', [[0, 1, -0.1], [0, 1, 0.7], [0, 1, 1.5]], 0.18);
  tube('pata', [[0.2, 0.9, 0], [0.2, 0.45, 0], [0.2, 0, 0]], 0.07);
  tube('pata', [[-0.2, 0.9, 0], [-0.2, 0.45, 0], [-0.2, 0, 0]], 0.07);
  tube('rabo', tail, 0.06);
  const joints: number[] = [], weights: number[] = [], p = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i < positions.length / 3; i++) {
    p.fromArray(positions, i * 3);
    let best = 1, bd = Infinity;
    bones.forEach((b) => { if (b.parent > 0) { const d = new THREE.Line3(bones[b.parent].at, b.at).closestPointToPoint(p, true, q).distanceTo(p); if (d < bd) { bd = d; best = b.parent; } } });
    joints.push(best, 0, 0, 0); weights.push(1, 0, 0, 0);
  }
  return { positions, index, joints, weights, bones, part };
}
const share = (d: ReturnType<typeof dog>, j: ArrayLike<number>, w: ArrayLike<number>, part: string, re: RegExp) => {
  let s = 0, n = 0;
  d.part.forEach((x, i) => { if (x !== part) return; n++; for (let c = 0; c < 4; c++) if (re.test(bones[j[i * 4 + c]].name)) s += w[i * 4 + c]; });
  return s / n;
};
const HANGING: P3[] = [[0, 0.95, -0.15], [0, 0.6, -0.3], [0, 0.3, -0.35], [0, 0.1, -0.5]];

describe('pele do rig automático dos bichos', () => {
  it('rabo caído solta das patas, e as juntas do rabo vão para dentro dele', () => {
    const d = dog(HANGING), r = fixCreatureWeights(d)!;
    expect(share(d, d.joints, d.weights, 'rabo', /Leg/)).toBeGreaterThan(0.3); // o defeito existe
    expect(share(d, r.joints, r.weights, 'rabo', /Leg/)).toBeLessThan(0.05);
    expect(share(d, r.joints, r.weights, 'rabo', /Tail/)).toBeGreaterThan(0.75);
    expect([...r.moved.keys()].map((b) => bones[b].name)).toEqual(['Tail_Base', 'Tail_Mid', 'Tail_End', 'Tail_Tip']);
    const curve = new THREE.CatmullRomCurve3(HANGING.map((p) => new THREE.Vector3(...p))).getPoints(60);
    for (const v of r.moved.values()) expect(Math.min(...curve.map((c) => c.distanceTo(v)))).toBeLessThan(0.12);
  });
  it('as patas continuam sendo das patas', () => {
    const d = dog(HANGING), r = fixCreatureWeights(d)!;
    expect(share(d, r.joints, r.weights, 'pata', /Leg/)).toBeGreaterThan(share(d, d.joints, d.weights, 'pata', /Leg/) - 0.1);
    for (let i = 0; i < d.part.length; i++) expect(r.weights[i * 4] + r.weights[i * 4 + 1] + r.weights[i * 4 + 2] + r.weights[i * 4 + 3]).toBeCloseTo(1, 5);
  });
  it('rabo que já está em cima dos ossos não mexe no esqueleto', () => {
    const r = fixCreatureWeights(dog([[0, 1, -0.15], [0, 1, -0.6], [0, 1, -1], [0, 1, -1.4]]))!;
    expect(r.moved.size).toBe(0);
  });
  it('sem rabo, asa nem pata (objeto qualquer): não é bicho', () => {
    const d = dog(HANGING);
    expect(fixCreatureWeights({ ...d, bones: bones.map((b, i) => ({ ...b, name: 'osso' + i })) })).toBeNull();
  });
});
