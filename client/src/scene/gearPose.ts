/**
 * Como o NPC segura o que leva. Preso só na mão, o item gira com o punho: o arco deita, o escudo corta o corpo e a ponta do
 * cajado entra no peito na corrida. Aqui cada tipo tem uma posição de carregar em relação ao CORPO (com um pouco do balanço da
 * mão), gravada como mais uma faixa de cada animação: a tropa (crowd.ts) e a troca suave entre animações seguem iguais.
 * A mochila acompanha o tronco só em parte, para não subir no ombro na corrida.
 * Golpe de espada, martelo e machado continua seguindo o punho.
 */
import * as THREE from 'three';
import type { NpcGear, NpcGearKind } from '@rules';

export interface HeldGear { gear: NpcGear; /** osso da mão */ bone: THREE.Object3D; /** no espaço da mão: o que esta conta gira */ turn: THREE.Object3D }

const FPS = 15;
/** quanto do balanço da mão passa para o item */
const SWAY = 0.22;
/** quanto do giro do peito passa para a mochila (o osso gira bem mais que as costas que a gente vê) */
const PACK = 0.45;
const FREE = /^(faint|jump)$/, MELEE = /^(attack|mine|chop|happy|cast|shoot)/, CAST = /^(attack|cast)/;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Orientação com `main` exato e `near` o mais perto possível (`axis` = qual eixo do item é o `main`). */
function aim(axis: 'x' | 'y' | 'z', main: THREE.Vector3, near: THREE.Vector3): THREE.Quaternion {
  const a = main.clone().normalize(), b = near.clone().addScaledVector(a, -near.dot(a)).normalize(), m = new THREE.Matrix4();
  if (axis === 'y') m.makeBasis(b, a, v(0, 0, 0).crossVectors(b, a)); // near = x
  else if (axis === 'z') m.makeBasis(v(0, 0, 0).crossVectors(b, a), b, a); // near = y
  else m.makeBasis(a, b, v(0, 0, 0).crossVectors(a, b)); // near = y
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

/**
 * Para onde o item aponta no espaço do corpo (frente +Z, direita −X), ou null se segue o punho. `hand` = mão em relação ao
 * peito, `arm` = direção do antebraço.
 */
export function carryPose(kind: NpcGearKind, clip: string, hand: THREE.Vector3, arm: THREE.Vector3): THREE.Quaternion | null {
  if (FREE.test(clip) || kind === 'mochila' || kind === 'cauda') return null;
  if (kind === 'escudo') return aim('z', v(hand.x, 0, hand.z).normalize().add(v(0.25, 0, 0.75)), v(0.08, 1, 0)); // de pé, virado para fora
  if (kind === 'arco') return clip === 'shoot'
    ? aim('x', v(arm.x, arm.y * 0.5, arm.z).normalize().add(v(0, 0, 0.35)), v(0, 1, 0)) // de pé, a flecha segue o braço
    : aim('x', v(0.25, -0.3, 1), v(0.12, 1, 0));
  if (kind === 'cajado' || kind === 'lanca') return aim('y', CAST.test(clip) ? v(-0.15, 0.85, 0.5) : v(-0.2, 1, 0.14), v(1, 0, 0));
  if (MELEE.test(clip)) return null;
  return kind === 'espada' ? aim('y', v(-0.25, 0.65, 0.7), v(0, 0, 1)) : aim('y', v(-0.45, 0.85, 0.35), v(0, 0, -1));
}

interface Posed { tracks: Map<string, THREE.KeyframeTrack[]>; /** quanto cada item sobe na mão para não entrar no chão */ lift: number[] }
const cache = new Map<string, Posed>();

/** As animações com a faixa de cada item. `model` na pose de ligação, `key` = corpo + itens (a conta é feita uma vez só). */
export function poseGear(model: THREE.Object3D, chest: THREE.Object3D | null, held: readonly HeldGear[], clips: ReadonlyMap<string, THREE.AnimationClip>, key: string): Map<string, THREE.AnimationClip> {
  const todo = held.filter((h) => h.gear.kind !== 'cauda');
  if (!todo.length) return new Map(clips);
  key += '|' + [...clips.keys()].join();
  let posed = cache.get(key);
  if (!posed) { posed = sample(model, chest, todo, clips); cache.set(key, posed); }
  const { tracks, lift } = posed;
  todo.forEach((h, i) => { if (h.gear.kind !== 'mochila') h.turn.children[0].position.y = lift[i]; });
  return new Map([...clips].map(([k, c]) => { const o = c.clone(); o.tracks.push(...(tracks.get(k) ?? []).map((t) => t.clone())); return [k, o]; }));
}

function sample(model: THREE.Object3D, chest: THREE.Object3D | null, held: readonly HeldGear[], clips: ReadonlyMap<string, THREE.AnimationClip>): Posed {
  let root = model; while (root.parent) root = root.parent;
  const out = new Map<string, THREE.KeyframeTrack[]>(), mixer = new THREE.AnimationMixer(model), c = v(0, 0, 0), low = held.map(() => Infinity), rest = held.map((h) => h.turn.quaternion.clone());
  for (const [name, clip] of clips) {
    const n = Math.max(2, Math.ceil(clip.duration * FPS) + 1), times = Array.from({ length: n }, (_, i) => (i / (n - 1)) * clip.duration);
    const poses = held.map(() => [] as { socket: THREE.Quaternion; want: THREE.Quaternion | null }[]);
    const a = mixer.clipAction(clip); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play();
    for (const t of times) {
      a.paused = false; a.time = t; mixer.update(0); root.updateMatrixWorld(true);
      if (chest) chest.getWorldPosition(c);
      held.forEach(({ gear, bone, turn }, i) => {
        const hand = bone.getWorldPosition(v(0, 0, 0)), arm = bone.parent ? hand.clone().sub(bone.parent.getWorldPosition(v(0, 0, 0))) : v(0, 0, 1);
        if (name === 'idle' || name === 'walk') low[i] = Math.min(low[i], hand.y / Math.max(1e-4, turn.getWorldScale(v(0, 0, 0)).y));
        poses[i].push({ socket: turn.parent!.getWorldQuaternion(new THREE.Quaternion()), want: carryPose(gear.kind, name, hand.sub(c), arm.normalize()) });
      });
    }
    a.stop(); mixer.uncacheClip(clip);
    const list: THREE.KeyframeTrack[] = [];
    held.forEach(({ gear, turn }, i) => {
      const p = poses[i];
      if (gear.kind === 'mochila') {
        if (!FREE.test(name)) list.push(new THREE.QuaternionKeyframeTrack(turn.name + '.quaternion', times, p.flatMap(({ socket }) =>
          socket.clone().invert().multiply(new THREE.Quaternion().slerp(socket.clone().multiply(rest[i]), PACK)).toArray())));
        return;
      }
      if (p.some((x) => !x.want)) return;
      // média da mão no clipe: o que sobra dela é o balanço
      const mid = p[0].socket.clone();
      p.forEach((x, k) => { if (k) mid.slerp(x.socket, 1 / (k + 1)); });
      const back = mid.invert(), own = gear.kind === 'escudo' || gear.kind === 'arco', tilt = THREE.MathUtils.degToRad(gear.tilt ?? 0);
      const lean = new THREE.Quaternion().setFromAxisAngle(v(0, 0, 1), own ? -tilt : tilt / 3), values: number[] = [];
      let last: THREE.Quaternion | null = null;
      for (const x of p) {
        const sway = new THREE.Quaternion().slerp(x.socket.clone().multiply(back), gear.kind === 'escudo' ? SWAY / 2 : SWAY);
        const q = own ? sway.multiply(x.want!).multiply(lean) : sway.multiply(lean).multiply(x.want!);
        q.premultiply(x.socket.clone().invert());
        if (last && last.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        last = q; values.push(q.x, q.y, q.z, q.w);
      }
      list.push(new THREE.QuaternionKeyframeTrack(turn.name + '.quaternion', times, values));
    });
    out.set(name, list);
  }
  mixer.stopAllAction(); mixer.uncacheRoot(model);
  // cajado e lança tocam o chão em vez de atravessar
  const lift = held.map(({ gear }, i) => (gear.kind === 'cajado' || gear.kind === 'lanca') && low[i] < Infinity ? Math.max(0, gear.size * gear.hold * 0.97 - low[i]) : 0);
  return { tracks: out, lift };
}
