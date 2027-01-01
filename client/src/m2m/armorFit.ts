/**
 * Confere o encaixe automático do esqueleto humano em corpos de braços abertos (pose T) com saia ou placas de armadura.
 *
 * O editor acha a axila pelo vão entre o tronco e o braço, subindo da virilha. Numa armadura, o primeiro vão é entre as
 * placas da saia: os ombros iam parar na cintura e os braços esticavam. Aqui a altura do ombro sai do próprio braço, a
 * virilha da proporção até o ombro, e as juntas erradas vão para o lugar certo (ver RigEditor: a pele é ligada de novo).
 */
import { Box3, Quaternion, Vector3 } from 'three';

export type Joints = Map<string, Vector3>;

/** Juntas que precisam mudar de lugar, ou null se o encaixe já está bom (ou não é pose T). Corpo olhando para +Z. */
export function refitOpenArms(positions: Float32Array, joints: Joints): Joints | null {
  const upL = joints.get('upperarm_l'), upR = joints.get('upperarm_r');
  if (!upL || !upR || positions.length < 300) return null;
  const box = new Box3().setFromArray(positions), H = box.max.y - box.min.y, floor = box.min.y;
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, reach = (box.max.x - box.min.x) / 2;
  let sum = 0, n = 0;
  for (let i = 0; i < positions.length; i += 3) { const d = Math.abs(positions[i] - cx); if (d > 0.6 * reach && d < 0.9 * reach) { sum += positions[i + 1]; n++; } }
  const armY = n ? sum / n : -Infinity;
  if (reach < 0.35 * H || armY - (upL.y + upR.y) / 2 < 0.07 * H) return null;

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
  const shoulderY = armY, neckY = shoulderY + 0.035 * H, hipY = floor + 0.62 * (shoulderY - floor);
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
    const tip = new Vector3(); let k = 0;
    for (let i = 0; i < positions.length; i += 3) if ((positions[i] - cx) * sg > 0.96 * reach) { tip.add(new Vector3(positions[i], positions[i + 1], positions[i + 2])); k++; }
    tip.divideScalar(Math.max(1, k));
    const shoulder = new Vector3(cx + sg * 0.28 * reach, shoulderY, slice(shoulderY, 0.2, 0.3, sg)?.z ?? cz);
    const wrist = shoulder.clone().lerp(tip, Math.min(0.9, up.distanceTo(hand) / Math.max(1e-6, up.distanceTo(tip))));
    const elbow = shoulder.clone().lerp(wrist, 0.5); elbow.z -= 0.01 * H;
    out.set('upperarm_' + s, shoulder); out.set('lowerarm_' + s, elbow); out.set('hand_' + s, wrist);
    out.set('clavicle_' + s, new Vector3(cx + sg * 0.02 * H, shoulderY - 0.005 * H, shoulder.z + 0.01 * H));
    // dedos: o mesmo desenho em volta da mão, virado e na escala do braço novo
    const q = new Quaternion().setFromUnitVectors(hand.clone().sub(up).normalize(), wrist.clone().sub(shoulder).normalize());
    const grow = shoulder.distanceTo(wrist) / Math.max(1e-6, up.distanceTo(hand));
    for (const [name, at] of joints) if (/^(thumb|index|middle|ring|pinky)_/.test(name) && name.endsWith('_' + s)) out.set(name, at.clone().sub(hand).multiplyScalar(grow).applyQuaternion(q).add(wrist));
  }
  return out;
}
