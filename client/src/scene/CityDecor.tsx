/** As estruturas de Áster na cena: as casas (todas numa leva só) e o que `cityPlan.ts` monta em volta delas. */
import { Suspense, useEffect, useMemo } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BASIN, HOUSE_URL, basinWater, buildDecor, decorColliders, type CityHouse, type CityPlan, type CityPlant } from './cityPlan';
import { addCameraSolid } from './cameraSolids';
import { addGroundContact } from './groundContact';
import { cameraFrustum, cullInstances, type CullSphere } from './instanceCulling';
import { bakeMeshField } from './meshField';
import { fitTextures } from './fitTextures';
import { colliders } from './world';

type Handlers = { onPointerDown?: (e: ThreeEvent<PointerEvent>) => void; onPointerMove?: (e: ThreeEvent<PointerEvent>) => void; onContextMenu?: (e: ThreeEvent<MouseEvent>) => void };
const matrixOf = (h: CityHouse) => new THREE.Matrix4().compose(new THREE.Vector3(h.x, h.y, h.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, h.rot, 0)), new THREE.Vector3(h.s, h.s * h.h, h.s));

/** O azul do telhado do modelo vira a cor de cada cópia (`aRoof`); o resto da casa não muda. */
function roofMaterial(src: THREE.Material): THREE.Material {
  const mat = src.clone();
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aRoof; varying vec3 vRoof;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoof = aRoof;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoof;').replace('#include <map_fragment>', `#include <map_fragment>
{ vec3 c = diffuseColor.rgb; float m = smoothstep(1.25, 1.9, c.b / max(0.01, max(c.r, c.g * 0.95))); diffuseColor.rgb = mix(c, vRoof * (c.b * 1.9 + c.g * 0.4), m); }`);
  };
  mat.customProgramCacheKey = () => 'casa-aster-telhado';
  return mat;
}

/**
 * Todas as casas de Áster: cada parte do modelo é uma malha instanciada, e só as casas que a câmera vê vão para a placa.
 * `walkable`: colisão pela malha, câmera que desvia e sombra de contato (dentro da cidade).
 */
export function CityHouses({ houses, dead = false, walkable = false, handlers }: { houses: CityHouse[]; dead?: boolean; walkable?: boolean; handlers?: Handlers }) {
  const { scene } = useGLTF(HOUSE_URL);
  const model = useMemo(() => {
    fitTextures(scene, 1024); scene.updateWorldMatrix(true, true);
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [], box = new THREE.Box3();
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox!);
      parts.push({ geo, mat: roofMaterial(m.material as THREE.Material) });
    });
    return { parts, box, ball: box.getBoundingSphere(new THREE.Sphere()) };
  }, [scene]);
  useEffect(() => () => model.parts.forEach((p) => { p.geo.dispose(); p.mat.dispose(); }), [model]);

  const S = useMemo(() => {
    const n = houses.length, all = houses.map(matrixOf), roofs = houses.map((h) => { const c = new THREE.Color(h.roof); return dead ? c.lerp(new THREE.Color('#4a3f45'), 0.7) : c; });
    const matrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 16), 16), roof = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n) * 3), 3);
    matrix.setUsage(THREE.DynamicDrawUsage); roof.setUsage(THREE.DynamicDrawUsage);
    const group = new THREE.Group(), meshes = model.parts.map((p) => {
      // mesma geometria para todos os montes; só os atributos por cópia são deste
      const g = new THREE.BufferGeometry(); g.setIndex(p.geo.index); for (const k of Object.keys(p.geo.attributes)) g.setAttribute(k, p.geo.attributes[k]); g.setAttribute('aRoof', roof);
      const m = new THREE.InstancedMesh(g, p.mat, Math.max(1, n)); m.instanceMatrix = matrix; m.count = n;
      m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.raycast = () => {}; group.add(m); return m;
    });
    // a folga no raio deixa entrar a sombra de uma casa logo fora da tela
    const spheres: CullSphere[] = houses.map((h, i) => { const s = model.ball.clone().applyMatrix4(all[i]); return { x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius * 1.9 }; });
    return { group, meshes, all, roofs, matrix, roof, spheres, vis: [] as number[], key: '' };
  }, [model, houses, dead]);
  const fill = (ids: readonly number[], n: number) => {
    for (let k = 0; k < n; k++) { S.all[ids[k]].toArray(S.matrix.array, k * 16); S.roofs[ids[k]].toArray(S.roof.array, k * 3); }
    S.matrix.needsUpdate = S.roof.needsUpdate = true; for (const m of S.meshes) m.count = n;
  };
  useMemo(() => fill(houses.map((_, i) => i), houses.length), [S]); // eslint-disable-line react-hooks/exhaustive-deps
  const fr = useMemo(() => ({ f: new THREE.Frustum(), m: new THREE.Matrix4() }), []);
  useFrame(({ camera }) => {
    const n = cullInstances(S.spheres, cameraFrustum(camera, fr.f, fr.m), S.vis);
    let key = ''; for (let i = 0; i < n; i++) key += S.vis[i] + ',';
    if (key !== S.key) { S.key = key; fill(S.vis, n); }
  });

  useEffect(() => {
    if (!walkable) return;
    const off: (() => void)[] = [], solid = new THREE.MeshBasicMaterial();
    houses.forEach((h, i) => {
      // uma casa de verdade fora da cena, só para medir paredes e degraus (a geometria é a mesma)
      const o = new THREE.Group(); o.applyMatrix4(S.all[i]); for (const p of model.parts) o.add(new THREE.Mesh(p.geo, solid)); o.updateMatrixWorld(true);
      off.push(bakeMeshField(h.id, [HOUSE_URL, h.x, h.y, h.z, h.rot, h.s, h.h].join('|'), o, h.y), addCameraSolid(h.id, o));
    });
    return () => { off.forEach((f) => f()); solid.dispose(); };
  }, [walkable, houses, model, S]);

  // clique de andar: uma caixa por casa, que não é desenhada (testar a malha de cada casa a cada movimento do mouse pesa)
  const hit = useMemo(() => {
    const size = model.box.getSize(new THREE.Vector3()), c = model.box.getCenter(new THREE.Vector3());
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(size.x * 0.84, size.y * 0.9, size.z * 0.84).translate(c.x, c.y, c.z), new THREE.MeshBasicMaterial(), Math.max(1, houses.length));
    houses.forEach((h, i) => m.setMatrixAt(i, matrixOf(h))); m.count = houses.length; m.visible = false; m.computeBoundingSphere(); return m;
  }, [model, houses]);
  useEffect(() => () => { hit.geometry.dispose(); (hit.material as THREE.Material).dispose(); hit.dispose(); }, [hit]);
  return <><primitive object={S.group} />{walkable && <ContactHouses houses={houses} model={model.parts} />}{handlers && <primitive object={hit} {...handlers} />}</>;
}

/** O mapa de contato é fotografado de cima uma vez, com todas as casas: as da cena mudam com a câmera, estas não. */
function ContactHouses({ houses, model }: { houses: CityHouse[]; model: { geo: THREE.BufferGeometry }[] }) {
  const g = useMemo(() => {
    const out = new THREE.Group(), mat = new THREE.MeshBasicMaterial();
    for (const p of model) { const m = new THREE.InstancedMesh(p.geo, mat, Math.max(1, houses.length)); houses.forEach((h, i) => m.setMatrixAt(i, matrixOf(h))); m.count = houses.length; m.layers.disableAll(); m.raycast = () => {}; out.add(m); }
    return out;
  }, [houses, model]);
  useEffect(() => addGroundContact('casas', g, 'predio'), [g]);
  return <primitive object={g} />;
}

/** Plantas: uma malha instanciada por parte do modelo. */
function Plants({ name, at }: { name: string; at: CityPlant[] }) {
  const { scene } = useGLTF('/assets/natureza/' + name + '.glb');
  const g = useMemo(() => {
    const out = new THREE.Group(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0); scene.updateWorldMatrix(true, true);
    scene.traverse((o) => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const im = new THREE.InstancedMesh(m.geometry, m.material, at.length);
      at.forEach((a, i) => im.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(a.x, 0, a.z), q.setFromAxisAngle(up, a.x * 7 + a.z), new THREE.Vector3(a.s, a.s, a.s)).multiply(m.matrixWorld)));
      im.castShadow = im.receiveShadow = true; im.raycast = () => {}; im.computeBoundingSphere(); out.add(im);
    });
    return out;
  }, [scene, name, at]);
  return <primitive object={g} />;
}

/** Espelho d'água: fundo mais claro junto à beirada, ondas finas de luz e o brilho do cristal que passa devagar. */
function BasinWater({ dead }: { dead: boolean }) {
  const geo = useMemo(basinWater, []), time = useMemo(() => ({ value: 0 }), []);
  const mat = useMemo(() => {
    const m = new THREE.MeshLambertMaterial({ color: dead ? '#3c4a4c' : '#2a86ad' });
    m.onBeforeCompile = (s) => {
      s.uniforms.uTime = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPool = position.xz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPool; uniform float uTime;').replace('#include <color_fragment>', `
{
  float r = length(vPool), edge = min(r - ${BASIN[0].toFixed(1)}, ${BASIN[1].toFixed(1)} - r);
  vec2 p = vPool * 1.7; float w = 0.0;
  for (int i = 0; i < 3; i++) { float k = float(i); p += vec2(sin(p.y * 1.3 + uTime * 0.5 + k), cos(p.x * 1.2 - uTime * 0.4 + k * 2.0)) * 0.55; w += 1.0 - abs(sin(p.x + p.y * 0.6 + k * 1.7)); }
  float line = smoothstep(1.45, 2.6, w);
  diffuseColor.rgb = mix(diffuseColor.rgb * 1.5, diffuseColor.rgb * 0.75, smoothstep(0.1, 1.3, edge));
  diffuseColor.rgb += vec3(0.35, 0.62, 0.7) * line * ${dead ? '0.08' : '0.55'};
}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${dead ? '0.0' : '0.35'};`);
    };
    m.customProgramCacheKey = () => 'espelho-aster' + dead;
    return m;
  }, [dead, time]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, dt) => { time.value += dt * (dead ? 0.2 : 1); });
  return <mesh geometry={geo} material={mat} receiveShadow raycast={() => {}} />;
}

/** Tudo que não é casa: enfeites, arcos, espelho d'água, pé da torre, Bar, Hotel e plantas. */
export function CityDecor({ plan, dead, walkable = true }: { plan: CityPlan; dead: boolean; walkable?: boolean }) {
  const G = useMemo(() => { const b = buildDecor(plan, dead); return { ...b, solid: mergeGeometries([...b.parts.values()])! }; }, [plan, dead]);
  useEffect(() => () => { G.solid.dispose(); G.glow?.dispose(); G.parts.forEach((g) => g.dispose()); }, [G]);
  const mats = useMemo(() => ({ solid: new THREE.MeshLambertMaterial({ vertexColors: true }), glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }) }), []);
  useEffect(() => () => { mats.solid.dispose(); mats.glow.dispose(); }, [mats]);
  const mesh = useMemo(() => { const m = new THREE.Mesh(G.solid, mats.solid); m.castShadow = m.receiveShadow = true; m.raycast = () => {}; return m; }, [G, mats]);
  useEffect(() => {
    if (!walkable) return;
    colliders.set('aster-decor', decorColliders(plan));
    const off = [addGroundContact('enfeites', mesh, 'predio')];
    // degraus do pé da torre, tablado do Bar e entrada do Hotel: medidos na malha, como os prédios
    for (const name of ['torre', 'bar', 'hotel']) { const g = G.parts.get(name); if (g) off.push(bakeMeshField('decor-' + name, 'decor-' + name + dead, new THREE.Mesh(g, mats.solid), 0)); }
    const cloth = G.parts.get('toldo'); if (cloth) off.push(addCameraSolid('toldos', new THREE.Mesh(cloth, mats.solid)));
    return () => { colliders.delete('aster-decor'); off.forEach((f) => f()); };
  }, [G, mesh, mats, plan, dead, walkable]);
  const tree = dead ? ['DeadTree_1', 'DeadTree_3'] : ['CommonTree_1', 'CommonTree_3'];
  return (
    <>
      <primitive object={mesh} />
      <BasinWater dead={dead} />
      {G.glow && <mesh geometry={G.glow} material={mats.glow} raycast={() => {}} />}
      {/* as plantas chegam depois, sem segurar o resto */}
      <Suspense fallback={null}>
        {plan.trees.map((t, i) => t.length > 0 && <Plants key={tree[i]} name={tree[i]} at={t} />)}
        {plan.bushes.length > 0 && <Plants name="Bush_Common_Flowers" at={plan.bushes} />}
        {plan.flowers.length > 0 && <Plants name="Flower_3_Group" at={plan.flowers} />}
      </Suspense>
    </>
  );
}
