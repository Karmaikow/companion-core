/**
 * Mira no toque (sem mouse): para onde vai o golpe, o tiro ou a habilidade.
 *
 * - direcional inclinado: a direção dele manda; um monstro perto dessa direção puxa a mira para ele;
 * - direcional solto: o alvo vivo mais perto ao alcance (o travado pela pessoa vem primeiro);
 * - sem nada ao alcance: null, e o Companion ataca para onde já está olhando.
 *
 * Antes o arco mirava para onde a câmera olha, e no celular todo tiro saía para o mesmo lado. Regra pura (testada).
 */
export interface AimTarget { x: number; z: number; r: number; key?: string }
/** até este ângulo do direcional o monstro puxa a mira (60° para cada lado) */
export const PULL = Math.PI / 3;
/** o direcional só conta a partir daqui (a mesma folga do andar) */
export const STICK_DEAD = 0.12;

const diff = (a: number, b: number) => { let d = a - b; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return Math.abs(d); };

/** Direção do direcional no chão (o mesmo ângulo do andar); null = solto. `camYaw`: para onde a câmera olha. */
export function stickYaw(stick: { x: number; y: number; on: boolean }, camYaw: number): number | null {
  if (!stick.on || Math.hypot(stick.x, stick.y) <= STICK_DEAD) return null;
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  return Math.atan2(fx * stick.y - fz * stick.x, fz * stick.y + fx * stick.x);
}

export function touchAim(me: { x: number; z: number }, stick: number | null, list: Iterable<AimTarget>, range: number, focus: string | null = null): { yaw: number; target: AimTarget | null } | null {
  let best: AimTarget | null = null, score = Infinity, yaw = 0;
  for (const t of list) {
    if (t.r < 0) continue; // já caiu
    const dx = t.x - me.x, dz = t.z - me.z, d = Math.hypot(dx, dz);
    if (d < 0.3 || d - t.r > range) continue;
    const a = Math.atan2(dx, dz), off = stick === null ? 0 : diff(a, stick);
    if (off > PULL) continue;
    // com o direcional, o mais alinhado; solto, o travado e depois o mais perto
    const s = stick === null ? (t.key && t.key === focus ? -1 : d) : off + d * 0.02;
    if (s < score) { score = s; best = t; yaw = a; }
  }
  if (best) return { yaw, target: best };
  return stick === null ? null : { yaw: stick, target: null };
}
