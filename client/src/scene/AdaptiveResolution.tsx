/**
 * Resolução adaptativa: quando o jogo não segura a taxa de quadros, desenha com menos pixels; quando sobra folga,
 * volta a subir. O custo da cena cresce quase em linha com o número de pixels, então esta é a alavanca que mais
 * devolve quadros em aparelho fraco e em tela grande.
 *
 * Mede em janelas de ~0,75 s (ignora os primeiros segundos, que são de carregamento, e a aba oculta). Depois de
 * baixar, guarda um teto por um tempo para não ficar subindo e descendo sem parar. Se baixar NÃO deu mais quadros, o
 * limite é outro (economia de bateria a 30 quadros, processador): volta à nitidez de antes.
 *
 * No computador (modo alto) nunca desenha abaixo de 1 pixel por pixel da tela: abaixo disso o navegador estica a
 * imagem e os modelos ficam borrados e serrilhados. Medido numa AMD integrada a 1500×780: 1,0 custa ~20 ms por
 * quadro (~50 fps) e 0,75 custa ~13 ms — a diferença não pagava o borrão.
 *
 * No celular a tela é pequena em pontos (920×414) mas densa (~2,8 pixels por ponto): desenhar a 0,6–1 deixava cada
 * ponto do 3D com 3 a 4,5 pixels da tela. Lá o teto vem do total de pixels. Ver docs/NITIDEZ.md.
 */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

const LOW_FPS = 42, VERY_LOW_FPS = 28;
/**
 * Acima disto volta a subir. Era 56: com a tela a 60 Hz o jogo quase nunca passa disso, e depois de uma queda (um
 * carregamento, uma tempestade) a resolução ficava presa lá embaixo para sempre.
 */
const GOOD_FPS = 50;
/** baixar só vale se der pelo menos isto a mais de quadros */
const WORTH = 1.08;

/** Aparelho de toque (celular, tablet). Em desenvolvimento, `?toque` finge um. */
export const TOUCH = typeof window !== 'undefined' && (!!window.matchMedia?.('(pointer: coarse)').matches || (import.meta.env.DEV && new URLSearchParams(location.search).has('toque')));

export interface Limits { max: number; min: number }
/** Teto e piso da resolução (pixels desenhados por ponto da tela). `w`/`h` = tamanho da tela em pontos. */
export function resolutionLimits(high: boolean, deviceRatio: number, coarse: boolean, w = 920, h = 414): Limits {
  const own = deviceRatio || 1;
  if (coarse) {
    const fit = Math.sqrt((high ? 1.6e6 : 1.2e6) / Math.max(1, w * h));
    const max = Math.max(1, Math.min(own, high ? 2 : 1.75, fit));
    return { max, min: Math.min(high ? 1.3 : 1.2, max) };
  }
  const max = Math.min(high ? 1.75 : 1, Math.max(high ? 1 : 0.75, own));
  return { max, min: Math.min(high ? 1 : 0.6, max) };
}
const here = (high: boolean) => typeof window === 'undefined' ? resolutionLimits(high, 1, false) : resolutionLimits(high, window.devicePixelRatio, TOUCH, window.innerWidth, window.innerHeight);
/** Resolução com que a cena nasce (propriedade `dpr` do Canvas). */
export const startResolution = (high: boolean) => here(high).max;

export interface Control { dpr: number; low: number; good: number; ceiling: number; ceilingFor: number; /** descida em teste: de onde veio e quantos quadros fazia */ trial: { dpr: number; fps: number; wait: number } | null; /** segundos sem tentar descer de novo */ hold: number }
export const newControl = (max: number): Control => ({ dpr: max, low: 0, good: 0, ceiling: max, ceilingFor: 0, trial: null, hold: 0 });

