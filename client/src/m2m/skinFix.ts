/**
 * Conserto da pele do rig automático. O Mesh2Motion liga cada ponto da malha ao osso mais próximo: cabelo comprido,
 * saia, capa e mangas largas acabam presos ao braço, à mão ou à perna que passa perto, e esticam quando o membro mexe.
 * Aqui o ponto longe demais do membro solta dele e passa para o tronco ou a cabeça (pela altura no corpo), e os
 * pesos em volta do que soltou são suavizados pela malha, para não abrir um degrau. Corpo sem nada solto não muda.
 *
 * Só pesos e índices de osso mudam: malha, textura, esqueleto e animações ficam como estavam. Os bichos têm a própria
 * regra (`creatureSkin.ts`), que também pode levar as juntas do rabo para dentro do rabo.
 */
import { bodyBesideArms, refitArmor } from './armorFit';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { fixCreatureWeights } from './creatureSkin';

/** Até onde cada membro alcança, em fração da altura da cabeça ao pé (medido na Mayuna, que é cabeçuda). */
const REACH: Record<string, number> = { clavicle: 0.13, upperarm: 0.12, lowerarm: 0.13, hand: 0.14, middle: 0.12, thumb: 0.12, index: 0.12, ring: 0.12, pinky: 0.12, thigh: 0.16, calf: 0.17 };
const NEXT: Record<string, string> = { clavicle: 'upperarm', upperarm: 'lowerarm', lowerarm: 'hand', hand: 'middle_01', thigh: 'calf', calf: 'foot' };
const TRUNK = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'];
const SMOOTH_STEPS = 5;

export interface SkinInput {
  /** pontos e ossos no mesmo espaço (a pose de encaixe) */
  positions: ArrayLike<number>;
  index: ArrayLike<number>;
  joints: ArrayLike<number>;
  weights: ArrayLike<number>;
  bones: { name: string; at: THREE.Vector3 }[];
  /** o ponto é do corpo, e não do braço que passa ao lado (ver armorFit) */
  body?: ((x: number, y: number) => boolean) | null;
}

type Weights = Map<number, number>;

