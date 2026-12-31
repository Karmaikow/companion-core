/** Alvos do combate (criaturas e bonecos de treino). Fora do Combat.tsx para a interface poder ler sem puxar o 3D. */
import type { HitInfo } from '@rules';

export interface Target { x: number; z: number; r: number; hit: (damage: number, info?: HitInfo) => number | void; /** criatura do mundo (para a Companion escolher alvos) */ creature?: { slug: string; name: string; level: number; hostile: () => boolean; hp: () => number }; /** estado: dano por segundo (envenenado, queimando) ou controle (lento, atordoado, enraizado, ofuscado, sombreado) */ afflict?: (key: string, seconds: number, dps: number) => void; /** empurrão (m) na direção dx,dz */ push?: (dx: number, dz: number, dist: number) => void }
export const targets = new Map<string, Target>();
