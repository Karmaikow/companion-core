/**
 * Multidão: muitos corpos animados do mesmo modelo num desenho só (a guerra, a praça cheia).
 *
 * Um corpo comum custa um desenho próprio, um esqueleto calculado a cada quadro e todos os triângulos do modelo. Aqui,
 * de cada modelo saem uma vez: uma malha simplificada (~TRIS triângulos) e uma textura com a posição dos ossos em cada
 * amostra de cada animação. A placa lê a textura e dobra todas as cópias sozinha; por quadro o código só manda, de cada
 * uma, onde está e em que ponto da animação. Sem sombra de verdade (mancha no chão) e sem troca suave entre animações:
 * é para quem está de longe. Quem está perto usa o corpo completo (walkerBody).
 */
import * as THREE from 'three';
import { CROWD_FPS, crowdFrame, type ClipRows } from './crowdMath';
import { releaseClone } from './fitTextures';
import { FoxTails } from './foxTails';
import { loadWalkerBody, type WalkerFiles } from './walkerBody';

/** Triângulos de cada corpo na multidão. */
const TRIS = 1800;

export interface CrowdMember {
  files: WalkerFiles;
  x: number; y: number; z: number; yaw: number;
  /** altura (m) */
  size: number;
  clip: string;
  /** tempo na animação (s); quem usa avança */
  t: number;
  show: boolean;
  /** quantas caudas mostrar (só quem leva `cauda`) */
  tails?: number;
}

interface Bake { parts: { geometry: THREE.BufferGeometry; material: THREE.Material }[]; clips: Map<string, ClipRows>; pose: THREE.DataTexture; walk: number; /** onde as caudas prendem, amostra por amostra */ tail: { url: string; size: number; at: Float32Array } | null }
const bakes = new Map<string, Promise<Bake>>();
const keyOf = (f: WalkerFiles) => f.url.split('?')[0] + '|' + f.anims.map((a) => a.url.split('?')[0]).join() + '|' + JSON.stringify(f.gear ?? []);
const breathe = () => new Promise((r) => setTimeout(r, 0));

/** Malha simplificada, com os ossos numerados na textura da multidão (`base` = primeiro osso desta malha). */
async function lowMesh(m: THREE.Mesh, base: number, share: number): Promise<THREE.BufferGeometry> {
  const { MeshoptSimplifier: S } = await import('meshoptimizer/simplifier');
  await S.ready;
  const g = m.geometry, pos = g.attributes.position, n = pos.count, P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = pos.getX(i); P[i * 3 + 1] = pos.getY(i); P[i * 3 + 2] = pos.getZ(i); }
  const idx = new Uint32Array(g.index ? g.index.count : n);
  for (let i = 0; i < idx.length; i++) idx[i] = g.index ? g.index.getX(i) : i;
  const want = Math.max(60, Math.round(TRIS * share)) * 3;
  const low = idx.length > want ? S.simplify(idx, P, 3, want, 0.08)[0] : idx;
  const map = new Map<number, number>(), from: number[] = [], out = new Uint32Array(low.length);
  for (let i = 0; i < low.length; i++) { let j = map.get(low[i]); if (j === undefined) { j = from.length; from.push(low[i]); map.set(low[i], j); } out[i] = j; }
  const k = from.length, o = new THREE.BufferGeometry(), skin = (m as THREE.SkinnedMesh).isSkinnedMesh;
  const nor = g.attributes.normal, uv = g.attributes.uv, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
  const A = { p: new Float32Array(k * 3), n: new Float32Array(k * 3), u: new Float32Array(k * 2), b: new Float32Array(k * 4), w: new Float32Array(k * 4) };
  from.forEach((v, i) => {
    A.p.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], i * 3);
    if (nor) A.n.set([nor.getX(v), nor.getY(v), nor.getZ(v)], i * 3);
    if (uv) A.u.set([uv.getX(v), uv.getY(v)], i * 2);
    if (!skin) { A.b.set([base, base, base, base], i * 4); A.w.set([1, 0, 0, 0], i * 4); return; }
    const w = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)], sum = w[0] + w[1] + w[2] + w[3] || 1;
    A.b.set([base + si.getX(v), base + si.getY(v), base + si.getZ(v), base + si.getW(v)], i * 4);
    A.w.set(w.map((x) => x / sum), i * 4);
  });
  o.setIndex(new THREE.BufferAttribute(out, 1));
  o.setAttribute('position', new THREE.BufferAttribute(A.p, 3)); o.setAttribute('uv', new THREE.BufferAttribute(A.u, 2));
  o.setAttribute('aBone', new THREE.BufferAttribute(A.b, 4)); o.setAttribute('aWeight', new THREE.BufferAttribute(A.w, 4));
  if (nor) o.setAttribute('normal', new THREE.BufferAttribute(A.n, 3)); else o.computeVertexNormals();
  return o;
}

