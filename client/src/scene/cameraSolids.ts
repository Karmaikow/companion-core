/**
 * O que pode tapar a câmera em Áster (prédios, muralha): um raio do Companion até a câmera contra as malhas de verdade,
 * com o mesmo BVH da colisão (meshField). Sem nada registrado (Refúgio, mundo aberto) não custa nada.
 */
import * as THREE from 'three';
import { bvhOf } from './meshField';

interface Part { bvh: ReturnType<typeof bvhOf>; m: THREE.Matrix4; inv: THREE.Matrix4; box: THREE.Box3 }
const solids = new Map<string, Part[]>();
const ray = new THREE.Ray(), local = new THREE.Ray(), pt = new THREE.Vector3(), dir = new THREE.Vector3();
const idle = () => new Promise<void>((r) => setTimeout(r, 0));

/** Registra a peça (já posicionada). O BVH de cada malha é feito entre os quadros. Devolve a função que retira. */
export function addCameraSolid(id: string, obj: THREE.Object3D): () => void {
  let alive = true;
  void (async () => {
    obj.updateWorldMatrix(true, true);
    const meshes: THREE.Mesh[] = [], parts: Part[] = [];
    obj.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && m.geometry?.attributes.position) meshes.push(m); });
    for (const m of meshes) {
      await idle(); if (!alive) return;
      const bvh = bvhOf(m.geometry);
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      parts.push({ bvh, m: m.matrixWorld.clone(), inv: m.matrixWorld.clone().invert(), box: m.geometry.boundingBox!.clone().applyMatrix4(m.matrixWorld) });
    }
    solids.set(id, parts);
  })();
  return () => { alive = false; solids.delete(id); };
}

/** Distância de `from` até a primeira parede no caminho de `to`, ou null com a visão livre. */
export function cameraHit(from: THREE.Vector3, to: THREE.Vector3): number | null {
  if (!solids.size) return null;
  const far = dir.subVectors(to, from).length(); if (far < 1e-3) return null;
  ray.set(from, dir.divideScalar(far));
  let best = Infinity;
  solids.forEach((parts) => {
    for (const p of parts) {
      if (!p.box.containsPoint(from) && (!ray.intersectBox(p.box, pt) || pt.distanceTo(from) > Math.min(far, best))) continue;
      const h = p.bvh.raycastFirst(local.copy(ray).applyMatrix4(p.inv), THREE.DoubleSide);
      if (h) best = Math.min(best, pt.copy(h.point).applyMatrix4(p.m).distanceTo(from));
    }
  });
  return best < far ? best : null;
}
