/**
 * Confere o encaixe automático do esqueleto humano em corpos de armadura, com saia ou placas soltas.
 *
 * O editor acha a axila pelo primeiro vão entre o tronco e o braço, subindo da virilha. Numa armadura, o primeiro vão é
 * entre as placas da saia: os ombros iam parar na cintura e os braços esticavam. Aqui a altura do ombro sai do próprio
 * braço (pose T) ou do vão mais comprido (braços para baixo), a virilha da proporção até o ombro, e as juntas erradas vão
 * para o lugar certo (ver RigEditor: a pele é ligada de novo).
 */
import { Box3, Quaternion, Vector3 } from 'three';

export type Joints = Map<string, Vector3>;

type Index = ArrayLike<number>;
/** Faixas de x que a malha ocupa na altura y. */
function runsAt(p: Float32Array, index: Index, y: number, join: number): [number, number][] {
  const iv: [number, number][] = [];
  for (let i = 0; i + 2 < index.length; i += 3) {
    let x0 = Infinity, x1 = -Infinity;
    for (let e = 0; e < 3; e++) {
      const a = index[i + e] * 3, b = index[i + (e + 1) % 3] * 3, ya = p[a + 1], yb = p[b + 1];
      if ((ya <= y) === (yb <= y)) continue;
      const x = p[a] + (p[b] - p[a]) * (y - ya) / (yb - ya);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
    }
    if (x0 <= x1) iv.push([x0, x1]);
  }
  iv.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const v of iv) { const last = out[out.length - 1]; if (last && v[0] <= last[1] + join) last[1] = Math.max(last[1], v[1]); else out.push([...v]); }
  return out;
}
/**
 * Braços abertos? Corpo largo, sim. Um corpo mais estreito também, se a ponta dele for só a mão, alta e no nível do
 * ombro: orelha comprida aumenta a altura e fazia a pose T passar por braços caídos.
 */
function armsOpen(p: Float32Array, cx: number, floor: number, H: number, reach: number): boolean {
  if (reach >= 0.35 * H) return true;
  if (reach < 0.27 * H) return false;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - cx) > 0.85 * reach) { lo = Math.min(lo, p[i + 1]); hi = Math.max(hi, p[i + 1]); }
  return lo > floor + 0.6 * H && hi - lo < 0.12 * H;
}
/** O vão mais comprido entre tronco e braço de um lado: a axila (em cima), o ombro ao lado dela e a ponta da mão. */
function longestGap(p: Float32Array, index: Index, cx: number, floor: number, H: number, sg: number) {
  interface Slice { y: number; torso: number; edge: number; inner: number; x: number; wide: number }
  let best: Slice[] = [], run: Slice[] = [], miss = 0;
  for (let k = 0.3; k < 0.95; k += 0.01) {
    const y = floor + k * H, rs = runsAt(p, index, y, 0.002 * H).map(([a, b]) => (sg > 0 ? [a - cx, b - cx] : [cx - b, cx - a])).sort((a, b) => a[0] - b[0]);
    const mid = rs.findIndex((r) => r[0] <= 0 && r[1] >= 0), near = rs[mid], next = rs[mid + 1], far = rs[rs.length - 1];
    if (mid >= 0 && next && next[0] - near[1] > 0.008 * H) { run.push({ y, torso: near[1], edge: (near[1] + next[0]) / 2, inner: (next[0] + next[1]) / 2, x: (far[0] + far[1]) / 2, wide: far[1] - far[0] }); miss = 0; } else if (run.length && ++miss > 2) { run = []; miss = 0; }
    if (run.length > best.length) best = run.slice();
  }
  const top = best[best.length - 1], hand = best.find((s) => s.wide > 0.02 * H);
  return best.length >= 10 && hand ? { armpit: top.y, shoulderX: (top.torso + top.inner) / 2, tipX: hand.x, tipY: hand.y - 0.01 * H, slices: best } : null;
}
/**
 * Braços para baixo: diz se um ponto é do corpo, e não do braço que passa ao lado (tudo para dentro do vão, e o que fica
 * abaixo das mãos). A saia da armadura grudava nas mãos por estar perto delas. null = não há um vão claro dos dois lados.
 */
export function bodyBesideArms(positions: Float32Array, index: Index): ((x: number, y: number) => boolean) | null {
  if (positions.length < 300) return null;
  const box = new Box3().setFromArray(positions), H = box.max.y - box.min.y, cx = (box.min.x + box.max.x) / 2;
  if (armsOpen(positions, cx, box.min.y, H, (box.max.x - box.min.x) / 2)) return null;
  const l = longestGap(positions, index, cx, box.min.y, H, 1), g = longestGap(positions, index, cx, box.min.y, H, -1);
  if (!l || !g || Math.abs(l.armpit - g.armpit) > 0.05 * H || Math.abs(l.tipY - g.tipY) > 0.08 * H) return null;
  return (x, y) => {
    const gap = x > cx ? l : g;
    if (y > gap.armpit) return false;
    if (y < gap.tipY) return true;
    const at = gap.slices.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a));
    return Math.abs(x - cx) < at.edge;
  };
}