/** O mesmo visual do material do modelo, com a dobra dos ossos lida da textura. */
function crowdMaterial(src: THREE.MeshStandardMaterial, pose: THREE.DataTexture): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ map: src.map, color: src.color, emissive: src.emissive, emissiveMap: src.emissiveMap, side: src.side, alphaTest: src.alphaTest, transparent: src.transparent, vertexColors: false });
  if (src.emissive) m.emissiveIntensity = src.emissiveIntensity ?? 1;
  m.onBeforeCompile = (s) => {
    s.uniforms.uPose = { value: pose };
    s.vertexShader = `uniform highp sampler2D uPose; attribute vec4 aBone; attribute vec4 aWeight; attribute vec3 aFrame;
      mat4 cBone(float b, float r) { int x = int(b + 0.5) * 3, y = int(r + 0.5);
        vec4 a = texelFetch(uPose, ivec2(x, y), 0), c = texelFetch(uPose, ivec2(x + 1, y), 0), d = texelFetch(uPose, ivec2(x + 2, y), 0);
        return transpose(mat4(a, c, d, vec4(0.0, 0.0, 0.0, 1.0))); }
      mat4 cPose(float r) { return aWeight.x * cBone(aBone.x, r) + aWeight.y * cBone(aBone.y, r) + aWeight.z * cBone(aBone.z, r) + aWeight.w * cBone(aBone.w, r); }
    ` + s.vertexShader
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        mat4 crowdM = cPose(aFrame.x) * (1.0 - aFrame.z) + cPose(aFrame.y) * aFrame.z;
        objectNormal = mat3(crowdM) * objectNormal;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = (crowdM * vec4(transformed, 1.0)).xyz;');
  };
  m.customProgramCacheKey = () => 'multidao';
  return m;
}

async function bake(files: WalkerFiles, kinds: readonly string[]): Promise<Bake> {
  const body = await loadWalkerBody(files, kinds), root = body.model;
  try {
    const meshes: THREE.Mesh[] = [];
    root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh && m.geometry?.attributes.position) meshes.push(m); });
    const size = (m: THREE.Mesh) => (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, all = meshes.reduce((s, m) => s + size(m), 0);
    const bases: number[] = []; let bones = 0;
    for (const m of meshes) { bases.push(bones); bones += (m as THREE.SkinnedMesh).isSkinnedMesh ? (m as THREE.SkinnedMesh).skeleton.bones.length : 1; }
    // cada clipe, amostra por amostra; modelo sem animação: uma amostra só
    const clips = new Map<string, ClipRows>(), rows: [THREE.AnimationAction | null, number][] = [];
    for (const [k, a] of body.actions) {
      const seconds = Math.max(0.1, a.getClip().duration), frames = a.timeScale === 0 ? 1 : Math.max(2, Math.round(seconds * CROWD_FPS));
      clips.set(k, { start: rows.length, frames, seconds });
      for (let i = 0; i < frames; i++) rows.push([a, (i / frames) * seconds]);
    }
    if (!rows.length) { clips.set('idle', { start: 0, frames: 1, seconds: 1 }); rows.push([null, 0]); }
    const W = bones * 3, data = new Float32Array(W * rows.length * 4), M = new THREE.Matrix4(), B = new THREE.Matrix4();
    const tuft = root.getObjectByName('caudas') as FoxTails | undefined, at = tuft ? new Float32Array(rows.length * 16) : null;
    let last: THREE.AnimationAction | null = null, t0 = performance.now();
    for (let r = 0; r < rows.length; r++) {
      const [a, t] = rows[r];
      if (a) {
        if (a !== last) { body.mixer.stopAllAction(); a.reset().play(); last = a; }
        a.paused = false; a.time = t; body.mixer.update(0);
      }
      root.updateMatrixWorld(true);
      if (tuft) tuft.matrixWorld.toArray(at!, r * 16);
      meshes.forEach((m, k) => {
        const sk = m as THREE.SkinnedMesh, n = sk.isSkinnedMesh ? sk.skeleton.bones.length : 1;
        for (let b = 0; b < n; b++) {
          if (sk.isSkinnedMesh && sk.skeleton.bones[b]) M.copy(m.matrixWorld).multiply(sk.bindMatrixInverse).multiply(B.multiplyMatrices(sk.skeleton.bones[b].matrixWorld, sk.skeleton.boneInverses[b])).multiply(sk.bindMatrix);
          else M.copy(m.matrixWorld);
          const e = M.elements, at = (r * W + (bases[k] + b) * 3) * 4;
          for (let row = 0; row < 3; row++) for (let c = 0; c < 4; c++) data[at + row * 4 + c] = e[c * 4 + row];
        }
      });
      if (performance.now() - t0 > 6) { await breathe(); t0 = performance.now(); }
    }
    const pose = new THREE.DataTexture(data, W, rows.length, THREE.RGBAFormat, THREE.FloatType);
    pose.needsUpdate = true;
    const parts: Bake['parts'] = [];
    for (let i = 0; i < meshes.length; i++) {
      const mat = meshes[i].material;
      parts.push({ geometry: await lowMesh(meshes[i], bases[i], size(meshes[i]) / all), material: crowdMaterial((Array.isArray(mat) ? mat[0] : mat) as THREE.MeshStandardMaterial, pose) });
      await breathe();
    }
    return { parts, clips, pose, walk: body.walk, tail: tuft ? { url: tuft.url, size: tuft.size, at: at! } : null };
  } finally { body.mixer.stopAllAction(); releaseClone(root); }
}

