/**
 * Chamado à Áster (painel do ADM): os NPCs da cidade e dos arredores. Duas listas: moradores e Defesa de Áster (os
 * militares têm a ficha da doutrina a mais). Regras em shared/rules/npcs.ts; plano em docs/CHAMADO_A_ASTER.md.
 * O modelo vai sem rig: o esqueleto humano e o pacote de animações são feitos aqui, como na Fábrica.
 */
import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  sanitizeNpc, npcStats, npcIssues, npcChoices, npcHereUntil, sanitizeWeather, sanitizeMission, sanitizeSkill, sanitizeBiome, biomeSlug, outskirtsGatePoint,
  NPC_ACTIONS, NPC_GEAR, NPC_GREETINGS, NPC_RELATIONS, NPC_STAYS, NPC_LIMITS, DAY_PHASES, WEATHERS, WEATHER_KINDS, DEFAULT_SKILLS,
  DIVISIONS, RANKS, DEFENSE_RINGS, DEFENSE_WEAPONS, WEAPON_LABEL, BATTLE_DUTIES, COMMAND_AURAS, GATES, GATE_IDS, LABYRINTH_R, TRENCH_R, FIELDS_R, OUT_WALL_R,
  type NpcDef, type NpcGear, type NpcGearKind, type NpcNode, type NpcChoice, type NpcPlace, type NpcMilitary, type NpcAction, type NpcGreeting, type NpcRelation, type NpcStay,
  type Division, type Rank, type DefenseRing, type DefenseWeapon, type BattleDuty, type CommandAura, type GateId, type MissionDef, type SkillDef, type BiomeConfig,
} from '@rules';
import { supabase } from '../backend/online';
import { safeName, uploadWorldAsset, useCatalog } from './catalog';
import { EditorHead, ListSearch, StudioActions, Tabs, ask, matches, useAdminDirty } from './adminKit';
import { AutoRig, glbHasRig } from './RigEditor';

const TrainingGround = lazy(() => import('./TrainingGround').then((m) => ({ default: m.TrainingGround })));
const NpcPreview = lazy(() => import('../scene/NpcPreview').then((m) => ({ default: m.NpcPreview })));
const ACTS = [['idle', 'Parado'], ['walk', 'Andando'], ['run', 'Correndo'], ['attack', 'Golpe'], ['happy', 'Feliz']] as const;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const opts = (o: Record<string, string | { label: string }>) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{typeof v === 'string' ? v : v.label}</option>);

function Chips<T extends string>({ legend, all, on, onToggle, hint }: { legend: string; all: [T, string][]; on: readonly T[]; onToggle: (k: T) => void; hint?: string }) {
  return (
    <fieldset><legend>{legend}</legend>
      <div className="chips">{all.map(([k, label]) => <button key={k} type="button" className={'chip' + (on.includes(k) ? ' on' : '')} aria-pressed={on.includes(k)} onClick={() => onToggle(k)}>{label}</button>)}</div>
      {hint && <small className="hint">{hint}</small>}
    </fieldset>
  );
}
/** Uma linha por fala (o saneamento tira as vazias ao salvar). */
function Lines({ label, value, max, onChange, placeholder }: { label: string; value: string[]; max: number; onChange: (v: string[]) => void; placeholder?: string }) {
  return <label>{label} (uma por linha, até {max})<textarea rows={4} value={value.join('\n')} placeholder={placeholder} onChange={(e) => onChange(e.target.value.split('\n').slice(0, max))} /></label>;
}

