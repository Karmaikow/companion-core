/**
 * O Labirinto Prismático e as estruturas dos arredores de Áster (traçado em shared/rules/outskirts.ts). Cada modelo é uma
 * malha instanciada e só as cópias que a câmera vê vão para a placa.
 */
import { Suspense, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { LABYRINTH_BARRIERS, LABYRINTH_PILLARS, LABYRINTH_WALLS, OUTPOSTS, OUTPOST_LIST, outskirtsHeight, outskirtsSolids, type OutpostKind } from '@rules';
import { AssetBoundary } from './Biome';
import { fitTextures } from './fitTextures';
import { cameraFrustum, cullInstances, type CullSphere } from './instanceCulling';
import { addCameraSolid } from './cameraSolids';
import { colliders, companionFocus } from './world';

/** uma cópia; `sx`, `sy`, `sz` são o tamanho final em metros quando `fit`, senão `sy` é a altura e a proporção fica */
interface Copy { x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number }
const urlOf = (name: string) => '/assets/guerra/' + name + '.glb';

/** altura que sobra de uma parede que está tapando o Companion, e quão depressa ela desce e sobe (por segundo) */
const SUNK = 0.16, SINK_SPEED = 7, NEAR = 26;
const from = new THREE.Vector3(), to = new THREE.Vector3(), hit = new THREE.Vector3(), ray = new THREE.Ray(), low = new THREE.Matrix4();

/**
 * Os modelos saem do preparo centrados em x e z, com o pé em y = 0 (scripts/preparar-estrutura.mjs). `view`: o que a peça
 * faz quando fica entre a câmera e o Companion: `baixa` abaixa (paredes), `desvia` empurra a câmera (construções).
 */
function Copies({ name, copies, high, fit = false, view }: { name: string; copies: readonly Copy[]; high: boolean; fit?: boolean; view?: 'baixa' | 'desvia' }) {
  const { scene } = useGLTF(urlOf(name));
  const S = useMemo(() => {
    fitTextures(scene, high ? 1024 : 512); scene.updateWorldMatrix(true, true);
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [], box = new THREE.Box3();
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox!);
      parts.push({ geo, mat: m.material as THREE.Material });
    });
    const size = box.getSize(new THREE.Vector3()), ball = box.getBoundingSphere(new THREE.Sphere()), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    const all = copies.map((c) => {
      const k = c.sy / size.y, s = fit ? new THREE.Vector3(c.sx / size.x, k, c.sz / size.z) : new THREE.Vector3(k, k, k);
      return new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y, c.z), q.setFromAxisAngle(up, c.rot), s);
    });
    const attr = new THREE.InstancedBufferAttribute(new Float32Array(copies.length * 16), 16); attr.setUsage(THREE.DynamicDrawUsage);
    const group = new THREE.Group(), meshes = parts.map((p) => {
      const m = new THREE.InstancedMesh(p.geo, p.mat, copies.length); m.instanceMatrix = attr; m.count = 0;
      m.castShadow = high; m.receiveShadow = true; m.frustumCulled = false; m.raycast = () => {}; group.add(m); return m;
    });
    // folga para a sombra de uma peça logo fora da tela
    const spheres: CullSphere[] = all.map((a) => { const s = ball.clone().applyMatrix4(a); return { x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius * (high ? 1.8 : 1.1) }; });
    // um pouco mais comprida, para a vizinha também abaixar no encontro das duas; não mais grossa: quem encosta
    // numa parede à frente entraria na caixa e ela abaixaria como se desse para passar
    const sight = box.clone().expandByVector(new THREE.Vector3(size.x * 0.25, 0, 0));
    return { group, meshes, parts, all, attr, spheres, sight, inv: all.map((a) => a.clone().invert()), k: new Float32Array(all.length).fill(1), vis: [] as number[], last: [] as number[] };
  }, [scene, copies, high, fit]);
  useEffect(() => () => { S.meshes.forEach((m) => m.dispose()); S.parts.forEach((p) => p.geo.dispose()); }, [S]);
  useEffect(() => {
    if (view !== 'desvia') return;
    const mat = new THREE.MeshBasicMaterial();
    const off = S.all.map((a, i) => { const o = new THREE.Group(); o.applyMatrix4(a); for (const p of S.parts) o.add(new THREE.Mesh(p.geo, mat)); return addCameraSolid('estrutura-' + name + i, o); });
    return () => { off.forEach((f) => f()); mat.dispose(); };
  }, [S, view, name]);
  const fr = useMemo(() => ({ f: new THREE.Frustum(), m: new THREE.Matrix4() }), []);
  useFrame(({ camera }, dt) => {
    const n = cullInstances(S.spheres, cameraFrustum(camera, fr.f, fr.m), S.vis);
    let same = n === S.last.length;
    for (let i = 0; same && i < n; i++) same = S.vis[i] === S.last[i];
    if (view === 'baixa') for (let i = 0; i < n; i++) {
      const id = S.vis[i], c = copies[id]; let goal = 1;
      if (Math.hypot(c.x - companionFocus.x, c.z - companionFocus.z) < NEAR) {
        from.copy(companionFocus); from.y += 0.9; from.applyMatrix4(S.inv[id]); to.copy(camera.position).applyMatrix4(S.inv[id]);
        ray.set(from, to.clone().sub(from).normalize());
        if (ray.intersectBox(S.sight, hit) && hit.distanceTo(from) < to.distanceTo(from)) goal = SUNK;
      }
      if (S.k[id] === goal) continue;
      const k = S.k[id] + (goal - S.k[id]) * Math.min(1, dt * SINK_SPEED);
      S.k[id] = Math.abs(k - goal) < 0.01 ? goal : k; same = false;
    }
    if (same) return;
    S.last.length = n;
    for (let i = 0; i < n; i++) { S.last[i] = S.vis[i]; low.copy(S.all[S.vis[i]]); const k = S.k[S.vis[i]], e = low.elements; e[4] *= k; e[5] *= k; e[6] *= k; low.toArray(S.attr.array, i * 16); }
    S.attr.needsUpdate = true;
    for (const m of S.meshes) { m.count = n; m.visible = n > 0; }
  });
  return <primitive object={S.group} />;
}

