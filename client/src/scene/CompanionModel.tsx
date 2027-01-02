/**
 * Companion em 3D: o modelo aprovado na Fábrica + animações vindas de outros .GLB do mesmo rig.
 * Ela passeia pela clareira: anda até um ponto, para, respira, às vezes dorme à noite ou comemora conquistas.
 * A velocidade de andar vem do próprio passo da animação (deslocamento da raiz ÷ duração), para as patas não patinarem.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { fitTextures, releaseClone } from './fitTextures';
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { attackVariant, strideSpeed, gameTime, COMPANION_ANIM_SLOTS, parseAnimRef } from '@rules';
import { crossed, gatherAct, gatherHit, measureStrike, type Strike } from './gatherStrike';
import type { CompanionModelFiles } from '../backend/types';
import { CLEAR_R, companionFocus, companionPose, autopilot, socialHold, moveRequest, attackRequest, attackPick, teleport, resolveCollisions, platformHeight, BODY_R, type WorldShape } from './world';
import { slideFields } from './meshField';
import { work, useEcos } from '../ecos/ecosStore';
import { SpeechBubble } from './SpeechBubble';
import { Appendages, findAnchors, type AppendageSpec } from './Appendages';
import { EquipmentLayer, GatheringTool, findGearBones } from './Equipment';
import { aim, combatInput, chargeState, fxQueue, moveInput, requestSkill, skillInput, targets } from './Combat';
import { canAct, spendStamina, tickVitals, vitals } from './vitals';
import { useSkills, aiCast } from '../ui/skillState';
import { settings } from '../settings';
import { brain, idleChatter, say, tickClear } from './brain';
import { weatherNow } from './Weather';
import { spendSp } from './vitals';
import type { Target } from './Combat';
import { gameVfx } from './vfx/engine';
import { Shield } from './vfx/recipes';
import { stickYaw, touchAim } from './touchAim';
import { basicAttack, bowShot, ELEMENTS, RANK_POWER, NODE_KINDS, type WeaponKind, type EquipSlot, type ItemDef, type SpeciesKey, type ToolKey } from '@rules';
import { basicHit, castSkill, combat } from '../build/combatStats';
import { cadenceFired, cadencePress, markPlayerAct, playerFighting, playerHolding, styleNow, timeScale, tryCombo } from './comboState';
import {
  facingYaw,
  inPlace,
  loadCompanionBundle,
  loadGltf,
  restBox,
  sanitizeSkins,
  type LoadedCompanion,
} from './companionGltf';

export { facingYaw, inPlace, loadGltf, restBox, sanitizeSkins };

/** O que o Companion carrega: itens visíveis, a arma (escolhe o ataque) e o que muda o dano. */
export interface Gear { items: ItemDef[]; /** espaço de cada peça (slug → espaço) */ slots?: Record<string, EquipSlot>; weapon: ItemDef | null; species: SpeciesKey | null; color: string; poder: number; /** id do Companion: pegada ajustada para este modelo */ modelKey?: string | null }

/** Pedido: o Companion andava devagar demais; o passo natural da animação vezes 2. */
const SPEED_BOOST = 2;

const ONCE = new Set(['happy', 'jump', 'attack', 'hurt', 'eat', 'cast', 'shoot', 'dodge', 'wave', 'getup', 'fidget']);

/** Vetores reutilizáveis no loop de quadro para evitar alocações por frame no Garbage Collector. */
const tmpTo = new THREE.Vector3();
const tmpFv = new THREE.Vector3();
const tmpAim = new THREE.Vector3();

/** Onde o Companion pode andar. No Refúgio: a clareira em volta do altar. No mundo aberto: longe, com passeios perto de onde está. */
export interface Roam {
  /** em casa (Refúgio): passeia sozinho mesmo sem "Explorar sozinho" */
  free?: boolean;
  limit: number;                                   // raio máximo a partir da origem
  wander: (x: number, z: number) => [number, number]; // próximo passeio sozinho
  /** explorar sozinho: um destino distante (a próxima pedra-guia); null = só passeia */
  goal?: { current: THREE.Vector3 | null };
  start?: [number, number];
}
const REFUGE_ROAM: Roam = {
  free: true,
  limit: CLEAR_R - 0.4,
  wander: () => { const a = Math.random() * Math.PI * 2, rr = 2.3 + Math.random() * (CLEAR_R - 4); return [Math.cos(a) * rr, Math.sin(a) * rr]; },
};

export function CompanionModel({ files, world, burstKey, speech, onFail, roam = REFUGE_ROAM, appendages, speed = 1, gear }: { /** armas e equipamentos */ gear?: Gear | null; /** velocidade da classe (1 = padrão) */ speed?: number; files: CompanionModelFiles; world: WorldShape; burstKey: number; speech: string | null; onFail: () => void; roam?: Roam; /** cauda e asas da classe, desenhadas por código */ appendages?: AppendageSpec | null }) {
  const [loaded, setLoaded] = useState<LoadedCompanion | null>(null);
  // O objeto `files` é recriado a cada atualização do servidor (mesmos arquivos): recarregar por identidade trocava o
  // modelo no meio da corrida e ele deslizava sem animar. Só recarrega quando os endereços mudam.
  const filesKey = files.url.split('?')[0] + '|' + files.anims.map((a) => a.url.split('?')[0] + ':' + a.kind).join(',');
  const filesRef = useRef(files); filesRef.current = files;
  // quem chama passa uma função nova a cada desenho: ela não pode recarregar o modelo
  const failRef = useRef(onFail); failRef.current = onFail;
  useEffect(() => {
    let alive = true;
    loadCompanionBundle(filesRef.current)
      .then((res) => { if (alive) setLoaded(res); })
      .catch(() => alive && failRef.current());
    return () => { alive = false; };
  }, [filesKey]);
  if (!loaded) return null;
  return <Walker loaded={loaded} world={world} burstKey={burstKey} speech={speech} roam={roam} appendages={appendages ?? null} speed={speed} gear={gear ?? null} />;
}

/** Por conta própria (sem ordem), não persegue monstro além disto do lugar onde foi deixada (m). */
const HOME_LEASH = 16;