/** Pesos novos, ou `null` se o esqueleto não é o humano do Mesh2Motion. `loosened` = pontos que soltaram de um membro. */
export function fixSkinWeights({ positions, index, joints, weights, bones, body }: SkinInput): { joints: Uint16Array; weights: Float32Array; loosened: number } | null {
  const id = new Map(bones.map((b, i) => [b.name, i]));
  const at = (name: string) => bones[id.get(name) ?? -1]?.at;
  if (![...TRUNK, 'foot_l', 'hand_l', 'hand_r'].every((n) => id.has(n))) return null;
  const head = at('head')!, tall = head.distanceTo(at('foot_l')!);
  const up = head.clone().sub(at('pelvis')!).normalize();
  const n = positions.length / 3;

  // membro → trecho (osso até a próxima junta) e alcance
  const limbs = new Map<number, { line: THREE.Line3; reach: number; arm: boolean }>();
  bones.forEach((b, i) => {
    const m = /^([a-z]+)(_\d+)?_([lr])$/.exec(b.name);
    if (!m || !(m[1] in REACH)) return;
    const next = m[2] ? `${m[1]}_${String(Number(m[2].slice(1)) + 1).padStart(2, '0')}_${m[3]}` : `${NEXT[m[1]]}_${m[3]}`;
    limbs.set(i, { line: new THREE.Line3(b.at, at(next) ?? b.at), reach: REACH[m[1]] * tall, arm: !/^(thigh|calf|clavicle)$/.test(m[1]) });
  });

  const trunk = TRUNK.map((name) => ({ bone: id.get(name)!, h: at(name)!.dot(up) }));
  const p = new THREE.Vector3(), near = new THREE.Vector3();
  const give = (w: Weights, bone: number, x: number) => { if (x > 0) w.set(bone, (w.get(bone) ?? 0) + x); };

  // o mesmo ponto aparece várias vezes (emendas da textura): trata como um só, senão a malha abre
  const size = new THREE.Box3().setFromArray(positions as number[]).getSize(p).length();
  const step = size * 1e-4 || 1, seen = new Map<string, number>(), rep = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = `${Math.round(positions[i * 3] / step)},${Math.round(positions[i * 3 + 1] / step)},${Math.round(positions[i * 3 + 2] / step)}`;
    if (!seen.has(key)) seen.set(key, i);
    rep[i] = seen.get(key)!;
  }

  let loosened = 0;
  const soft = new Set<number>(); // pontos que podem ser suavizados: os que soltaram e a vizinhança
  let cur = new Map<number, Weights>();
  for (let i = 0; i < n; i++) {
    if (rep[i] !== i) continue;
    p.fromArray(positions as number[], i * 3);
    const w: Weights = new Map();
    let lost = 0;
    const trunkPoint = body?.(p.x, p.y) ?? false;
    for (let c = 0; c < 4; c++) {
      const bone = joints[i * 4 + c], x = weights[i * 4 + c], limb = limbs.get(bone);
      if (!(x > 0)) continue;
      const far = limb && ((limb.arm && trunkPoint) || (limb.line.distanceSq() > 0 ? limb.line.closestPointToPoint(p, true, near) : near.copy(limb.line.start)).distanceTo(p) > limb.reach);
      if (far) lost += x; else give(w, bone, x);
    }
    if (lost > 0) {
      loosened++;
      soft.add(i);
      const h = p.dot(up);
      let a = 0;
      while (a < trunk.length - 1 && trunk[a + 1].h < h) a++;
      const lo = trunk[a], hi = trunk[a + 1];
      const t = hi ? THREE.MathUtils.clamp((h - lo.h) / (hi.h - lo.h || 1), 0, 1) : 0;
      give(w, lo.bone, lost * (1 - t));
      if (hi) give(w, hi.bone, lost * t);
    }
    if (!w.size) w.set(trunk[0].bone, 1);
    cur.set(i, w);
  }

  const around = new Map<number, Set<number>>();
  const link = (a: number, b: number) => { if (a !== b) { (around.get(a) ?? around.set(a, new Set()).get(a)!).add(b); (around.get(b) ?? around.set(b, new Set()).get(b)!).add(a); } };
  for (let t = 0; t + 2 < index.length; t += 3) {
    const a = rep[index[t]], b = rep[index[t + 1]], c = rep[index[t + 2]];
    link(a, b); link(b, c); link(c, a);
  }
  let edge = [...soft];
  for (let k = 0; k < SMOOTH_STEPS; k++) {
    const out: number[] = [];
    for (const i of edge) for (const j of around.get(i) ?? []) if (!soft.has(j)) { soft.add(j); out.push(j); }
    edge = out;
  }
  for (let k = 0; k < SMOOTH_STEPS; k++) {
    const next = new Map(cur);
    for (const i of soft) {
      const w = cur.get(i)!, ring = around.get(i);
      if (!ring) continue;
      const o: Weights = new Map();
      for (const [b, x] of w) give(o, b, x * 0.5);
      for (const j of ring) for (const [b, x] of cur.get(j)!) give(o, b, (x * 0.5) / ring.size);
      next.set(i, o);
    }
    cur = next;
  }

  const outJ = new Uint16Array(n * 4), outW = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const top = [...cur.get(rep[i])!].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((s, [, x]) => s + x, 0);
    top.forEach(([b, x], c) => { outJ[i * 4 + c] = b; outW[i * 4 + c] = x / sum; });
  }
  return { joints: outJ, weights: outW, loosened };
}

interface GltfJson {
  buffers: { byteLength: number }[];
  bufferViews: Record<string, unknown>[];
  accessors: Record<string, unknown>[];
  meshes: { primitives: { attributes: Record<string, number> }[] }[];
  nodes: { translation?: number[] }[];
  skins: { inverseBindMatrices?: number }[];
  animations?: { channels: { sampler: number; target: { node?: number; path: string } }[]; samplers: { input: number; output: number; interpolation?: string }[] }[];
}

/** Juntas que mudaram de lugar: as matrizes de encaixe da pele e, por nó, o novo descanso e as posições de cada clipe. */
export interface JointPatch {
  skin: number;
  inverseBind: Float32Array;
  nodes: { node: number; translation: number[]; tracks: { clip: number; values: Float32Array }[] }[];
}

