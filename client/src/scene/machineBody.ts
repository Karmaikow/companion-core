/**
 * O corpo das máquinas de engenharia, feito só de código a partir da ficha (shared/rules/machines.ts): cada escolha da
 * ficha é uma peça daqui. Metal trabalhado, cristal e runa acesa, nada de chaminé nem engrenagem exposta.
 *
 * As peças saem na ordem em que são montadas, e `stage(0..1)` mostra a obra: cada uma desce e encaixa, e as runas só
 * acendem no fim. Pronta, a máquina é fundida em duas malhas (a base e a cabeça, que gira) e mais as runas.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Machine, MachineFinish, MachinePurpose } from '@rules';

const METAL: Record<MachineFinish, { body: string; dark: string; trim: string }> = {
  prata: { body: '#c3ccda', dark: '#2c4688', trim: '#e0ab45' }, bronze: { body: '#c07a45', dark: '#5a3226', trim: '#f0c878' }, madeira: { body: '#946238', dark: '#3f4f6b', trim: '#d9a64a' },
};
const RUNE: Record<MachinePurpose, string> = { rajada: '#49b4ff', impacto: '#ffa52e', gelo: '#9df0ff' };
const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.35 });

type Spin = [number, number, number];
interface Piece { geo: THREE.BufferGeometry; head: boolean; rune: boolean }

/** Peças na ordem de montagem. A cabeça conta do próprio eixo de giro; a boca aponta para +Z. Altura total ~1,5. */
function pieces(m: Machine): { list: Piece[]; headY: number; muzzle: number } {
  const c = METAL[m.finish], list: Piece[] = [], w = m.wide, tower = m.chassis === 'torre', legs = m.base === 'patas';
  const add = (geo: THREE.BufferGeometry, color: string, at: Spin, o: { head?: boolean; rune?: boolean; rot?: Spin; scale?: Spin } = {}) => {
    const g = geo.index ? geo.toNonIndexed() : geo; if (g !== geo) geo.dispose();
    g.deleteAttribute('uv'); if (o.scale) g.scale(...o.scale);
    if (o.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...o.rot)));
    g.translate(...at); g.computeVertexNormals();
    const k = new THREE.Color(color), n = g.getAttribute('position').count, rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) k.toArray(rgb, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(rgb, 3)); list.push({ geo: g, head: !!o.head, rune: !!o.rune });
  };
  const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z), cyl = (a: number, b: number, h: number, n = 8) => new THREE.CylinderGeometry(a, b, h, n), ring = (r: number, t: number, n = 24) => new THREE.TorusGeometry(r, t, 6, n), gem = (r: number) => new THREE.OctahedronGeometry(r);
  const FLAT: Spin = [Math.PI / 2, 0, 0];

  // base
  const lift = legs ? 0.34 : 0.2;
  if (legs) {
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + i * Math.PI / 2, cx = Math.cos(a), sz = Math.sin(a), yaw = -a;
      add(box(0.36, 0.1, 0.13), c.body, [cx * 0.4 * w, lift + 0.1, sz * 0.4 * w], { rot: [0, yaw, 0.35] });
      add(box(0.1, 0.48, 0.1), c.dark, [cx * 0.6 * w, 0.2, sz * 0.6 * w], { rot: [0, yaw, 0.28] });
      add(new THREE.SphereGeometry(0.09, 10, 8), c.trim, [cx * 0.55 * w, lift + 0.09, sz * 0.55 * w]);
    }
    add(cyl(0.34 * w, 0.28 * w, 0.16), c.dark, [0, lift + 0.04, 0]);
  } else {
    add(cyl(0.56 * w, 0.64 * w, 0.14), '#9b9788', [0, 0.07, 0]);
    add(cyl(0.44 * w, 0.52 * w, 0.1), c.dark, [0, 0.18, 0]);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; add(box(0.16, 0.24, 0.2), c.body, [Math.cos(a) * 0.55 * w, 0.14, Math.sin(a) * 0.55 * w], { rot: [0, -a, -0.25] }); }
  }
  add(ring(0.42 * w, 0.03), c.trim, [0, lift + 0.05, 0], { rot: FLAT });

  // chassi
  const bodyH = (tower ? 0.6 : 0.3) * m.tall, top = lift + 0.06 + bodyH;
  if (tower) {
    add(cyl(0.24 * w, 0.37 * w, bodyH, 6), c.body, [0, lift + 0.06 + bodyH / 2, 0]);
    for (let i = 0; i < 3; i++) { const a = Math.PI / 6 + i * Math.PI * 2 / 3; add(box(0.07, bodyH * 1.02, 0.07), c.trim, [Math.cos(a) * 0.31 * w, lift + 0.06 + bodyH / 2, Math.sin(a) * 0.31 * w], { rot: [0, -a, 0.2] }); }
  } else {
    add(new THREE.SphereGeometry(0.42 * w, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), c.body, [0, lift + 0.06, 0], { scale: [1, bodyH / 0.36, 1] });
    add(ring(0.33 * w, 0.028), c.trim, [0, lift + 0.06 + bodyH * 0.58, 0], { rot: FLAT });
  }
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + Math.PI / 6, r = (tower ? 0.325 : 0.405) * w; add(box(0.02, 0.13, 0.055), '#fff', [Math.cos(a) * r, lift + 0.06 + bodyH * (tower ? 0.32 : 0.24), Math.sin(a) * r], { rune: true, rot: [0, -a, 0] }); }
  add(cyl(0.2, 0.25, 0.09, 12), c.trim, [0, top + 0.02, 0]);

  // cabeça: caixa, núcleo e arma
  const headY = top + 0.24;
  add(box(0.42, 0.3, 0.4), c.dark, [0, 0, -0.04], { head: true });
  for (const s of [-1, 1]) add(cyl(0.16, 0.16, 0.06, 6), c.body, [s * 0.235, 0, -0.04], { head: true, rot: [0, 0, Math.PI / 2] });
  add(box(0.34, 0.06, 0.46), c.trim, [0, 0.17, -0.04], { head: true });
  add(gem(0.13), '#fff', [0, 0.33, -0.06], { head: true, rune: true, scale: [1, 1.45, 1] });
  let muzzle = 0.75;
  if (m.purpose === 'rajada') {
    const n = m.barrels; muzzle = 0.72;
    for (let i = 0; i < n; i++) { const a = Math.PI / 2 + i * Math.PI * 2 / n, r = n === 2 ? 0.1 : 0.095, x = n === 2 ? (i ? 0.1 : -0.1) : Math.cos(a) * r, y = n === 2 ? 0 : Math.sin(a) * r;
      add(cyl(0.04, 0.05, 0.52, 8), c.body, [x, y, 0.4], { head: true, rot: FLAT }); add(gem(0.055), '#fff', [x, y, 0.68], { head: true, rune: true, scale: [1, 1, 1.5] }); }
    add(ring(0.165, 0.028, 20), c.trim, [0, 0, 0.48], { head: true });
  } else if (m.purpose === 'impacto') {
    add(cyl(0.19, 0.15, 0.5, 12), c.body, [0, 0, 0.38], { head: true, rot: FLAT });
    for (const z of [0.24, 0.42]) add(ring(0.18, 0.026, 20), c.trim, [0, 0, z], { head: true });
    add(ring(0.19, 0.045, 20), c.trim, [0, 0, 0.63], { head: true });
    add(cyl(0.135, 0.135, 0.02, 14), '#fff', [0, 0, 0.632], { head: true, rune: true, rot: FLAT });
  } else {
    for (const s of [-1, 1]) { add(box(0.06, 0.11, 0.42), c.body, [s * 0.2, 0, 0.34], { head: true, rot: [0, s * 0.28, 0] }); add(box(0.05, 0.1, 0.24), c.trim, [s * 0.215, 0, 0.62], { head: true, rot: [0, s * -0.5, 0] }); }
    add(gem(0.15), '#fff', [0, 0, 0.5], { head: true, rune: true, scale: [0.8, 0.8, 1.6] });
  }

  // módulo extra
  if (m.extra === 'escudo') {
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.46, 12, 1, true, -0.75, 1.5), c.body, [0, -0.28, 0.06], { head: true });
    add(new THREE.CylinderGeometry(0.515, 0.515, 0.05, 12, 1, true, -0.77, 1.54), c.trim, [0, -0.06, 0.06], { head: true });
    add(new THREE.CylinderGeometry(0.515, 0.515, 0.05, 12, 1, true, -0.77, 1.54), c.trim, [0, -0.5, 0.06], { head: true });
  } else if (m.extra === 'placas') {
    for (const s of [-1, 1]) { add(box(0.07, 0.44, 0.52), c.body, [s * 0.33, 0.02, -0.02], { head: true, rot: [0, 0, s * -0.16] }); add(box(0.085, 0.07, 0.54), c.trim, [s * 0.305, 0.22, -0.02], { head: true, rot: [0, 0, s * -0.16] }); }
  } else {
    for (const s of [-1, 1]) { add(cyl(0.06, 0.08, 0.2, 8), c.trim, [s * 0.14, 0.1, -0.3], { head: true }); add(gem(0.085), '#fff', [s * 0.14, 0.3, -0.3], { head: true, rune: true, scale: [1, 1.7, 1] }); }
  }
  return { list, headY, muzzle };
}

