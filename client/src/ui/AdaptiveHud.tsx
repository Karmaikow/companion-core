/**
 * Peças da tela que se adapta (a decisão mora em hudMode.ts): quem observa o jogo, o botão grande de ação e a vida do
 * alvo. O modo vai para `<html data-hud="passeio|coleta|luta">` e o CSS mostra ou esconde: assim trocar de modo não
 * redesenha o jogo inteiro.
 */
import { useEffect } from 'react';
import { NODE_KINDS } from '@rules';
import { combat } from '../build/combatStats';
import { amountOf, useEcos } from '../ecos/ecosStore';
import { availableNear } from '../ecos/worldNodes';
import { combatInput, pressAttack, releaseAttack, skillInput } from '../scene/combatInput';
import { targets } from '../scene/targets';
import { attackPick, companionFocus } from '../scene/world';
import { HudGlyph } from './HudGlyph';
import { HUD_START, hudPeek, nextHud, showSkills, useHudMode, type HudEnemy } from './hudMode';

/** o mesmo alcance da plaquinha que aparece em cima do recurso mais perto */
const REACH = 4.5, ENEMY_R = 40, EVERY_MS = 200;

function nodeInReach(): string | null {
  const { view, inWorld } = useEcos.getState();
  if (!inWorld) return null;
  const { x, z } = companionFocus;
  let best: { id: string; d: number } | null = null;
  for (const n of availableNear(x, z, REACH)) {
    if (amountOf(view, n) < Math.min(...NODE_KINDS[n.kind].approaches.map((a) => a.cost))) continue;
    const d = Math.hypot(n.x - x, n.z - z);
    if (!best || d < best.d) best = { id: n.id, d };
  }
  return best?.id ?? null;
}
function enemiesNear(): HudEnemy[] {
  const out: HudEnemy[] = [], { x, z } = companionFocus;
  targets.forEach((t, key) => {
    if (!t.creature || t.r < 0) return; // caído fica com raio negativo até voltar
    const dist = Math.hypot(t.x - x, t.z - z);
    if (dist <= ENEMY_R) out.push({ key, name: t.creature.name, level: t.creature.level, hp: t.creature.hp(), dist, hostile: t.creature.hostile() });
  });
  return out;
}

export function HudModeWatcher() {
  useEffect(() => {
    let state = HUD_START, press = combatInput.pressId, cast = skillInput.id, act = -1e9;
    const look = () => {
      const now = performance.now();
      if (combatInput.holding || combatInput.pressId !== press || skillInput.id !== cast) { press = combatInput.pressId; cast = skillInput.id; act = now; }
      state = nextHud(state, { now, enemies: enemiesNear(), focus: attackPick.focus, lastAct: Math.max(act, hudPeek.at, combat.lastCombat), node: nodeInReach() });
      const old = useHudMode.getState(), t = state.target, hp = t ? Math.round(t.hp * 100) / 100 : 0;
      const sameTarget = t ? old.target?.name === t.name && old.target.level === t.level && old.target.hp === hp : !old.target;
      if (old.mode === state.mode && old.node === state.node && sameTarget) return;
      useHudMode.setState({ mode: state.mode, node: state.node, target: t ? { name: t.name, level: t.level, hp } : null });
      document.documentElement.dataset.hud = state.mode;
    };
    document.documentElement.dataset.hud = 'passeio';
    look();
    const timer = window.setInterval(look, EVERY_MS);
    return () => { window.clearInterval(timer); delete document.documentElement.dataset.hud; useHudMode.setState({ mode: 'passeio', node: null, target: null }); };
  }, []);
  return null;
}

/** Nome e vida de quem está na mira, no alto e no meio. */
export function TargetBar() {
  const t = useHudMode((s) => s.target);
  if (!t) return null;
  return (
    <div className="hud-target" role="status" aria-label={`${t.name}, nível ${t.level}, vida ${Math.round(t.hp * 100)}%`}>
      <b>{t.name} <small>nv {t.level}</small></b>
      <div className="bar"><i style={{ width: t.hp * 100 + '%' }} /></div>
    </div>
  );
}

/** Botão pequeno do passeio: abre as habilidades sem precisar de monstro (curar-se, treinar). */
export function SkillsPeek() {
  return <button type="button" className="skills-peek" aria-label="Mostrar as habilidades" onPointerDown={(e) => { e.preventDefault(); showSkills(); }} onClick={showSkills}><HudGlyph kind="skills" /></button>;
}

const GatherIcon = () => (
  <svg className="hud-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 21v-8M12 14c-4 0-6-2-6.500-6C10 8 12 10 12 14Zm0-2c0-4 2-6.500 6.500-7C18.500 9.500 16 12 12 12Z" fill="currentColor" fillOpacity="0.16" />
  </svg>
);

/** Botão grande: ataca; no celular deitado, perto de um recurso, abre as formas de coletar dele. */
export function MainAction({ bow, magic, adaptive }: { bow: boolean; magic: boolean; adaptive: boolean }) {
  const node = useHudMode((s) => (adaptive && s.mode === 'coleta' ? s.node : null));
  const busy = useEcos((s) => !!s.run && ['andando', 'coletando', 'confirmando'].includes(s.run.phase));
  const open = useEcos((s) => !!node && s.selected === node);
  if (node) {
    return (
      <button key="gather" className="attack-btn gather" disabled={busy} aria-expanded={open} aria-label="Coletar: ver as formas de coleta"
        onClick={() => useEcos.getState().select(open ? null : node)} onContextMenu={(e) => e.preventDefault()}>
        <GatherIcon /><em>{busy ? 'Coletando' : open ? 'Fechar' : 'Coletar'}</em>
      </button>
    );
  }
  return (
    <button key="attack" className={'attack-btn' + (bow ? ' bow' : '')} aria-label={bow ? 'Segure para carregar o arco e solte para atirar' : 'Atacar'}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); pressAttack(); }}
      onPointerUp={() => releaseAttack()} onPointerCancel={() => releaseAttack()} onContextMenu={(e) => e.preventDefault()}>
      {bow ? <span aria-hidden>🏹</span> : <HudGlyph kind={magic ? 'sintonia' : 'ataque'} />}
      <small>{bow ? 'segure' : 'F'}</small>
    </button>
  );
}