/** Juntas que precisam mudar de lugar, ou null se o encaixe já está bom. Corpo olhando para +Z. */
export function refitArmor(positions: Float32Array, joints: Joints, index?: Index): Joints | null {
  const upL = joints.get('upperarm_l'), upR = joints.get('upperarm_r');
  if (!upL || !upR || positions.length < 300) return null;
  const box = new Box3().setFromArray(positions), H = box.max.y - box.min.y, floor = box.min.y;
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, reach = (box.max.x - box.min.x) / 2;
  // braço curto: a capa chega perto do meio do braço, então a altura sai de mais perto da mão
  const open = armsOpen(positions, cx, floor, H, reach), from = reach < 0.35 * H ? 0.72 : 0.6;
  let sum = 0, n = 0;
  for (let i = 0; i < positions.length; i += 3) { const d = Math.abs(positions[i] - cx); if (d > from * reach && d < 0.9 * reach) { sum += positions[i + 1]; n++; } }
  const armY = n ? sum / n : -Infinity;
  const found = (upL.y + upR.y) / 2;
  const gaps = open || !index ? null : { 1: longestGap(positions, index, cx, floor, H, 1), [-1]: longestGap(positions, index, cx, floor, H, -1) } as Record<number, ReturnType<typeof longestGap>>;
  const gl = gaps?.[1], gr = gaps?.[-1];
  if (!open && (!gl || !gr || Math.abs(gl.armpit - gr.armpit) > 0.05 * H)) return null;
  const shoulderY = open ? armY : (gl!.armpit + gr!.armpit) / 2 + 0.05 * H;
  // em T, o primeiro vão também pode ser o dos dedos: o ombro ia parar na mão
  const far = open && Math.max(Math.abs(upL.x - cx), Math.abs(upR.x - cx)) > 0.5 * reach;
  if (!far && shoulderY - found < (open ? 0.07 : 0.12) * H) return null;

  /** meio do que há numa fatia, entre duas distâncias do centro (`side` 0 = os dois lados) */
  const slice = (y: number, from: number, to: number, side: number): Vector3 | null => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      if (Math.abs(positions[i + 1] - y) > 0.015 * H) continue;
      const dx = positions[i] - cx, d = side ? dx * side : Math.abs(dx);
      if (d < from * H || d > to * H) continue;
      x0 = Math.min(x0, positions[i]); x1 = Math.max(x1, positions[i]); z0 = Math.min(z0, positions[i + 2]); z1 = Math.max(z1, positions[i + 2]);
    }
    return x0 <= x1 ? new Vector3((x0 + x1) / 2, y, (z0 + z1) / 2) : null;
  };
  const spineAt = (y: number) => new Vector3(cx, y, slice(y, 0, 0.06, 0)?.z ?? cz);

  const out: Joints = new Map();
  const neckY = shoulderY + 0.035 * H, hipY = floor + 0.62 * (shoulderY - floor);
  const pelvis = spineAt(hipY + 0.03 * H);
  out.set('pelvis', pelvis);
  for (let i = 1; i <= 3; i++) out.set(`spine_0${i}`, spineAt(pelvis.y + (neckY - pelvis.y) * i / 4));
  out.set('neck_01', spineAt(neckY));
  out.set('head', spineAt(neckY + 0.03 * H));
  for (const s of ['l', 'r'] as const) {
    const up = joints.get('upperarm_' + s)!, hand = joints.get('hand_' + s), foot = joints.get('foot_' + s);
    if (!hand || !foot) return null;
    const sg = Math.sign(hand.x - cx) || 1;
    // perna: o pé já estava certo; o joelho sai da fatia dele (longe do meio, onde fica o tabardo)
    const kneeY = (hipY + foot.y) / 2, knee = slice(kneeY, 0.03, 0.25, sg) ?? new Vector3(foot.x, kneeY, foot.z);
    out.set('calf_' + s, knee.clone().setZ(knee.z + 0.01 * H));
    out.set('thigh_' + s, new Vector3(cx + (knee.x - cx) * 0.85, hipY, pelvis.z));
    // braço: a mão fica na mesma fração do caminho até a ponta dos dedos
    const gap = gaps?.[sg], tip = new Vector3(); let k = 0;
    if (gap) tip.set(cx + sg * gap.tipX, gap.tipY, slice(gap.tipY + 0.02 * H, gap.tipX / H - 0.03, gap.tipX / H + 0.03, sg)?.z ?? cz);
    else for (let i = 0; i < positions.length; i += 3) if ((positions[i] - cx) * sg > 0.96 * reach) { tip.add(new Vector3(positions[i], positions[i + 1], positions[i + 2])); k++; }
    if (!gap) tip.divideScalar(Math.max(1, k));
    const shoulder = new Vector3(cx + sg * (gap ? gap.shoulderX : 0.28 * reach), shoulderY, (gap ? slice(shoulderY, 0.08, 0.16, sg) : slice(shoulderY, 0.2, 0.3, sg))?.z ?? cz);
    const wrist = shoulder.clone().lerp(tip, gap || far ? 0.78 : Math.min(0.9, up.distanceTo(hand) / Math.max(1e-6, up.distanceTo(tip))));
    const elbow = shoulder.clone().lerp(wrist, 0.5); elbow.z -= 0.01 * H;
    out.set('upperarm_' + s, shoulder); out.set('lowerarm_' + s, elbow); out.set('hand_' + s, wrist);
    out.set('clavicle_' + s, new Vector3(cx + sg * 0.02 * H, shoulderY - 0.005 * H, shoulder.z + 0.01 * H));
    // dedos: o mesmo desenho em volta da mão, virado e na escala do braço novo
    const q = new Quaternion().setFromUnitVectors(hand.clone().sub(up).normalize(), wrist.clone().sub(shoulder).normalize());
    const grow = far ? wrist.distanceTo(tip) / Math.max(1e-6, hand.distanceTo(tip)) : shoulder.distanceTo(wrist) / Math.max(1e-6, up.distanceTo(hand));
    for (const [name, at] of joints) if (/^(thumb|index|middle|ring|pinky)_/.test(name) && name.endsWith('_' + s)) out.set(name, at.clone().sub(hand).multiplyScalar(grow).applyQuaternion(q).add(wrist));
  }
  return out;
}