/** Uma janela de medida: `fps` nos últimos `secs` segundos. Muda `c`. */
export function nextResolution(c: Control, fps: number, secs: number, { max, min }: Limits): void {
  c.ceilingFor -= secs; c.hold -= secs;
  if (c.ceilingFor <= 0) c.ceiling = max;
  if (c.trial) {
    if (c.trial.wait-- > 0) return; // a janela da troca tem o tropeço de recriar as imagens
    const t = c.trial; c.trial = null;
    if (fps < t.fps * WORTH) { c.dpr = Math.min(max, t.dpr); c.ceiling = max; c.hold = 45; c.low = 0; return; }
  }
  if (fps < LOW_FPS) {
    c.good = 0;
    if (++c.low < 2 || c.hold > 0 || c.dpr <= min + 0.01) return;
    // este nível não segurou: por 20 s não volta a ele
    c.ceiling = Math.max(min, c.dpr - 0.05); c.ceilingFor = 20;
    c.trial = { dpr: c.dpr, fps, wait: 1 };
    c.dpr = Math.max(min, c.dpr - (fps < VERY_LOW_FPS ? 0.3 : 0.15)); c.low = 0;
    return;
  }
  c.low = 0;
  if (fps <= GOOD_FPS) { c.good = 0; return; }
  const top = Math.min(max, c.ceiling);
  if (++c.good >= 4 && c.dpr < top - 0.01) { c.dpr = Math.min(top, c.dpr + 0.1); c.good = 0; }
}

/** `?medir` na URL: mostra na tela quadros, resolução e qualidade (para conferir num celular). */
const METER = typeof location !== 'undefined' && new URLSearchParams(location.search).has('medir');

export function AdaptiveResolution({ high }: { high: boolean }) {
  const setDpr = useThree((s) => s.setDpr);
  const size = useThree((s) => s.size);
  const lim = typeof window === 'undefined' ? resolutionLimits(high, 1, false) : resolutionLimits(high, window.devicePixelRatio, TOUCH, size.width || window.innerWidth, size.height || window.innerHeight);
  const { max } = lim;
  const st = useRef({ c: newControl(max), acc: 0, n: 0, warm: 3 });
  useEffect(() => { st.current = { c: newControl(max), acc: 0, n: 0, warm: 3 }; }, [max]);
  const meter = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!METER) return;
    const el = document.createElement('div'); el.className = 'res-meter'; document.body.append(el); meter.current = el;
    return () => { el.remove(); meter.current = null; };
  }, []);
  // `?dpr=1.25` na URL fixa a resolução (para comparar nitidez e custo sem o ajuste automático no meio)
  const fixed = typeof location === 'undefined' ? NaN : Number(new URLSearchParams(location.search).get('dpr') || NaN);
  useFrame((state, dt) => {
    const s = st.current;
    // em desenvolvimento, `window.__dpr` faz o mesmo sem recarregar (comparação lado a lado)
    const pin = import.meta.env.DEV ? Number((window as { __dpr?: number }).__dpr) || fixed : fixed;
    // o Canvas reaplica a própria `dpr` sempre que a cena re-renderiza (troca de clima, de hora...): mantém a nossa
    const want = pin > 0 ? pin : s.c.dpr;
    if (Math.abs(state.viewport.dpr - want) > 0.01) setDpr(want);
    // voltou de uma pausa (aba em segundo plano, travada longa de carregamento): não conta. O limite é alto de
    // propósito: a 2–3 quadros por segundo cada quadro leva ~0,4 s, e é justamente aí que mais precisa baixar.
    if (document.hidden || dt > 2) { s.acc = 0; s.n = 0; return; }
    if (s.warm > 0) { s.warm -= dt; return; }
    s.acc += dt; s.n++;
    if (s.acc < 0.75) return;
    const fps = s.n / s.acc, secs = s.acc;
    s.acc = 0; s.n = 0;
    if (meter.current) meter.current.textContent = `${Math.round(fps)} quadros · ${want.toFixed(2)} (${lim.min.toFixed(2)}–${max.toFixed(2)}) de ${window.devicePixelRatio.toFixed(2)} · ${state.gl.domElement.width}×${state.gl.domElement.height} · ${high ? 'alta' : 'leve'} · ${navigator.hardwareConcurrency ?? '?'} núcleos`;
    if (!(pin > 0)) nextResolution(s.c, fps, secs, lim);
  });
  return null;
}
