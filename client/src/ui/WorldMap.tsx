/**
 * Mapas do jogo (Companion World, arredores de Áster e a cidade): o minimapa redondo no canto e o mapa grande, que abre
 * no toque ou na tecla M. No mapa grande dá para marcar um destino; ele vira uma seta na borda do minimapa, com a distância.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { create } from 'zustand';
import { companionFocus, companionPose } from '../scene/world';
import { useGame } from '../store';
import { directionOf, onDial, type MapKey, type MapPlace, type MapSheet } from './mapData';

const usePins = create<{ pins: Partial<Record<MapKey, string>> }>(() => ({ pins: {} }));
const setPin = (key: MapKey, id: string | null) => usePins.setState((s) => ({ pins: { ...s.pins, [key]: id ?? undefined } }));

/** O fundo de cada mapa é pintado uma vez e reaproveitado pelo minimapa (um recorte) e pelo mapa grande. */
const SHEET_PX = 768;
const papers = new Map<MapKey, { stamp: unknown; canvas: HTMLCanvasElement; step: (() => boolean) | null }>();
function paper(sheet: MapSheet): HTMLCanvasElement {
  let p = papers.get(sheet.key);
  if (!p || p.stamp !== sheet.stamp) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = SHEET_PX;
    p = { stamp: sheet.stamp, canvas, step: sheet.paint(canvas.getContext('2d')!, SHEET_PX) };
    papers.set(sheet.key, p);
  }
  return p.canvas;
}
/** Continua a pintura do fundo que ficou pela metade (uma vez por quadro). */
function paintMore() { for (const p of papers.values()) if (p.step?.()) p.step = null; }