/** Uma tropa: todas as cópias de um modelo. */
class Troop {
  readonly group = new THREE.Group();
  ready: Bake | null = null;
  private meshes: THREE.InstancedMesh[] = [];
  private frame = new THREE.InstancedBufferAttribute(new Float32Array(0), 3);
  private cap = 0;
  constructor(files: WalkerFiles, kinds: readonly string[]) {
    const key = keyOf(files);
    let p = bakes.get(key);
    if (!p) { p = bake(files, kinds); bakes.set(key, p); p.catch(() => bakes.delete(key)); }
    p.then((b) => { this.ready = b; }, () => { /* arquivo fora do ar: a tropa não aparece */ });
  }
  private grow(n: number) {
    this.clear();
    this.cap = Math.max(16, Math.ceil(n * 1.5));
    this.frame = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
    for (const p of this.ready!.parts) {
      // a malha é dividida entre as cenas; o quadro da animação é desta tropa
      const g = new THREE.BufferGeometry(); g.setIndex(p.geometry.index);
      for (const [k, a] of Object.entries(p.geometry.attributes)) g.setAttribute(k, a);
      g.setAttribute('aFrame', this.frame);
      const m = new THREE.InstancedMesh(g, p.material, this.cap);
      if (this.meshes.length) m.instanceMatrix = this.meshes[0].instanceMatrix; else m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.raycast = () => {}; m.receiveShadow = true;
      this.meshes.push(m); this.group.add(m);
    }
  }
  draw(list: CrowdMember[]) {
    if (!this.ready) return;
    if (list.length > this.cap) this.grow(list.length);
    for (let i = 0; i < list.length; i++) {
      const o = list[i], c = this.ready.clips.get(o.clip) ?? this.ready.clips.get('idle') ?? this.ready.clips.values().next().value!;
      MAT.compose(POS.set(o.x, o.y, o.z), ROT.setFromAxisAngle(UP, o.yaw), SCL.setScalar(o.size));
      this.meshes[0].setMatrixAt(i, MAT);
      const f = crowdFrame(c, o.t); this.frame.setXYZ(i, f[0], f[1], f[2]);
    }
    for (const m of this.meshes) { m.count = list.length; m.visible = list.length > 0; }
    if (!list.length) return;
    for (const a of [this.meshes[0].instanceMatrix, this.frame]) { a.clearUpdateRanges(); a.addUpdateRange(0, list.length * a.itemSize); a.needsUpdate = true; }
  }
  /** Onde as caudas deste membro prendem agora; null se ele não tem. */
  tail(m: CrowdMember, out: THREE.Matrix4) {
    const b = this.ready, t = b?.tail; if (!b || !t) return null;
    const c = b.clips.get(m.clip) ?? b.clips.get('idle') ?? b.clips.values().next().value!, f = crowdFrame(c, m.t), e = HIP.elements;
    for (let i = 0; i < 16; i++) e[i] = t.at[f[0] * 16 + i] * (1 - f[2]) + t.at[f[1] * 16 + i] * f[2];
    out.compose(POS.set(m.x, m.y, m.z), ROT.setFromAxisAngle(UP, m.yaw), SCL.setScalar(m.size)).multiply(HIP);
    return t;
  }
  clear() { for (const m of this.meshes) { this.group.remove(m); m.geometry.dispose(); m.dispose(); } this.meshes = []; this.cap = 0; }
}
const HIP = new THREE.Matrix4(), MAT = new THREE.Matrix4(), POS = new THREE.Vector3(), ROT = new THREE.Quaternion(), SCL = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), BALL = new THREE.Sphere();

