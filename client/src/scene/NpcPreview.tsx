/** O NPC como ele aparece no jogo, com o que leva nas mãos e nas costas (Admin → Chamado à Áster). */
import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { NpcDef, NpcGearKind } from '@rules';
import { CommandAuraFx } from './CommandAura';
import { releaseClone } from './fitTextures';
import { loadWalkerBody, type WalkerBody } from './walkerBody';

const HIT: Partial<Record<NpcGearKind, string>> = { espada: 'attack:espada', martelo: 'attack:maca', lanca: 'attack:espada', cajado: 'cast', arco: 'shoot' };
const KINDS = ['idle', 'walk', 'run', 'attack', 'happy', 'attack:espada', 'attack:maca', 'cast', 'shoot', 'block'];

export function NpcPreview({ npc, act }: { npc: NpcDef; act: string }) {
  const h = Math.max(1, npc.size);
  return (
    <Canvas shadows dpr={[1, 1.5]} camera={{ position: [h * 1.4, h * 1.1, h * 2.6], fov: 38 }} onCreated={({ camera }) => camera.lookAt(0, h * 0.45, 0)}>
      <color attach="background" args={['#cfe9ff']} />
      <hemisphereLight args={['#ffffff', '#5aa84c', 1.5]} />
      <directionalLight position={[4, 8, 5]} intensity={1.6} castShadow shadow-mapSize={[1024, 1024]} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow><circleGeometry args={[h * 4, 48]} /><meshLambertMaterial color="#8fcf60" /></mesh>
      <Body npc={npc} act={act} />
      {/* escala: um Companion de 1 m */}
      <mesh position={[-Math.max(0.9, npc.size * 0.8) - 0.3, 0.5, 0]}><capsuleGeometry args={[0.28, 0.44, 6, 14]} /><meshBasicMaterial color="#ffffff" transparent opacity={0.28} depthWrite={false} /></mesh>
    </Canvas>
  );
}

function Body({ npc, act }: { npc: NpcDef; act: string }) {
  const [body, setBody] = useState<WalkerBody | null>(null);
  const spin = useRef<THREE.Group>(null), cur = useRef<THREE.AnimationAction | null>(null);
  const url = npc.model?.url, anims = npc.model?.anims?.url, gear = JSON.stringify(npc.gear);
  useEffect(() => {
    if (!url) return;
    let alive = true, mine: WalkerBody | null = null;
    loadWalkerBody({ url, anims: anims ? [{ url: anims, kind: 'special', name: 'pacote' }] : [], gear: npc.gear }, KINDS, { size: npc.size })
      .then((b) => { mine = b; if (alive) { cur.current = b.actions.get('idle') ?? null; setBody(b); } else releaseClone(b.model); }, () => { /* arquivo fora do ar */ });
    return () => { alive = false; setBody(null); if (mine) { mine.mixer.stopAllAction(); releaseClone(mine.model); } };
  }, [url, anims, gear, npc.size]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!body) return;
    const main = npc.gear.find((g) => HIT[g.kind]), key = act === 'attack' && main ? HIT[main.kind]! : act;
    const to = body.actions.get(key) ?? body.actions.get('idle');
    if (!to || to === cur.current) return;
    to.reset().fadeIn(0.2).play(); cur.current?.fadeOut(0.2); cur.current = to;
  }, [body, act, gear]); // eslint-disable-line react-hooks/exhaustive-deps
  useFrame((_, dt) => { body?.mixer.update(Math.min(dt, 0.05)); if (spin.current) spin.current.rotation.y += dt * 0.35; });
  return <group ref={spin}>{body && <primitive object={body.model} />}{npc.military?.aura && <CommandAuraFx aura={npc.military.aura} size={npc.size} />}</group>;
}