export interface MachineBody {
  group: THREE.Group; head: THREE.Group; headY: number; muzzle: number;
  /** quanto já foi montado (0 a 1) */
  stage: (built: number) => void;
  /** brilho das runas: 1 = ativa, 0 = apagada */
  glow: (k: number) => void;
  dispose: () => void;
}

export function buildMachine(m: Machine): MachineBody {
  const { list, headY, muzzle } = pieces(m), rune = new THREE.MeshBasicMaterial({ color: RUNE[m.purpose] }), on = new THREE.Color(RUNE[m.purpose]), off = new THREE.Color('#33415e');
  metal.side = THREE.DoubleSide;
  const group = new THREE.Group(), head = new THREE.Group(), works = new THREE.Group(), worksHead = new THREE.Group(); head.position.y = worksHead.position.y = headY;
  const mesh = (g: THREE.BufferGeometry, r: boolean) => { const o = new THREE.Mesh(g, r ? rune : metal); o.castShadow = !r; o.raycast = () => {}; return o; };
  const parts = list.map((p) => { const o = mesh(p.geo, p.rune); (p.head ? worksHead : works).add(o); return o; });
  works.add(worksHead);
  const done = new THREE.Group(); done.add(head);
  for (const h of [false, true]) for (const r of [false, true]) { const g = list.filter((p) => p.head === h && p.rune === r).map((p) => p.geo); if (g.length) (h ? head : done).add(mesh(mergeGeometries(g)!, r)); }
  group.add(works, done);
  const glow = (k: number) => { rune.color.copy(off).lerp(on, k); };
  return {
    group, head, headY, muzzle, glow,
    stage: (built) => {
      works.visible = built < 1; done.visible = built >= 1;
      if (built >= 1) return;
      glow(0);
      parts.forEach((o, i) => { const k = THREE.MathUtils.clamp(built * (parts.length + 2) - i, 0, 1); o.visible = k > 0; o.position.y = (1 - k) * (1 - k) * 0.9; });
    },
    dispose: () => { for (const p of list) p.geo.dispose(); done.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).geometry.dispose(); }); rune.dispose(); },
  };
}