/** o ponto mais baixo do chão sob a peça: no relevo, ela afunda um pouco em vez de flutuar */
const footY = (x: number, z: number, r: number) => Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => outskirtsHeight(x + a, z + b))) - 0.05;
const WALL_H = 3.1, WALL_D = 1.15;

function layoutOf(war: boolean) {
  const line = (list: readonly { x: number; z: number; len: number; rot: number }[], h: number): Copy[] =>
    list.map((w) => ({ x: w.x, y: footY(w.x, w.z, 1), z: w.z, rot: w.rot, sx: w.len + 0.16, sy: h, sz: WALL_D }));
  const kinds = new Map<OutpostKind, Copy[]>();
  for (const o of OUTPOST_LIST) {
    if (o.war && !war) continue;
    const s = OUTPOSTS[o.kind], list = kinds.get(o.kind) ?? [];
    list.push({ x: o.x, y: footY(o.x, o.z, Math.min(s.w, s.d) / 2), z: o.z, rot: o.rot, sx: s.w, sy: s.h, sz: s.d }); kinds.set(o.kind, list);
  }
  return {
    walls: line(LABYRINTH_WALLS, WALL_H), barriers: war ? line(LABYRINTH_BARRIERS.flatMap((b) => [-1, 0, 1].map((k) => ({ ...b, x: b.x + Math.cos(b.rot) * k * b.len / 3, z: b.z - Math.sin(b.rot) * k * b.len / 3, len: b.len / 3 + 0.35 }))), 4) : [],
    pillars: LABYRINTH_PILLARS.map((p): Copy => ({ x: p.x, y: footY(p.x, p.z, 0.6), z: p.z, rot: 0, sx: 0, sy: 4.3, sz: 0 })),
    kinds: [...kinds],
  };
}

/** Véu de energia sobre as barreiras: uma malha só, mais forte embaixo, sumindo para cima. */
function BarrierVeil() {
  const veil = useMemo(() => {
    const pos: number[] = [], a: number[] = [], idx: number[] = [];
    LABYRINTH_BARRIERS.forEach((b, i) => {
      const y = outskirtsHeight(b.x, b.z), cx = Math.cos(b.rot) * b.len / 2, cz = -Math.sin(b.rot) * b.len / 2;
      for (const s of [-1, 1]) for (const h of [0, 5]) { pos.push(b.x + cx * s, y + h, b.z + cz * s); a.push(...(h ? [0, 0, 0] : [0.07, 0.24, 0.55])); }
      const k = i * 4; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    });
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(a, 3)); geo.setIndex(idx); geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    mesh.raycast = () => {}; return mesh;
  }, []);
  useEffect(() => () => { veil.geometry.dispose(); veil.material.dispose(); }, [veil]);
  useFrame((st) => { veil.material.opacity = 0.8 + Math.sin(st.clock.elapsedTime * 2.2) * 0.2; });
  return <primitive object={veil} />;
}

/** `war`: as barreiras fecham as avenidas e as fendas da horda se abrem nos Campos. */
export function Outposts({ high, war = false }: { high: boolean; war?: boolean }) {
  const L = useMemo(() => layoutOf(war), [war]);
  useEffect(() => { colliders.set('aster-estruturas', outskirtsSolids(war)); return () => { colliders.delete('aster-estruturas'); }; }, [war]);
  // cada modelo entra quando chega: um que falhe não derruba os outros
  const part = (name: string, copies: readonly Copy[], view?: 'baixa' | 'desvia', fit = false) => copies.length > 0 && (
    <AssetBoundary key={name}><Suspense fallback={null}><Copies name={name} copies={copies} high={high} fit={fit} view={view} /></Suspense></AssetBoundary>
  );
  return <>{part('parede', L.walls, 'baixa', true)}{part('pilar', L.pillars, 'baixa')}{part('barreira', L.barriers, 'baixa', true)}{war && <BarrierVeil />}{L.kinds.map(([k, list]) => part(k, list, k === 'parapeito' || k === 'marco' ? undefined : 'desvia'))}</>;
}
