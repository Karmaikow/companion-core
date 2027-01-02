import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { NpcGear } from '@rules';
import { carryPose, poseGear } from './gearPose';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const axis = (q: THREE.Quaternion, a: THREE.Vector3) => a.clone().applyQuaternion(q);
const R = V(-0.25, -0.2, 0.15), L = V(0.25, -0.2, 0.15), arm = V(0, 0, 1);

describe('como o NPC segura cada item', () => {
  it('arco de pé, com a flecha para a frente, parado, correndo e atirando', () => {
    for (const clip of ['idle', 'run', 'shoot']) {
      const q = carryPose('arco', clip, L, arm)!;
      expect(axis(q, V(0, 1, 0)).y).toBeGreaterThan(0.9);
      expect(axis(q, V(1, 0, 0)).z).toBeGreaterThan(0.9);
    }
  });
  it('escudo de pé e virado para fora do corpo', () => {
    const q = carryPose('escudo', 'run', L, arm)!, face = axis(q, V(0, 0, 1));
    expect(axis(q, V(0, 1, 0)).y).toBeGreaterThan(0.95);
    expect(face.dot(V(L.x, 0, L.z).normalize())).toBeGreaterThan(0.8);
  });
  it('a ponta do cajado, da espada e do martelo vai para longe do peito', () => {
    for (const kind of ['cajado', 'espada', 'martelo'] as const) expect(axis(carryPose(kind, 'run', R, arm)!, V(0, 1, 0)).x).toBeLessThan(-0.1);
  });
  it('no golpe a espada segue o punho; quem desmaia solta tudo', () => {
    expect(carryPose('espada', 'attack:espada', R, arm)).toBeNull();
    expect(carryPose('martelo', 'mine', R, arm)).toBeNull();
    expect(carryPose('escudo', 'faint', L, arm)).toBeNull();
  });
});

it('com a mão girando, o escudo fica de pé; e o cajado comprido não entra no chão', () => {
  const build = () => {
    const root = new THREE.Group(), elbow = new THREE.Bone(), bone = new THREE.Bone(), socket = new THREE.Group(), turn = new THREE.Group();
    elbow.position.set(0.2, 0.5, 0); bone.name = 'mao'; bone.position.set(0.05, 0, 0.2); turn.name = 'item';
    turn.add(new THREE.Group()); socket.add(turn); bone.add(socket); elbow.add(bone); root.add(elbow);
    return { root, bone, turn };
  };
  const spin = [0, 0.4, 0.8].flatMap((a) => new THREE.Quaternion().setFromEuler(new THREE.Euler(a * 2, a, -a)).toArray());
  const clips = new Map([['idle', new THREE.AnimationClip('Parado', 1, [new THREE.QuaternionKeyframeTrack('mao.quaternion', [0, 0.5, 1], spin)])]]);
  const gear = (kind: NpcGear['kind']): NpcGear => ({ kind, url: 'x', size: 1, hold: 0.7, flip: false });
  const a = build(), posed = poseGear(a.root, null, [{ gear: gear('escudo'), ...a }], clips, 'a').get('idle')!, mixer = new THREE.AnimationMixer(a.root);
  expect(clips.get('idle')!.tracks).toHaveLength(1); // o clipe de origem é dividido com outros corpos
  const act = mixer.clipAction(posed).play();
  for (const t of [0.05, 0.3, 0.6, 0.95]) {
    act.time = t; mixer.update(0); a.root.updateMatrixWorld(true);
    expect(axis(a.turn.getWorldQuaternion(new THREE.Quaternion()), V(0, 1, 0)).y).toBeGreaterThan(0.93);
  }
  for (const key of ['b', 'b']) { // a segunda vez vem do que já foi calculado
    const b = build(); poseGear(b.root, null, [{ gear: gear('cajado'), ...b }], clips, key);
    expect(b.turn.children[0].position.y).toBeCloseTo(0.7 * 0.97 - 0.5, 2);
  }
  // mochila: acompanha o tronco só em parte, sem subir no ombro quando o peito gira muito
  const bend = new THREE.AnimationClip('Correndo', 1, [new THREE.QuaternionKeyframeTrack('mao.quaternion', [0, 1], [0, 1].flatMap(() => new THREE.Quaternion().setFromEuler(new THREE.Euler(1, 0, 0)).toArray()))]);
  const c = build(), run = poseGear(c.root, null, [{ gear: gear('mochila'), ...c }], new Map([['run', bend]]), 'c').get('run')!, m = new THREE.AnimationMixer(c.root);
  const play = m.clipAction(run).play(); play.time = 0.5; m.update(0); c.root.updateMatrixWorld(true);
  const lean = new THREE.Quaternion().angleTo(c.turn.getWorldQuaternion(new THREE.Quaternion()));
  expect(lean).toBeGreaterThan(0.2); expect(lean).toBeLessThan(0.6);
});
