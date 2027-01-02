/**
 * Recursos de coleta do Companion World (Ecos da Terra): nascem por chunk em todas as regiões, pela tabela de recursos
 * de cada bioma (shared/rules/ecosWorld.ts). Só os chunks em volta do Companion entram na cena; os que dependem de
 * horário ou clima somem e voltam sozinhos. Modelos simples por código (low-poly); a interação mora no ecosStore.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { BudgetLight } from './lightBudget';
import { NODE_KINDS, chunkResources, type CompanionWorld, type WeatherConfig, type ResourceNode, type WorldNode } from '@rules';
import { useEcos, amountOf, work, toolBelt } from '../ecos/ecosStore';
import { ResourceChoices } from './ResourceChoices';
import { hoverCursor } from '../ui/gameCursor';
import { setEcosWorld, findNode, isAvailable } from '../ecos/worldNodes';
import { colliders, companionFocus, moveRequest } from './world';
import { walkedAway } from '../ecos/quickGather';
import { gameVfx } from './vfx/engine';
import { gatherChips, gatherReward } from './vfx/recipes';
import { gatherHit, sway } from './gatherStrike';
import { preloadTools } from './Equipment';
import { playMaterialSound } from '../ecos/sounds';
import { PartedResource, RESOURCE_MODELS, PARTED_NEAR } from './PartedResource';

// ---------------------------------------------------------------------------
// Modelos
// ---------------------------------------------------------------------------

function Willow({ amount, cap, glow }: { amount: number; cap: number; glow: boolean }) {
  const cut = amount < 2, sparse = amount / cap < 0.5;
  return (
    <group>
      <mesh position={[0, cut ? 0.25 : 1.1, 0]} castShadow><cylinderGeometry args={[0.16, 0.26, cut ? 0.5 : 2.2, 7]} /><meshLambertMaterial color="#6d5a45" /></mesh>
      {glow && !cut && <mesh position={[0.17, 0.9, 0.05]}><boxGeometry args={[0.04, 1.2, 0.08]} /><meshBasicMaterial color="#7fd6ff" toneMapped={false} /></mesh>}
      {!cut && [0, 1, 2, 3, 4, 5].slice(0, sparse ? 3 : 6).map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return <mesh key={i} position={[Math.cos(a) * 0.55, 1.75, Math.sin(a) * 0.55]} rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]} castShadow><coneGeometry args={[0.45, 1.7, 6]} /><meshLambertMaterial color={i % 2 ? '#8fb57a' : '#a6c79a'} /></mesh>;
      })}
      {!cut && <mesh position={[0, 2.45, 0]} castShadow><sphereGeometry args={[0.75, 8, 6]} /><meshLambertMaterial color="#9cc28c" /></mesh>}
    </group>
  );
}
function Oak({ amount, cap }: { amount: number; cap: number }) {
  const cut = amount < 2;
  return (
    <group>
      <mesh position={[0, cut ? 0.25 : 1.0, 0]} castShadow><cylinderGeometry args={[0.28, 0.4, cut ? 0.5 : 2, 8]} /><meshLambertMaterial color="#5a4532" /></mesh>
      {!cut && <>
        <mesh position={[0, 2.5, 0]} castShadow><dodecahedronGeometry args={[1.25 * (0.75 + 0.25 * amount / cap), 0]} /><meshLambertMaterial color="#4f7a3e" flatShading /></mesh>
        <mesh position={[0.6, 2.1, 0.3]} castShadow><dodecahedronGeometry args={[0.7, 0]} /><meshLambertMaterial color="#5d8a48" flatShading /></mesh>
      </>}
    </group>
  );
}
function Herb({ amount, cap, leaf = '#5fae6a', glow = '#9fd8ff' }: { amount: number; cap: number; leaf?: string; glow?: string }) {
  const k = amount / cap;
  return (
    <group scale={0.5 + 0.5 * Math.max(0.15, k)}>
      {[0, 1, 2, 3, 4].map((i) => { const a = (i / 5) * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.18, 0.18, Math.sin(a) * 0.18]} rotation={[Math.sin(a) * 0.8, a, Math.cos(a) * 0.8]} scale={[0.22, 0.04, 0.12]}><sphereGeometry args={[1, 6, 4]} /><meshLambertMaterial color={leaf} /></mesh>; })}
      {k > 0.4 && [0, 1, 2].map((i) => <mesh key={'f' + i} position={[Math.cos(i * 2.1) * 0.12, 0.38 + i * 0.03, Math.sin(i * 2.1) * 0.12]}><sphereGeometry args={[0.06, 6, 4]} /><meshLambertMaterial color="#f2f6ff" emissive={glow} emissiveIntensity={0.3} /></mesh>)}
    </group>
  );
}
function Pebbles({ amount, cap }: { amount: number; cap: number }) {
  const n = 4 + Math.round((amount / cap) * 6);
  return (
    <group>
      {Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = 0.2 + (i % 3) * 0.18; return <mesh key={i} position={[Math.cos(a) * r, 0.04, Math.sin(a) * r]} scale={[0.12, 0.06, 0.09]}><sphereGeometry args={[1, 6, 4]} /><meshLambertMaterial color={i % 2 ? '#b8b2a6' : '#d8d2c4'} /></mesh>; })}
    </group>
  );
}
function Rock({ amount, cap, tint, vein }: { amount: number; cap: number; tint: string; vein: string }) {
  const s = 0.6 + 0.4 * (amount / cap);
  return (
    <group>
      <mesh position={[0, 0.45 * s, 0]} castShadow receiveShadow scale={[1.1 * s, 0.85 * s, 0.95 * s]}><dodecahedronGeometry args={[0.7, 0]} /><meshLambertMaterial color={tint} flatShading /></mesh>
      <mesh position={[0.2 * s, 0.6 * s, 0.45 * s]} rotation={[0.3, 0.5, 0.2]}><boxGeometry args={[0.5 * s, 0.05, 0.06]} /><meshLambertMaterial color={vein} /></mesh>
      <mesh position={[-0.3 * s, 0.35 * s, 0.4 * s]} rotation={[0.1, -0.4, 0.5]}><boxGeometry args={[0.35 * s, 0.05, 0.05]} /><meshLambertMaterial color={vein} /></mesh>
    </group>
  );
}
function Geode({ amount, cap }: { amount: number; cap: number }) {
  return (
    <group>
      <mesh position={[0, 0.35, 0]} castShadow><dodecahedronGeometry args={[0.55, 0]} /><meshLambertMaterial color="#8c8580" flatShading /></mesh>
      {amount >= 1 && [0, 1, 2].map((i) => <mesh key={i} position={[0.15 * Math.cos(i * 2), 0.55 + i * 0.04, 0.38 + 0.08 * Math.sin(i * 2)]} rotation={[0.4, i, 0.2]} scale={(amount / cap) * 0.7 + 0.3}><octahedronGeometry args={[0.13, 0]} /><meshBasicMaterial color="#8fd8ff" toneMapped={false} /></mesh>)}
    </group>
  );
}
/** Salgueiro Antigo: tronco largo e retorcido, copa baixa, um galho de cerne claro. */
function AncientWillow({ amount, cap }: { amount: number; cap: number }) {
  const has = amount >= 1;
  return (
    <group scale={1.25}>
      <mesh position={[0, 1, 0]} rotation={[0, 0, 0.12]} castShadow><cylinderGeometry args={[0.32, 0.55, 2, 8]} /><meshLambertMaterial color="#54473a" /></mesh>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i / 7) * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 0.8, 1.9, Math.sin(a) * 0.8]} rotation={[Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]} castShadow><coneGeometry args={[0.5, 2.1, 6]} /><meshLambertMaterial color={i % 2 ? '#6f9a6a' : '#86ad7d'} /></mesh>; })}
      {has && <mesh position={[0.55, 1.35, 0.1]} rotation={[0, 0, -0.9]} scale={0.6 + 0.4 * (amount / cap)}><cylinderGeometry args={[0.07, 0.1, 1.1, 6]} /><meshLambertMaterial color="#e8d7a8" emissive="#a88b4a" emissiveIntensity={0.25} /></mesh>}
    </group>
  );
}
/** Fonte lendária: um halo de luz que pulsa sobre o modelo (Nascente Azul, Árvore Ancestral). */
function LegendGlow({ color, y }: { color: string; y: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((s) => { if (ref.current) { const k = 1 + Math.sin(s.clock.elapsedTime * 1.4) * 0.15; ref.current.scale.set(k, k, k); } });
  return (
    <group>
      <mesh ref={ref} position={[0, y, 0]}><icosahedronGeometry args={[0.22, 0]} /><meshBasicMaterial color={color} toneMapped={false} /></mesh>
      <BudgetLight position={[0, y, 0]} color={color} intensity={1.6} distance={8} decay={1.6} />
    </group>
  );
}

/** Remanso Profundo: poça escura e funda que só se forma com chuva. */
function DeepPool({ amount, cap }: { amount: number; cap: number }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}><circleGeometry args={[0.9 + 0.3 * (amount / cap), 24]} /><meshLambertMaterial color="#2f6f8f" emissive="#123a52" emissiveIntensity={0.6} transparent opacity={0.88} /></mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => { const a = (i / 6) * Math.PI * 2; return <mesh key={i} position={[Math.cos(a) * 1.1, 0.08, Math.sin(a) * 1.1]} scale={[0.22, 0.14, 0.18]}><dodecahedronGeometry args={[1, 0]} /><meshLambertMaterial color="#7d8b8f" flatShading /></mesh>; })}
    </group>
  );
}
/** Líquen dos Ventos: rocha alta com fios claros que balançam. */
function WindLichen({ amount, cap }: { amount: number; cap: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((s) => { if (ref.current) ref.current.rotation.z = Math.sin(s.clock.elapsedTime * 1.6) * 0.12; });
  const n = 2 + Math.round((amount / cap) * 5);
  return (
    <group>
      <mesh position={[0, 0.8, 0]} castShadow scale={[0.7, 1.6, 0.6]}><dodecahedronGeometry args={[0.6, 0]} /><meshLambertMaterial color="#9b9a96" flatShading /></mesh>
      <group ref={ref} position={[0, 1.6, 0]}>
        {Array.from({ length: n }, (_, i) => <mesh key={i} position={[Math.cos(i * 1.3) * 0.25, 0.25, Math.sin(i * 1.3) * 0.25]} rotation={[0.3, i, 0.2]}><cylinderGeometry args={[0.012, 0.02, 0.6, 4]} /><meshLambertMaterial color="#e6f4ff" emissive="#9fd2ff" emissiveIntensity={0.35} /></mesh>)}
      </group>
    </group>
  );
}
/** Pedra Inscrita: estela com runas que brilham à noite. */
function InscribedStone({ amount }: { amount: number }) {
  const lit = amount >= 1;
  return (
    <group>
      <mesh position={[0, 0.75, 0]} castShadow><boxGeometry args={[0.7, 1.5, 0.28]} /><meshLambertMaterial color="#77737c" flatShading /></mesh>
      {[0, 1, 2].map((i) => <mesh key={i} position={[0, 0.45 + i * 0.35, 0.15]}><boxGeometry args={[0.36, 0.05, 0.02]} /><meshBasicMaterial color={lit ? '#c9a8ff' : '#55505c'} toneMapped={false} /></mesh>)}
      {lit && <BudgetLight position={[0, 1, 0.5]} color="#b994ff" intensity={0.8} distance={4} decay={1.8} />}
    </group>
  );
}

/** Desenho simples (por código) de cada recurso: de longe, e enquanto o modelo carrega. */
function SimpleMesh({ node, amount }: { node: ResourceNode; amount: number }) {
  const k = NODE_KINDS[node.kind];
  switch (node.kind) {
    case 'salgueiro': return <Willow amount={amount} cap={k.capacity} glow={false} />;
    case 'carvalho': return <Oak amount={amount} cap={k.capacity} />;
    case 'erva': return <Herb amount={amount} cap={k.capacity} />;
    case 'cascalho': return <Pebbles amount={amount} cap={k.capacity} />;
    case 'granito': return <Rock amount={amount} cap={k.capacity} tint="#8d8f94" vein="#e6e2da" />;
    case 'cobre': return <Rock amount={amount} cap={k.capacity} tint="#7d7468" vein="#4fb38a" />;
    case 'geodo': return <Geode amount={amount} cap={k.capacity} />;
    case 'erva-lunar': return <Herb amount={amount} cap={k.capacity} leaf="#a9c6d8" glow="#d9e8ff" />;
    case 'veio-prateado': return <Rock amount={amount} cap={k.capacity} tint="#55545e" vein="#e4e8f0" />;
    case 'salgueiro-antigo': return <AncientWillow amount={amount} cap={k.capacity} />;
    case 'arvore-ancestral': return <group scale={1.5}><AncientWillow amount={amount} cap={k.capacity} /><LegendGlow color="#ffd27a" y={3.4} /></group>;
    case 'liquen-dos-ventos': return <WindLichen amount={amount} cap={k.capacity} />;
    case 'pedra-inscrita': return <InscribedStone amount={amount} />;
  }
  return null;
}

/** Perto, o modelo em partes (mostra quanto resta); longe, o desenho simples. */
function NodeMesh({ node, amount, near }: { node: ResourceNode; amount: number; near: boolean }) {
  const spec = RESOURCE_MODELS[node.kind];
  const simple = <SimpleMesh node={node} amount={amount} />;
  return spec && near ? <PartedResource spec={spec} nodeId={node.id} kind={node.kind} amount={amount} fallback={simple} /> : simple;
}

/** Plaquinha de quanto ainda dá para coletar (e quando volta o que falta). */
function ResourceTag({ node, amount, height }: { node: ResourceNode; amount: number; height: number }) {
  const k = NODE_KINDS[node.kind];
  const left = Math.floor(amount), full = left >= k.capacity, perUnit = 60 / Math.max(0.01, k.regenPerHour);
  const min = Math.min(...k.approaches.map((a) => a.cost));
  const back = full ? '' : left < min ? `volta em ~${fmtMin((min - amount) * perUnit)}` : `+1 a cada ${fmtMin(perUnit)}`;
  return (
    <Html position={[0, height, 0]} center distanceFactor={9} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
      <div className={'res-tag' + (left < min ? ' empty' : '')}>
        <b>{k.name}</b>
        <span className="res-pips" aria-label={`Resta ${left} de ${k.capacity}`}>
          {Array.from({ length: k.capacity }, (_, i) => <i key={i} className={i < left ? 'on' : ''} />)}
        </span>
        {left < min && back && <small>{back}</small>}
      </div>
    </Html>
  );
}
const fmtMin = (m: number) => (m >= 90 ? `${Math.round(m / 60)} h` : `${Math.max(1, Math.round(m))} min`);
/** altura da plaquinha por recurso (acima do modelo) */
const TAG_Y: Record<string, number> = { salgueiro: 3.5, carvalho: 3.6, 'salgueiro-antigo': 4.2, 'arvore-ancestral': 7.9, erva: 1.0, 'erva-lunar': 1.0, cascalho: 0.8, granito: 1.5, cobre: 1.5, 'veio-prateado': 1.5, geodo: 1.2, 'liquen-dos-ventos': 1.7, 'pedra-inscrita': 2.0 };

const COLOR_OF: Record<string, string> = { madeira: '#a68a64', planta: '#7bd47a', pedra: '#c9c3b6', minerio: '#62c39a', gema: '#8fd8ff', magico: '#7fd6ff', caca: '#d0b090' };
const TREES = new Set(['salgueiro', 'carvalho', 'salgueiro-antigo', 'arvore-ancestral']);
const SOLID = new Set(['salgueiro', 'carvalho', 'granito', 'cobre', 'geodo', 'veio-prateado', 'arvore-ancestral', 'salgueiro-antigo', 'liquen-dos-ventos', 'pedra-inscrita']);
/** chunks em volta do Companion com recursos na cena (5×5 = ~80 m) */
const R = 2;

// ---------------------------------------------------------------------------
// Cena
// ---------------------------------------------------------------------------

/** Cursor da coleta: a ferramenta que o recurso pede (com o "proibido" se falta), ou a mão para os mágicos. */
function gatherCursor(n: ResourceNode) {
  const tool = NODE_KINDS[n.kind].approaches[0]?.tool;
  if (!tool) return 'pegar' as const;
  const ok = (useEcos.getState().view?.profile.tools ?? []).includes(tool) && toolBelt.get(tool) !== false;
  const icon = tool === 'cinzel' ? 'picareta' : tool;
  return ok ? icon : (`${icon}-x` as const);
}

export function WorldResources({ cw, center, weather }: { cw: CompanionWorld; center: [number, number]; weather?: WeatherConfig }) {
  useEffect(() => { setEcosWorld(cw, weather); }, [cw, weather]);
  useEffect(() => () => { setEcosWorld(null); }, []);
  // horário, clima e abundância mudam com o tempo: redesenha a cada segundo (a lista de chunks só muda com o centro)
  const [tick, setTick] = useState(0);
  useEffect(() => { const t = window.setInterval(() => setTick((v) => v + 1), 1000); return () => window.clearInterval(t); }, []);
  const all = useMemo(() => {
    const out: WorldNode[] = [];
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) out.push(...chunkResources(cw, center[0] + dx, center[1] + dz));
    return out;
  }, [cw, center]);
  const shown = useMemo(() => all.filter(isAvailable), [all, Math.floor(tick / 20)]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = useEcos((s) => s.view), selected = useEcos((s) => s.selected), run = useEcos((s) => s.run);
  useEffect(() => {
    colliders.set('ecos', shown.filter((n) => SOLID.has(n.kind)).map((n) => ({ x: n.x, z: n.z, r: n.kind === 'carvalho' || n.kind === 'salgueiro-antigo' ? 0.45 : n.kind === 'salgueiro' ? 0.3 : 0.5 })));
    return () => { colliders.delete('ecos'); };
  }, [shown]);
  const interest = !!selected || !!run;
  useEffect(() => { if (interest) preloadTools(); }, [interest]);
  // cada golpe da Companion (o instante vem da animação dela): som, lascas e o recurso balança
  const bodies = useRef(new Map<string, THREE.Group>());
  const shake = useRef({ hit: gatherHit.id, node: '', t: 9, amp: 0, axis: new THREE.Vector3(1, 0, 0) });
  useFrame((_, dt) => {
    const sh = shake.current;
    if (sh.hit !== gatherHit.id) {
      sh.hit = gatherHit.id;
      const r = useEcos.getState().run, n = r && !r.inspect && r.started > 0 && (r.phase === 'coletando' || r.phase === 'confirmando') ? findNode(r.node) : null;
      if (r && n) {
        bodies.current.get(sh.node)?.quaternion.identity();
        const k = NODE_KINDS[n.kind], y = cw.heightAt(n.x, n.z), tree = TREES.has(n.kind), pull = gatherHit.kind === 'puxao';
        const away = new THREE.Vector3(companionFocus.x - n.x, 0, companionFocus.z - n.z).normalize();
        const at = new THREE.Vector3(n.x, y + (pull ? 0.2 : 0.5), n.z).addScaledVector(away, k.category === 'planta' ? 0.1 : tree ? 0.35 : 0.6);
        gatherChips(gameVfx, k.category, at, away, y, tree && !pull ? 2 : 0);
        playMaterialSound(k.category, false, r.by === 'pessoa' ? 0.7 : 0.35);
        // pancada empurra para longe dela; puxão traz para perto
        sh.node = n.id; sh.t = 0; sh.axis.set(-away.z, 0, away.x).multiplyScalar(pull ? -1 : 1);
        sh.amp = k.category === 'planta' ? 0.22 : tree ? (pull ? 0.02 : 0.045) : pull ? 0 : 0.03;
      }
    }
    if (sh.t < 1) { sh.t += dt; bodies.current.get(sh.node)?.quaternion.setFromAxisAngle(sh.axis, sway(sh.t) * sh.amp); }
  });
  // o servidor confirmou: o material vai do recurso até ela
  const done = run && run.phase === 'concluido' && !run.inspect ? run.request : null;
  useEffect(() => {
    const n = done && run ? findNode(run.node) : null; if (!n) return;
    const from = new THREE.Vector3(n.x, cw.heightAt(n.x, n.z) + 0.6, n.z), to = companionFocus.clone().setY(companionFocus.y + 0.6);
    gatherReward(gameVfx, from, to, COLOR_OF[NODE_KINDS[n.kind].category] ?? '#ffffff');
  }, [done]); // eslint-disable-line react-hooks/exhaustive-deps
  // clique no recurso: a plaquinha vira o cartão com as formas de coletar (de novo no mesmo: fecha)
  const pick = (e: ThreeEvent<MouseEvent>, id: string) => {
    e.stopPropagation();
    useEcos.getState().select(useEcos.getState().selected === id ? null : id);
  };
  // último "anda até ali" da pessoa quando o recurso foi marcado (por clique, lista ou teleporte do ADM)
  const pickedAt = useRef(-1), nearest = useRef(Infinity);
  useEffect(() => { pickedAt.current = moveRequest.user; nearest.current = Infinity; }, [selected]);
  // o cartão fecha quando a pessoa manda andar para outro lugar ou o Companion se afasta do recurso (direcional, teclado)
  useFrame(() => {
    if (!selected) return;
    const n = findNode(selected);
    const d = n ? Math.hypot(n.x - companionFocus.x, n.z - companionFocus.z) : Infinity;
    nearest.current = Math.min(nearest.current, d);
    if (!n || moveRequest.user !== pickedAt.current || walkedAway(d, nearest.current)) useEcos.getState().select(null);
  });
  // a plaquinha aparece no selecionado, no que está sendo coletado e no mais perto do Companion (ao alcance)
  const me = companionFocus;
  const closest = shown.reduce<{ id: string; d: number } | null>((a, n) => { const d = Math.hypot(n.x - me.x, n.z - me.z); return d < 4.5 && (!a || d < a.d) ? { id: n.id, d } : a; }, null)?.id;
  return (
    <group>
      <EcosTicker />
      {shown.map((n) => {
        const y = cw.heightAt(n.x, n.z), amount = amountOf(view, n), sel = selected === n.id, k = NODE_KINDS[n.kind];
        const empty = amount < Math.min(...k.approaches.map((a) => a.cost));
        const near = Math.hypot(n.x - me.x, n.z - me.z) < PARTED_NEAR;
        const tag = sel || n.id === closest || (run?.node === n.id && ['andando', 'coletando', 'confirmando'].includes(run.phase));
        return (
          <group key={n.id} position={[n.x, y, n.z]} onClick={(e) => pick(e, n.id)} onPointerDown={(e) => e.stopPropagation()} onPointerOver={(e) => { e.stopPropagation(); hoverCursor(gatherCursor(n)); }} onPointerOut={() => hoverCursor(null)}>
            <group ref={(g) => { if (g) bodies.current.set(n.id, g); else bodies.current.delete(n.id); }}><NodeMesh node={n} amount={amount} near={near} /></group>
            {sel ? <ResourceChoices node={n} amount={amount} height={TAG_Y[n.kind] ?? 1.5} /> : tag && <ResourceTag node={n} amount={amount} height={TAG_Y[n.kind] ?? 1.5} />}
            {/* área de clique generosa (toque) */}
            <mesh position={[0, 0.8, 0]} visible={false}><cylinderGeometry args={[0.9, 0.9, 1.8, 8]} /><meshBasicMaterial /></mesh>
            {sel && <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}><ringGeometry args={[0.95, 1.12, 40]} /><meshBasicMaterial color={empty ? '#9aa3ad' : '#d9f0ff'} transparent opacity={0.85} toneMapped={false} /></mesh>}
          </group>
        );
      })}
    </group>
  );
}

/** Lógica por quadro: avisa o ecosStore (terminar a coleta, a Companion por intenção). */
function EcosTicker() {
  const t = useRef(0);
  useEffect(() => { useEcos.getState().setInWorld(true); return () => { useEcos.getState().setInWorld(false); work.on = false; }; }, []);
  useFrame((_, dt) => {
    t.current += dt; if (t.current < 0.2) return; t.current = 0;
    useEcos.getState().tick();
  });
  return null;
}