/** Todas as tropas de uma cena. `update` a cada quadro, com quem existe; fora da tela não vai para a placa. */
export class Crowd {
  readonly group = new THREE.Group();
  private troops = new Map<string, { troop: Troop; list: CrowdMember[] }>();
  private blob: THREE.InstancedMesh | null = null;
  private tails = new Map<CrowdMember, FoxTails>();
  constructor(private kinds: readonly string[]) {}
  private of(files: WalkerFiles) {
    const k = keyOf(files);
    let t = this.troops.get(k);
    if (!t) { t = { troop: new Troop(files, this.kinds), list: [] }; this.troops.set(k, t); this.group.add(t.troop.group); }
    return t;
  }
  /** O modelo já dá para desenhar em tropa? (pede, se ainda não pediu) */
  ready(files: WalkerFiles) { return !!this.of(files).troop.ready; }
  /** duração de um clipe (s) e se o modelo o tem; antes de carregar, 0,6 s e não */
  seconds(files: WalkerFiles, clip: string) { return this.of(files).troop.ready?.clips.get(clip)?.seconds ?? 0.6; }
  has(files: WalkerFiles, clip: string) { return !!this.of(files).troop.ready?.clips.has(clip); }
  /** m/s em que o andar não patina, por metro de altura */
  walk(files: WalkerFiles) { return this.of(files).troop.ready?.walk ?? 0.7; }
  update(members: Iterable<CrowdMember>, frustum: THREE.Frustum) {
    for (const t of this.troops.values()) t.list.length = 0;
    const seen: CrowdMember[] = [];
    for (const m of members) {
      if (!m.show) continue;
      BALL.center.set(m.x, m.y + m.size / 2, m.z); BALL.radius = m.size * 1.2;
      const t = this.of(m.files);
      if (frustum.intersectsSphere(BALL) && t.troop.ready) { t.list.push(m); seen.push(m); }
    }
    for (const t of this.troops.values()) t.troop.draw(t.list);
    this.shade(seen);
    for (const t of this.tails.values()) t.visible = false;
    for (const m of seen) {
      let t = this.tails.get(m); const on = this.of(m.files).troop.tail(m, MAT);
      if (!on) continue;
      if (!t) { t = new FoxTails(on.url, on.size); t.matrixAutoUpdate = false; this.tails.set(m, t); this.group.add(t); }
      t.visible = true; t.count = m.tails ?? 1; t.matrix.copy(MAT); t.matrixWorldNeedsUpdate = true;
    }
  }
  /** a mancha no chão de todos, num desenho só */
  private shade(list: CrowdMember[]) {
    if (!this.blob || this.blob.instanceMatrix.count < list.length) {
      if (!list.length) return;
      if (this.blob) { this.group.remove(this.blob); this.blob.geometry.dispose(); (this.blob.material as THREE.Material).dispose(); this.blob.dispose(); }
      this.blob = new THREE.InstancedMesh(new THREE.CircleGeometry(0.36, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: 0.18, depthWrite: false }), Math.ceil(list.length * 1.5) + 8);
      this.blob.frustumCulled = false; this.blob.raycast = () => {}; this.blob.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(this.blob);
    }
    list.forEach((m, i) => this.blob!.setMatrixAt(i, MAT.compose(POS.set(m.x, m.y + 0.02, m.z), ROT.identity(), SCL.setScalar(m.size))));
    this.blob.count = list.length; this.blob.visible = list.length > 0; this.blob.instanceMatrix.needsUpdate = true;
  }
  /** A cena acabou: solta as cópias (a malha e a textura de cada modelo ficam para a próxima). */
  dispose() {
    for (const t of this.troops.values()) t.troop.clear();
    if (this.blob) { this.blob.geometry.dispose(); (this.blob.material as THREE.Material).dispose(); this.blob.dispose(); }
    for (const t of this.tails.values()) t.dispose();
    this.tails.clear(); this.troops.clear(); this.group.clear();
  }
}