/** Troca os pesos dentro do .GLB sem tocar no resto do arquivo: no mesmo lugar ou, se estavam comprimidos, no fim. */
export function patchGlbSkins(glb: ArrayBuffer, skins: { mesh: number; primitive: number; joints: Uint16Array; weights: Float32Array }[], rigs: JointPatch[] = []): ArrayBuffer {
  const dv = new DataView(glb), jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jsonLen))) as GltfJson;
  const binAt = 20 + jsonLen;
  const bin = new Uint8Array(glb, binAt + 8, Math.min(dv.getUint32(binAt, true), glb.byteLength - binAt - 8)).slice();
  const parts: Uint8Array[] = [bin];
  let len = bin.length;
  const append = (data: Uint16Array | Float32Array, componentType: number, type = 'VEC4') => {
    const pad = (4 - (len % 4)) % 4;
    if (pad) { parts.push(new Uint8Array(pad)); len += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: data.byteLength });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count: data.length / { VEC3: 3, VEC4: 4, MAT4: 16 }[type]!, type });
    parts.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    len += data.byteLength;
    return json.accessors.length - 1;
  };
  const place = (index: number, data: Uint16Array | Float32Array, componentType: number) => {
    const acc = json.accessors[index] ?? {}, view = json.bufferViews[acc.bufferView as number];
    if (view && !view.extensions && !acc.sparse && (view.buffer ?? 0) === 0 && acc.componentType === componentType) {
      const item = data.BYTES_PER_ELEMENT * 4, stride = (view.byteStride as number) ?? item;
      const from = ((view.byteOffset as number) ?? 0) + ((acc.byteOffset as number) ?? 0), src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      for (let i = 0; i * item < src.length; i++) bin.set(src.subarray(i * item, (i + 1) * item), from + i * stride);
      delete acc.min; delete acc.max;
      return index;
    }
    return append(data, componentType);
  };
  for (const s of skins) {
    const attributes = json.meshes[s.mesh].primitives[s.primitive].attributes;
    attributes.JOINTS_0 = place(attributes.JOINTS_0, s.joints, 5123);
    attributes.WEIGHTS_0 = place(attributes.WEIGHTS_0, s.weights, 5126);
  }
  for (const rig of rigs) {
    json.skins[rig.skin].inverseBindMatrices = append(rig.inverseBind, 5126, 'MAT4');
    for (const { node, translation, tracks } of rig.nodes) {
      json.nodes[node].translation = translation;
      for (const { clip, values } of tracks) {
        const anim = json.animations![clip], ch = anim.channels.find((c) => c.target.node === node && c.target.path === 'translation')!;
        anim.samplers.push({ ...anim.samplers[ch.sampler], output: append(values, 5126, 'VEC3') });
        ch.sampler = anim.samplers.length - 1;
      }
    }
  }
  json.buffers[0].byteLength = len;
  const text = new TextEncoder().encode(JSON.stringify(json));
  const textLen = Math.ceil(text.length / 4) * 4, binLen = Math.ceil(len / 4) * 4;
  const out = new ArrayBuffer(12 + 8 + textLen + 8 + binLen), ov = new DataView(out), bytes = new Uint8Array(out);
  ov.setUint32(0, 0x46546c67, true); ov.setUint32(4, 2, true); ov.setUint32(8, out.byteLength, true);
  ov.setUint32(12, textLen, true); ov.setUint32(16, 0x4e4f534a, true);
  bytes.fill(0x20, 20, 20 + textLen); bytes.set(text, 20);
  ov.setUint32(20 + textLen, binLen, true); ov.setUint32(24 + textLen, 0x004e4942, true);
  let o = 28 + textLen;
  for (const part of parts) { bytes.set(part, o); o += part.length; }
  return out;
}

/** Leva as juntas para os lugares novos sem girar nada: os clipes, que só giram os ossos, continuam valendo. */
function moveJoints(gltf: GLTF, m: THREE.SkinnedMesh, moved: Map<number, THREE.Vector3>): JointPatch | null {
  const ref = (o: THREE.Object3D) => (gltf.parser.associations.get(o) as { nodes?: number } | undefined)?.nodes;
  const json = gltf.parser.json as { nodes: { skin?: number }[] }, meshNode = ref(m) ?? (m.parent ? ref(m.parent) : undefined);
  const skin = meshNode === undefined ? undefined : json.nodes[meshNode].skin;
  const { bones, boneInverses } = m.skeleton;
  if (skin === undefined) return null;
  const bind = boneInverses.map((M) => M.clone().invert());
  for (const [i, v] of moved) bind[i].setPosition(v);
  const nodes: JointPatch['nodes'] = [];
  bones.forEach((b, i) => {
    const up = bones.indexOf(b.parent as THREE.Bone), node = ref(b);
    if (!moved.has(i) && !moved.has(up)) return;
    if (up < 0 || node === undefined) return;
    const local = new THREE.Vector3().setFromMatrixPosition(bind[i]).applyMatrix4(bind[up].clone().invert());
    const rest = new THREE.Vector3().setFromMatrixPosition(boneInverses[i].clone().invert()).applyMatrix4(boneInverses[up]);
    const shift = local.clone().sub(rest);
    const tracks = gltf.animations.flatMap((clip, c) => clip.tracks.filter((t) => t.name === `${b.name}.position`).map((t) => ({ clip: c, values: Float32Array.from(t.values, (x, k) => x + shift.getComponent(k % 3)) })));
    nodes.push({ node, translation: local.toArray(), tracks });
  });
  return { skin, inverseBind: Float32Array.from(bind.flatMap((M) => M.clone().invert().elements)), nodes };
}

