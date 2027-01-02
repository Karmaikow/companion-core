/**
 * Caudas de raposa como módulo à parte do corpo (GDD do Alto Comando, 7.2): um arquivo com UMA cauda e o jogo cria as
 * outras, em leque atrás do quadril. Muda `count` (1 a 9) e a nova brota com um brilho, enquanto as outras abrem espaço.
 * Um desenho só para todas; o balanço é feito na placa.
 */
import * as THREE from 'three';
import { MAX_TAILS } from '@rules';
import { loadCompanionGltf } from './companionGltf';

interface TailModel { geometry: THREE.BufferGeometry; material: THREE.Material; time: { value: number } }
const models = new Map<string, Promise<TailModel | null>>();

/** A cauda de pé, com 1 m, a raiz afinada e na origem, a ponta virada para −X. */
async function load(url: string): Promise<TailModel | null> {
  const { scene } = await loadCompanionGltf(url);
  let mesh: THREE.Mesh | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
  if (!mesh) return null;
  const src = mesh as THREE.Mesh, g = new THREE.BufferGeometry(), from = src.geometry;
  g.setIndex(from.index);
  // cópia em números comuns: o arquivo pode vir em inteiros compactados
  const p = from.attributes.position, pos = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(src.matrixWorld).toArray(pos, i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (from.attributes.uv) g.setAttribute('uv', from.attributes.uv);
  g.computeBoundingBox();
  const b = g.boundingBox!, h = b.max.y - b.min.y;
  let cx = 0, cz = 0, n = 0;
  for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < b.min.y + h * 0.12) { cx += pos[i]; cz += pos[i + 2]; n++; }
  cx /= Math.max(1, n); cz /= Math.max(1, n);
  for (let i = 0; i < pos.length; i += 3) {
    const y = (pos[i + 1] - b.min.y) / h, thin = 0.3 + 0.7 * THREE.MathUtils.smoothstep(y, 0, 0.42);
    pos[i] = ((pos[i] - cx) / h) * thin; pos[i + 1] = y; pos[i + 2] = ((pos[i + 2] - cz) / h) * thin;
  }
  g.computeVertexNormals();
  const time = { value: 0 }, old = (Array.isArray(src.material) ? src.material[0] : src.material) as THREE.MeshStandardMaterial;
  const m = new THREE.MeshLambertMaterial({ map: old.map, color: old.color });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTailT = time;
    s.vertexShader = 'uniform float uTailT; attribute vec2 aTail; varying float vTail;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float tb = transformed.y * transformed.y; vTail = aTail.y;
      transformed.x += sin(uTailT * 1.7 + aTail.x - transformed.y * 2.6) * 0.11 * tb;
      transformed.z += sin(uTailT * 1.25 + aTail.x * 1.7 - transformed.y * 2.0) * 0.08 * tb;`);
    s.fragmentShader = 'varying float vTail;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.62, 0.25, 1.0) * vTail;');
  };
  m.customProgramCacheKey = () => 'caudas';
  return { geometry: g, material: m, time };
}

const E = new THREE.Euler(), FAN = new THREE.Quaternion(), LEAN = new THREE.Quaternion(), TURN = new THREE.Quaternion(), M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3();

/** Ângulo (rad) de cada cauda no leque, da direita para a esquerda. */
export function tailFan(n: number): number[] {
  const step = n < 2 ? 0 : Math.min(0.46, 2.75 / (n - 1));
  return Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * step);
}

export class FoxTails extends THREE.Group {
  /** quantas mostrar (1 a 9) */
  count = 1;
  private mesh: THREE.InstancedMesh | null = null;
  private list: { a: number; grow: number; glow: number; phase: number }[] = [];
  private last = 0; private gone = false;
  constructor(readonly url: string, readonly size: number) {
    super();
    this.name = 'caudas';
    let p = models.get(url);
    if (!p) { p = load(url).catch(() => null); models.set(url, p); void p.then((m) => { if (!m) models.delete(url); }); }
    void p.then((m) => { if (m && !this.gone) this.build(m); });
  }
  private build(m: TailModel) {
    const g = new THREE.BufferGeometry(); g.setIndex(m.geometry.index);
    for (const [k, a] of Object.entries(m.geometry.attributes)) g.setAttribute(k, a);
    g.setAttribute('aTail', new THREE.InstancedBufferAttribute(new Float32Array(MAX_TAILS * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const mesh = new THREE.InstancedMesh(g, m.material, MAX_TAILS);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = false; mesh.raycast = () => {};
    mesh.onBeforeRender = () => { const now = performance.now() / 1000; m.time.value = now % 3600; this.step(Math.min(0.1, now - this.last)); this.last = now; };
    this.mesh = mesh; this.last = performance.now() / 1000;
    this.step(0); for (const t of this.list) { t.grow = 1; t.glow = 0; } this.step(0);
    this.add(mesh);
  }
  /** Avança o leque `dt` s; chamado sozinho a cada desenho. */
  step(dt: number) {
    const want = Math.max(1, Math.min(MAX_TAILS, Math.round(this.count))), l = this.list;
    // a nova entra numa ponta do leque, uma vez de cada lado
    while (l.length < want) { const t = { a: 0, grow: 0, glow: 1, phase: l.length * 2.4 }, left = l.length % 2 === 1; t.a = l.length ? (left ? l[l.length - 1].a : l[0].a) : 0; if (left) l.push(t); else l.unshift(t); }
    while (l.length > want) if (l.length % 2 === 0) l.pop(); else l.shift();
    if (!this.mesh) return;
    const fan = tailFan(l.length), info = this.mesh.geometry.attributes.aTail as THREE.InstancedBufferAttribute, k = 1 - Math.exp(-dt * 3);
    l.forEach((t, i) => {
      t.a += (fan[i] - t.a) * (t.grow === 1 && dt === 0 ? 1 : k); t.grow = Math.min(1, t.grow + dt / 1.4); t.glow = Math.max(0, t.glow - dt / 2.2);
      const g = t.grow * (1 + 0.35 * Math.sin(t.grow * Math.PI)), side = Math.max(-1, Math.min(1, t.a / 0.5));
      // deitada para trás; as do meio curvam para cima e as dos lados para fora
      FAN.setFromEuler(E.set(0, 0, -t.a)); LEAN.setFromEuler(E.set(-(0.95 - 0.35 * Math.min(1, Math.abs(t.a))), 0, 0)); TURN.setFromEuler(E.set(0, Math.PI / 2 * (1 + side), 0));
      const size = this.size * (1 - 0.14 * Math.abs(t.a) / 1.4) * Math.max(0.001, g);
      this.mesh!.setMatrixAt(i, M.compose(P.set(Math.sin(t.a) * 0.03, 0, -0.012 * (i % 2)), FAN.multiply(LEAN).multiply(TURN), S.setScalar(size)));
      info.setXY(i, t.phase, t.glow);
    });
    this.mesh.count = l.length; this.mesh.instanceMatrix.needsUpdate = true; info.needsUpdate = true;
  }
  dispose() { this.gone = true; this.mesh?.dispose(); this.mesh = null; this.clear(); }
}
