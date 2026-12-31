/**
 * Mapas do jogo: o minimapa redondo no canto e a janela de mapa (toque nele ou tecla M), com uma aba para cada lugar.
 * Na folha ou na lista dá para marcar um destino; ele vira uma seta na borda do minimapa, com a distância.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { companionFocus, companionPose } from '../scene/world';
import { useGame } from '../store';
import { ART_H, ART_W } from './mapArt';
import { directionOf, fitLabels, onDial, type MapKey, type MapPlace, type MapSheet } from './mapData';
import { Corners, MAP_ICON, PlaceIcon, Skyline, Star } from './mapIcons';

export const useMap = create<{ open: boolean; pins: Partial<Record<MapKey, string>> }>(() => ({ open: false, pins: {} }));
const setPin = (key: MapKey, id: string | null) => useMap.setState((s) => ({ pins: { ...s.pins, [key]: id ?? undefined } }));
const close = () => useMap.setState({ open: false });

const images = new Map<string, HTMLImageElement>();
function image(src: string): HTMLImageElement | null {
  let im = images.get(src);
  if (!im) { im = new Image(); im.decoding = 'async'; im.src = src; images.set(src, im); }
  return im.complete && im.naturalWidth ? im : null;
}
const paths = Object.fromEntries(Object.entries(MAP_ICON).map(([k, d]) => [k, typeof Path2D === 'undefined' ? null : new Path2D(d)]));

/** Ajusta o canvas ao tamanho na tela (nítido em tela de alta densidade) e devolve o lado em px de CSS. */
function fit(cvs: HTMLCanvasElement): [CanvasRenderingContext2D, number] {
  const size = cvs.clientWidth, dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(size * dpr);
  if (cvs.width !== px) cvs.width = cvs.height = px;
  const g = cvs.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return [g, size];
}
function badge(g: CanvasRenderingContext2D, p: MapPlace, x: number, y: number, r: number) {
  if (p.hidden) { g.globalAlpha = 0.75; r *= 0.45; }
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = '#0b1433'; g.fill();
  g.lineWidth = Math.max(1.2, r * 0.16); g.strokeStyle = p.hidden ? '#a9a6c4' : '#e3c078'; g.stroke();
  const d = paths[p.icon];
  if (!p.hidden && d) { g.save(); g.translate(x, y); g.scale(r / 17, r / 17); g.translate(-12, -12); g.lineWidth = 2; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = p.color; g.stroke(d); g.restore(); }
  g.globalAlpha = 1;
}
/** Seta do Companion: aponta para onde ele olha. */
const ARROW = 'M0-13.5 10 10 0 4.5-10 10Z';
const turn = () => 180 - (companionPose.yaw * 180) / Math.PI;
const distance = (p: { x: number; z: number }) => Math.hypot(p.x - companionFocus.x, p.z - companionFocus.z);
/** Repete `draw` algumas vezes por segundo (mapa não precisa de 60 quadros). */
function useDraw(draw: () => void, fps: number) {
  const fn = useRef(draw); fn.current = draw;
  useEffect(() => {
    let raf = 0, last = 0;
    const loop = (t: number) => { raf = requestAnimationFrame(loop); if (t - last >= 1000 / fps - 2) { last = t; fn.current(); } };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [fps]);
}

/** `sheet` = onde o Companion está; `sheets` = as três folhas, na ordem das abas; `side` = o painel do Companion. */
export function WorldMap({ sheet, sheets, side, clock }: { sheet: MapSheet; sheets: MapSheet[]; side: ReactNode; clock: ReactNode }) {
  const cvs = useRef<HTMLCanvasElement>(null);
  const open = useMap((s) => s.open);
  const [far, setFar] = useState<number | null>(null);
  const pinId = useMap((s) => s.pins[sheet.key]);
  const pin = sheet.places.find((p) => p.id === pinId);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'm' || (el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable))) return;
      useMap.setState((s) => ({ open: !s.open }));
    };
    window.addEventListener('keydown', k); return () => { window.removeEventListener('keydown', k); close(); };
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
    const [g, size] = fit(cvs.current), half = sheet.mini, k = size / (half * 2), [cx, cy] = sheet.point(companionFocus.x, companionFocus.z), bg = image(sheet.art);
    g.fillStyle = '#1b2650'; g.fillRect(0, 0, size, size);
    // a folha inteira deslocada: o que cai fora do círculo é cortado
    if (bg) { g.imageSmoothingQuality = 'high'; g.drawImage(bg, size / 2 - cx * k, size / 2 - cy * k, ART_W * k, ART_H * k); }
    if (sheet.fallen) { g.fillStyle = '#2a0f3a99'; g.fillRect(0, 0, size, size); }
    const r = Math.max(7, size * 0.062);
    for (const p of sheet.places) {
      if (p.kind === 'area' || p.id === pinId) continue;
      const [x, y] = sheet.point(p.x, p.z), at = onDial(x - cx, y - cy, half, size, r + 2);
      if (!at.off) badge(g, p, at.x, at.y, r);
    }
    g.save(); g.translate(size / 2, size / 2); g.rotate((turn() * Math.PI) / 180); g.scale(size / 210, size / 210);
    const a = new Path2D(ARROW); g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = '#fff'; g.stroke(a); g.fillStyle = '#ff4d78'; g.fill(a); g.restore();
    if (pin) {
      const [x, y] = sheet.point(pin.x, pin.z), at = onDial(x - cx, y - cy, half, size, r + 8);
      badge(g, pin, at.x, at.y, r * 1.15);
      if (at.off) { g.save(); g.translate(at.x + Math.cos(at.angle) * (r + 5), at.y + Math.sin(at.angle) * (r + 5)); g.rotate(at.angle); g.beginPath(); g.moveTo(5, 0); g.lineTo(-3, 5); g.lineTo(-3, -5); g.closePath(); g.fillStyle = '#ffe08a'; g.strokeStyle = '#0b1330'; g.lineWidth = 2; g.stroke(); g.fill(); g.restore(); }
    }
  }, 20);

  return (
    <>
      <button className="world-map" onClick={() => useMap.setState({ open: true })} aria-label={`Abrir o mapa: ${sheet.title}${pin && far !== null ? `. Destino: ${pin.name}, ${far} metros` : ''}`} title={(pin ? `Destino: ${pin.name} · ` : '') + 'Abrir o mapa (M)'}>
        <span className="compass-n" aria-hidden="true"><b>N</b></span><span className="compass-s" aria-hidden="true"><b>S</b></span><span className="compass-e" aria-hidden="true"><b>L</b></span><span className="compass-w" aria-hidden="true"><b>O</b></span>
        <canvas ref={cvs} />
        {/* a etiqueta sai da frente da seta do destino */}
        <span className={'map-count' + (pin && pin.z > companionFocus.z ? ' up' : '')}>{pin && far !== null ? `${far} m` : 'Mapa'}</span>
      </button>
      {open && <MapWindow here={sheet.key} sheets={sheets} side={side} clock={clock} />}
    </>
  );
}

