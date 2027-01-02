/**
 * Campo de treino (Admin → Chamado à Áster → Defesa): a batalha dos NPCs (shared/rules/npcBattle.ts) desenhada com a
 * multidão. Só no aparelho de quem abriu: não grava nada. Quem ainda não tem modelo luta como boneco de treino.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { COMMAND_AURAS, stepBattle, TAIL_STAGES, type Battle, type CreatureDef, type DefenseWeapon, type Fighter, type MachinePurpose, type NpcDef, type WarMonster } from '@rules';
import { CommandAuraFx } from './CommandAura';
import { Crowd, type CrowdMember } from './crowd';
import { buildMachine, type MachineBody } from './machineBody';
import type { WalkerFiles } from './walkerBody';

const STEP = 0.1, FLY = 0.35;
const KINDS = ['idle', 'walk', 'run', 'attack', 'attack:espada', 'attack:maca', 'attack:magia', 'cast', 'shoot', 'mine', 'happy', 'faint'];
const HIT: Record<DefenseWeapon, string> = { espada: 'attack:espada', faca: 'attack:espada', maca: 'attack:maca', lanca: 'attack:espada', cajado: 'cast', varinha: 'attack:magia', arco: 'shoot', magia: 'attack:magia', maquina: 'attack:magia', ferramenta: 'attack:maca', nenhuma: 'attack' };
const SHOT: Record<MachinePurpose, string> = { rajada: '#49b4ff', impacto: '#ffa52e', gelo: '#9df0ff' };
const MAX = 400, UP = new THREE.Vector3(0, 1, 0);
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), C = new THREE.Color();

export interface TrainingCast { units: ReadonlyMap<string, NpcDef>; monsters: Partial<Record<WarMonster, CreatureDef>> }
const filesOf = (m?: { url: string; anims?: { url: string } | { url: string; kind: string; name: string }[] }, gear?: NpcDef['gear']): WalkerFiles | null =>
  m ? { url: m.url, anims: Array.isArray(m.anims) ? m.anims : m.anims ? [{ url: m.anims.url, kind: 'special', name: 'pacote' }] : [], gear } : null;

export function TrainingField({ battle, cast, speed, onTick }: { battle: Battle; cast: TrainingCast; speed: number; onTick: () => void }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [10, 9.5, 20], fov: 40 }} onCreated={({ camera, size }) => { if (size.width < size.height) camera.position.multiplyScalar(1.5); }}>
      <color attach="background" args={['#a9c3da']} />
      <fog attach="fog" args={['#a9c3da', 45, 95]} />
      <hemisphereLight args={['#ffffff', '#6d7a5c', 1.7]} />
      <directionalLight position={[8, 14, 10]} intensity={1.5} />
      <Ground />
      <Fight battle={battle} cast={cast} speed={speed} onTick={onTick} />
      <OrbitControls makeDefault target={[0, 0.6, 5]} enablePan={false} minDistance={9} maxDistance={46} maxPolarAngle={Math.PI * 0.46} />
    </Canvas>
  );
}

function Ground() {
  return <>
    <mesh rotation={[-Math.PI / 2, 0, 0]}><circleGeometry args={[90, 48]} /><meshLambertMaterial color="#8d9a6e" /></mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -14]}><planeGeometry args={[44, 28]} /><meshLambertMaterial color="#b9ad94" /></mesh>
    {[-1, 1].map((s) => <group key={s}>
      <mesh position={[s * 13, 1.3, 0]}><boxGeometry args={[20, 2.6, 0.9]} /><meshLambertMaterial color="#d9cdb4" /></mesh>
      <mesh position={[s * 2.9, 1.9, 0]}><boxGeometry args={[1.3, 3.8, 1.4]} /><meshLambertMaterial color="#e6dcc6" /></mesh>
      <mesh position={[s * 2.9, 4.2, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[1.15, 1.1, 4]} /><meshLambertMaterial color="#2f57a8" /></mesh>
    </group>)}
  </>;
}

function Fight({ battle, cast, speed, onTick }: { battle: Battle; cast: TrainingCast; speed: number; onTick: () => void }) {
  const crowd = useMemo(() => new Crowd(KINDS), []);
  useEffect(() => () => crowd.dispose(), [crowd]);
  const members = useRef(new Map<string, CrowdMember & { px: number; pz: number; clip0: string }>());
  const acc = useRef(0), tick = useRef(0), clock = useRef(0);
  const door = useRef<THREE.Group>(null), gem = useRef<THREE.Mesh>(null), dummies = useRef<THREE.InstancedMesh>(null), bars = useRef<THREE.InstancedMesh>(null), backs = useRef<THREE.InstancedMesh>(null), shots = useRef<THREE.InstancedMesh>(null);
  const flying = useRef<{ x0: number; z0: number; x1: number; z1: number; at: number; y: number; big: number; color: string }[]>([]);
  // máquinas de engenharia e auras: poucas, com corpo próprio
  const yard = useMemo(() => new THREE.Group(), []), machines = useRef(new Map<string, MachineBody>()), auras = useRef(new Map<string, THREE.Group>());
  useEffect(() => { const all = machines.current; return () => { for (const b of all.values()) b.dispose(); all.clear(); yard.clear(); }; }, [yard]);
  const leads = useMemo(() => battle.fighters.filter((f) => f.mil?.aura), [battle]);
  const fallen = useRef(new Map<string, number>());
  const [cries, setCries] = useState<{ id: string; text: string; until: number }[]>([]);
  const look = useMemo(() => {
    const memo = new Map<string, { files: WalkerFiles | null; size: number }>();
    return (f: Fighter) => {
      const key = f.kind ?? f.id.slice(0, f.id.lastIndexOf('#'));
      let o = memo.get(key);
      if (!o) { const n = cast.units.get(key), c = f.kind && cast.monsters[f.kind]; o = f.kind ? { files: filesOf(c?.model), size: c?.size ?? (f.kind === 'pesado' ? 2.2 : 1) } : { files: filesOf(n?.model, n?.gear), size: n?.size ?? 1.2 }; memo.set(key, o); }
      return o;
    };
  }, [cast]);
  const frustum = useMemo(() => new THREE.Frustum(), []);

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.1) * speed;
    clock.current += dt; acc.current += dt;
    const was = battle.result;
    while (acc.current >= STEP) {
      acc.current -= STEP;
      for (const f of battle.fighters) { const m = members.current.get(f.id); if (m) { m.px = f.x; m.pz = f.z; } }
      stepBattle(battle, STEP);
      const at = (id: string) => battle.fighters.find((f) => f.id === id);
      for (const e of battle.events) {
        if (e.kind === 'golpe' && e.far) { const a = at(e.from), b = at(e.to); if (a && b && flying.current.length < 60) flying.current.push({ x0: a.x, z0: a.z, x1: b.x, z1: b.z, at: clock.current, y: a.machine ? 1.15 : 0.9, big: a.machine?.purpose === 'impacto' ? 2.2 : 1, color: a.side === 'horda' ? '#ff7a5c' : a.machine ? SHOT[a.machine.purpose] : a.mil?.aura ? COMMAND_AURAS[a.mil.aura].color : '#bfe6ff' }); }
        if (e.kind === 'queda') fallen.current.set(e.id, clock.current);
        if (e.kind === 'cauda') setCries((l) => [...l.filter((c) => c.until > clock.current && c.id !== e.id).slice(-2), { id: e.id, text: `${TAIL_STAGES[e.tails - 1]}: ${e.tails} caudas`, until: clock.current + 3 }]);
        if (e.kind === 'grito') setCries((l) => [...l.filter((c) => c.until > clock.current && c.id !== e.id).slice(-2), { id: e.id, text: e.text, until: clock.current + 2.6 }]);
      }
    }
    const k = acc.current / STEP; let d = 0, b = 0;
    const box = bars.current!, back = backs.current!, doll = dummies.current!;
    const life = (f: Fighter, x: number, z: number, size: number) => {
      if (f.hp <= 0 || b >= MAX) return;
      const w = 0.9 * Math.max(0.8, Math.min(1.6, size)), r = f.hp / f.max, y = size + 0.35;
      back.setMatrixAt(b, M.compose(P.set(x, y, z), camera.quaternion, S.set(w + 0.06, 0.15, 1)));
      P.set(-(1 - r) * w / 2, 0, 0.01).applyQuaternion(camera.quaternion);
      box.setMatrixAt(b, M.compose(P.add(new THREE.Vector3(x, y, z)), camera.quaternion, S.set(Math.max(0.001, w * r), 0.09, 1)));
      box.setColorAt(b++, C.set(f.side === 'horda' ? '#e05a50' : f.machine && f.built! < 1 ? '#6db7ff' : r > 0.5 ? '#5fd07f' : r > 0.25 ? '#f0c04a' : '#ff8a3c'));
    };
    for (const f of battle.fighters) {
      if (f.machine) {
        let o = machines.current.get(f.id);
        if (!o) { o = buildMachine(f.machine); machines.current.set(f.id, o); yard.add(o.group); }
        const g = o.group, kick = Math.max(0, 1 - (battle.t + acc.current - f.struck) * 5), down = f.hp <= 0;
        g.position.x += (f.x - g.position.x) * (g.userData.set ? Math.min(1, dt * 12) : 1); g.position.z += (f.z - g.position.z) * (g.userData.set ? Math.min(1, dt * 12) : 1); g.userData.set = true;
        if (!down) o.stage(f.built!);
        if (f.built! >= 1) o.glow(down ? 0 : 0.75 + 0.25 * Math.sin(clock.current * 3) + kick);
        o.head.rotation.y += Math.atan2(Math.sin(f.yaw - o.head.rotation.y), Math.cos(f.yaw - o.head.rotation.y)) * Math.min(1, dt * 8);
        o.head.position.set(-Math.sin(o.head.rotation.y) * kick * 0.09, o.headY, -Math.cos(o.head.rotation.y) * kick * 0.09);
        // destruída: tomba e fica no campo como sucata
        g.rotation.z += ((down ? 0.42 : 0) - g.rotation.z) * Math.min(1, dt * 5); g.position.y += ((down ? -0.18 : 0) - g.position.y) * Math.min(1, dt * 5);
        life(f, g.position.x, g.position.z, 1.45);
        continue;
      }
      const { files, size } = look(f), since = fallen.current.has(f.id) ? clock.current - fallen.current.get(f.id)! : -1;
      let m = members.current.get(f.id);
      if (!m) { m = { files: files ?? { url: '', anims: [] }, x: f.x, y: 0, z: f.z, yaw: f.yaw, size, clip: 'idle', clip0: 'idle', t: Math.random() * 3, show: false, px: f.x, pz: f.z }; members.current.set(f.id, m); }
      if (files) m.files = files; m.size = size; m.tails = f.tails;
      m.x = m.px + (f.x - m.px) * k; m.z = m.pz + (f.z - m.pz) * k;
      m.yaw += Math.atan2(Math.sin(f.yaw - m.yaw), Math.cos(f.yaw - m.yaw)) * Math.min(1, dt * 10);
      const ready = !!files && crowd.ready(files), hit = f.mil ? HIT[f.mil.weapon] : 'attack', long = ready ? crowd.seconds(files!, hit) : 0.6, rate = Math.max(1, long / f.every), gone = battle.t + acc.current - f.struck;
      const clip = since >= 0 ? 'faint' : f.moving ? (f.speed > 2.2 || f.mood === 'investida' || f.mood === 'recuando' ? 'run' : 'walk') : gone < long / rate ? hit : f.mood === 'reparando' ? 'mine' : f.mood === 'barreira' ? 'cast' : battle.result === 'vitoria' && f.mil ? 'happy' : 'idle';
      // golpe e queda tocam do começo; a queda para no último quadro
      if (clip === 'faint') m.t = ready ? Math.min(since, crowd.seconds(files!, 'faint') - 0.08) : 0; else if (clip === hit && !f.moving) m.t = gone * rate; else m.t += dt * (clip === 'walk' || clip === 'run' ? 1.25 : 1);
      m.clip = clip;
      // monstro sem animação: pulinho ao andar, tranco ao bater e afunda ao cair
      const still = ready && !crowd.has(files!, clip === 'faint' ? 'faint' : f.moving ? 'walk' : clip), goneDown = since >= 0 && f.side === 'horda';
      m.y = still && f.moving ? Math.abs(Math.sin(m.t * 9)) * 0.12 * size : still && gone < 0.25 ? Math.sin(gone * Math.PI * 4) * 0.2 * size : 0;
      if (goneDown) m.y = -since * size * 0.9;
      m.show = ready && !(goneDown && since > 1.2);
      if (!ready && !(goneDown && since > 1.2) && d < MAX) {
        Q.setFromAxisAngle(UP, m.yaw); if (since >= 0) Q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.min(1, since * 3) * Math.PI / 2));
        doll.setMatrixAt(d, M.compose(P.set(m.x, m.y + (since >= 0 ? 0.25 : size / 2), m.z), Q, S.setScalar(size)));
        doll.setColorAt(d++, C.set(f.side === 'aster' ? '#5f86dc' : '#b2504f'));
      }
      life(f, m.x, m.z, size);
      const halo = auras.current.get(f.id);
      if (halo) { halo.position.set(m.x, 0, m.z); halo.visible = f.hp > 0; }
    }
    doll.count = d; box.count = back.count = b;
    for (const i of [doll, box, back]) { i.instanceMatrix.needsUpdate = true; if (i.instanceColor) i.instanceColor.needsUpdate = true; }
    flying.current = flying.current.filter((s) => clock.current - s.at < FLY);
    const shot = shots.current!; shot.count = flying.current.length;
    flying.current.forEach((s, i) => { const u = (clock.current - s.at) / FLY; shot.setMatrixAt(i, M.compose(P.set(s.x0 + (s.x1 - s.x0) * u, s.y + Math.sin(u * Math.PI) * 0.8, s.z0 + (s.z1 - s.z0) * u), Q.identity(), S.setScalar(s.big))); shot.setColorAt(i, C.set(s.color)); });
    shot.instanceMatrix.needsUpdate = true; if (shot.instanceColor) shot.instanceColor.needsUpdate = true;
    if (door.current) { const open = battle.gate.hp <= 0; door.current.rotation.x += ((open ? -Math.PI / 2 : 0) - door.current.rotation.x) * Math.min(1, dt * 4); }
    if (gem.current) { gem.current.rotation.y += dt * 0.6; gem.current.scale.setScalar(0.5 + 0.5 * battle.crystal.hp / battle.crystal.max); }
    frustum.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    crowd.update(members.current.values(), frustum);
    tick.current += raw;
    if (tick.current > 0.25 || battle.result !== was) { tick.current = 0; onTick(); setCries((l) => (l.some((c) => c.until <= clock.current) ? l.filter((c) => c.until > clock.current) : l)); }
  });

  return <>
    <primitive object={crowd.group} />
    <primitive object={yard} />
    {leads.map((f) => <group key={f.id} ref={(g) => { if (g) auras.current.set(f.id, g); else auras.current.delete(f.id); }}><CommandAuraFx aura={f.mil!.aura!} size={look(f).size} /></group>)}
    <group ref={door}><mesh position={[0, 1.4, 0]}><boxGeometry args={[4.5, 2.8, 0.35]} /><meshLambertMaterial color="#6b4a2f" /></mesh></group>
    <mesh ref={gem} position={[0, 2.2, battle.crystal.z]}><octahedronGeometry args={[1.5]} /><meshStandardMaterial color="#7fd6ff" emissive="#2f8fd0" emissiveIntensity={0.7} roughness={0.25} /></mesh>
    <instancedMesh ref={dummies} args={[undefined, undefined, MAX]} frustumCulled={false}><capsuleGeometry args={[0.24, 0.5, 4, 10]} /><meshLambertMaterial /></instancedMesh>
    <instancedMesh ref={backs} args={[undefined, undefined, MAX]} frustumCulled={false} renderOrder={8}><planeGeometry /><meshBasicMaterial color="#0d1726" transparent opacity={0.75} depthTest={false} fog={false} /></instancedMesh>
    <instancedMesh ref={bars} args={[undefined, undefined, MAX]} frustumCulled={false} renderOrder={9}><planeGeometry /><meshBasicMaterial transparent depthTest={false} fog={false} /></instancedMesh>
    <instancedMesh ref={shots} args={[undefined, undefined, 60]} frustumCulled={false}><sphereGeometry args={[0.13, 8, 6]} /><meshBasicMaterial /></instancedMesh>
    {cries.map((c) => { const f = battle.fighters.find((x) => x.id === c.id); return f && <Html key={c.id} position={[f.x, look(f).size + 0.7, f.z]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}><div className="npc-cry">{c.text}</div></Html>; })}
  </>;
}
