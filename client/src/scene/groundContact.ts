/**
 * Mapa de contato do chão de Áster: visto de cima, onde os prédios tocam o chão. Cada peça montada se registra; quando
 * param de chegar peças, a cena é desenhada UMA vez por uma câmera de cima que só enxerga a fatia rente ao chão, e o
 * desenho é borrado. O chão lê o resultado: R = sombra ao pé da parede, G = perto de prédio (calçada), B = rua.
 *
 * É a "sombra de contato" sem o custo de um efeito de tela a cada quadro. Limite: só vale para o que não se mexe.
 */
import * as THREE from 'three';

export type ContactKind = 'predio' | 'rua';
const LAYER: Record<ContactKind, number> = { predio: 29, rua: 30 };
/** quanto da cidade o mapa cobre (m), centrado no cristal */
export const CONTACT_SPAN = 144;
const RAW = 1024, OUT = 512;

const pieces = new Map<string, { obj: THREE.Object3D; kind: ContactKind }>();
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

/** Registra a peça já posicionada; devolve a função que retira. */
export function addGroundContact(id: string, obj: THREE.Object3D, kind: ContactKind): () => void {
  pieces.set(id, { obj, kind }); changed();
  return () => { pieces.delete(id); changed(); };
}
export function onGroundContact(f: () => void): () => void { listeners.add(f); return () => { listeners.delete(f); }; }
export const hasGroundContact = () => pieces.size > 0;

export function contactTarget(): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(OUT, OUT, { depthBuffer: false, generateMipmaps: false });
}

const BLUR = `
varying vec2 vUv; uniform sampler2D tRaw; uniform float uSpan;
void main() {
  float shade = 0.0, near = 0.0, road = 0.0, w = 0.0;
  for (int i = 0; i < 48; i++) {
    float f = (float(i) + 0.5) / 48.0, a = float(i) * 2.39996, g = exp(-2.2 * f);
    vec2 o = vec2(cos(a), sin(a)) * sqrt(f) / uSpan;
    shade += texture2D(tRaw, vUv + o * 1.1).r * g;
    near += texture2D(tRaw, vUv + o * 3.2).r * g;
    road += texture2D(tRaw, vUv + o * 1.8).g * g;
    w += g;
  }
  gl_FragColor = vec4(clamp(shade / w * 1.7, 0.0, 1.0), clamp(near / w * 1.8, 0.0, 1.0), clamp(road / w * 1.6, 0.0, 1.0), 1.0);
}`;

/** Desenha o mapa em `out`. Devolve tudo da cena e do renderizador como estava. */
export function bakeGroundContact(gl: THREE.WebGLRenderer, scene: THREE.Scene, out: THREE.WebGLRenderTarget) {
  const raw = new THREE.WebGLRenderTarget(RAW, RAW, { generateMipmaps: false });
  const h = CONTACT_SPAN / 2;
  const flat = (c: string) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, fog: false, toneMapped: false });
  const mats = { predio: flat('#ff0000'), rua: flat('#00ff00') };
  // de cima para baixo; a direita da imagem é +x e o alto é −z (o chão lê com o z invertido)
  const cam = (kind: ContactKind) => {
    const [top, low] = kind === 'predio' ? [1.1, 0.12] : [0.8, -0.3];
    const c = new THREE.OrthographicCamera(-h, h, h, -h, 0, top - low);
    c.position.set(0, top, 0); c.up.set(0, 0, -1); c.lookAt(0, top - 1, 0); c.layers.set(LAYER[kind]);
    c.updateMatrixWorld();
    return c;
  };
  const old = { target: gl.getRenderTarget(), auto: gl.autoClear, bg: scene.background, over: scene.overrideMaterial, color: gl.getClearColor(new THREE.Color()), alpha: gl.getClearAlpha() };
  const tagged: [THREE.Object3D, number][] = [];
  pieces.forEach(({ obj, kind }) => { obj.updateWorldMatrix(true, true); obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.layers.enable(LAYER[kind]); tagged.push([o, LAYER[kind]]); } }); });
  const blur = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BLUR, uniforms: { tRaw: { value: raw.texture }, uSpan: { value: CONTACT_SPAN } }, depthTest: false, depthWrite: false, toneMapped: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), flatScene = new THREE.Scene(); quad.frustumCulled = false; flatScene.add(quad);
  try {
    scene.background = null; gl.autoClear = false; gl.setClearColor(0x000000, 1);
    gl.setRenderTarget(raw); gl.clear();
    for (const kind of ['rua', 'predio'] as const) { gl.clearDepth(); scene.overrideMaterial = mats[kind]; gl.render(scene, cam(kind)); }
    scene.overrideMaterial = old.over;
    gl.setRenderTarget(out); gl.clear(); gl.render(flatScene, new THREE.Camera());
  } finally {
    tagged.forEach(([o, l]) => o.layers.disable(l));
    scene.background = old.bg; scene.overrideMaterial = old.over; gl.autoClear = old.auto; gl.setClearColor(old.color, old.alpha); gl.setRenderTarget(old.target);
    raw.dispose(); blur.dispose(); quad.geometry.dispose(); mats.predio.dispose(); mats.rua.dispose();
  }
}