export function NpcStudio() {
  const cat = useCatalog<NpcDef>('npcs', sanitizeNpc);
  const missions = useCatalog<MissionDef>('missions', sanitizeMission);
  const skillRows = useCatalog<SkillDef>('skills', sanitizeSkill);
  const [biomes, setBiomes] = useState<BiomeConfig[]>([]);
  useEffect(() => { void supabase().from('biomes').select('slug,name,description,palette,settings,assets').then(({ data }) => setBiomes((data ?? []).map(sanitizeBiome).filter((b) => b.settings.kind === 'world'))); }, []);
  const [army, setArmy] = useState(false);
  const [training, setTraining] = useState(false);
  const [draft, setDraft] = useState<NpcDef | null>(null);
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  const [newName, setNewName] = useState('');
  const [tab, setTab] = useState('ficha');
  const [q, setQ] = useState('');
  const [act, setAct] = useState<string>('idle');
  const [rigUrl, setRigUrl] = useState<string | null>(null);
  useAdminDirty(dirty);

  const run = async (f: () => Promise<unknown>, ok: string) => { setBusy(true); setMsg(null); try { await f(); setMsg(ok ? { ok: true, text: ok } : null); } catch (e) { setMsg({ text: (e as Error).message }); } finally { setBusy(false); } };
  const leave = async () => !dirty || ask({ title: 'Trocar sem salvar?', body: 'Há mudanças não salvas neste NPC. Se trocar agora, elas se perdem.', confirm: 'Trocar e descartar', cancel: 'Continuar editando', danger: true });
  const open = (n: NpcDef | null, s: 'draft' | 'published' = 'draft', d = false) => { setDraft(n); setStatus(s); setDirty(d); setMsg(null); setRigUrl(null); setAct('idle'); };
  const pick = async (slug: string) => { const r = cat.rows?.find((x) => x.slug === slug); if (r && await leave()) { setTraining(false); open(structuredClone(r.data), r.status); } };
  const side = async (v: boolean) => { if (v !== army && await leave()) { setArmy(v); setTraining(false); open(null); setTab('ficha'); } };
  const edit = (p: Partial<NpcDef>) => { setDraft((d) => (d ? { ...d, ...p } : d)); setDirty(true); };
  async function create() {
    const slug = biomeSlug(newName);
    if (cat.rows?.some((r) => r.slug === slug)) { setMsg({ text: `Já existe "${slug}".` }); return; }
    const n = sanitizeNpc({ slug, name: newName, race: 'Humano', actions: army ? { observar: 3, caminhar: 1 } : { caminhar: 3, observar: 1 }, size: 1.15, ...(army ? { military: {}, place: { map: 'arredores' } } : {}) });
    if (!n) { setMsg({ text: 'Use um nome com pelo menos duas letras.' }); return; }
    if (!(await leave())) return;
    open(n, 'draft', true); setNewName(''); setTab('ficha'); setTraining(false);
  }

  async function uploadModel(f: File) {
    if (!draft) return;
    await run(async () => {
      if (!/\.glb$/i.test(f.name)) throw new Error('Envie um arquivo .GLB.');
      if (await glbHasRig(f)) throw new Error('Este .GLB já tem esqueleto. Exporte sem rig: o jogo encaixa o dele, com as animações.');
      const up = await uploadWorldAsset(`npcs/${draft.slug}/${Date.now()}-${safeName(f.name)}.glb`, f);
      edit({ model: up }); setRigUrl(up.url);
    }, '');
  }
  /** Rig pronto: gera as animações para este esqueleto e guarda os dois arquivos juntos. */
  async function finishRig(file: File, progress: (m: string) => void) {
    if (!draft) return;
    const { prepareRigPackage } = await import('../m2m/rigPackage');
    const pack = await prepareRigPackage(file, progress);
    progress('Enviando modelo e animações…');
    const base = `npcs/${draft.slug}/${Date.now()}`;
    const body = await uploadWorldAsset(`${base}-${safeName(file.name)}.glb`, file);
    const anims = await uploadWorldAsset(`${base}-${safeName(pack.animations.name)}.glb`, pack.animations);
    edit({ model: { ...body, anims } }); setRigUrl(null);
    setMsg({ ok: true, text: `Rig pronto, com ${pack.count} animações. Confira na prévia e salve.` });
  }

  const clean = useMemo(() => (draft ? sanitizeNpc(draft) : null), [draft]);
  const issues = useMemo(() => (clean ? npcIssues(clean, { missions: missions.rows ? new Set(missions.rows.map((r) => r.slug)) : undefined, npcs: cat.rows ? new Set(cat.rows.map((r) => r.slug)) : undefined }) : []), [clean, missions.rows, cat.rows]);
  const skills = useMemo(() => { const m = new Map(DEFAULT_SKILLS.map((s) => [s.slug, s.name])); for (const r of skillRows.rows ?? []) m.set(r.slug, r.name); return [...m].sort((a, b) => a[1].localeCompare(b[1])); }, [skillRows.rows]);
  const list = (cat.rows ?? []).filter((r) => !!r.data.military === army && matches(q, r.name, r.slug, r.data.title, r.data.race, r.data.military && DIVISIONS[r.data.military.division].label));
  const groups: [string, typeof list][] = army
    ? (Object.keys(DIVISIONS) as Division[]).map((d) => [DIVISIONS[d].label, list.filter((r) => r.data.military!.division === d).sort((a, b) => RANKS[b.data.military!.rank].order - RANKS[a.data.military!.rank].order)])
    : [['Moradores', list]];
  const noTable = !!cat.error && /npcs/.test(cat.error);

  return (
    <div className="biome-studio">
      <aside className="biome-list">
        <Tabs label="Quem" idPrefix="npc-lado-" value={army ? 'defesa' : 'civis'} onChange={(k) => void side(k === 'defesa')} items={[{ key: 'civis', label: 'Moradores' }, { key: 'defesa', label: 'Defesa de Áster' }]} />
        <form className="biome-new" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={army ? 'Nome do militar ou da unidade' : 'Nome do morador'} maxLength={60} aria-label="Nome do novo NPC" />
          <button className="primary" disabled={!newName.trim()}>+ Chamar</button>
        </form>
        {army && <button className={'chip npc-train' + (training ? ' on' : '')} aria-pressed={training} onClick={() => setTraining(!training)}>{training ? 'Voltar às fichas' : 'Abrir o campo de treino'}</button>}
        <ListSearch value={q} onChange={setQ} label="Buscar NPC" count={list.length} />
        {cat.error && <p className="msg err">{noTable ? 'A tabela de NPCs ainda não existe no banco: dá para montar e ver, mas não para salvar.' : cat.error}</p>}
        {groups.map(([label, rows]) => rows.length > 0 && (
          <div key={label} className="biome-group"><h3>{label}</h3><ul>{rows.map((r) => (
            <li key={r.slug}><button className={draft?.slug === r.slug ? 'on' : ''} onClick={() => void pick(r.slug)}>
              <strong>{r.name}</strong>
              <small>{[r.data.military ? RANKS[r.data.military.rank].label : r.data.title || r.data.race, r.data.military?.sector && GATES[r.data.military.sector].label, r.status === 'draft' && 'rascunho'].filter(Boolean).join(' · ')}</small>
            </button></li>
          ))}</ul></div>
        ))}
      </aside>

      {training && army ? <Suspense fallback={<p className="hint">Abrindo o campo de treino…</p>}><TrainingGround npcs={(cat.rows ?? []).map((r) => (r.slug === clean?.slug ? clean : r.data)).filter((n) => n.military)} /></Suspense> : !draft || !clean ? <section className="biome-empty"><p>{army ? 'Chame uma unidade militar ou escolha uma da lista. A divisão já sugere o anel e a função da doutrina.' : 'Chame um morador ou escolha um da lista.'}</p>{msg && <p className="msg err">{msg.text}</p>}</section> : (
        <section className="biome-editor">
          <EditorHead name={draft.name} sub={draft.military ? `${RANKS[draft.military.rank].label} · ${DIVISIONS[draft.military.division].label}` : [draft.title, draft.race].filter(Boolean).join(' · ')} color={draft.military ? '#3f6fd8' : '#e0b46a'} status={status} dirty={dirty} />
          {!draft.model ? <p className="npc-nobody">Sem modelo ainda. Envie o .GLB na parte “Modelo 3D” para ver o NPC aqui.</p> : <div className="biome-preview">
            <Suspense fallback={<p className="hint">Abrindo a prévia…</p>}><NpcPreview key={clean.slug} npc={clean} act={act} /></Suspense>
            <div className="preview-tools">
              {ACTS.map(([k, v]) => <button key={k} className={'chip' + (act === k ? ' on' : '')} onClick={() => setAct(k)}>{v}</button>)}
              <small>silhueta = Companion de 1 m</small>
            </div>
          </div>}
          <Tabs label="Partes do NPC" idPrefix="npc-" value={tab} onChange={setTab} items={[
            { key: 'ficha', label: 'Ficha', done: !!draft.lore.about },
            { key: 'modelo', label: 'Modelo 3D', done: !!draft.model?.anims },
            { key: 'conversa', label: 'Conversa', done: !!(draft.lines.length || draft.talk.length) },
            { key: 'rotina', label: 'Rotina e relações', done: draft.relations.length > 0 },
            { key: 'area', label: 'Área' },
            { key: 'defesa', label: 'Defesa', hidden: !draft.military, done: !!draft.military?.skills.length },
          ]} />
          <div className="biome-form">
            {tab === 'ficha' && <>
              <div className="grid-form">
                <label>Nome<input value={draft.name} onChange={(e) => edit({ name: e.target.value })} maxLength={60} /></label>
                <label>Raça<input value={draft.race} onChange={(e) => edit({ race: e.target.value })} maxLength={40} list="npc-racas" /></label>
                <label>Título ou ofício<input value={draft.title} onChange={(e) => edit({ title: e.target.value })} maxLength={60} placeholder="Padeira, Guardiã da Torre…" /></label>
              </div>
              <datalist id="npc-racas">{['Humano', 'Humana', 'Fada', 'Elfo', 'Elfa', 'Anão', 'Anã'].map((r) => <option key={r} value={r} />)}</datalist>
              <label>Quem é (todos leem)<textarea rows={3} value={draft.lore.about} maxLength={600} onChange={(e) => edit({ lore: { ...draft.lore, about: e.target.value } })} /></label>
              <fieldset><legend>A pergunta especial</legend>
                <small className="hint">Aparece na conversa quando a amizade chega no nível marcado. Ao perguntar, o NPC conta a história dele.</small>
                <div className="row-3">
                  <label>Pergunta<input value={draft.lore.question} maxLength={160} placeholder="De onde veio essa cicatriz?" onChange={(e) => edit({ lore: { ...draft.lore, question: e.target.value } })} /></label>
                  <label>Amizade<input type="number" min={0} max={NPC_LIMITS.bond} value={draft.lore.need} onChange={(e) => edit({ lore: { ...draft.lore, need: Number(e.target.value) } })} /></label>
                </div>
                <label>História que ele conta<textarea rows={5} value={draft.lore.secret} maxLength={1200} onChange={(e) => edit({ lore: { ...draft.lore, secret: e.target.value } })} /></label>
              </fieldset>
              <Chips legend="Missões que ele dá" all={(missions.rows ?? []).map((r) => [r.slug, r.name + (r.status === 'draft' ? ' (rascunho)' : '')])} on={draft.missions} onToggle={(m) => edit({ missions: toggle(draft.missions, m) })} hint="São as da aba Missões. Para uma missão só abrir por uma resposta, marque-a na conversa em vez de aqui." />
            </>}

            {tab === 'modelo' && <>
              <div className="model-box">
                <small className={draft.model?.anims ? 'ok' : ''}>{draft.model?.anims ? 'Modelo com esqueleto e animações.' : draft.model ? 'Modelo enviado, ainda sem esqueleto.' : 'Envie o .GLB sem rig, em T ou com os braços afastados e as mãos vazias. O esqueleto humano e as animações entram sozinhos.'}</small>
                <div className="row">
                  <label className="upload"><input type="file" accept=".glb,model/gltf-binary" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void uploadModel(f); }} />{draft.model ? 'Trocar modelo .GLB' : 'Enviar modelo .GLB'}</label>
                  {draft.model && <button className="link" disabled={busy} onClick={() => setRigUrl(draft.model!.url)}>{draft.model.anims ? 'refazer o rig' : 'fazer o rig'}</button>}
                  {draft.model && <button className="link" disabled={busy} onClick={() => edit({ model: undefined })}>tirar modelo</button>}
                </div>
              </div>
              <label>Altura (m)<input type="number" step={0.05} min={0.3} max={6} value={draft.size} onChange={(e) => edit({ size: Number(e.target.value) })} style={{ width: 110 }} /></label>
              <GearEditor gear={draft.gear} busy={busy} onChange={(gear) => edit({ gear })} upload={(f, done) => void run(async () => {
                if (!/\.glb$/i.test(f.name)) throw new Error('Envie um arquivo .GLB.');
                done(await uploadWorldAsset(`npcs/${draft.slug}/${Date.now()}-${safeName(f.name)}.glb`, f));
              }, '')} />
              {rigUrl && <AutoRig url={rigUrl} name={draft.name} rig="human" onClose={() => setRigUrl(null)} onDone={finishRig} />}
            </>}

            {tab === 'conversa' && <>
              <Lines label="Falas soltas, no balão" value={draft.lines} max={NPC_LIMITS.lines} onChange={(lines) => edit({ lines })} placeholder={'Bom dia, viajante!\nHoje o pão saiu cedo.'} />
              <TalkEditor draft={draft} edit={edit} missions={(missions.rows ?? []).map((r) => [r.slug, r.name])} />
              {clean.talk.length > 0 && <TalkTest key={draft.slug} npc={clean} missionName={(s) => missions.rows?.find((r) => r.slug === s)?.name ?? s} />}
            </>}

            {tab === 'rotina' && <>
              <fieldset><legend>O que ele faz</legend>
                {(Object.keys(NPC_ACTIONS) as NpcAction[]).map((a) => (
                  <label key={a} className="npc-slide"><span>{NPC_ACTIONS[a].label}<small>{NPC_ACTIONS[a].hint}</small></span>
                    <input type="range" min={0} max={5} value={draft.actions[a] ?? 0} onChange={(e) => edit({ actions: { ...draft.actions, [a]: Number(e.target.value) } })} /><output>{['nunca', 'raro', 'às vezes', 'normal', 'muito', 'quase sempre'][draft.actions[a] ?? 0]}</output></label>
                ))}
              </fieldset>
              <label>Quando um jogador chega perto<select value={draft.greeting} onChange={(e) => edit({ greeting: e.target.value as NpcGreeting })}>{opts(NPC_GREETINGS)}</select></label>
              <fieldset><legend>Com outros NPCs</legend>
                {draft.relations.map((r, i) => {
                  const set = (p: Partial<typeof r>) => edit({ relations: draft.relations.map((x, j) => (j === i ? { ...x, ...p } : x)) });
                  return (
                    <div key={r.npc} className="list-row">
                      <b>{cat.rows?.find((x) => x.slug === r.npc)?.name ?? r.npc}</b>
                      <select value={r.kind} aria-label="Relação" onChange={(e) => set({ kind: e.target.value as NpcRelation })}>{opts(NPC_RELATIONS)}</select>
                      <input className="grow" value={r.line} maxLength={140} placeholder="O que diz quando os dois se encontram" aria-label="Fala do encontro" onChange={(e) => set({ line: e.target.value })} />
                      <button className="link" onClick={() => edit({ relations: draft.relations.filter((_, j) => j !== i) })}>tirar</button>
                    </div>
                  );
                })}
                <select value="" aria-label="Adicionar relação" disabled={draft.relations.length >= NPC_LIMITS.relations} onChange={(e) => edit({ relations: [...draft.relations, { npc: e.target.value, kind: draft.military ? 'colega' : 'amizade', line: '' }] })}>
                  <option value="">+ Ligar a outro NPC…</option>{(cat.rows ?? []).filter((r) => r.slug !== draft.slug && !draft.relations.some((x) => x.npc === r.slug)).map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
                </select>
              </fieldset>
            </>}

            {tab === 'area' && <AreaEditor npc={clean} place={draft.place} biomes={biomes} military={draft.military} onChange={(p) => edit({ place: { ...draft.place, ...p } })} />}
            {tab === 'defesa' && draft.military && <DefenseEditor m={draft.military} skills={skills} onChange={(p) => edit({ military: { ...draft.military!, ...p } })} taken={(rank, sector) => (cat.rows ?? []).find((r) => r.slug !== draft.slug && r.data.military?.rank === rank && (rank === 'marechal' || r.data.military.sector === sector))?.name} />}

            {issues.length > 0 && <ul className="npc-issues">{issues.map((i) => <li key={i.text} className={i.stop ? 'stop' : ''}>{i.text}</li>)}</ul>}
            <StudioActions name={draft.name} status={status} dirty={dirty} busy={busy || noTable} msg={msg}
              what="para os jogadores" note={<small className="hint">Publicado e com modelo, ele aparece no jogo em até 5 minutos.</small>}
              onSave={() => void run(async () => { if (status === 'published' && issues.some((i) => i.stop)) throw new Error('Resolva os avisos em vermelho antes de salvar: este NPC já está no jogo.'); await cat.save(draft, status); setDirty(false); }, 'Salvo.')}
              onPublish={() => void run(async () => { if (issues.some((i) => i.stop)) throw new Error('Resolva os avisos em vermelho antes de publicar.'); await cat.save(draft, 'published'); setStatus('published'); setDirty(false); }, 'Publicado.')}
              onUnpublish={() => void run(async () => { await cat.save(draft, 'draft'); setStatus('draft'); setDirty(false); }, 'Voltou a ser rascunho.')}
              onDelete={() => void run(async () => { await cat.remove(draft.slug); open(null); }, '')} />
          </div>
        </section>
      )}
    </div>
  );
}

