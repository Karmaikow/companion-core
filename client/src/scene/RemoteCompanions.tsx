/**
 * Os Companions de outros jogadores no Companion World (presença, MMO fase 1). Desenho leve: o modelo 3D com
 * parado/andando/correndo/conversando e a plaquinha com o nome; sem modelo (ainda em forma de luz), uma esfera
 * brilhante na cor dele. A posição chega ~4×/s e é suavizada a cada quadro. Não colidem e não entram no combate.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { releaseClone } from './fitTextures';
import * as THREE from 'three';
import { remotePoses, usePresence, type RemoteInfo } from '../net/presence';
import { useRemoteSpeech, useSocial } from '../net/social';
import { loadWalkerBody, type WalkerBody } from './walkerBody';
import { companionFocus, type WorldShape } from './world';

/** Até onde desenhar (m) e quantos no máximo (os mais perto). */
const VIEW_R = 70, MAX_SHOWN = 24;

export function RemoteCompanions({ world }: { world: WorldShape }) {
  const others = usePresence((s) => s.others);
  const [near, setNear] = useState<string[]>([]);
  // quem está perto o bastante (revisto a cada meio segundo; a lista só muda quando muda de verdade)
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += dt;
    if (acc.current < 0.5) return;
    acc.current = 0;
    const list = others.map((o) => { const p = remotePoses.get(o.id); return { id: o.id, d: p && Number.isFinite(p.x) ? Math.hypot(p.x - companionFocus.x, p.z - companionFocus.z) : Infinity }; })
      .filter((o) => o.d < VIEW_R).sort((a, b) => a.d - b.d).slice(0, MAX_SHOWN).map((o) => o.id).sort();
    if (list.join() !== near.join()) setNear(list);
  });
  return <>{others.filter((o) => near.includes(o.id)).map((o) => <Remote key={o.id} info={o} world={world} />)}</>;
}

const KINDS = ['idle', 'walk', 'run', 'talk', 'sit'];

function Remote({ info, world }: { info: RemoteInfo; world: WorldShape }) {
  const root = useRef<THREE.Group>(null), lie = useRef<THREE.Group>(null);
  const [body, setBody] = useState<WalkerBody | null>(null);
  const st = useRef({ x: NaN, z: NaN, yaw: 0, speed: 0, act: '' });
  const modelKey = info.model ? info.model.url.split('?')[0] + '|' + info.model.anims.map((a) => a.url.split('?')[0]).join(',') : '';
  const slotsKey = JSON.stringify(info.slots ?? {});
  useEffect(() => {
    const m = info.model;
    if (!m) { setBody(null); return; }
    let alive = true;
    (async () => {
      const b = await loadWalkerBody(m, KINDS, { slots: info.slots ?? undefined });
      if (alive) {
        st.current.act = b.actions.has('idle') ? 'idle' : '';
        setBody(b);
      } else releaseClone(b.model);
    })().catch(() => { if (alive) setBody(null); });
    return () => { alive = false; };
  }, [modelKey, slotsKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // corpo trocado ou o Companion saiu da cena: solta o esqueleto da cópia
  useEffect(() => () => { if (body) { body.mixer.stopAllAction(); releaseClone(body.model); } }, [body]);

  const speech = useRemoteSpeech((s) => s[info.id]);
  const party = useSocial((s) => !!s.data?.party?.members.some((m) => m.id === info.id));
  const friend = useSocial((s) => !!s.data?.friends.some((m) => m.id === info.id));
  const orb = useMemo(() => new THREE.Color(info.color), [info.color]);
  useFrame((state, dtRaw) => {
    const r = root.current, p = remotePoses.get(info.id);
    if (!r || !p || !Number.isFinite(p.x)) return;
    const dt = Math.min(dtRaw, 0.1), s = st.current;
    if (!Number.isFinite(s.x)) { s.x = p.x; s.z = p.z; s.yaw = p.yaw; }
    // segue a última posição recebida (suave) e estima a velocidade para escolher a animação
    const k = Math.min(1, dt * 8), bx = s.x, bz = s.z;
    s.x += (p.x - s.x) * k; s.z += (p.z - s.z) * k;
    if (Math.hypot(p.x - s.x, p.z - s.z) > 12) { s.x = p.x; s.z = p.z; } // teletransporte
    const v = Math.hypot(s.x - bx, s.z - bz) / Math.max(1e-3, dt);
    s.speed += (v - s.speed) * Math.min(1, dt * 6);
    let dy = p.yaw - s.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
    s.yaw += dy * Math.min(1, dt * 8);
    r.position.set(s.x, world.heightAt(s.x, s.z), s.z);
    r.rotation.y = s.yaw;
    if (lie.current) lie.current.rotation.z += ((p.down ? Math.PI / 2.3 : 0) - lie.current.rotation.z) * Math.min(1, dt * 5);
    if (body) {
      // garante que o grupo não fique flutuando em y=0.55 de quando a esfera de carregamento estava ativa
      if (lie.current) lie.current.position.y = 0;
      const want = p.down ? 'idle'
        : s.speed > (body.walk + body.run) / 2 && body.actions.has('run') ? 'run'
        : s.speed > 0.15 && body.actions.has('walk') ? 'walk'
        : speech && body.actions.has('talk') ? 'talk'
        : 'idle';
      if (want !== s.act) {
        const next = body.actions.get(want) ?? body.actions.get('idle'), prev = body.actions.get(s.act);
        if (next) { next.reset().fadeIn(0.2).play(); if (prev && prev !== next) prev.fadeOut(0.2); s.act = want; }
      }
      const a = body.actions.get(s.act);
      if (a && (s.act === 'walk' || s.act === 'run')) a.timeScale = Math.min(3, Math.max(0.5, s.speed / (s.act === 'run' ? body.run : body.walk)));
      body.mixer.update(dt);
    } else if (lie.current) {
      lie.current.position.y = 0.55 + Math.sin(state.clock.elapsedTime * 2 + info.id.length) * 0.06;
    }
  });
  return (
    <group ref={root}>
      <group ref={lie}>
        {body ? <primitive object={body.model} /> : (
          <mesh position={[0, 0, 0]}><sphereGeometry args={[0.28, 24, 16]} /><meshStandardMaterial color={orb} emissive={orb} emissiveIntensity={1.6} toneMapped={false} /></mesh>
        )}
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.42, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.18} depthWrite={false} />
      </mesh>
      <Html position={[0, 1.35, 0]} center zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
        <div className="remote-stack">
          {speech && <div className="speech remote-speech" key={speech.id}>{speech.text}</div>}
          <div className={'remote-tag' + (party ? ' party' : friend ? ' friend' : '')} style={{ ['--c' as string]: info.color }}>{party ? '◆ ' : friend ? '♥ ' : ''}{info.name}</div>
        </div>
      </Html>
    </group>
  );
}
