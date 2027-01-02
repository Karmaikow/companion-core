/** Campo de treino da Defesa de Áster: escolhe a tropa e a horda, dá a ordem e assiste. Não grava nada. */
import { useEffect, useMemo, useState } from 'react';
import {
  BATTLE_DUTIES, BATTLE_ORDERS, COMMAND_AURAS, DIVISIONS, MACHINE_BASES, MACHINE_CHASSIS, MACHINE_EXTRAS, MACHINE_LIMIT, MACHINE_MATERIALS, MACHINE_PURPOSES, MACHINE_TARGETS, MOOD_LABEL, RANKS,
  barrier, battleSalvage, machineBlock, machineCost, machineSeconds, makeMachine, newBattle, npcStats, orderMachine, sanitizeCreature, sanitizeNpc,
  type Battle, type BattleOrder, type CreatureDef, type Division, type FighterMood, type Machine, type MachineMaterial, type MachinePurpose, type MachineStock, type NpcDef, type WarMonster,
} from '@rules';
import { fetchCatalog } from '../backend/catalog';
import { machinePortraits } from '../scene/machinePortrait';
import { TrainingField, type TrainingCast } from '../scene/TrainingField';

/** Enquanto não há militares cadastrados, as divisões lutam com bonecos de treino. */
const SPARE: NpcDef[] = (['cavalaria', 'infantaria', 'patrulha', 'engenharia', 'guardioes'] as Division[]).map((division) => sanitizeNpc({
  slug: 'treino-' + division, name: DIVISIONS[division].label, size: 1.25,
  military: { division, weapon: division === 'patrulha' ? 'arco' : division === 'guardioes' ? 'cajado' : division === 'infantaria' ? 'maca' : division === 'engenharia' ? 'ferramenta' : 'espada' },
})!);
/** quem faz o papel de cada monstro, com a altura no treino: a horda da guerra ainda não tem modelo, estas criaturas têm */
const ROLE: Record<WarMonster, { slug: string; size: number }> = { leve: { slug: 'booh', size: 0.9 }, pesado: { slug: 'tobbyas-von-i', size: 2.2 }, distancia: { slug: 'baby-ashey', size: 0.9 } };
const HORDES = 3, GATE_HP = 6000, CRYSTAL_HP = 6000;
/** materiais de mentira do treino: dá para duas ou três máquinas */
const STOCK: MachineStock = { 'pedra-de-ferro': 26, 'minerio-de-cobre': 18, 'cristal-safira': 6 };
const PURPOSES = Object.keys(MACHINE_PURPOSES) as MachinePurpose[], MATERIALS = Object.keys(MACHINE_MATERIALS) as MachineMaterial[];
const design = (p: MachinePurpose) => makeMachine(p, Math.floor(Math.random() * 2 ** 32));
const bill = (s: MachineStock) => MATERIALS.filter((k) => s[k]).map((k) => `${s[k]} ${MACHINE_MATERIALS[k].label}`).join(', ');

const wave = (size: number, heavy: number): WarMonster[] => Array.from({ length: size }, (_, i) => (i < size * heavy ? 'pesado' : i < size * (heavy + 0.25) ? 'distancia' : 'leve'));

/** cargo único (comandante, Marechal) só vai uma vez */
const most = (n: NpcDef) => (RANKS[n.military!.rank].unique ? 1 : 20);