/** Arma, escudo e mochila: um arquivo para cada lugar do corpo. */
function GearEditor({ gear, busy, upload, onChange }: { gear: NpcGear[]; busy: boolean; upload: (f: File, done: (file: { url: string; path?: string }) => void) => void; onChange: (g: NpcGear[]) => void }) {
  const free = (Object.keys(NPC_GEAR) as NpcGearKind[]).filter((k) => !gear.some((g) => NPC_GEAR[g.kind].bone === NPC_GEAR[k].bone));
  const [pick, setPick] = useState<NpcGearKind>('espada');
  const kind = free.includes(pick) ? pick : free[0];
  const set = (i: number, p: Partial<NpcGear>) => onChange(gear.map((g, j) => (j === i ? { ...g, ...p } : g)));
  return (
    <fieldset><legend>O que ele leva</legend>
      <small className="hint">Cada coisa num .GLB separado, de pé. Cabe uma na mão direita, uma na esquerda, uma nas costas e uma cauda.</small>
      {gear.map((g, i) => (
        <div key={g.kind} className="list-row">
          <b className="grow">{NPC_GEAR[g.kind].label}</b>
          <label className="inline">Tamanho<input type="number" step={0.05} min={0.1} max={2.5} value={g.size} onChange={(e) => set(i, { size: Number(e.target.value) })} style={{ width: 80 }} /></label>
          <label className="inline" title="0 = na ponta de baixo, 1 = na ponta de cima">Onde segura<input type="number" step={0.05} min={0} max={1} value={g.hold} onChange={(e) => set(i, { hold: Number(e.target.value) })} style={{ width: 80 }} /></label>
          <label className="inline" title="Graus: positivo leva a ponta para longe do corpo">Inclinar<input type="number" step={5} min={-60} max={60} value={g.tilt ?? 0} onChange={(e) => set(i, { tilt: Number(e.target.value) })} style={{ width: 80 }} /></label>
          <label className="inline"><input type="checkbox" checked={g.flip} onChange={(e) => set(i, { flip: e.target.checked })} />virar de ponta-cabeça</label>
          <button className="link" onClick={() => onChange(gear.filter((_, j) => j !== i))}>tirar</button>
        </div>
      ))}
      {kind && <div className="row">
        <select value={kind} aria-label="O que adicionar" onChange={(e) => setPick(e.target.value as NpcGearKind)}>{free.map((k) => <option key={k} value={k}>{NPC_GEAR[k].label}</option>)}</select>
        <label className="upload"><input type="file" accept=".glb,model/gltf-binary" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(f, (up) => onChange([...gear, { kind, ...up, size: NPC_GEAR[kind].size, hold: NPC_GEAR[kind].hold, flip: NPC_GEAR[kind].flip }])); }} />Enviar .GLB</label>
      </div>}
    </fieldset>
  );
}

