/**
 * Conserto da pele do rig automático. O Mesh2Motion liga cada ponto da malha ao osso mais próximo: cabelo comprido,
 * saia, capa e mangas largas acabam presos ao braço, à mão ou à perna que passa perto, e esticam quando o membro mexe.
 * Aqui o ponto longe demais do membro solta dele e passa para o tronco ou a cabeça (pela altura no corpo), e os
 * pesos em volta do que soltou são suavizados pela malha, para não abrir um degrau. Corpo sem nada solto não muda.
 *
 * Só pesos e índices de osso mudam: malha, textura, esqueleto e animações ficam como estavam.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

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
}

type Weights = Map<number, number>;

/** Pesos novos, ou `null` se o esqueleto não é o humano do Mesh2Motion. `loosened` = pontos que soltaram de um membro. */
export function fixSkinWeights({ positions, index, joints, weights, bones }: SkinInput): { joints: Uint16Array; weights: Float32Array; loosened: number } | null {
  const id = new Map(bones.map((b, i) => [b.name, i]));
  const at = (name: string) => bones[id.get(name) ?? -1]?.at;
  if (![...TRUNK, 'foot_l', 'hand_l', 'hand_r'].every((n) => id.has(n))) return null;
  const head = at('head')!, tall = head.distanceTo(at('foot_l')!);
  const up = head.clone().sub(at('pelvis')!).normalize();
  const n = positions.length / 3;

  // membro → trecho (osso até a próxima junta) e alcance
  const limbs = new Map<number, { line: THREE.Line3; reach: number }>();
  bones.forEach((b, i) => {
    const m = /^([a-z]+)(_\d+)?_([lr])$/.exec(b.name);
    if (!m || !(m[1] in REACH)) return;
    const next = m[2] ? `${m[1]}_${String(Number(m[2].slice(1)) + 1).padStart(2, '0')}_${m[3]}` : `${NEXT[m[1]]}_${m[3]}`;
    limbs.set(i, { line: new THREE.Line3(b.at, at(next) ?? b.at), reach: REACH[m[1]] * tall });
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
    for (let c = 0; c < 4; c++) {
      const bone = joints[i * 4 + c], x = weights[i * 4 + c], limb = limbs.get(bone);
      if (!(x > 0)) continue;
      const far = limb && (limb.line.distanceSq() > 0 ? limb.line.closestPointToPoint(p, true, near) : near.copy(limb.line.start)).distanceTo(p) > limb.reach;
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
}

/** Troca os pesos dentro do .GLB sem tocar no resto do arquivo: no mesmo lugar ou, se estavam comprimidos, no fim. */
export function patchGlbSkins(glb: ArrayBuffer, skins: { mesh: number; primitive: number; joints: Uint16Array; weights: Float32Array }[]): ArrayBuffer {
  const dv = new DataView(glb), jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(glb, 20, jsonLen))) as GltfJson;
  const binAt = 20 + jsonLen;
  const bin = new Uint8Array(glb, binAt + 8, Math.min(dv.getUint32(binAt, true), glb.byteLength - binAt - 8)).slice();
  const parts: Uint8Array[] = [bin];
  let len = bin.length;
  const place = (index: number, data: Uint16Array | Float32Array, componentType: number) => {
    const acc = json.accessors[index] ?? {}, view = json.bufferViews[acc.bufferView as number];
    if (view && !view.extensions && !acc.sparse && (view.buffer ?? 0) === 0 && acc.componentType === componentType) {
      const item = data.BYTES_PER_ELEMENT * 4, stride = (view.byteStride as number) ?? item;
      const from = ((view.byteOffset as number) ?? 0) + ((acc.byteOffset as number) ?? 0), src = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      for (let i = 0; i * item < src.length; i++) bin.set(src.subarray(i * item, (i + 1) * item), from + i * stride);
      delete acc.min; delete acc.max;
      return index;
    }
    const pad = (4 - (len % 4)) % 4;
    if (pad) { parts.push(new Uint8Array(pad)); len += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: len, byteLength: data.byteLength, target: 34962 });
    json.accessors.push({ bufferView: json.bufferViews.length - 1, componentType, count: data.length / 4, type: 'VEC4' });
    parts.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    len += data.byteLength;
    return json.accessors.length - 1;
  };
  for (const s of skins) {
    const attributes = json.meshes[s.mesh].primitives[s.primitive].attributes;
    attributes.JOINTS_0 = place(attributes.JOINTS_0, s.joints, 5123);
    attributes.WEIGHTS_0 = place(attributes.WEIGHTS_0, s.weights, 5126);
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

/** Conserta o .GLB riggado. Sem esqueleto humano conhecido ou sem nada preso errado, devolve o mesmo arquivo com `loosened: 0`. */
export async function fixRigSkin(file: File): Promise<{ file: File; loosened: number }> {
  const buf = await file.arrayBuffer();
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.parseAsync(buf.slice(0), '');
  const found: Parameters<typeof patchGlbSkins>[1] = [];
  let loosened = 0;
  const done = new Set<string>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const ref = gltf.parser.associations.get(m) as { meshes?: number; primitives?: number } | undefined;
    if (ref?.meshes === undefined) return;
    const primitive = ref.primitives ?? 0, key = `${ref.meshes}/${primitive}`;
    if (done.has(key)) return;
    done.add(key);
    const g = m.geometry, pos = g.getAttribute('position'), ji = g.getAttribute('skinIndex'), jw = g.getAttribute('skinWeight');
    if (!pos || !ji || !jw) return;
    const v = new THREE.Vector3(), positions = new Float32Array(pos.count * 3), joints = new Uint16Array(pos.count * 4), weights = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix).toArray(positions, i * 3);
      for (let c = 0; c < 4; c++) { joints[i * 4 + c] = ji.getComponent(i, c); weights[i * 4 + c] = jw.getComponent(i, c); }
    }
    const bones = m.skeleton.bones.map((b, i) => ({ name: b.name, at: new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert()) }));
    const r = fixSkinWeights({ positions, index: g.index?.array ?? Uint32Array.from({ length: pos.count }, (_, i) => i), joints, weights, bones });
    if (!r?.loosened) return;
    loosened += r.loosened;
    found.push({ mesh: ref.meshes, primitive, joints: r.joints, weights: r.weights });
  });
  if (!found.length) return { file, loosened: 0 };
  return { file: new File([patchGlbSkins(buf, found)], file.name, { type: 'model/gltf-binary' }), loosened };
}