function Walker({ loaded, world, burstKey, speech, roam, appendages, speed, gear }: { loaded: LoadedCompanion; world: WorldShape; burstKey: number; speech: string | null; roam: Roam; appendages: AppendageSpec | null; speed: number; gear: Gear | null }) {
  const root = useRef<THREE.Group>(null);
  const pose = useRef<THREE.Group>(null);
  const animMap = useSkills((s) => s.animMap);
  const { model, scale, mixer, actions, walkSpeed: natWalk, runSpeed: natRun, anchors, gearBones, strikes } = useMemo(() => {
    // cópia com esqueleto próprio: o React pode repetir este cálculo, e o original não pode ser movido entre grupos
    const model = cloneSkinned(loaded.gltf.scene);
    sanitizeSkins(model);
    // texturas de 2048 (~22 MB de vídeo cada) para um boneco de 1 m na tela: 1024 basta, como os outros jogadores
    fitTextures(model, 1024);
    model.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const box = restBox(model), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const scale = 1.0 / Math.max(0.05, size.y); // todo Companion fica com ~1 m na primeira forma
    model.position.set(-c.x, -box.min.y, -c.z);
    const orient = new THREE.Group(); orient.rotation.y = -facingYaw(model); orient.add(model);
    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    let stride = 0, runPick: LoadedCompanion['clips'][number] | null = null;
    // "Parado" que na verdade anda: o Tripo às vezes exporta o rig do corpo já com a animação de andar.
    // Se o clipe de parado desloca o corpo ou é igual ao de andar, ele não serve como parado (fica a respiração procedural).
    const sig = (c: THREE.AnimationClip) => c.duration.toFixed(3) + ':' + c.tracks.length + ':' + c.tracks.slice(0, 3).map((t) => Array.from(t.values.slice(0, 8)).map((v) => v.toFixed(3)).join(',')).join('|');
    const walkClip = loaded.clips.find((c2) => c2.kind === 'walk');
    const clips = loaded.clips.filter((c2) => {
      if (c2.kind !== 'idle') return true;
      const moves = c2.stride * scale > 0.12;
      const sameAsWalk = !!walkClip && sig(walkClip.clip) === sig(c2.clip);
      if (moves || sameAsWalk) { console.warn('[Companion] o clipe "parado" parece de andar; usando respiração no lugar'); return false; }
      return true;
    });
    for (const c2 of clips) {
      // golpe próprio de cada arma ("sword slash" → attack:espada); o primeiro golpe também vale como "attack"
      const variant = c2.kind === 'attack' ? attackVariant(c2.clip.name) : null;
      if (variant && !actions.has('attack:' + variant)) { const av = mixer.clipAction(c2.clip); av.setLoop(THREE.LoopOnce, 1); actions.set('attack:' + variant, av); }
      if (actions.has(c2.kind)) continue;
      const a = mixer.clipAction(c2.clip);
      if (ONCE.has(c2.kind)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; }
      actions.set(c2.kind, a);
      if (c2.kind === 'walk') stride = c2.stride * scale;
    }
    // cada clipe também por nome ("clip:<nome>"), para as escolhas do Administrador; cópia do clipe = animação própria,
    // tocada uma vez (não mexe no laço de quem usa o mesmo clipe como "andar" ou "correr")
    for (const c2 of loaded.clips) {
      const key = 'clip:' + c2.clip.name;
      if (actions.has(key)) continue;
      const a = mixer.clipAction(c2.clip.clone()); a.setLoop(THREE.LoopOnce, 1); actions.set(key, a);
    }
    // escolhas do Administrador (aba Animações): o clipe de cada papel ("slot:<papel>"), por cima do automático
    for (const sl of COMPANION_ANIM_SLOTS) {
      const ref = parseAnimRef(animMap['slot:' + sl.key]);
      if (!ref || ref === 'procedural') continue;
      const hit = loaded.clips.find((c2) => c2.clip.name === ref.clip && (ref.file === '*' || c2.src === ref.file));
      if (!hit) continue;
      const a = mixer.clipAction(hit.clip.clone());
      if (!sl.loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = sl.key === 'faint'; }
      actions.set(sl.key, a);
      if (sl.key === 'walk') stride = hit.stride * scale;
      if (sl.key === 'run') runPick = hit;
    }
    // sem "parado": em vez da pose de braços abertos (bind pose), o primeiro quadro do andar/correr, parado
    if (!actions.has('idle')) {
      const base = loaded.clips.find((c2) => c2.kind === 'walk') ?? loaded.clips.find((c2) => c2.kind === 'run') ?? loaded.clips[0];
      if (base) { const a = mixer.clipAction(base.clip.clone()); a.timeScale = 0; actions.set('idle', a); }
    }
    const walkSpeed = actions.has('walk') ? strideSpeed(stride, 1, 0.7) : 0.7;
    const run = runPick ?? loaded.clips.find((c2) => c2.kind === 'run');
    const runSpeed = run ? strideSpeed(run.stride * scale, 1, walkSpeed * 2) : walkSpeed * 1.8;
    const gearBones = findGearBones(model);
    // coleta: em que instante de cada animação a mão acerta (som, lascas e tremor do recurso saem dali)
    const strikes = new Map<string, Strike | null>();
    if (gearBones.mao_direita) for (const k of ['chop', 'mine', 'gather', 'pickup', 'attack']) {
      const a = actions.get(k); if (a) strikes.set(k, measureStrike(mixer, a, gearBones.mao_direita, scale));
    }
    return { model: orient, scale, mixer, actions, walkSpeed, runSpeed, anchors: findAnchors(model), gearBones, strikes };
  }, [loaded, animMap]);

  // Velocidade: o dobro do passo natural da animação × a velocidade da classe. A animação acelera junto
  // (timeScale), então os pés continuam sem patinar.
  const mul = SPEED_BOOST * speed;
  const walkSpeed = natWalk * mul, runSpeed = natRun * mul;
  useEffect(() => {
    const w = actions.get('walk'), r = actions.get('run');
    if (w) w.timeScale = Math.min(3, Math.max(0.5, mul));
    if (r) r.timeScale = Math.min(3, Math.max(0.5, mul));
  }, [actions, mul]);

  const start = roam.start ?? [1.6, 1.4];
  const st = useRef({ target: new THREE.Vector3(start[0], 0, start[1]), wait: 2, act: '' as string, yaw: 0, burst: burstKey, once: 0, player: false, running: false, req: moveRequest.id, tp: teleport.id, blocked: 0, lift: 0, stuck: false, jumpT: -1, jumpId: moveInput.jumpId, sitId: moveInput.sitId, sitting: false, guarding: false, click: false, clickUser: false, idleT: 0, fidgetAt: 10 });
  const swing = useRef({ act: '', prev: -1, t: 0 });
  // WASD / setas: a pessoa conduz o Companion (relativo à câmera); corre por padrão, Shift anda devagar. Digitando no chat, as teclas são ignoradas.
  const keys = useRef(new Set<string>());
  useEffect(() => {
    const typing = () => { const el = document.activeElement; return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable); };
    const down = (e: KeyboardEvent) => {
      if (typing()) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) { keys.current.add(k); if (k.startsWith('arrow')) e.preventDefault(); }
      if (e.repeat) return;
      if (k === ' ') { e.preventDefault(); moveInput.jumpId++; }
      if (k === 'c') moveInput.sitId++;
      if (k === 'e') moveInput.block = true;
    };
    const up = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); keys.current.delete(k); if (k === 'e') moveInput.block = false; };
    const clear = () => { keys.current.clear(); moveInput.block = false; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); };
  }, []);
  const fwd = useMemo(() => new THREE.Vector3(), []);
  const play = (kind: string, fade = 0.3) => {
    const s = st.current;
    const next = actions.get(kind);
    // só pula se já estiver tocando de verdade (modelo trocado ou animação apagada por outra = toca de novo)
    // "ativa" = agendada no mixer e ligada. Não dá para usar isRunning(): o "parado" de reserva (primeiro quadro do
    // andar) tem timeScale 0 e nunca conta como rodando — o jogo reiniciava o parado a cada quadro e a corrida nunca
    // terminava de sumir (corria parada e misturava as poses).
    const live = (a: THREE.AnimationAction) => a.isScheduled() && a.enabled;
    if (s.act === kind && (!next || live(next))) return;
    if (next) next.reset().setEffectiveWeight(1).fadeIn(fade).play();
    // apaga todas as outras (sem animação de parado, o corpo volta à pose de descanso e respira).
    // Compara a animação, não o nome: "attack" e "attack:faca" podem ser o mesmo clipe — apagar pelo nome apagava
    // o próprio golpe (braços abertos) ou a corrida (deslizava parado).
    actions.forEach((a) => { if (a !== next && live(a) && a.getEffectiveWeight() > 0) a.fadeOut(fade); });
    s.act = kind;
  };
  useEffect(() => { st.current.act = ''; return () => { mixer.stopAllAction(); }; }, [mixer]);
  // testes no navegador (só no dev): estado das animações
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __anim: unknown }).__anim = () => ({ act: st.current.act, once: st.current.once, running: st.current.running, list: [...actions.entries()].map(([k, a]) => [k, a.getClip().name, a.isRunning(), +a.getEffectiveWeight().toFixed(2), a.enabled, +a.timeScale.toFixed(2)]) });
  }, [actions]);

  // ---- ataque: golpe/magia ao apertar; arco carrega enquanto segura e atira ao soltar
  const charge = useRef(0);
  /** onde ela foi deixada: o passeio sozinho e a perseguição ficam em volta daqui */
  const home = useRef({ x: start[0], z: start[1], set: false });
  const cb = useRef({ press: combatInput.pressId, release: combatInput.releaseId, charging: false, held: 0, cd: 0, lunge: 0, want: 0, skill: skillInput.id, ai: { think: 0, skillT: 1, target: null as Target | null, engaged: null as Target | null, fleeFrom: null as Target | null, fleeing: false, hitSeen: 0, lowSaid: 0, auto: false }, move: null as null | { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; arc: number }, atkReq: attackRequest.id });
  useEffect(() => { skillInput.body = true; return () => { skillInput.body = false; }; }, []);
  const prof = useMemo(() => basicAttack(gear?.weapon ?? null, gear?.species), [gear?.weapon, gear?.species]);
  const ESSENCE_FX: Record<string, string> = { fogo: 'chamas', agua: 'gotas', terra: 'pedras', vento: 'vento', luz: 'luz', sombra: 'sombra', gelo: 'gelo', raio: 'raios', natureza: 'folhas', veneno: 'veneno' };
  const fxColor = gear?.weapon?.essence ? ELEMENTS[gear.weapon.essence].glow : gear?.color ?? '#ffd56b';
  // Constelação Viva: Força (armas físicas) ou Magia (cajado, varinha, orbe…) escalam o golpe; o equipamento já entra na potência
  const basic = () => basicHit(prof.ranged, gear?.weapon?.essence ?? null);
  const damageOf = (mul = 1) => Math.max(1, Math.round(20 * prof.power * basic().power * mul * styleNow().damage));
  const cadence = () => prof.cadence * combat.d.attackSpeed; // velocidade de ataque = frequência
  /** O golpe básico que acabou de sair conta como toque da Cadência; se fechou a sequência e há SP, sai a técnica. */
  const fireCadence = (): boolean => {
    const cad = cadencePress('B');
    if (!cad) return false;
    const fz = castSkill(cad.skill, styleNow().damage * cad.mult);
    if (!spendSp(fz.cost)) return false;
    cadenceFired(cad.skill, cad.perfect);
    requestSkill({ skill: cad.skill, level: 1, color: cad.skill.essence ? ELEMENTS[cad.skill.essence].glow : fxColor, frozen: fz });
    return true;
  };
  // mira do mouse (PC): o ponto do chão sob o cursor, na altura do Companion
  const aimRay = useMemo(() => ({ ray: new THREE.Raycaster(), plane: new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit: new THREE.Vector3() }), []);
  const mouseGround = (state: { camera: THREE.Camera; pointer: THREE.Vector2 }, at: THREE.Vector3, use: 'attack' | 'skill' = 'attack') => {
    if (!aim.mouse) return null;
    if ((use === 'attack' ? settings().attackAim : settings().skillAim) === 'alvo') return null; // Ajustes: mira no monstro mais perto
    aimRay.ray.setFromCamera(state.pointer, state.camera); aimRay.plane.constant = -at.y;
    const h = aimRay.ray.ray.intersectPlane(aimRay.plane, aimRay.hit);
    return h && Math.hypot(h.x - at.x, h.z - at.z) > 0.15 ? h : null;
  };
  // animação escolhida no Administrador: "clip:<nome>" ou "kind:<tipo>" (vale só se o modelo tiver)
  const chosen = (key: string): string | null => {
    const v = useSkills.getState().animMap[key];
    if (!v) return null;
    const k = v.startsWith('clip:') ? v : v.startsWith('kind:') ? v.slice(5) : null;
    return k && actions.has(k) ? k : null;
  };
  const camYaw = (state: { camera: THREE.Camera }) => { state.camera.getWorldDirection(fwd); return Math.atan2(fwd.x, fwd.z); };
  // sem mouse (celular): o direcional aponta; solto, o alvo mais perto (touchAim.ts)
  const fingerAim = (state: { camera: THREE.Camera }, at: THREE.Vector3, range: number) => touchAim(at, stickYaw(moveInput.stick, camYaw(state)), targets.values(), range);
  /** para onde o arco carregado aponta; null = fica como está */
  const bowAim = (state: { camera: THREE.Camera; pointer: THREE.Vector2 }, at: THREE.Vector3, range: number): number | null => {
    const mg = mouseGround(state, at);
    if (!mg) return fingerAim(state, at, prof.range + 1)?.yaw ?? null;
    // mouse: o ponto sob o cursor, e um alvo bem perto dessa direção puxa a mira
    const base = Math.atan2(mg.x - at.x, mg.z - at.z);
    let want = base, best = 0.2;
    targets.forEach((tg) => {
      const dx = tg.x - at.x, dz = tg.z - at.z, dist = Math.hypot(dx, dz);
      if (dist > range + 1.5 || dist < 0.5) return;
      let da = Math.atan2(dx, dz) - base; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      if (Math.abs(da) < best) { best = Math.abs(da); want = Math.atan2(dx, dz); }
    });
    return want;
  };
  const shield = useMemo(() => new Shield(gameVfx), []);
  useEffect(() => () => { chargeState.active = false; vitals.blocking = false; shield.stop(); }, [shield]);
  // cópia nova do modelo (outro arquivo, outras animações): solta o esqueleto da anterior
  useEffect(() => () => { mixer.stopAllAction(); releaseClone(model); }, [model, mixer]);

  useFrame((state, dtRaw) => {
    const dt = dtRaw * timeScale();
    const s = st.current, r = root.current, p = pose.current;
    if (!r || !p) return;
    companionPose.yaw = s.yaw; companionPose.down = vitals.down > 0; // para os outros jogadores verem (presença)
    const t = state.clock.elapsedTime;
    const cs = cb.current;
    cs.cd -= dt;
    tickVitals(Math.min(dt, 0.1));
    // desmaiou (HP zerou): cai e fica até a vida voltar
    if (vitals.down > 0) {
      if (s.act !== 'faint' && s.act !== 'faint-rest') { play(actions.has('faint') ? 'faint' : 'idle', 0.15); s.act = 'faint'; }
      const fa = actions.get('faint'); if (fa && fa.time > fa.getClip().duration * 0.9) fa.paused = true;
      if (!fa) p.rotation.z = Math.min(Math.PI / 2.4, p.rotation.z + dt * 4);
      vitals.blocking = false; shield.stop(); s.sitting = false; s.target.copy(r.position); s.once = 0;
      chargeState.active = false; cs.charging = false;
      mixer.update(dt);
      return;
    }
    if (s.act === 'faint') { const fa = actions.get('faint'); if (fa) fa.paused = false; p.rotation.z = 0; s.act = ''; say('revive', {}, { force: true }); }
    // sentar (C): fica sentado até mexer
    if (moveInput.sitId !== s.sitId) { s.sitId = moveInput.sitId; s.sitting = !s.sitting; if (s.sitting) { s.target.copy(r.position); s.player = false; } }
    // defesa (segurar E): escudo na frente, anda devagar, corta 75% do dano; gasta stamina
    const guard = moveInput.block && vitals.st > 1 && !cs.charging;
    vitals.blocking = guard;
    if (guard) { s.sitting = false; shield.update(r.position, s.yaw, '#9fd8ff', dt); } else shield.stop();
    // pulo (Espaço)
    if (moveInput.jumpId !== s.jumpId) {
      s.jumpId = moveInput.jumpId; markPlayerAct();
      if (s.jumpT < 0 && !guard && s.once <= 0 && spendStamina(15)) { s.jumpT = 0; s.sitting = false; const ja = actions.get('jump'); if (ja) { play('jump', 0.08); ja.timeScale = Math.max(1, ja.getClip().duration / 0.62); s.act = 'jump'; } }
    }
    // ---- cérebro: agir sozinha (explorando, com uma ordem, ou se defendendo). O teclado do jogador manda mais.
    const conf = settings(), ai = cs.ai, order0 = brain.order;
    if (order0 && 'until' in order0 && performance.now() > order0.until) brain.order = null;
    const order = brain.order;
    const driving = [...keys.current].some((k2) => k2 !== 'shift') || s.click || moveInput.stick.on; // andando por clique: a ordem do jogador vale até chegar
    // Controle manual: teclado, joystick, clique no chão feito pela pessoa, defesa ou o arco carregando (atacar, a
    // barra e o pulo marcam nos próprios lugares). Enquanto isso durar, e por `aiWait` segundos depois do último
    // comando, a Companion não decide nada sozinha — era aí que as duas vontades brigavam: a pessoa soltava a tecla
    // e, no quarto de segundo seguinte, ela já corria para outro alvo, fugia ou voltava a explorar.
    const manual = [...keys.current].some((k2) => k2 !== 'shift') || moveInput.stick.on || (s.click && s.clickUser) || guard || cs.charging || combatInput.holding;
    if (manual) markPlayerAct();
    const hold = playerHolding(conf.aiWait);
    // por conta própria só com "Explorar sozinho" ligado (ou em casa, no Refúgio); uma ordem da pessoa vale sempre
    const auto = !!roam.free || autopilot.on;
    if (ai.auto && !auto && !order && !s.player && !s.click) { s.target.copy(r.position); s.running = false; ai.target = null; ai.fleeFrom = null; } // desligou: para onde está
    ai.auto = auto;
    ai.think -= dt; ai.skillT -= dt;
    if (vitals.hitId !== ai.hitSeen) { ai.hitSeen = vitals.hitId; say('hurt', {}, { chance: 0.35 }); }
    const hpR = vitals.hp / Math.max(1, vitals.hpMax);
    // clique no monstro: ordem de ataque (vai até ele e golpeia até ele cair, ou até a pessoa mandar andar)
    if (attackRequest.id !== cs.atkReq) { cs.atkReq = attackRequest.id; s.click = false; s.player = false; s.sitting = false; ai.think = 0; ai.engaged = null; }
    let focusT = attackPick.focus ? targets.get(attackPick.focus) ?? null : null;
    if (focusT && (focusT.r < 0 || (focusT.creature && focusT.creature.hp() <= 0) || Math.hypot(focusT.x - r.position.x, focusT.z - r.position.z) > 30)) { attackPick.focus = null; focusT = null; }
    if (ai.think <= 0) {
      ai.think = 0.25; ai.target = null; ai.fleeFrom = null;
      // "limpe a área": o andamento da ordem (lutar → recolher → próxima área) só anda quando ela está por conta própria
      const clear = order?.kind === 'clear' ? order : null;
      if (clear && !hold && !manual) {
        let inArea = 0;
        targets.forEach((tg) => { const c = tg.creature; if (c && tg.r >= 0 && c.hp() > 0 && Math.hypot(tg.x - clear.x, tg.z - clear.z) <= clear.radius + tg.r) inArea++; });
        tickClear(clear, r.position, inArea, 0.25);
      }
      if (focusT && !cs.charging && order?.kind !== 'flee') ai.target = focusT;
      else if (!driving && !cs.charging && !hold && (auto || order || socialHold.group)) {
        let threat: Target | null = null, td = Infinity, prey: Target | null = null, pd = Infinity;
        // com uma ordem de caça ela procura longe (antes: 18 m, e sem nada perto ficava passeando)
        const grpHunt = socialHold.group?.activity === 'cacar' || socialHold.group?.activity === 'missao';
        const huntR = order?.kind === 'hunt' ? 40 : clear ? 80 : grpHunt ? 22 : 12;
        targets.forEach((tg) => {
          const c = tg.creature; if (!c || tg.r < 0 || c.hp() <= 0) return;
          const dd = Math.hypot(tg.x - r.position.x, tg.z - r.position.z);
          if (c.hostile() && dd < 10 && dd < td) { td = dd; threat = tg; }
          const fits = order?.kind === 'hunt' ? order.arrived && (!order.creature || order.creature === c.slug)
            : clear ? clear.phase === 'fight' && Math.hypot(tg.x - clear.x, tg.z - clear.z) <= clear.radius + tg.r
            : true;
          if (fits && dd < huntR && dd < pd) { pd = dd; prey = tg; }
        });
        const lowHp = conf.fleeAt > 0 && hpR < conf.fleeAt && !!threat && td < 9;
        if (order?.kind === 'flee' || lowHp) {
          ai.fleeFrom = threat;
          if (lowHp && performance.now() - ai.lowSaid > 15000) { ai.lowSaid = performance.now(); say('low-hp', {}, { force: true }); }
        } else {
          const exploring = !!roam.goal?.current;
          // em grupo (seguindo o líder) também caça o que aparecer perto, junto com ele
          const hunting = order?.kind === 'attack' || order?.kind === 'hunt' || clear?.phase === 'fight' || (exploring && conf.posture === 'cacadora') || (grpHunt && conf.posture !== 'pacifica');
          if (hunting && prey) ai.target = prey;
          else if (conf.posture !== 'pacifica' && threat && td < 7) ai.target = threat; // se defende de quem vem brigar
        }
      }
    }
    let aiYaw: number | null = null;
    // onde ela foi deixada: acompanha enquanto a pessoa conduz, há ordem, viagem, grupo ou fuga; parada, fica
    if (driving || s.click || s.player || order || ai.fleeing || roam.goal?.current || socialHold.follow || !home.current.set) home.current = { x: r.position.x, z: r.position.z, set: true };
    else if (ai.target && !focusT && Math.hypot(ai.target.x - home.current.x, ai.target.z - home.current.z) > HOME_LEASH) ai.target = null; // não persegue para longe
    if (!driving && (ai.fleeFrom || order?.kind === 'flee')) {
      // foge para longe da ameaça (sem ameaça: para longe de onde está, de volta para o começo)
      const from = ai.fleeFrom;
      let ux = from ? r.position.x - from.x : -r.position.x, uz = from ? r.position.z - from.z : -r.position.z;
      const n = Math.hypot(ux, uz) || 1; ux /= n; uz /= n;
      s.target.set(r.position.x + ux * 6, 0, r.position.z + uz * 6); s.running = true; s.wait = 1.5; s.sitting = false; s.player = false;
      if (!ai.fleeing) { ai.fleeing = true; if (order?.kind !== 'flee') say('flee', {}, { chance: 0.8 }); }
    } else ai.fleeing = false;
    if (!driving && ai.target && !ai.fleeFrom && order?.kind !== 'flee') {
      const tg = ai.target, dx = tg.x - r.position.x, dz = tg.z - r.position.z, dd = Math.hypot(dx, dz) || 1;
      const reach = (prof.ranged === 'none' ? prof.range * 0.85 : Math.min(prof.range * 0.8, 6)) + tg.r;
      if (ai.engaged !== tg) { ai.engaged = tg; say('engage', { m: tg.creature?.name }, { chance: 0.6 }); }
      s.sitting = false; s.player = false; s.wait = 1;
      if (dd > reach) { s.target.set(tg.x - (dx / dd) * reach * 0.8, 0, tg.z - (dz / dd) * reach * 0.8); s.running = true; }
      else {
        s.target.copy(r.position); aiYaw = Math.atan2(dx, dz);
        if (prof.ranged !== 'charged') cs.want = Math.max(cs.want, 0.15);
        else if (cs.cd <= 0 && canAct() && spendStamina(6)) {
          // arco: tiro rápido (sem carregar) no ritmo da arma
          const shot = bowShot(0.9, prof.range, prof.power);
          s.yaw = aiYaw; r.rotation.y = s.yaw; cs.cd = 1 / cadence() + 0.5;
          if (actions.has('shoot')) { play('shoot', 0.08); actions.get('shoot')!.timeScale = 1.6; s.act = ''; s.once = 0.45; }
          fxQueue.push({ kind: 'arrow', pos: r.position.clone(), yaw: s.yaw, range: shot.range, speed: shot.speed, damage: damageOf(shot.power), color: fxColor, perfect: false, info: basic().info });
        }
      }
      // habilidades da barra, quando dá (SP, recarga, alcance)
      if (ai.skillT <= 0 && s.once <= 0 && !focusT && !playerFighting()) { // na ordem de ataque da pessoa, só o golpe básico
        ai.skillT = 1.4 + Math.random() * 1.2;
        const used = aiCast(dd, { x: tg.x, z: tg.z }, gear?.color ?? '#ffd56b', hpR, vitals.sp, spendSp, (c) => requestSkill(c));
        if (used) say('skill', {}, { chance: 0.45 });
      }
    } else if (!ai.target) ai.engaged = null;
    // MMO: encontrou outro Companion → para e conversa olhando para ele; em grupo → vai junto com o líder.
    // A pessoa manda mais: andar (teclado, joystick, clique) cancela.
    if (driving) { socialHold.until = 0; socialHold.pausedUntil = performance.now() + 15_000; } // a pessoa mexeu: o grupo espera um pouco
    let holdYaw: number | null = null;
    if (!driving && !hold && !ai.target && !ai.fleeing && !cs.charging) {
      const nowMs = performance.now();
      if (socialHold.until > nowMs) {
        s.target.copy(r.position); s.player = false; s.sitting = false; s.wait = Math.max(s.wait, 1.2);
        holdYaw = Math.atan2(socialHold.x - r.position.x, socialHold.z - r.position.z);
      } else if (socialHold.follow && nowMs - socialHold.follow.t < 3000) {
        const f = socialHold.follow, dx = f.x - r.position.x, dz = f.z - r.position.z, dd = Math.hypot(dx, dz);
        // se está coletando um recurso perto do líder (< 12 m), termina a coleta antes de correr atrás dele
        const busyGather = (work.on || !!useEcos.getState().run) && dd < 12;
        if (!busyGather && dd > 3.2) { s.target.set(f.x - (dx / dd) * 2, 0, f.z - (dz / dd) * 2); s.running = dd > 6; s.player = false; s.sitting = false; s.wait = 1; }
      }
    }

    // apertar guarda o pedido por um instante (não perde o clique feito no fim do golpe anterior);
    // segurar F/Espaço continua atacando no ritmo da arma
    if (combatInput.pressId !== cs.press) {
      cs.press = combatInput.pressId; markPlayerAct();
      if (prof.ranged === 'charged') { cs.charging = true; cs.held = 0; }
      else cs.want = 0.35;
    }
    if (prof.ranged !== 'charged' && combatInput.holding) cs.want = Math.max(cs.want, 0.1);
    const fire = cs.want > 0 && cs.cd <= 0 && !cs.charging && !cs.move && !guard && canAct() && spendStamina(6);
    cs.want -= Math.min(dt, 0.1);
    if (fire) {
      s.sitting = false;
      cs.want = 0;
      cs.cd = 1 / cadence();
      // Cadência: se este golpe básico fecha a sequência (B → Hab. → B...), sai a técnica no lugar dele
      const cadTech = fireCadence();
      if (!cadTech) {
      const wt = gear?.weapon?.type ?? '';
      const kind = (wt ? null : chosen('__basic')) ?? (actions.has('attack:' + wt) ? 'attack:' + wt : prof.ranged === 'magic' && actions.has('attack:magia') ? 'attack:magia' : wt === 'lanca' && actions.has('attack:espada') ? 'attack:espada' : actions.has(prof.anim) ? prof.anim : actions.has('attack') ? 'attack' : null);
      if (kind) {
        // a animação acelera para caber no ritmo da arma, e o corpo fica preso só até o golpe sair
        const a = actions.get(kind)!, dur = a.getClip().duration, ts = Math.min(3, Math.max(1.3, dur * cadence() * 1.15));
        play(kind, 0.06); a.timeScale = ts; s.act = ''; s.once = Math.min(0.75, (dur / ts) * 0.8);
      } else { s.once = 0.3; cs.lunge = 0.3; }
      s.target.copy(r.position);
      const m = aiYaw !== null ? null : mouseGround(state, r.position);
      if (aiYaw !== null) { s.yaw = aiYaw; r.rotation.y = s.yaw; say('attack', {}, { chance: 0.15 }); }
      else if (m) { s.yaw = Math.atan2(m.x - r.position.x, m.z - r.position.z); r.rotation.y = s.yaw; }
      else {
        // celular: o direcional aponta; solto, vira para o alvo mais perto
        const fa = fingerAim(state, r.position, prof.range + 1.5);
        if (fa) { s.yaw = fa.yaw; r.rotation.y = s.yaw; }
      }
      const pos = r.position.clone();
      // terceiro golpe no ritmo (espada): sai o finalizador no lugar do golpe comum
      const fin = prof.ranged === 'none' ? tryCombo('basic', (gear?.weapon?.type ?? null) as WeaponKind | null, combat.essence) : null;
      if (fin) {
        const fz = castSkill(fin.skill, styleNow().damage * fin.mult);
        tmpFv.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
        fxQueue.push({ kind: 'skill', pos, yaw: s.yaw, target: pos.clone().addScaledVector(tmpFv, 1.5), skill: { ...fin.skill, windup: fz.windup }, damage: fz.damage, heal: 0, color: fin.skill.essence ? ELEMENTS[fin.skill.essence].glow : fxColor, info: fz.info });
      } else fxQueue.push(prof.ranged === 'magic'
        ? { kind: 'magic', pos: pos.setY(0), yaw: s.yaw, range: prof.range, damage: damageOf(), color: fxColor, style: gear?.weapon?.essence ? ESSENCE_FX[gear.weapon.essence] : 'luz', info: basic().info }
        : { kind: 'slash', pos, yaw: s.yaw, range: prof.range, damage: damageOf(), color: fxColor, heavy: prof.power > 1.2, info: basic().info });
      }
    }
    if (cs.charging) {
      cs.held += dt;
      const shot = bowShot(cs.held, prof.range, prof.power);
      charge.current = shot.charge;
      const want = bowAim(state, r.position, shot.range) ?? s.yaw;
      let dy = want - s.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI; s.yaw += dy * Math.min(1, dt * 10);
      Object.assign(chargeState, { active: true, charge: shot.charge, perfect: shot.perfect, yaw: s.yaw, range: shot.range, color: fxColor });
      chargeState.pos.copy(r.position);
      s.target.copy(r.position); s.player = false;
      const a = actions.get('shoot');
      if (a) { if (s.act !== 'shoot') { play('shoot', 0.1); } if (a.time > a.getClip().duration * 0.45) a.timeScale = 0; }
      else play('idle');
      r.rotation.y = s.yaw;
      mixer.update(dt);
    }
    if (combatInput.releaseId !== cs.release) {
      cs.release = combatInput.releaseId;
      if (cs.charging) {
        const shot = bowShot(cs.held, prof.range, prof.power);
        cs.charging = false; charge.current = 0; chargeState.active = false;
        // toque rápido: o corpo ainda estava virando, e a flecha saía para o lado antigo
        s.yaw = bowAim(state, r.position, shot.range) ?? s.yaw; r.rotation.y = s.yaw;
        const a = actions.get('shoot'); if (a) a.timeScale = 1;
        // Cadência no arco: o tiro que fecha a sequência vira a técnica
        if (!fireCadence()) fxQueue.push({ kind: 'arrow', pos: r.position.clone(), yaw: s.yaw, range: shot.range, speed: shot.speed, damage: damageOf(shot.power), color: shot.perfect ? '#ffe68a' : fxColor, perfect: shot.perfect, info: basic().info });
        s.once = 0.35; s.act = '';
      }
    }
    if (cs.charging) return;
    // habilidade da barra (1–9): vira para o alvo, anima e dispara; investida e salto deslocam o corpo
    if (skillInput.id !== cs.skill) {
      cs.skill = skillInput.id;
      const q = skillInput.req;
      if (q) {
        const sk = q.skill;
        // dano, cura e preparação congelados no lançamento: trocar a build depois não muda o que já saiu
        const fz = q.frozen ?? castSkill(sk, 1 + RANK_POWER * (q.level - 1));
        const fa = fingerAim(state, r.position, Math.max(sk.range, sk.radius) + 1.5), b = fa?.target ?? null;
        const bd = b ? Math.hypot(b.x - r.position.x, b.z - r.position.z) : Infinity;
        const mg = q.aimAt ? tmpAim.set(q.aimAt.x, r.position.y, q.aimAt.z) : mouseGround(state, r.position, 'skill');
        if (mg && sk.shape !== 'aura') { s.yaw = Math.atan2(mg.x - r.position.x, mg.z - r.position.z); r.rotation.y = s.yaw; }
        else if (fa && sk.shape !== 'aura') {
          // a investida é também fuga: com o direcional inclinado vai reto para onde ele aponta
          s.yaw = (sk.shape === 'dash' ? stickYaw(moveInput.stick, camYaw(state)) : null) ?? fa.yaw; r.rotation.y = s.yaw;
        }
        tmpFv.set(Math.sin(s.yaw), 0, Math.cos(s.yaw));
        const aimed = (sk.shape === 'circle' || sk.shape === 'leap') && b && bd <= sk.range + 0.5;
        // no PC, área e salto caem onde o mouse aponta (até o alcance)
        const mouseTgt = mg ? (() => { const d = Math.min(sk.range, Math.hypot(mg.x - r.position.x, mg.z - r.position.z)); return r.position.clone().setY(0).addScaledVector(tmpFv, d); })() : null;
        const tgt = mouseTgt ?? (aimed ? new THREE.Vector3(b!.x, 0, b!.z) : r.position.clone().setY(0).addScaledVector(tmpFv, sk.shape === 'leap' ? sk.range : Math.min(sk.range, 3.5)));
        const travel = sk.shape === 'dash' ? 0.3 : sk.shape === 'leap' ? 0.45 : 0;
        const kind = chosen(sk.slug) ?? (sk.anim === 'attack' && sk.shape !== 'melee' && actions.has('cast') ? 'cast' : actions.has(sk.anim) ? sk.anim : actions.has('attack') ? 'attack' : null);
        if (kind) { const a = actions.get(kind)!, ts = 1.5; play(kind, 0.06); a.timeScale = ts; s.act = ''; s.once = Math.max(fz.windup + travel + 0.15, Math.min(0.9, (a.getClip().duration / ts) * 0.8)); } else { s.once = fz.windup + travel + 0.3; cs.lunge = 0.35; }
        s.target.copy(r.position); s.player = false; s.wait = Math.max(s.wait, 1.6);
        fxQueue.push({ kind: 'skill', pos: r.position.clone(), yaw: s.yaw, target: tgt, skill: { ...sk, windup: fz.windup }, damage: fz.damage, heal: fz.heal, color: q.color, info: fz.info });
        if (travel) cs.move = { from: r.position.clone(), to: sk.shape === 'dash' ? r.position.clone().addScaledVector(tmpFv, sk.range) : tgt.clone(), t: -fz.windup, dur: travel, arc: sk.shape === 'leap' ? 1.3 : 0 };
      }
    }
    if (cs.move) {
      const m = cs.move; m.t += dt;
      if (m.t >= 0) {
        const k = Math.min(1, m.t / m.dur);
        const x = m.from.x + (m.to.x - m.from.x) * k, z = m.from.z + (m.to.z - m.from.z) * k, rad = Math.hypot(x, z), lim = roam.limit;
        r.position.x = rad > lim ? (x / rad) * lim : x; r.position.z = rad > lim ? (z / rad) * lim : z;
        r.position.y = world.heightAt(r.position.x, r.position.z) + Math.sin(k * Math.PI) * m.arc;
        companionFocus.set(r.position.x, r.position.y, r.position.z);
        s.target.copy(r.position);
        if (k >= 1) cs.move = null;
      }
    }
    if (cs.lunge > 0) { cs.lunge -= dt; const k = Math.max(0, cs.lunge) / 0.35; p.position.z = Math.sin(k * Math.PI) * 0.18; p.rotation.x = Math.sin(k * Math.PI) * 0.25; } else { p.position.z = 0; p.rotation.x = 0; }
    // conquista: comemora (se tiver a animação) e para um pouco
    if (s.burst !== burstKey) { s.burst = burstKey; if (actions.has('happy')) { play('happy', 0.15); s.once = actions.get('happy')!.getClip().duration; } s.wait = 2.5; s.target.copy(r.position); }
    if (s.once > 0) { s.once -= dt; mixer.update(dt); return; }

    if (s.tp !== teleport.id) { s.tp = teleport.id; r.position.x = teleport.point.x; r.position.z = teleport.point.z; s.target.copy(r.position); }
    // clique no chão: anda até lá
    if (s.req !== moveRequest.id) {
      s.req = moveRequest.id;
      s.target.set(moveRequest.point.x, 0, moveRequest.point.z);
      const rr = Math.hypot(s.target.x, s.target.z);
      if (rr > roam.limit) s.target.multiplyScalar(roam.limit / rr);
      s.wait = 10; s.running = !keys.current.has('shift'); s.sitting = false; s.click = true; s.blocked = 0;
      s.clickUser = moveRequest.user === moveRequest.id; // clique da pessoa (controle manual) ou passo da própria Companion (coleta, baú)
    }
    // controle pelo teclado
    const k = keys.current;
    const js = moveInput.stick, stickOn = js.on && Math.hypot(js.x, js.y) > 0.12;
    const ix = stickOn ? js.x : (k.has('d') || k.has('arrowright') ? 1 : 0) - (k.has('a') || k.has('arrowleft') ? 1 : 0);
    const iz = stickOn ? js.y : (k.has('w') || k.has('arrowup') ? 1 : 0) - (k.has('s') || k.has('arrowdown') ? 1 : 0);
    if (ix || iz) {
      s.click = false; attackPick.focus = null;
      state.camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
      const rx = -fwd.z, rz = fwd.x; // direita da câmera no chão
      const dx = fwd.x * iz + rx * ix, dz = fwd.z * iz + rz * ix, n = Math.hypot(dx, dz) || 1;
      s.target.set(r.position.x + (dx / n) * 0.8, 0, r.position.z + (dz / n) * 0.8);
      const rr = Math.hypot(s.target.x, s.target.z);
      if (rr > roam.limit) s.target.multiplyScalar(roam.limit / rr);
      s.player = true; s.running = stickOn ? Math.hypot(js.x, js.y) > 0.6 : !k.has('shift'); s.wait = 12; s.sitting = false; // passeio sozinho só depois de um tempo parado
    } else if (s.player) { s.player = false; s.running = false; s.target.copy(r.position); }

    tmpTo.set(s.target.x - r.position.x, 0, s.target.z - r.position.z);
    const d = tmpTo.length();
    if (d > 0.08) {
      tmpTo.normalize();
      const step = Math.min(d, (guard ? walkSpeed * combat.d.guard.move : s.running ? runSpeed : walkSpeed) * Math.min(dt, 0.1)); // num engasgo, um passo de metros atravessaria a parede
      const before = { x: r.position.x, z: r.position.z }, next = { x: r.position.x + tmpTo.x * step, z: r.position.z + tmpTo.z * step };
      // colisão: desliza em volta de pedras, troncos e da fogueira; se ficar travado contra algo, desiste do destino
      // prédios: paredes e degraus altos medidos na malha (o nível é o piso em que ele está agora)
      const level = world.heightAt(before.x, before.z) + platformHeight(before.x, before.z, world.heightAt(before.x, before.z));
      const touched = resolveCollisions(next), walled = slideFields(before, next, level, BODY_R);
      if ((touched || walled) && Math.hypot(next.x - before.x, next.z - before.z) < step * 0.25) { s.blocked += dt; if (s.blocked > 0.6 && !s.player) { s.target.set(next.x, 0, next.z); s.blocked = 0; s.stuck = true; s.click = false; } } else s.blocked = 0;
      r.position.x = next.x; r.position.z = next.z;
      const want = Math.atan2(tmpTo.x, tmpTo.z); let dy = want - s.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      s.yaw += dy * Math.min(1, dt * (s.player ? 9 : 5));
      if (s.jumpT >= 0 && actions.has('jump')) { /* o pulo segue tocando */ } else play(guard && actions.has('block') ? 'block' : s.running && actions.has('run') ? 'run' : actions.has('walk') ? 'walk' : 'idle');
    } else {
      if (!work.on) swing.current.act = '';
      s.click = false;
      s.wait -= dt;
      const night = gameTime(Date.now()).phase === 'madrugada';
      // falando (balão aberto): gesticula, se tiver a animação
      if (s.jumpT >= 0 && actions.has('jump')) { /* pulando parado */ }
      else if (holdYaw !== null) {
        // conversando com outro Companion: vira para ele
        let dy = holdYaw - s.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        s.yaw += dy * Math.min(1, dt * 5);
        play(speech && actions.has('talk') ? 'talk' : 'idle');
      }
      else if (work.on && !s.player) {
        // coletando (Ecos da Terra): olha para o recurso e trabalha
        const want = Math.atan2(work.at.x - r.position.x, work.at.z - r.position.z); let dy = want - s.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        s.yaw += dy * Math.min(1, dt * 6);
        const gs = gatherAct(work.kind, work.tool);
        const wk = work.look ? 'idle' : actions.has(gs) ? gs : actions.has('gather') ? 'gather' : actions.has('pickup') ? 'pickup' : actions.has('attack') ? 'attack' : 'idle';
        play(wk); const wa = actions.get(wk); if (wa && wk === 'attack') wa.timeScale = 0.75; if (wa && wk === 'gather') wa.timeScale = 1.3; // dois puxões na coleta mais curta (4 s), em vez de um
        // o golpe: no instante medido da animação; sem animação própria, um por segundo
        if (!work.look) {
          const sw = swing.current, hit = strikes.get(wk);
          if (sw.act !== wk) { sw.act = wk; sw.prev = -1; sw.t = 0; }
          sw.t += dt;
          if (hit && wa) { if (crossed(sw.prev, wa.time, hit.at)) { gatherHit.kind = hit.kind; gatherHit.id++; } sw.prev = wa.time; }
          else if (sw.t >= 1) { sw.t = 0; gatherHit.kind = 'puxao'; gatherHit.id++; }
        }
        s.wait = Math.max(s.wait, 1);
      }
      else {
        const still = guard && actions.has('block') ? 'block' : s.sitting && actions.has('sit') ? 'sit' : night && actions.has('sleep') ? 'sleep' : speech && actions.has('talk') ? 'talk' : 'idle';
        // "Ocioso": parado há um tempo, de vez em quando faz um gesto (espreguiçar, olhar em volta)
        s.idleT = still === 'idle' ? s.idleT + dt : 0;
        const fa = actions.get('fidget');
        if (fa && s.idleT > s.fidgetAt) { s.idleT = 0; s.fidgetAt = 9 + Math.random() * 10; play('fidget', 0.25); s.once = fa.getClip().duration * 0.95; }
        else play(still);
      }
      if (s.sitting || guard) s.wait = Math.max(s.wait, 1);
      if (!ai.target && !ai.fleeing) idleChatter({ raining: weatherNow.kind === 'chuva' || weatherNow.kind === 'tempestade', night });
      const goal = roam.goal?.current;
      // caçada sem presa à vista: procura em trechos mais longos e correndo (antes ela só passeava devagar)
      const seeking = order?.kind === 'hunt' && order.arrived && !ai.target;
      if ((goal || seeking) && !s.player && !hold && s.wait > 0.4) s.wait = 0.4; // explorando: pausa curta entre os trechos
      // a pessoa controlou há pouco: fica onde foi deixada (nem explora, nem passeia)
      if (s.wait <= 0 && !hold && (auto || order || goal) && !(night && actions.has('sleep') && !order)) {
        if (seeking && !goal) {
          const a = Math.random() * Math.PI * 2, d = 9 + Math.random() * 7;
          s.target.set(r.position.x + Math.cos(a) * d, 0, r.position.z + Math.sin(a) * d);
          const rr2 = Math.hypot(s.target.x, s.target.z); if (rr2 > roam.limit) s.target.multiplyScalar(roam.limit / rr2);
          s.wait = 0.4; s.running = true;
        } else if (goal) {
          // explorar sozinho: trechos de ~6 m na direção da pedra-guia, com um desvio (contorna o que travou)
          const gx = goal.x - r.position.x, gz = goal.z - r.position.z, gd = Math.hypot(gx, gz) || 1, step = Math.min(gd, 6);
          const side = s.stuck || Math.random() < 0.15 ? (Math.random() < 0.5 ? -1 : 1) * (3 + Math.random() * 4) : (Math.random() - 0.5) * 1.5;
          s.stuck = false;
          s.target.set(r.position.x + (gx / gd) * step - (gz / gd) * side, 0, r.position.z + (gz / gd) * step + (gx / gd) * side);
          s.wait = 0.4; s.running = true; // explorando, ela vai correndo
        } else {
          s.running = false;
          // o passeio sai de onde ela foi deixada, não de onde está: sorteando a partir da posição atual ela ia embora
          // aos poucos (medido: 60 m, até um chefe nível 60, com a mochila aberta)
          const [wx, wz] = roam.wander(home.current.x, home.current.z);
          s.target.set(wx, 0, wz);
          s.wait = 3 + Math.random() * 6;
        }
      }
    }
    // sobe em plataformas baixas (o altar) com suavidade
    s.lift += (platformHeight(r.position.x, r.position.z, world.heightAt(r.position.x, r.position.z)) - s.lift) * Math.min(1, dt * 10);
    let hop = 0;
    if (s.jumpT >= 0) {
      s.jumpT += dt; const k2 = s.jumpT / 0.62;
      if (k2 >= 1) { s.jumpT = -1; if (s.act === 'jump') s.act = ''; } else hop = 4 * 0.75 * k2 * (1 - k2);
      if (!actions.has('jump')) p.rotation.x = -Math.sin(Math.min(1, k2) * Math.PI) * 0.25;
    }
    r.position.y = world.heightAt(r.position.x, r.position.z) + s.lift + hop;
    r.rotation.y = s.yaw;
    companionFocus.set(r.position.x, r.position.y, r.position.z);
    // sem animação de andar: um quique leve por procedimento; parada, respira
    const moving = d > 0.08;
    p.position.y = moving && !actions.has('walk') ? Math.abs(Math.sin(t * 9)) * 0.06 : 0;
    const br = !moving && !actions.has('idle') ? Math.sin(t * 2.2) * 0.02 : 0;
    p.scale.set(scale * (1 - br * 0.5), scale * (1 + br), scale * (1 - br * 0.5));
    mixer.update(dt);
  });

  // coletando com ferramenta: ela vai para a mão (no lugar da arma) enquanto a ação dura
  const toolInHand = useEcos((s) => {
    const r = s.run;
    if (!r || r.inspect || (r.phase !== 'coletando' && r.phase !== 'confirmando')) return null;
    const kind = r.node.split('@')[0];
    return (NODE_KINDS[kind]?.approaches.find((a) => a.id === r.approach)?.tool ?? null) as ToolKey | null;
  });
  return (
    <>
    {toolInHand && <GatheringTool tool={toolInHand} bones={gearBones} root={root} />}
    {appendages && (appendages.tail || appendages.wings) && <Appendages spec={appendages} anchors={anchors} root={root} heightAt={world.heightAt} />}
    {!toolInHand && gear && gear.items.length > 0 && <EquipmentLayer items={gear.items} slots={gear.slots} bones={gearBones} root={root} charge={charge} modelKey={gear.modelKey} />}
    <group ref={root} position={[start[0], 0, start[1]]}>
      <group ref={pose} scale={scale}>
        <primitive object={model} />
      </group>
      <SpeechBubble text={speech} position={[0, 1.45, 0]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.45, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.18} depthWrite={false} />
      </mesh>
    </group>
    </>
  );
}
