/**
 * Corpo leve de quem anda sem ser o Companion da pessoa: outros jogadores e NPCs. Modelo com esqueleto, só as animações
 * pedidas, altura certa, pé no chão e frente em +Z. O arquivo é um só por endereço (ver companionGltf); cada corpo é uma
 * cópia com esqueleto próprio, e quem usa chama `releaseClone(body.model)` ao sumir.
 */
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { parseAnimRef, type NpcGear } from '@rules';
import type { CompanionModelFiles } from '../backend/types';
import { STANDARD_SLOTS } from '../m2m/slots';
import { facingYaw, loadCompanionBundle, restBox, sanitizeSkins } from './companionGltf';
import { fitTextures } from './fitTextures';
import { poseGear } from './gearPose';
import { attachNpcGear } from './npcGear';

export interface WalkerBody { model: THREE.Object3D; mixer: THREE.AnimationMixer; actions: Map<string, THREE.AnimationAction>; /** m/s em que o passo do clipe não patina */ walk: number; run: number }

const CLIP: Record<string, string> = { ...STANDARD_SLOTS, talk: 'Idle_Talking', wave: 'Greeting' };

/** Arquivos do corpo e, no NPC, o que ele leva nas mãos e nas costas. */
export type WalkerFiles = CompanionModelFiles & { gear?: readonly NpcGear[] };

/** Medir e copiar um corpo leva ~8 ms: uma cidade cheia entra um por quadro, em vez de todos juntos (travava 170 ms). */
let line: Promise<unknown> = Promise.resolve();
const turn = () => (line = line.then(() => new Promise((r) => setTimeout(r, 16))));

export async function loadWalkerBody(files: WalkerFiles, kinds: readonly string[], opts: { slots?: Record<string, string>; /** altura (m) */ size?: number } = {}): Promise<WalkerBody> {
  const loaded = await loadCompanionBundle(files);
  await turn();
  fitTextures(loaded.gltf.scene, 1024);
  const model = cloneSkinned(loaded.gltf.scene);
  sanitizeSkins(model);
  model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false; } });
  const box = restBox(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const scale = (opts.size ?? 1) / Math.max(0.05, size.y);
  model.position.set(-c.x, -box.min.y, -c.z);
  const orient = new THREE.Group(); orient.rotation.y = -facingYaw(model); orient.add(model);
  const holder = new THREE.Group(); holder.scale.setScalar(scale); holder.add(orient);
  const mixer = new THREE.AnimationMixer(model), actions = new Map<string, THREE.AnimationAction>();
  const hasExternal = loaded.clips.some((x) => x.src !== 'corpo');
  // filtra clipes de 'corpo' quando há pacote externo retargetado, e ignora 'idle' que na verdade anda
  const pool = loaded.clips.filter((c2) => {
    if (hasExternal && c2.src === 'corpo') return false;
    if (c2.kind === 'idle' && c2.stride * scale > 0.12) return false;
    return true;
  });
  const fallbackPool = pool.length ? pool : loaded.clips;
  let walk = 0.7, run = 1.4, clips = new Map<string, THREE.AnimationClip>(), still = false;
  for (const k of kinds) {
    const ref = parseAnimRef(opts.slots?.[k]);
    const c2 = (ref && ref !== 'procedural'
      ? fallbackPool.find((x) => x.clip.name === ref.clip && (ref.file === '*' || x.src === ref.file)) ?? loaded.clips.find((x) => x.clip.name === ref.clip)
      : null)
      ?? (CLIP[k] ? fallbackPool.find((x) => x.clip.name === CLIP[k]) : null)
      ?? fallbackPool.find((x) => x.kind === k);
    if (!c2) continue;
    clips.set(k, c2.clip);
    if (k === 'walk') walk = Math.max(0.3, c2.stride * scale);
    if (k === 'run') run = Math.max(walk * 1.4, c2.stride * scale);
  }
  // sem "parado": o primeiro quadro do andar (em vez da pose de braços abertos)
  if (!clips.has('idle')) {
    const base = fallbackPool.find((x) => x.kind === 'walk') ?? fallbackPool.find((x) => x.kind === 'run') ?? fallbackPool[0];
    if (base) { clips.set('idle', base.clip); still = true; }
  }
  if (files.gear?.length) {
    const { held, chest } = await attachNpcGear(holder, files.gear, opts.size ?? 1);
    clips = poseGear(model, chest, held, clips, files.url + '|' + files.anims.map((a) => a.url).join() + '|' + JSON.stringify(files.gear));
  }
  for (const [k, c2] of clips) actions.set(k, mixer.clipAction(c2.clone()));
  const idle = actions.get('idle');
  if (idle && still) idle.timeScale = 0;
  if (idle) { idle.reset().play(); mixer.update(0); }
  return { model: holder, mixer, actions, walk, run };
}
