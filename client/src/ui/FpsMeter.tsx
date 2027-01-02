import { usePerfMeter } from '../scene/perfMeter';

/** Monitor de FPS no alto da tela: quadros por segundo, o quadro mais lento e quanto do 3D está sendo desenhado. */
export function FpsMeter() {
  const on = usePerfMeter((s) => s.on), p = usePerfMeter((s) => s.sample);
  if (!on) return null;
  const tone = !p ? '' : p.fps >= 50 ? ' good' : p.fps >= 30 ? ' mid' : ' bad';
  return (
    <div className={'fps-meter' + tone}>
      <b>{p ? Math.round(p.fps) : '…'} FPS</b>
      {p && <span>pior {Math.round(p.worst)} ms · {p.w}×{p.h} ({p.dpr.toFixed(2)}) · {p.high ? 'alta' : 'leve'}</span>}
    </div>
  );
}
