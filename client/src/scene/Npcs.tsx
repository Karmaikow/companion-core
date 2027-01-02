/**
 * Os NPCs andando pelo jogo (Admin → Chamado à Áster; regras em shared/rules/npcs.ts e npcLife.ts). Cada um segue a
 * rotina do relógio, igual para todos os jogadores; aqui ele desvia de parede, cumprimenta quem chega, conversa com os
 * conhecidos e abre a janela de conversa no clique. NPC sem modelo 3D não aparece. Não entram no combate.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { create } from 'zustand';
import { DEFAULT_WEATHER, NPC_SPEED, npcHereUntil, npcLeg, npcPoint, sanitizeNpc, type CompanionWorld, type NpcAction, type NpcDef, type NpcLeg, type WeatherConfig, type WeatherKind } from '@rules';
import { fetchCatalog } from '../backend/catalog';
import { hoverCursor } from '../ui/gameCursor';
import { openNpcTalk, useNpcTalk } from '../ui/NpcTalk';
import { CommandAuraFx } from './CommandAura';
import { Crowd, type CrowdMember } from './crowd';
import { pickFull } from './crowdMath';
import { releaseClone } from './fitTextures';
import { slideFields } from './meshField';
import { BODY_R, companionFocus, groundPointer, moveRequest, platformHeight, requestMove, resolveCollisions, type WorldShape } from './world';
import { loadWalkerBody, type WalkerBody } from './walkerBody';

/**
 * Até onde desenhar (m) e quantos no máximo. Os FULL_MAX mais perto (até FULL_R) têm o corpo completo, com sombra e troca
 * suave de animação; os outros são tropa (ver crowd.ts), que custa quase nada por cabeça.
 */
const VIEW_R = 80, MAX_SHOWN = 150, FULL_R = 12, FULL_SLACK = 2, FULL_MAX = 8;
/** distância em que ele nota o jogador, em que o nome aparece e de quanto em quanto tempo cumprimenta (ms) */
const NOTICE_R = 4.5, TAG_R = 9, GREET_EVERY = 60_000;
const KINDS = ['idle', 'walk', 'talk', 'wave', 'sit', 'gather', 'mine', 'pickup'];
const ACT_CLIP: Record<NpcAction, string> = { caminhar: 'idle', observar: 'idle', conversar: 'talk', coletar: 'gather', trabalhar: 'mine', sentar: 'sit', comer: 'pickup' };

const useNpcs = create<{ list: NpcDef[] }>(() => ({ list: [] }));
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as { __npcs: unknown }).__npcs = (rows: unknown[]) => useNpcs.setState({ list: rows.map(sanitizeNpc).filter((n): n is NpcDef => !!n) });

/** Onde cada NPC está na cena e para quem ele para (outro NPC ou o jogador). */
interface Pose { x: number; z: number; moving: boolean; hold: number; hx: number; hz: number; say?: string }
const poses = new Map<string, Pose>();
/** quem tem o corpo completo agora */
let full: ReadonlySet<string> = new Set();
/** NPC clicado: o Companion anda até ele e a conversa abre na chegada; outro clique de andar cancela. */
const wanted = { slug: '', move: 0 };
const frustum = new THREE.Frustum(), viewM = new THREE.Matrix4(), ball = new THREE.Sphere();