/** Conserta o .GLB riggado, humano ou bicho. Esqueleto desconhecido ou sem nada preso errado: devolve o mesmo arquivo. */
export async function fixRigSkin(file: File): Promise<{ file: File; loosened: number; moved: number }> {
  const buf = await file.arrayBuffer();
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf.slice(0), '');
  const found: Parameters<typeof patchGlbSkins>[1] = [], rigs: JointPatch[] = [];
  let loosened = 0, moved = 0;
  const done = new Set<string>();
  gltf.scene.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  for (const m of meshes) {
    const ref = gltf.parser.associations.get(m) as { meshes?: number; primitives?: number } | undefined;
    if (ref?.meshes === undefined) continue;
    const primitive = ref.primitives ?? 0, key = `${ref.meshes}/${primitive}`;
    if (done.has(key)) continue;
    done.add(key);
    const g = m.geometry, pos = g.getAttribute('position'), ji = g.getAttribute('skinIndex'), jw = g.getAttribute('skinWeight');
    if (!pos || !ji || !jw) continue;
    const v = new THREE.Vector3(), positions = new Float32Array(pos.count * 3), joints = new Uint16Array(pos.count * 4), weights = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(positions, i * 3);
      for (let c = 0; c < 4; c++) { joints[i * 4 + c] = ji.getComponent(i, c); weights[i * 4 + c] = jw.getComponent(i, c); }
    }
    const list = m.skeleton.bones;
    const bones = list.map((b, i) => ({ name: b.name, parent: list.indexOf(b.parent as THREE.Bone), at: new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert()) }));
    const input = { positions, index: g.index?.array ?? Uint32Array.from({ length: pos.count }, (_, i) => i), joints, weights, bones };
    let r = fixSkinWeights({ ...input, body: meshes.length === 1 ? bodyBesideArms(positions, input.index) : null });
    if (!r) {
      const c = fixCreatureWeights(input);
      if (c?.moved.size) {
        // mover juntas mexe no esqueleto todo: só quando ele move uma malha só
        const rig = meshes.length === 1 ? moveJoints(gltf, m, c.moved) : null;
        if (!rig) continue;
        rigs.push(rig); moved += c.moved.size;
      }
      r = c;
    }
    if (!r?.loosened) continue;
    loosened += r.loosened;
    found.push({ mesh: ref.meshes, primitive, joints: r.joints, weights: r.weights });
  }
  if (!found.length) return { file, loosened: 0, moved: 0 };
  return { file: new File([patchGlbSkins(buf, found, rigs)], file.name, { type: 'model/gltf-binary' }), loosened, moved };
}

/**
 * Encaixe humano que errou os ombros (armadura, ver armorFit): devolve o mesmo arquivo com as juntas no
 * lugar e a caixa do corpo, para o editor ligar a pele de novo com este esqueleto. null = o encaixe já estava bom.
 */
export async function refitHumanRig(file: File): Promise<{ file: File; box: number[] } | null> {
  const buf = await file.arrayBuffer();
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf.slice(0), '');
  gltf.scene.updateMatrixWorld(true);
  const meshes: THREE.SkinnedMesh[] = [];
  gltf.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh); });
  if (meshes.length !== 1) return null; // mover juntas mexe no esqueleto todo: só quando ele move uma malha só
  const m = meshes[0], pos = m.geometry.getAttribute('position'), positions = new Float32Array(pos.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(positions, i * 3);
  const at = new Map(m.skeleton.bones.map((b, i) => [b.name, new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert())]));
  const fit = refitArmor(positions, at, m.geometry.index?.array ?? Uint32Array.from({ length: pos.count }, (_, i) => i));
  if (!fit) return null;
  const moved = new Map<number, THREE.Vector3>();
  m.skeleton.bones.forEach((b, i) => { const to = fit.get(b.name); if (to) moved.set(i, to); });
  const rig = moveJoints(gltf, m, moved);
  if (!rig) return null;
  const box = new THREE.Box3().setFromArray(positions);
  return { file: new File([patchGlbSkins(buf, [], [rig])], file.name, { type: 'model/gltf-binary' }), box: [...box.min.toArray(), ...box.max.toArray()] };
}
