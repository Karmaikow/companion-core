/**
 * Conversa com um NPC: a fala dele e as respostas para escolher (a árvore escrita em Admin → Chamado à Áster).
 * Por enquanto só conta a história: amizade e missão valem no servidor e entram na etapa 4 (docs/CHAMADO_A_ASTER.md),
 * então aqui a amizade é sempre zero e resposta que abre missão avisa que ela ainda não está aberta.
 */
import { useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { npcChoices, type NpcChoice, type NpcDef } from '@rules';
import { companionFocus, socialHold } from '../scene/world';

type Where = () => { x: number; z: number };
export const useNpcTalk = create<{ npc: NpcDef | null; where: Where | null }>(() => ({ npc: null, where: null }));
export const openNpcTalk = (npc: NpcDef, where: Where) => useNpcTalk.setState({ npc, where });
const close = () => useNpcTalk.setState({ npc: null, where: null });
/** afastou-se mais que isto: a conversa acaba */
const LEAVE_R = 5;

export function NpcTalk() {
  const npc = useNpcTalk((s) => s.npc);
  useEffect(() => close, []); // trocar de mapa encerra a conversa
  return npc ? <Talk key={npc.slug} npc={npc} /> : null;
}

function Talk({ npc }: { npc: NpcDef }) {
  const first = npc.talk[0];
  const [at, setAt] = useState<{ node: string | null; text: string; note?: string }>(() => ({ node: first?.id ?? '', text: first?.text ?? npc.lines[Math.floor(Math.random() * npc.lines.length)] ?? '…' }));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', key);
    // o Companion fica parado olhando para o NPC; se a pessoa o levar embora, a conversa acaba
    const t = window.setInterval(() => {
      const p = useNpcTalk.getState().where?.(); if (!p) return;
      if (Math.hypot(companionFocus.x - p.x, companionFocus.z - p.z) > LEAVE_R) { close(); return; }
      Object.assign(socialHold, { until: performance.now() + 700, x: p.x, z: p.z });
    }, 300);
    return () => { window.removeEventListener('keydown', key); window.clearInterval(t); };
  }, []);
  const choices = at.node === null ? [] : npcChoices(npc, at.node, 0);
  const answer = (c: NpcChoice) => {
    const note = c.mission ? 'Esta missão ainda não está aberta.' : undefined;
    const next = npc.talk.find((t) => t.id === c.next);
    if (c.reveals) setAt({ node: next?.id ?? null, text: npc.lore.secret || next?.text || '…', note });
    else if (next) setAt({ node: next.id, text: next.text, note });
    else if (note) setAt({ node: null, text: at.text, note });
    else close();
  };
  return (
    <div className="npc-talk framed" role="dialog" aria-label={`Conversa com ${npc.name}`} tabIndex={-1} ref={box}>
      <header><h2>{npc.name}</h2>{npc.title && <small>{npc.title}</small>}<button className="close" onClick={close} aria-label="Encerrar a conversa">✕</button></header>
      <p className="npc-talk-say" aria-live="polite" key={at.text}>{at.text}</p>
      {at.note && <p className="hint" role="status">{at.note}</p>}
      <div className="npc-talk-answers">
        {choices.map((c, i) => <button key={i} onClick={() => answer(c)}>{c.text}</button>)}
        {!choices.length && <button onClick={close}>Até logo</button>}
      </div>
    </div>
  );
}