const TAB: Record<MapKey, { label: string; icon: MapPlace['icon'] }> = { cidade: { label: 'Áster', icon: 'portao' }, world: { label: 'Companion World', icon: 'estrela' }, arredores: { label: 'Arredores de Áster', icon: 'anel' } };

function MapWindow({ here, sheets, side, clock }: { here: MapKey; sheets: MapSheet[]; side: ReactNode; clock: ReactNode }) {
  const [key, setKey] = useState(here);
  const sheet = sheets.find((s) => s.key === key)!, isHere = key === here;
  const pinId = useMap((s) => s.pins[key]);
  const [over, setOver] = useState<string | null>(null);
  const [, tick] = useState(0);
  const box = useRef<HTMLDivElement>(null), folha = useRef<HTMLDivElement>(null), arrow = useRef<SVGGElement>(null), line = useRef<SVGLineElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; box.current?.focus(); const t = setInterval(() => tick((x) => x + 1), 1000); return () => { clearInterval(t); back?.focus?.(); }; }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
    window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true);
  }, []);
  useLayoutEffect(() => { const el = folha.current!, ro = new ResizeObserver(() => setW(el.clientWidth)); setW(el.clientWidth); ro.observe(el); return () => ro.disconnect(); }, []);

  const spots = useMemo(() => sheet.places.map((p) => { const [u, v] = sheet.point(p.x, p.z); return { p, u, v }; }), [sheet]);
  const named = spots.filter(({ p }) => p.kind !== 'area' && !p.hidden).map(({ p }) => ({ p, d: distance(p) }))
    .sort((a, b) => (key === 'world' ? Number(b.p.kind === 'passagem') - Number(a.p.kind === 'passagem') : 0) || (isHere ? a.d - b.d : 0));
  const hidden = spots.filter(({ p }) => p.hidden).length;
  // nomes que não cabem sem encostar em outro ficam só com o ícone (aparecem ao passar o mouse, e a lista tem todos)
  const shown = useMemo(() => {
    const k = w / ART_W, fs = Math.max(11, Math.min(15, w * 0.0185));
    return fitLabels(spots.filter(({ p }) => !p.hidden).sort((a, b) => Number(b.p.kind === 'passagem') - Number(a.p.kind === 'passagem'))
      .map(({ p, u, v }) => ({ id: p.id, x: u * k, y: v * k, w: p.name.length * fs * 0.46 + fs * 1.8, must: p.kind !== 'lugar' })), fs * 1.75, fs);
  }, [spots, w]);
  const pin = spots.find(({ p }) => p.id === pinId);

  useDraw(() => {
    if (!isHere) return;
    const [x, y] = sheet.point(companionFocus.x, companionFocus.z);
    arrow.current?.setAttribute('transform', `translate(${x} ${y}) rotate(${turn()}) scale(${Math.max(1.3, 780 / Math.max(1, w) * 1.25)})`);
    line.current?.setAttribute('x1', String(x)); line.current?.setAttribute('y1', String(y));
  }, 15);

  const toggle = (p: MapPlace) => setPin(key, p.id === pinId ? null : p.id);
  return (
    <div className="map-back" onClick={close}>
      <div className="map-book" ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={'Mapa: ' + sheet.title} onClick={(e) => e.stopPropagation()}>
        <nav className="map-tabs" aria-label="Mapas">
          {sheets.map((s) => (
            <button key={s.key} type="button" className={s.key === key ? 'on' : ''} aria-pressed={s.key === key} onClick={() => { setKey(s.key); setOver(null); }}>
              <PlaceIcon icon={TAB[s.key].icon} /><span>{TAB[s.key].label}</span>{s.key === here && <i title="Você está aqui" aria-label="você está aqui" />}
            </button>
          ))}
          <div className="map-clock">{clock}</div>
          <button type="button" className="map-close" onClick={close} aria-label="Fechar o mapa"><svg viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
        </nav>

        <aside className="map-pane map-me"><Corners />{side}<Skyline /></aside>

        <div className={'map-pane map-frame' + (sheet.fallen ? ' fallen' : '')}>
          <div className="map-folha" ref={folha}>
            <img src={sheet.art} width={ART_W} height={ART_H} alt="" draggable={false} />
            <svg viewBox={`0 0 ${ART_W} ${ART_H}`} aria-hidden="true">
              {isHere && pin && <line ref={line} x2={pin.u} y2={pin.v} className="map-route" />}
            </svg>
            {spots.map(({ p, u, v }) => {
              const style = { left: (u / ART_W) * 100 + '%', top: (v / ART_H) * 100 + '%' };
              if (p.hidden) return <i key={p.id} className="map-unknown" style={style} title={p.name} />;
              if (p.kind === 'area') return <span key={p.id} className={'map-tag area' + (shown.has(p.id) || over === p.id ? '' : ' bare')} style={style} aria-hidden="true"><b><span>{p.name}</span></b></span>;
              return (
                <button key={p.id} type="button" className={'map-tag' + (p.kind === 'passagem' ? ' gate' : '') + (p.id === pinId ? ' on' : '') + (p.id === over ? ' over' : '') + (shown.has(p.id) ? '' : ' bare')} style={style} aria-label={p.name} aria-pressed={p.id === pinId}
                  onClick={() => toggle(p)} onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)}>
                  <span className="map-ico" style={{ color: p.color }}><PlaceIcon icon={p.icon} /></span><b><span>{p.name}</span></b>
                </button>
              );
            })}
            {isHere && <svg className="map-you" viewBox={`0 0 ${ART_W} ${ART_H}`} aria-hidden="true"><g ref={arrow}><path d={ARROW} /></g></svg>}
          </div>
          <header className="map-title"><Star /><div><h2>{sheet.title}</h2><p>{sheet.subtitle}</p></div></header>
          <Star className="map-rose" letters />
          <Corners />
        </div>

        <section className="map-pane map-list" aria-label={sheet.list}>
          <Corners />
          <h3><Star />{sheet.list}</h3>
          <ul tabIndex={-1}>
            {named.map(({ p, d }) => (
              <li key={p.id}>
                <button type="button" className={(p.id === pinId ? 'on' : '') + (p.id === over ? ' over' : '')} aria-pressed={p.id === pinId} onClick={() => toggle(p)} onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)}>
                  <span className="map-ico" style={{ color: p.color }}><PlaceIcon icon={p.icon} /></span>
                  <span><b>{p.name}</b>{p.note && <small>{p.note}</small>}</span>
                  {isHere && <em>{Math.round(d)} m<small>{d < 5 ? 'aqui' : directionOf(p.x - companionFocus.x, p.z - companionFocus.z)}</small></em>}
                </button>
              </li>
            ))}
            {spots.filter(({ p }) => p.kind === 'area').map(({ p }) => (
              <li key={p.id} className="area" onPointerEnter={() => setOver(p.id)} onPointerLeave={() => setOver(null)}>
                <span className="map-ico" style={{ color: p.color }}><PlaceIcon icon={p.icon} /></span><span><b>{p.name}</b><small>{p.note}</small></span>
              </li>
            ))}
          </ul>
          <p>{hidden > 0 ? `Faltam ${hidden} lugares: chegue perto da pedra-guia para descobrir o nome.` : 'Toque num lugar para marcar o destino.'}</p>
        </section>
      </div>
    </div>
  );
}