export function TrainingGround({ npcs }: { npcs: NpcDef[] }) {
  const spare = npcs.length === 0, list = spare ? SPARE : npcs;
  const [monsters, setMonsters] = useState<TrainingCast['monsters']>({});
  useEffect(() => { void fetchCatalog<{ slug: string; name: string; data: object }>('creatures').then((rows) => {
    const out: TrainingCast['monsters'] = {};
    for (const k of Object.keys(ROLE) as WarMonster[]) { const r = rows.find((x) => x.slug === ROLE[k].slug), c: CreatureDef | null = r ? sanitizeCreature({ ...r.data, slug: r.slug, name: r.name }) : null; if (c?.model) out[k] = { ...c, size: ROLE[k].size }; }
    setMonsters(out);
  }, () => { /* sem catálogo: a horda vai de boneco */ }); }, []);
  const [count, setCount] = useState<Record<string, number>>({});
  const [size, setSize] = useState(12), [level, setLevel] = useState(10), [speed, setSpeed] = useState(1), [paused, setPaused] = useState(false);
  const [battle, setBattle] = useState<Battle | null>(null);
  const [, tick] = useState(0);
  const [plans, setPlans] = useState<Machine[]>(() => PURPOSES.map(design));
  const many = (n: NpcDef) => count[n.slug] ?? (most(n) === 1 ? 1 : 3), total = list.reduce((s, n) => s + many(n), 0);
  const cast = useMemo<TrainingCast>(() => ({ units: new Map(list.map((n) => [n.slug, n])), monsters }), [list, monsters]);

  function begin() {
    const units = list.flatMap((n) => Array.from({ length: many(n) }, (_, i) => ({ id: `${n.slug}#${i}`, mil: n.military! })));
    setPaused(false);
    setBattle(newBattle({ seed: Date.now() >>> 0, units, gateHp: GATE_HP, crystalHp: CRYSTAL_HP, stock: STOCK, waves: Array.from({ length: HORDES }, (_, i) => ({ at: 3 + i * 30, level: level + i, kinds: wave(size + i * 3, 0.1 + 0.06 * i) })) }));
  }
  const order = (o: BattleOrder) => { if (battle) { battle.order = o; tick((x) => x + 1); } };
  const built = battle?.fighters.filter((f) => f.machine).length ?? 0;
  const foes = battle?.fighters.filter((f) => f.side === 'horda' && f.hp > 0).length ?? 0;

  return (
    <section className="biome-editor npc-field">
      <h2>Campo de treino</h2>
      <p className="hint">Cada um age sozinho, pela função da ficha. Você só dá a ordem geral. Nada aqui é gravado.</p>
      {battle && <>
        <div className="biome-preview"><TrainingField battle={battle} cast={cast} speed={paused ? 0 : speed} onTick={() => tick((x) => x + 1)} />
          {battle.result && <p className={'npc-result ' + battle.result} role="status">{battle.result === 'vitoria' ? 'A cidade resistiu!' : 'O cristal caiu.'}{built > 0 && <small>{bill(battleSalvage(battle)) ? `Das máquinas voltaram: ${bill(battleSalvage(battle))}.` : 'Nada se salvou das máquinas.'}</small>}</p>}
        </div>
        <div className="npc-orders" role="group" aria-label="Ordem geral">
          {(Object.keys(BATTLE_ORDERS) as BattleOrder[]).map((o) => <button key={o} className={'chip' + (battle.order === o ? ' on' : '')} aria-pressed={battle.order === o} onClick={() => order(o)}>{BATTLE_ORDERS[o]}</button>)}
          <span className="grow" />
          <button className="chip" aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? 'Continuar' : 'Pausar'}</button>
          <button className={'chip' + (speed === 2 ? ' on' : '')} aria-pressed={speed === 2} onClick={() => setSpeed(speed === 2 ? 1 : 2)}>Velocidade 2×</button>
        </div>
        <div className="npc-vitals">
          <Bar label="Portão" {...battle.gate} note={barrier(battle) ? `barreira segura ${Math.round(barrier(battle) * 100)}%` : undefined} />
          <Bar label="Cristal" {...battle.crystal} />
          <span>Horda {battle.next} de {battle.waves.length}, {foes} {foes === 1 ? 'monstro' : 'monstros'} de pé</span>
        </div>
        <MachineYard battle={battle} plans={plans} onPlan={(i) => setPlans(plans.map((m, j) => (j === i ? design(m.purpose) : m)))} onOrder={(i) => { if (orderMachine(battle, plans[i])) setPlans(plans.map((m, j) => (j === i ? design(m.purpose) : m))); }} />
      </>}
      <table className="npc-troop">
        <thead><tr><th>Tropa</th><th>Função</th><th>HP</th><th>{battle ? 'Agora' : 'Quantos'}</th></tr></thead>
        <tbody>{list.map((n) => {
          const mine = battle?.fighters.filter((f) => f.id.startsWith(n.slug + '#')) ?? [];
          const moods = new Map<FighterMood, number>(); for (const f of mine) moods.set(f.mood, (moods.get(f.mood) ?? 0) + 1);
          return <tr key={n.slug}>
            <th scope="row">{n.name}{n.military!.aura && <small className="hint"> {COMMAND_AURAS[n.military!.aura].label}</small>}</th><td>{BATTLE_DUTIES[n.military!.duty].label}</td><td>{npcStats(n.military!).hp}</td>
            <td>{battle ? [...moods].map(([m, q]) => `${q} ${MOOD_LABEL[m]}`).join(', ') + (mine[0]?.tails ? `, ${mine[0].tails} ${mine[0].tails === 1 ? 'cauda' : 'caudas'}` : '') || 'ninguém' : <input type="number" min={0} max={most(n)} value={many(n)} aria-label={`Quantos: ${n.name}`} onChange={(e) => setCount({ ...count, [n.slug]: Math.max(0, Math.min(most(n), Math.round(Number(e.target.value) || 0))) })} />}</td>
          </tr>;
        })}</tbody>
      </table>
      {spare && <p className="hint">Ainda não há militares cadastrados: as divisões lutam como bonecos de treino.</p>}
      {battle ? <button className="primary" onClick={() => setBattle(null)}>Montar outra batalha</button> : <div className="npc-setup">
        <label>Monstros na primeira horda<input type="number" min={1} max={40} value={size} onChange={(e) => setSize(Math.max(1, Math.min(40, Math.round(Number(e.target.value) || 1))))} /></label>
        <label>Nível da horda<input type="number" min={1} max={60} value={level} onChange={(e) => setLevel(Math.max(1, Math.min(60, Math.round(Number(e.target.value) || 1))))} /></label>
        <button className="primary" disabled={!total} onClick={begin}>Começar a batalha</button>
      </div>}
    </section>
  );
}

