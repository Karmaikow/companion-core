/**
 * Arma, escudo e mochila do NPC, presos nos ossos do corpo leve (walkerBody). Ao contrário do equipamento do Companion, não
 * é componente: entra na própria árvore do modelo, então a tropa (crowd.ts) já grava tudo junto, no mesmo desenho.
 */
import * as THREE from 'three';
import { NPC_GEAR, type NpcGear } from '@rules';
import { loadCompanionGltf } from './companionGltf';
import { bindRel, bindWorld, findGearBones, handSocket } from './Equipment';
import { fitTextures } from './fitTextures';
import type { HeldGear } from './gearPose';

/** Prende o que o NPC leva. `body` já na escala do jogo e parado na origem; arquivo fora do ar só não aparece. */
export async function attachNpcGear(body: THREE.Object3D, gear: readonly NpcGear[], size: number): Promise<{ held: HeldGear[]; chest: THREE.Object3D | null }> {
  const held: HeldGear[] = [];
  const files = await Promise.all(gear.map((g) => loadCompanionGltf(g.url).catch(() => null)));
  body.updateMatrixWorld(true);
  const bones = findGearBones(body), at = (o: THREE.Object3D | null) => { const m = o && bindWorld(o, body); return m ? new THREE.Vector3().setFromMatrixPosition(m) : null; };
  // modelado de braços abertos: o escudo de pé na ligação deitaria quando o braço abaixa
  const l = at(bones.mao_esquerda), r = at(bones.mao_direita), open = !!l && !!r && l.distanceTo(r) > 0.55 * size;
  gear.forEach((g, i) => {
    const gltf = files[i], rule = NPC_GEAR[g.kind], bone = bones[rule.bone], bind = bone && bindWorld(bone, body);
    if (!gltf || !bone || !bind) return;
    fitTextures(gltf.scene, 512);
    const socket = new THREE.Group(), turn = new THREE.Group(), obj = gltf.scene.clone(true);
    const boneQ = new THREE.Quaternion(), boneS = new THREE.Vector3(); bind.decompose(new THREE.Vector3(), boneQ, boneS);
    const hand = g.kind === 'escudo' || g.kind === 'mochila' ? null : handSocket(bone, body, g.kind === 'arco' ? 'arco' : 'arma');
    if (hand) { socket.quaternion.copy(boneQ).invert().multiply(hand.q); socket.position.copy(hand.palm); } else {
      socket.quaternion.copy(bindRel(bone, body) ?? boneQ).invert();
      if (g.kind === 'escudo') socket.quaternion.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI * 0.32, 0)));
    }
    socket.scale.setScalar(size / Math.max(1e-4, (boneS.x + boneS.y + boneS.z) / 3));
    const box = new THREE.Box3().setFromObject(obj), dim = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = g.size / Math.max(1e-3, dim.x, dim.y, dim.z), hold = g.flip ? 1 - g.hold : g.hold;
    obj.scale.multiplyScalar(k); 
    // arco: a mão no punho (a corda fica para trás); escudo: a mão na correia, atrás dele
    const gx = g.kind === 'arco' ? box.max.x - dim.x * 0.3 : mid.x, gz = g.kind === 'escudo' ? box.min.z : mid.z;
    obj.position.set(-gx * k, -(box.min.y + dim.y * hold) * k, -gz * k);
    const stand = new THREE.Group(); stand.rotation.z = g.flip ? Math.PI : 0; stand.add(obj);
    turn.name = 'item_' + rule.bone; turn.rotation.z = (g.kind === 'escudo' && open ? Math.PI * 0.42 : 0) - THREE.MathUtils.degToRad(g.tilt ?? 0);
    turn.position.z = -rule.back;
    obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.castShadow = true; m.frustumCulled = false; } });
    turn.add(stand); socket.add(turn); bone.add(socket); held.push({ gear: g, bone, turn });
  });
  return { held, chest: bones.peito };
}