/** `map`: 'cidade', 'arredores' ou o Companion World (lá o lugar do NPC conta a partir da pedra-guia da região). */
export function NpcCrowd({ map, world, weather = DEFAULT_WEATHER }: { map: 'cidade' | 'arredores' | CompanionWorld; world: WorldShape; weather?: WeatherConfig }) {
  const list = useNpcs((s) => s.list);
  useEffect(() => {
    void fetchCatalog<{ slug: string; name: string; data: object }>('npcs').then((rows) => {
      useNpcs.setState({ list: rows.map((r) => sanitizeNpc({ ...r.data, slug: r.slug, name: r.name })).filter((n): n is NpcDef => !!n) });
    }, () => { /* sem catálogo: o mapa fica sem NPC */ });
  }, []);
  const mine = useMemo(() => list.filter((n) => n.model).flatMap((n): { npc: NpcDef; biome?: Record<WeatherKind, number> }[] => {
    if (typeof map === 'string') return n.place.map === map ? [{ npc: n }] : [];
    const site = map.sites.find((s) => !s.gate && map.biomes[s.biome].slug === n.place.map);
    return site ? [{ npc: { ...n, place: { ...n.place, x: n.place.x + site.x, z: n.place.z + site.z } }, biome: map.biomes[site.biome].settings.weather }] : [];
  }), [list, map]);
  const [shown, setShown] = useState<NpcDef[]>([]);
  const acc = useRef(1);
  const crowd = useMemo(() => new Crowd(KINDS), []);
  const members = useRef(new Map<string, CrowdMember>());
  useEffect(() => () => crowd.dispose(), [crowd]);
  useFrame(({ camera }, dt) => {
    frustum.setFromProjectionMatrix(viewM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    crowd.update(members.current.values(), frustum);
    acc.current += dt;
    if (acc.current < 0.5) return;
    acc.current = 0;
    const now = Date.now(), f = companionFocus;
    const next = mine.map(({ npc, biome }) => { const p = poses.get(npc.slug) ?? npc.place; return { npc, biome, d: Math.hypot(p.x - f.x, p.z - f.z) }; })
      .filter((o) => o.d < VIEW_R + o.npc.place.r && npcHereUntil(o.npc, now, weather, o.biome) !== null).sort((a, b) => a.d - b.d).slice(0, MAX_SHOWN).map((o) => o.npc);
    full = pickFull(next.map((n) => { const p = poses.get(n.slug) ?? n.place; return { id: n.slug, d: Math.hypot(p.x - f.x, p.z - f.z) }; }), full, FULL_R, FULL_SLACK, FULL_MAX);
    if (next.length !== shown.length || next.some((n) => !shown.includes(n))) setShown(next);
  });
  return <><primitive object={crowd.group} />{shown.map((n) => <Npc key={n.slug} npc={n} all={shown} world={world} crowd={crowd} members={members.current} />)}</>;
}

function Npc({ npc, all, world, crowd, members }: { npc: NpcDef; all: NpcDef[]; world: WorldShape; crowd: Crowd; members: Map<string, CrowdMember> }) {
  const root = useRef<THREE.Group>(null);
  const [body, setBody] = useState<WalkerBody | null>(null);
  const [near, setNear] = useState(false);
  const [speech, setSpeech] = useState<{ id: number; text: string } | null>(null);
  const url = npc.model!.url, anims = npc.model!.anims?.url;
  const gearKey = JSON.stringify(npc.gear);
  const files = useMemo(() => ({ url, anims: anims ? [{ url: anims, kind: 'special', name: 'pacote' }] : [], gear: npc.gear }), [url, anims, gearKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // o corpo completo só é montado quando alguém chega perto
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!asked) return;
    let alive = true;
    loadWalkerBody(files, KINDS, { size: npc.size }).then((b) => {
      b.model.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.raycast = () => {}; }); // o clique é no cilindro: a malha com ossos pesa
      if (alive) { S.current.clip = 'idle'; setBody(b); } else releaseClone(b.model);
    }, () => { /* arquivo fora do ar: ele só não aparece */ });
    return () => { alive = false; };
  }, [files, npc.size, asked]);
  useEffect(() => () => { if (body) { body.mixer.stopAllAction(); releaseClone(body.model); } }, [body]);
  useEffect(() => { if (!speech) return; const t = window.setTimeout(() => setSpeech(null), 2200 + speech.text.length * 55); return () => window.clearTimeout(t); }, [speech]);

  const S = useRef({ k: NaN, x: 0, z: 0, yaw: 0, stuck: 0, rest: false, clip: 'idle', t: Math.random() * 0.25, greet: 0, come: 0, told: NaN, reply: 0, skip: 0, grow: 0, near: false, line: 0, leg: null as NpcLeg | null, all });
  const solid = useRef<THREE.Group>(null);
  const say = (text: string) => { if (text.trim()) setSpeech({ id: performance.now(), text }); };
  useEffect(() => {
    const now = Date.now(), p = npcPoint(npcLeg(npc, now, all), now), s = S.current;
    resolveCollisions(p); s.x = p.x; s.z = p.z; s.k = NaN;
    const pose: Pose = { x: p.x, z: p.z, moving: false, hold: 0, hx: 0, hz: 0 };
    poses.set(npc.slug, pose); s.leg = null;
    const member: CrowdMember = { files, x: p.x, y: 0, z: p.z, yaw: s.yaw, size: npc.size, clip: 'idle', t: Math.random() * 5, show: false };
    members.set(npc.slug, member);
    return () => { if (poses.get(npc.slug) === pose) poses.delete(npc.slug); if (members.get(npc.slug) === member) members.delete(npc.slug); };
  }, [npc, files]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, dtRaw) => {
    const r = root.current, s = S.current, pose = poses.get(npc.slug), troop = members.get(npc.slug);
    if (!r || !pose || !troop) return;
    const dt = Math.min(dtRaw, 0.1), now = Date.now(), f = companionFocus;
    const fx = f.x - s.x, fz = f.z - s.z, fd = Math.hypot(fx, fz);
    if (!s.leg || now >= s.leg.end || s.all !== all) { s.leg = npcLeg(npc, now, all); s.all = all; }
    const leg = s.leg;
    if (leg.k !== s.k) {
      s.k = leg.k; s.stuck = 0; s.rest = false;
      // ficou para trás (aba escondida, parede) e ninguém está olhando: volta para a rotina
      if (fd > 35 && Math.hypot(s.x - leg.from.x, s.z - leg.from.z) > 3) { s.x = leg.from.x; s.z = leg.from.z; }
    }
    const talking = useNpcTalk.getState().npc?.slug === npc.slug, hold = talking || pose.hold > now;
    // jogador: nome, cumprimento e o clique que pediu conversa
    s.t += dt;
    if (s.t > 0.25) {
      s.t = 0;
      const tag = fd < TAG_R && full.has(npc.slug); if (tag !== s.near) { s.near = tag; setNear(tag); }
      if (tag && fd < NOTICE_R && now > s.greet && !hold && npc.greeting !== 'ignora') {
        s.greet = now + GREET_EVERY; pose.hold = now + 5000; pose.hx = f.x; pose.hz = f.z;
        if (npc.greeting !== 'olha' && npc.lines.length) say(npc.lines[s.line++ % npc.lines.length]);
        if (npc.greeting === 'aproxima') s.come = now + 5000;
      }
      if (wanted.slug === npc.slug) {
        if (moveRequest.id !== wanted.move) { wanted.slug = ''; pose.hold = 0; }
        else if (fd < 2.4) { wanted.slug = ''; pose.hold = 0; setSpeech(null); openNpcTalk(npc, () => pose); }
      }
      if (pose.say && now > s.reply) { if (!s.reply) s.reply = now + 3200; else { say(pose.say); pose.say = undefined; s.reply = 0; } }
    }
    // aonde vai agora
    const come = s.come > now && !talking && fd > 1.7;
    const tx = come ? f.x : leg.to.x, tz = come ? f.z : leg.to.z, dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
    const moving = come || (!hold && !s.rest && d > 0.15);
    let look = s.yaw, speed = 0;
    if (moving) {
      const step = Math.min(d, NPC_SPEED * (come ? 1.3 : 1) * dt), before = { x: s.x, z: s.z }, next = { x: s.x + (dx / d) * step, z: s.z + (dz / d) * step };
      const level = world.heightAt(before.x, before.z) + platformHeight(before.x, before.z, world.heightAt(before.x, before.z));
      const hit = resolveCollisions(next), wall = slideFields(before, next, level, BODY_R);
      const gone = Math.hypot(next.x - before.x, next.z - before.z);
      // parede no caminho: escorrega um pouco e, se não sai do lugar, faz a ação ali mesmo
      if ((hit || wall) && gone < step * 0.35) { s.stuck += dt; if (s.stuck > 1.2) { s.rest = true; s.come = 0; } } else s.stuck = Math.max(0, s.stuck - dt);
      speed = gone / Math.max(dt, 1e-3);
      if (gone > 1e-4) look = Math.atan2(next.x - before.x, next.z - before.z);
      s.x = next.x; s.z = next.z;
    } else if (talking) look = Math.atan2(fx, fz);
    else if (hold) look = Math.atan2(pose.hx - s.x, pose.hz - s.z);
    else if (leg.act === 'conversar' && leg.with) {
      const o = poses.get(leg.with);
      if (o && Math.hypot(o.x - s.x, o.z - s.z) < 3.5) {
        look = Math.atan2(o.x - s.x, o.z - s.z);
        if (s.told !== leg.k && !o.moving && useNpcTalk.getState().npc?.slug !== leg.with) {
          s.told = leg.k; o.hold = now + 9000; o.hx = s.x; o.hz = s.z;
          const friend = all.find((n) => n.slug === leg.with), rel = npc.relations.find((x) => x.npc === leg.with);
          if (fd < 20) { say(rel?.line || npc.lines[leg.k % Math.max(1, npc.lines.length)] || ''); o.say = friend?.relations.find((x) => x.npc === npc.slug)?.line || friend?.lines[leg.k % Math.max(1, friend.lines.length)]; }
        }
      }
    }
    pose.x = s.x; pose.z = s.z; pose.moving = moving;
    const turn = Math.atan2(Math.sin(look - s.yaw), Math.cos(look - s.yaw));
    s.yaw += turn * Math.min(1, dt * 7);
    const ground = world.heightAt(s.x, s.z);
    r.position.set(s.x, ground + platformHeight(s.x, s.z, ground), s.z);
    r.rotation.y = s.yaw;
    s.grow = Math.min(1, s.grow + dt * 2); r.scale.setScalar(s.grow); // chega crescendo, em vez de piscar na frente da pessoa
    // corpo completo perto; enquanto ele não chega, ou de longe, a tropa
    const wants = full.has(npc.slug) || talking;
    if (wants && !asked) setAsked(true);
    const whole = !!body && (wants || !crowd.ready(files));
    const greetWave = hold && !talking && s.greet - now > GREET_EVERY - 2600 && npc.greeting !== 'olha';
    const friendNear = leg.act !== 'conversar' || (!!leg.with && poses.has(leg.with));
    let clip = moving && speed > 0.1 ? 'walk' : greetWave ? 'wave' : talking || (hold && speech) ? 'talk' : hold ? 'idle' : friendNear ? ACT_CLIP[leg.act] : 'idle';
    const pace = clip === 'walk' ? Math.min(1.8, Math.max(0.5, speed / (body?.walk ?? crowd.walk(files) * npc.size))) : 1;
    troop.show = !whole; troop.x = s.x; troop.y = r.position.y; troop.z = s.z; troop.yaw = s.yaw; troop.size = npc.size * s.grow; troop.clip = clip; troop.t += dt * pace;
    if (solid.current) solid.current.visible = whole;
    if (!whole || !body) return;
    // fora da tela não anima nem desenha
    ball.center.set(s.x, r.position.y + npc.size / 2, s.z); ball.radius = npc.size * 1.2;
    body.model.visible = frustum.intersectsSphere(ball);
    s.skip += dt;
    if (!body.model.visible) return;
    if (!body.actions.has(clip)) clip = 'idle';
    if (clip !== s.clip) {
      const to = body.actions.get(clip), from = body.actions.get(s.clip);
      if (to) { to.reset().fadeIn(0.25).play(); if (from && from !== to) from.fadeOut(0.25); s.clip = clip; }
    }
    if (clip === 'walk') body.actions.get('walk')!.timeScale = pace;
    body.mixer.update(s.skip); s.skip = 0;
  });

  const pick = useMemo(() => ({
    onPointerDown: (e: ThreeEvent<PointerEvent>) => {
      if (e.nativeEvent.button !== 0) return;
      e.stopPropagation();
      if (groundPointer.down) { clearTimeout(groundPointer.down.timer); groundPointer.down = null; }
      const p = poses.get(npc.slug); if (!p) return;
      const a = Math.atan2(companionFocus.z - p.z, companionFocus.x - p.x);
      p.hold = Date.now() + 20_000; p.hx = companionFocus.x; p.hz = companionFocus.z;
      requestMove(new THREE.Vector3(p.x + Math.cos(a) * 1.5, 0, p.z + Math.sin(a) * 1.5));
      wanted.slug = npc.slug; wanted.move = moveRequest.id;
    },
    onPointerOver: () => hoverCursor('apontar'),
    onPointerOut: () => hoverCursor(null),
  }), [npc.slug]);
  useEffect(() => () => hoverCursor(null), []);

  return (
    <group ref={root}>
      {body && <group ref={solid}>
        <primitive object={body.model} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <circleGeometry args={[0.36 * npc.size, 20]} />
          <meshBasicMaterial color="#000" transparent opacity={0.18} depthWrite={false} />
        </mesh>
      </group>}
      {npc.military?.aura && <CommandAuraFx aura={npc.military.aura} size={npc.size} />}
      <mesh visible={false} position={[0, npc.size / 2, 0]} {...pick}><cylinderGeometry args={[Math.max(0.4, npc.size * 0.32), Math.max(0.4, npc.size * 0.32), npc.size * 1.1, 8]} /></mesh>
      {near && <Html position={[0, npc.size + 0.3, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div className="remote-stack">
            {speech && <div className="speech remote-speech" key={speech.id}>{speech.text}</div>}
            <div className="remote-tag npc-tag" style={{ ['--c' as string]: npc.military ? '#8fb4ff' : '#e0b46a' }}>{npc.name}{npc.title && <small>{npc.title}</small>}</div>
          </div>
      </Html>}
    </group>
  );
}
