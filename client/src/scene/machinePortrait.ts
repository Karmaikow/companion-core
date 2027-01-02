/** Retratos das máquinas para os botões de encomenda: um desenho rápido fora da tela, que fecha a placa ao terminar. */
import * as THREE from 'three';
import type { Machine } from '@rules';
import { buildMachine } from './machineBody';

export function machinePortraits(list: readonly Machine[], px = 168): string[] {
  let r: THREE.WebGLRenderer;
  try { r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { return list.map(() => ''); }
  r.setSize(px, px, false);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20), sun = new THREE.DirectionalLight('#fff', 2.2);
  sun.position.set(3, 5, 4); scene.add(new THREE.HemisphereLight('#fff', '#556', 1.9), sun);
  cam.position.set(1.9, 1.9, 3.3); cam.lookAt(0, 0.72, 0);
  const out = list.map((m) => { const b = buildMachine(m); b.stage(1); b.glow(1); b.head.rotation.y = 0.15; scene.add(b.group); r.render(scene, cam); scene.remove(b.group); b.dispose(); return r.domElement.toDataURL(); });
  r.dispose(); r.forceContextLoss();
  return out;
}