/** As três encomendas do Corpo de Engenheiros. Cada projeto já mostra as peças e o preço; "Outro projeto" sorteia de novo. */
function MachineYard({ battle, plans, onOrder, onPlan }: { battle: Battle; plans: Machine[]; onOrder: (i: number) => void; onPlan: (i: number) => void }) {
  const faces = useMemo(() => machinePortraits(plans), [plans]);
  const up = battle.fighters.filter((f) => f.machine && f.hp > 0);
  return <section className="npc-yard" aria-label="Máquinas de engenharia">
    <h3>Máquinas</h3>
    <p className="hint">{MATERIALS.map((k) => `${battle.stock[k]} ${MACHINE_MATERIALS[k].label}`).join(', ')}. {up.length} de {MACHINE_LIMIT} de pé{up.some((f) => f.built! < 1) ? `, ${up.filter((f) => f.built! < 1).map((f) => `uma obra em ${Math.round(f.built! * 100)}%`).join(', ')}` : ''}. Os engenheiros montam no campo.</p>
    <div className="npc-plans">{plans.map((m, i) => {
      const p = MACHINE_PURPOSES[m.purpose], why = machineBlock(battle, m);
      return <article key={m.purpose}>
        {faces[i] && <img src={faces[i]} alt="" width={84} height={84} />}
        <div><b>{p.label}</b><small>{p.about}</small><small>{MACHINE_CHASSIS[m.chassis].label}, {MACHINE_BASES[m.base].label.toLowerCase()}, {MACHINE_EXTRAS[m.extra].label.toLowerCase()}; {MACHINE_TARGETS[m.target]}.</small></div>
        <small className="cost">{bill(machineCost(m))}. Cerca de {machineSeconds(m)} s de obra com um engenheiro.</small>
        <div className="row"><button className="primary" disabled={!!why} onClick={() => onOrder(i)}>Montar</button><button className="chip" onClick={() => onPlan(i)}>Outro projeto</button>{why && <small className="hint">{why}</small>}</div>
      </article>;
    })}</div>
  </section>;
}

function Bar({ label, hp, max, note }: { label: string; hp: number; max: number; note?: string }) {
  return <label>{label} {Math.ceil(hp)}{note && <small> ({note})</small>}<meter min={0} max={max} low={max * 0.3} value={hp} /></label>;
}