const FONT = '"Alegreya Sans", sans-serif';
/** Ajusta o canvas ao tamanho na tela (nítido em tela de alta densidade) e devolve o lado em px de CSS. */
function fit(cvs: HTMLCanvasElement): [CanvasRenderingContext2D, number] {
  const size = cvs.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(size * dpr);
  if (cvs.width !== px) cvs.width = cvs.height = px;
  const g = cvs.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, size];
}
function badge(g: CanvasRenderingContext2D, p: MapPlace, x: number, y: number, r: number) {
  if (p.hidden) { g.globalAlpha = 0.6; r *= 0.5; }
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = p.hidden ? '#28244a' : '#0f1838'; g.fill();
  g.lineWidth = Math.max(1.2, r * 0.18); g.strokeStyle = p.color; g.stroke();
  if (!p.hidden) { g.fillStyle = p.color; g.font = `${Math.round(r * 1.15)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(p.icon, x, y + 0.5); }
  g.globalAlpha = 1;
}
/** Seta do Companion: aponta para onde ele olha. */
function me(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.save(); g.translate(x, y); g.rotate(Math.PI - companionPose.yaw);
  g.beginPath(); g.moveTo(0, -r * 1.35); g.lineTo(r, r); g.lineTo(0, r * 0.45); g.lineTo(-r, r); g.closePath();
  g.lineJoin = 'round'; g.lineWidth = r * 0.5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#ff5f86'; g.fill();
  g.restore();
}
function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, color = '#fff6e0') {
  g.lineJoin = 'round'; g.lineWidth = 3.5; g.strokeStyle = '#0b1330'; g.strokeText(s, x, y); g.fillStyle = color; g.fillText(s, x, y);
}
const distance = (p: { x: number; z: number }) => Math.hypot(p.x - companionFocus.x, p.z - companionFocus.z);
/** Repete `draw` algumas vezes por segundo (mapa não precisa de 60 quadros). */
function useDraw(draw: () => void, fps: number, step = false) {
  const fn = useRef(draw); fn.current = draw;
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (t: number) => { raf = requestAnimationFrame(loop); if (step) paintMore(); if (t - last >= 1000 / fps - 2) { last = t; fn.current(); } };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [fps, step]);
}

export function WorldMap({ sheet }: { sheet: MapSheet }) {
  const cvs = useRef<HTMLCanvasElement>(null);
  const [open, setOpen] = useState(false);
  const [far, setFar] = useState<number | null>(null);
  const pinId = usePins((s) => s.pins[sheet.key]);
  const pin = sheet.places.find((p) => p.id === pinId);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'm' || (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))) return;
      setOpen((o) => !o);
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  // chegou: tira o destino
  useEffect(() => {
    if (!pin) { setFar(null); return; }
    const check = () => {
      const d = distance(pin);
      if (d < 5) { setPin(sheet.key, null); useGame.getState().toast(`Você chegou: ${pin.name}.`, 'gold'); } else setFar(Math.round(d));
    };
    check(); const t = setInterval(check, 400); return () => clearInterval(t);
  }, [pin?.id, sheet.key]); // eslint-disable-line react-hooks/exhaustive-deps

  useDraw(() => {
    if (!cvs.current?.clientWidth) return;
    const [g, size] = fit(cvs.current), bg = paper(sheet), half = sheet.mini, k = size / (half * 2);
    const { x: cx, z: cz } = companionFocus, m = SHEET_PX / (sheet.half * 2);
    g.fillStyle = '#10183a'; g.fillRect(0, 0, size, size);
    g.imageSmoothingEnabled = true;
    // a folha inteira deslocada: o que cai fora do círculo é cortado
    g.drawImage(bg, size / 2 - (cx + sheet.half) * k, size / 2 - (cz + sheet.half) * k, SHEET_PX / m * k, SHEET_PX / m * k);
    const r = Math.max(6, size * 0.056);
    for (const p of sheet.places) {
      if (p.kind === 'area' || p.id === pinId) continue;
      const at = onDial(p.x - cx, p.z - cz, half, size, r + 2);
      if (!at.off) badge(g, p, at.x, at.y, r);
    }
    me(g, size / 2, size / 2, Math.max(5, size * 0.042));
    if (pin) {
      const at = onDial(pin.x - cx, pin.z - cz, half, size, r + 8);
      badge(g, pin, at.x, at.y, r * 1.15);
      if (at.off) { g.save(); g.translate(at.x + Math.cos(at.angle) * (r + 5), at.y + Math.sin(at.angle) * (r + 5)); g.rotate(at.angle); g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, 5); g.lineTo(-3, -5); g.closePath(); g.fillStyle = '#ffe08a'; g.strokeStyle = '#0b1330'; g.lineWidth = 2; g.stroke(); g.fill(); g.restore(); }
    }
  }, 20, true);

  return (
    <>
      <button className="world-map" onClick={() => setOpen(true)} aria-label={`Abrir o mapa: ${sheet.title}${pin && far !== null ? `. Destino: ${pin.name}, ${far} metros` : ''}`} title={(pin ? `Destino: ${pin.name} · ` : '') + 'Abrir o mapa (M)'}>
        <span className="compass-n" aria-hidden="true"><b>N</b></span><span className="compass-s" aria-hidden="true"><b>S</b></span><span className="compass-e" aria-hidden="true"><b>L</b></span><span className="compass-w" aria-hidden="true"><b>O</b></span>
        <canvas ref={cvs} />
        {/* a etiqueta sai da frente da seta do destino */}
        <span className={'map-count' + (pin && pin.z > companionFocus.z ? ' up' : '')}>{pin && far !== null ? `${far} m` : 'Mapa'}</span>
      </button>
      {open && <BigMap sheet={sheet} pinId={pinId} onClose={() => setOpen(false)} />}
    </>
  );
}

function BigMap({ sheet, pinId, onClose }: { sheet: MapSheet; pinId?: string; onClose: () => void }) {
  const cvs = useRef<HTMLCanvasElement>(null), close = useRef<HTMLButtonElement>(null);
  const [over, setOver] = useState<string | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { close.current?.focus(); const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  const spots = useMemo(() => sheet.places.filter((p) => p.kind !== 'area'), [sheet]);
  const named = spots.filter((p) => !p.hidden).map((p) => ({ p, d: distance(p) }))
    .sort((a, b) => (sheet.key === 'cidade' ? 0 : Number(b.p.kind === 'passagem') - Number(a.p.kind === 'passagem')) || a.d - b.d);
  const hidden = spots.length - named.length;

  useDraw(() => {
    if (!cvs.current?.clientWidth) return;
    const [g, size] = fit(cvs.current), k = size / (sheet.half * 2), P = (p: { x: number; z: number }) => [size / 2 + p.x * k, size / 2 + p.z * k];
    g.imageSmoothingEnabled = true; g.drawImage(paper(sheet), 0, 0, size, size);
    const r = Math.max(8, Math.min(13, size * 0.022)), here: [number, number] = [size / 2 + companionFocus.x * k, size / 2 + companionFocus.z * k];
    const pin = spots.find((p) => p.id === pinId);
    if (pin) { const [x, y] = P(pin); g.setLineDash([6, 6]); g.lineWidth = 2.5; g.strokeStyle = '#fff3c4'; g.beginPath(); g.moveTo(...here); g.lineTo(x, y); g.stroke(); g.setLineDash([]); }
    // nomes que não cabem sem encostar em outro ficam de fora (a lista ao lado tem todos)
    const boxes: number[][] = [], fs = Math.max(11, Math.min(15, size * 0.026));
    const label = (s: string, x: number, y: number, force: boolean, color?: string) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const w = g.measureText(s).width / 2 + 3; x = Math.min(size - w - 2, Math.max(w + 2, x));
      const b = [x - w, y - fs * 0.6, x + w, y + fs * 0.6];
      if (!force && boxes.some((o) => b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1])) return;
      boxes.push(b); text(g, s, x, y, color);
    };
    for (const p of spots) { const [x, y] = P(p); badge(g, p, x, y, p.id === over || p.id === pinId ? r * 1.25 : r); if (!p.hidden) boxes.push([x - r, y - r, x + r, y + r]); }
    g.font = `700 ${fs}px ${FONT}`;
    for (const p of [...spots].sort((a, b) => Number(b.id === over || b.id === pinId) - Number(a.id === over || a.id === pinId) || Number(b.kind === 'passagem') - Number(a.kind === 'passagem'))) {
      const strong = p.id === over || p.id === pinId;
      if (p.hidden && !strong) continue;
      const [x, y] = P(p); label(p.name, x, y > size - r - fs * 1.5 ? y - r - fs * 0.75 : y + r + fs * 0.75, strong || p.kind === 'passagem');
    }
    g.font = `italic 600 ${fs}px ${FONT}`;
    for (const p of sheet.places) if (p.kind === 'area') { const [x, y] = P(p); label(p.name, x, y, false, '#ffe9b8'); }
    me(g, here[0], here[1], r * 0.85);
  }, 12);

  const nearest = (e: React.PointerEvent | React.MouseEvent) => {
    const b = e.currentTarget.getBoundingClientRect(), k = b.width / (sheet.half * 2), x = (e.clientX - b.left - b.width / 2) / k, z = (e.clientY - b.top - b.height / 2) / k;
    const best = spots.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) * k })).sort((a, b2) => a.d - b2.d)[0];
    return best && best.d < 22 ? best.p : null;
  };
  const toggle = (p: MapPlace) => setPin(sheet.key, p.id === pinId ? null : p.id);
  return (
    <div className="map-back" onClick={onClose}>
      <div className="map-sheet deco" role="dialog" aria-modal="true" aria-label={'Mapa: ' + sheet.title} onClick={(e) => e.stopPropagation()}>
        <header><h2>{sheet.title}</h2><button ref={close} type="button" className="map-close" onClick={onClose} aria-label="Fechar o mapa">×</button></header>
        <canvas ref={cvs} role="img" aria-label={`Mapa de ${sheet.title}. Os lugares estão na lista.`} style={{ cursor: over ? 'pointer' : undefined }}
          onPointerMove={(e) => setOver(nearest(e)?.id ?? null)} onPointerLeave={() => setOver(null)} onClick={(e) => { const p = nearest(e); if (p) toggle(p); }} />
        <section>
          <p className="map-help"><i aria-hidden="true">➤</i> é você. Toque num lugar para marcar o destino.</p>
          <ul>
            {named.map(({ p, d }) => (
              <li key={p.id}>
                <button type="button" className={p.id === pinId ? 'on' : ''} aria-pressed={p.id === pinId} onClick={() => toggle(p)} onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)}>
                  <span className="map-ico" style={{ color: p.color, borderColor: p.color }} aria-hidden="true">{p.icon}</span>
                  <span><b>{p.name}</b>{p.note && <small>{p.note}</small>}</span>
                  <em>{Math.round(d)} m<small>{d < 5 ? 'aqui' : directionOf(p.x - companionFocus.x, p.z - companionFocus.z)}</small></em>
                </button>
              </li>
            ))}
          </ul>
          {hidden > 0 && <p className="map-help">{hidden} lugares ainda não descobertos: chegue perto da pedra-guia para saber o nome.</p>}
        </section>
      </div>
    </div>
  );
}