function TalkEditor({ draft, edit, missions }: { draft: NpcDef; edit: (p: Partial<NpcDef>) => void; missions: [string, string][] }) {
  const set = (i: number, p: Partial<NpcNode>) => edit({ talk: draft.talk.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const setC = (i: number, k: number, p: Partial<NpcChoice>) => set(i, { choices: draft.talk[i].choices.map((c, j) => (j === k ? { ...c, ...p } : c)) });
  const freeId = () => { let n = draft.talk.length + 1; while (draft.talk.some((t) => t.id === `trecho-${n}`)) n++; return draft.talk.length ? `trecho-${n}` : 'inicio'; };
  const label = (id: string) => { const i = draft.talk.findIndex((t) => t.id === id), t = draft.talk[i]?.text.trim(); return `${i + 1}. ${t ? t.slice(0, 34) + (t.length > 34 ? '…' : '') : 'sem texto'}`; };
  return (
    <fieldset><legend>Conversa com respostas</legend>
      <small className="hint">O trecho 1 abre a conversa. Cada resposta leva a outro trecho ou encerra, e pode mudar a amizade e abrir uma missão.</small>
      {draft.talk.map((t, i) => (
        <div key={t.id} className="npc-node">
          <div className="list-row"><b>Trecho {i + 1}</b><span className="grow" /><button className="link" onClick={() => edit({ talk: draft.talk.filter((_, j) => j !== i).map((x) => ({ ...x, choices: x.choices.map((c) => (c.next === t.id ? { ...c, next: '' } : c)) })) })}>tirar</button></div>
          <textarea rows={2} value={t.text} maxLength={400} aria-label={`O que o NPC diz no trecho ${i + 1}`} placeholder="O que o NPC diz" onChange={(e) => set(i, { text: e.target.value })} />
          {t.choices.map((c, k) => (
            <div key={k} className="npc-choice">
              <input value={c.text} maxLength={120} placeholder="Resposta do jogador" aria-label="Resposta do jogador" onChange={(e) => setC(i, k, { text: e.target.value })} />
              <label>Leva a<select value={c.next} onChange={(e) => setC(i, k, { next: e.target.value })}><option value="">Fim da conversa</option>{draft.talk.filter((x) => x.id !== t.id).map((x) => <option key={x.id} value={x.id}>{label(x.id)}</option>)}</select></label>
              <label>Abre a missão<select value={c.mission ?? ''} onChange={(e) => setC(i, k, { mission: e.target.value || undefined })}><option value="">Nenhuma</option>{missions.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select></label>
              <label>Muda a amizade<select value={c.bond} onChange={(e) => setC(i, k, { bond: Number(e.target.value) })}>{[3, 2, 1, 0, -1, -2, -3].map((v) => <option key={v} value={v}>{v > 0 ? `+${v}` : v}</option>)}</select></label>
              <label>Pede amizade<input type="number" min={0} max={NPC_LIMITS.bond} value={c.need} onChange={(e) => setC(i, k, { need: Number(e.target.value) })} /></label>
              <button className="link" onClick={() => set(i, { choices: t.choices.filter((_, j) => j !== k) })}>tirar</button>
            </div>
          ))}
          <button className="link" disabled={t.choices.length >= NPC_LIMITS.choices} onClick={() => set(i, { choices: [...t.choices, { text: '', next: '', bond: 0, need: 0 }] })}>+ resposta</button>
        </div>
      ))}
      <button className="ghost" disabled={draft.talk.length >= NPC_LIMITS.nodes} onClick={() => edit({ talk: [...draft.talk, { id: freeId(), text: '', choices: [] }] })}>+ Trecho</button>
    </fieldset>
  );
}

/** Conversa de mentira, para conferir o caminho sem entrar no jogo. */
function TalkTest({ npc, missionName }: { npc: NpcDef; missionName: (s: string) => string }) {
  const [at, setAt] = useState<string | null>(null);
  const [bond, setBond] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const [news, setNews] = useState('');
  const node = npc.talk.find((t) => t.id === at);
  const go = (c: NpcChoice) => {
    setBond((b) => Math.max(0, Math.min(NPC_LIMITS.bond, b + c.bond)));
    setNews([c.bond && `amizade ${c.bond > 0 ? '+' : ''}${c.bond}`, c.mission && `abriu a missão “${missionName(c.mission)}”`, c.reveals && 'contou a história'].filter(Boolean).join(' · '));
    setSaid(c.reveals ? npc.lore.secret : null); setAt(c.next || null);
  };
  return (
    <fieldset><legend>Testar a conversa</legend>
      <div className="row"><label className="inline">Amizade<input type="number" min={0} max={NPC_LIMITS.bond} value={bond} onChange={(e) => setBond(Number(e.target.value))} /></label>
        <button className="ghost" onClick={() => { setAt(npc.talk[0].id); setSaid(null); setNews(''); }}>{at ? 'Recomeçar' : 'Começar'}</button></div>
      <div aria-live="polite">{news && <small className="ok">{news}</small>}{said && <p className="npc-said">{said}</p>}
        {node && <><p className="npc-said"><b>{npc.name}:</b> {node.text || '…'}</p><div className="chips">{npcChoices(npc, node.id, bond).map((c, i) => <button key={i} className="chip" onClick={() => go(c)}>{c.text || '(sem texto)'}</button>)}</div></>}</div>
    </fieldset>
  );
}

const ringR: Record<DefenseRing, number> = { cidade: OUT_WALL_R + 6, labirinto: (OUT_WALL_R + LABYRINTH_R) / 2, trincheiras: (LABYRINTH_R + TRENCH_R) / 2, campos: (TRENCH_R + FIELDS_R) / 2 };

function AreaEditor({ npc, place, biomes, military, onChange }: { npc: NpcDef; place: NpcPlace; biomes: BiomeConfig[]; military?: NpcMilitary; onChange: (p: Partial<NpcPlace>) => void }) {
  const visit = place.stay === 'visita';
  const [weather, setWeather] = useState(() => sanitizeWeather(null));
  useEffect(() => { void supabase().from('game_config').select('values').eq('id', 1).maybeSingle().then(({ data }) => setWeather(sanitizeWeather((data?.values as { weather?: unknown } | undefined)?.weather))); }, []);
  // as próximas aparições de verdade (o relógio e o clima são os do jogo)
  const next = useMemo(() => {
    if (!visit) return [];
    const biome = biomes.find((b) => b.slug === npc.place.map)?.settings.weather, out: { at: number; to: number }[] = [], now = Date.now();
    for (let t = Math.floor(now / 300_000) * 300_000; t < now + 3 * 86_400_000 && out.length < 4; t += 300_000) {
      const to = npcHereUntil(npc, t, weather, biome);
      if (to !== null) { out.push({ at: t, to }); t = Math.max(t, to - 300_000); }
    }
    return out;
  }, [visit, npc.slug, npc.place, weather, biomes]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (t: number) => new Date(t).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  return <>
    <div className="grid-form">
      <label>Mapa<select value={place.map} onChange={(e) => onChange({ map: e.target.value })}>
        <option value="cidade">Áster (cidade)</option><option value="arredores">Arredores de Áster</option>{biomes.map((b) => <option key={b.slug} value={b.slug}>{b.name}</option>)}
        {!['cidade', 'arredores', ...biomes.map((b) => b.slug)].includes(place.map) && <option value={place.map}>{place.map}</option>}
      </select></label>
      <label>X<input type="number" value={place.x} onChange={(e) => onChange({ x: Number(e.target.value) })} /></label>
      <label>Z<input type="number" value={place.z} onChange={(e) => onChange({ z: Number(e.target.value) })} /></label>
      <label>Raio da área (m)<input type="number" min={1} max={80} value={place.r} onChange={(e) => onChange({ r: Number(e.target.value) })} /></label>
    </div>
    {military?.sector && <button className="ghost" onClick={() => { const p = outskirtsGatePoint(military.sector!, ringR[military.ring] - OUT_WALL_R); onChange({ map: 'arredores', x: Math.round(p.x), z: Math.round(p.z) }); }}>Pôr no posto: {DEFENSE_RINGS[military.ring].label}, {GATES[military.sector].label}</button>}
    <fieldset><legend>Permanência</legend>
      <select value={place.stay} aria-label="Permanência" onChange={(e) => onChange({ stay: e.target.value as NpcStay })}>{opts(NPC_STAYS)}</select>
      <small className="hint">{NPC_STAYS[place.stay].hint}.</small>
    </fieldset>
    {visit && <>
      <Chips legend="Hora do jogo (nenhuma marcada = qualquer)" all={Object.entries(DAY_PHASES) as [keyof typeof DAY_PHASES, string][]} on={place.phases} onToggle={(k) => onChange({ phases: toggle(place.phases, k) })} />
      <Chips legend="Clima (nenhum marcado = qualquer)" all={WEATHER_KINDS.map((k) => [k, WEATHERS[k].label])} on={place.weather} onToggle={(k) => onChange({ weather: toggle(place.weather, k) })} />
      <div className="grid-form">
        <label>Fica por (min)<input type="number" min={5} max={240} value={place.minutes} onChange={(e) => onChange({ minutes: Number(e.target.value) })} /></label>
        <label>Pausa depois (min)<input type="number" min={0} max={1440} value={place.pause} onChange={(e) => onChange({ pause: Number(e.target.value) })} /></label>
        <label>Chance<select value={place.chance} onChange={(e) => onChange({ chance: Number(e.target.value) })}>{[1, 0.75, 0.5, 0.25, 0.1].map((v) => <option key={v} value={v}>{v * 100}%</option>)}{![1, 0.75, 0.5, 0.25, 0.1].includes(place.chance) && <option value={place.chance}>{Math.round(place.chance * 100)}%</option>}</select></label>
      </div>
      <p className="hint">{next.length ? <>Próximas aparições, no seu horário: {next.map((n) => `${when(n.at)}, por ${Math.round((n.to - n.at) / 60_000)} min`).join(' · ')}.</> : 'Não aparece nos próximos 3 dias com estas condições.'} Um dia no jogo dura 8 horas.</p>
    </>}
  </>;
}

function DefenseEditor({ m, skills, onChange, taken }: { m: NpcMilitary; skills: [string, string][]; onChange: (p: Partial<NpcMilitary>) => void; taken: (r: Rank, s: GateId | null) => string | undefined }) {
  const other = RANKS[m.rank].unique ? taken(m.rank, m.sector) : undefined;
  return <>
    <div className="grid-form">
      <label>Divisão<select value={m.division} onChange={(e) => { const d = e.target.value as Division; onChange({ division: d, ring: DIVISIONS[d].ring, duty: DIVISIONS[d].duty }); }}>{opts(DIVISIONS)}</select></label>
      <label>Patente<select value={m.rank} onChange={(e) => onChange({ rank: e.target.value as Rank })}>{opts(RANKS)}</select></label>
      <label>Nível de combate<input type="number" min={1} max={60} value={m.level} onChange={(e) => onChange({ level: Number(e.target.value) })} /></label>
      <label>HP (0 = automático, {npcStats({ ...m, hp: 0 }).hp})<input type="number" min={0} max={100000} step={10} value={m.hp} onChange={(e) => onChange({ hp: Number(e.target.value) })} /></label>
    </div>
    <small className="hint">{DIVISIONS[m.division].about} Trocar a divisão ajusta o anel e a função.</small>
    {other && <p className="ap-why">{RANKS[m.rank].label} é um cargo único e já é de {other}.</p>}
    {RANKS[m.rank].unique && <label>Aura de comando<select value={m.aura ?? ''} onChange={(e) => onChange({ aura: (e.target.value || null) as CommandAura | null })}><option value="">Nenhuma</option>{opts(COMMAND_AURAS)}</select>{m.aura && <small className="hint">Até {COMMAND_AURAS[m.aura].r} m: {COMMAND_AURAS[m.aura].about}.</small>}</label>}
    <div className="grid-form">
      <label>Anel<select value={m.ring} onChange={(e) => onChange({ ring: e.target.value as DefenseRing })}>{opts(DEFENSE_RINGS)}</select></label>
      <label>Setor<select value={m.sector ?? ''} onChange={(e) => onChange({ sector: (e.target.value || null) as GateId | null })}><option value="">Reserva (onde precisar)</option>{GATE_IDS.map((g) => <option key={g} value={g}>{GATES[g].label}</option>)}</select></label>
      <label>Arma<select value={m.weapon} onChange={(e) => onChange({ weapon: e.target.value as DefenseWeapon })}>{DEFENSE_WEAPONS.map((w) => <option key={w} value={w}>{WEAPON_LABEL[w]}</option>)}</select></label>
      <label className="check"><input type="checkbox" checked={m.shield} onChange={(e) => onChange({ shield: e.target.checked })} /> Usa escudo</label>
    </div>
    <label>Função na batalha<select value={m.duty} onChange={(e) => onChange({ duty: e.target.value as BattleDuty })}>{opts(BATTLE_DUTIES)}</select><small className="hint">{BATTLE_DUTIES[m.duty].hint}.</small></label>
    <fieldset><legend>Habilidades de combate ({m.skills.length}/{NPC_LIMITS.skills})</legend>
      {m.skills.map((s) => <div key={s} className="list-row"><span className="grow">{skills.find(([k]) => k === s)?.[1] ?? s}</span><button className="link" onClick={() => onChange({ skills: m.skills.filter((x) => x !== s) })}>tirar</button></div>)}
      <select value="" aria-label="Adicionar habilidade" disabled={m.skills.length >= NPC_LIMITS.skills} onChange={(e) => onChange({ skills: [...m.skills, e.target.value] })}><option value="">+ Habilidade da Forja…</option>{skills.filter(([k]) => !m.skills.includes(k)).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
      <small className="hint">Usa a primeira que estiver pronta, nesta ordem.</small>
    </fieldset>
    <label>Recua para o anel de dentro com a vida em<select value={m.retreatAt} onChange={(e) => onChange({ retreatAt: Number(e.target.value) })}>{[0, 0.1, 0.2, 0.3, 0.5].map((v) => <option key={v} value={v}>{v ? `${v * 100}%` : 'Nunca recua'}</option>)}{![0, 0.1, 0.2, 0.3, 0.5].includes(m.retreatAt) && <option value={m.retreatAt}>{Math.round(m.retreatAt * 100)}%</option>}</select></label>
    <Lines label="Gritos de batalha" value={m.cries} max={NPC_LIMITS.cries} onChange={(cries) => onChange({ cries })} placeholder={'Por Áster!\nSegurem o portão!'} />
  </>;
}
