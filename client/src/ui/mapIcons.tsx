/** Desenhos dos mapas: ícones dos lugares (os mesmos no minimapa e na folha) e os enfeites da moldura. */
import type { MapIcon } from './mapData';

export const MAP_ICON: Record<MapIcon, string> = {
  portao: 'M4 21V11a8 8 0 0 1 16 0v10M8.5 21v-9a3.5 3.5 0 0 1 7 0v9M2.5 21h19M12 3V1',
  portal: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 3-1.4 2 1.4 2 1.4-2L12 10Z',
  estrela: 'm12 3 2.6 5.9 6.4.7-4.8 4.3 1.4 6.3L12 17l-5.6 3.2 1.4-6.3L3 9.6l6.4-.7L12 3Z',
  cristal: 'M12 2 6 9l2 9 4 4 4-4 2-9-6-7Zm0 0v20M6 9l6 3 6-3',
  livro: 'M12 6C10 4 7 4 3 4v14c4 0 7 0 9 2 2-2 5-2 9-2V4c-4 0-7 0-9 2Zm0 0v14',
  bigorna: 'M2 7h5M7 6h14c0 3.5-3 5.5-7 5.500V15l3 4H7l3-4v-3.500C8 11 7 9 7 6Z',
  frasco: 'M9 3h6M10 3v6l-5 9c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-9V3M7.5 14.500h9',
  escudo: 'M12 3 4 6v6c0 5 8 9 8 9s8-4 8-9V6l-8-3Zm0 4v9M9 10h6',
  espadas: 'M4 3l12 12M3 4v3l10 10M20 3 8 15M21 4v3L11 17M13.5 18.500l5-5M16.5 16l4 5M10.5 18.500l-5-5M7.5 16l-4 5',
  balanca: 'M12 3v18M7 21h10M4 6h16M4.5 6 2 14h5L4.5 6Zm15 0L17 14h5l-2.5-8Z',
  folhas: 'M12 21c0-6 1-9 8-12 0 7-3 10-8 10M12 17C12 11 9 7 3 5c0 7 3 11 9 12Z',
  caneca: 'M5 8h11v12H5V8Zm11 3h3v6h-3M5 8c0-4 4-5 5-3 2-2 6 0 6 3M9 12v5M12 12v5',
  cama: 'M3 19V6M3 15h18v4M21 15v-3c0-2-1-3-3-3h-8v6M6.5 9.500a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z',
  pessoa: 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21c0-5 3-8 8-8s8 3 8 8',
  anel: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
};
export const PlaceIcon = ({ icon }: { icon: MapIcon }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={MAP_ICON[icon]} /></svg>
);
/** Estrela dos ventos de oito pontas. */
export const Star = ({ className, letters }: { className?: string; letters?: boolean }) => (
  <svg className={className} viewBox="-50 -50 100 100" aria-hidden="true">
    <circle r="30" fill="#0b1433" stroke="#d9b56c" strokeWidth="1.6" /><circle r="24" fill="none" stroke="#d9b56c" strokeWidth="0.8" />
    {[45, 0].map((a) => <g key={a} transform={`rotate(${a}) scale(${a ? 0.62 : 1})`}>{[0, 90, 180, 270].map((q) => <g key={q} transform={`rotate(${q})`}><path d="M0-42 6-6 0 0Z" fill="#a47b36" /><path d="M0-42-6-6 0 0Z" fill="#fff0c4" /></g>)}</g>)}
    {letters && (['N', 'L', 'S', 'O'] as const).map((l, i) => <text key={l} x={[0, 46, 0, -46][i]} y={[-43, 4, 50, 4][i]} fill="#fbe6b4" fontSize="12" fontWeight="700" textAnchor="middle" stroke="#0b1433" strokeWidth="3" paintOrder="stroke">{l}</text>)}
  </svg>
);
/** Silhueta de Áster no pé do painel. */
export const Skyline = () => (
  <svg className="map-skyline" viewBox="0 0 200 74" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
    <path d="M0 70c20-2 26-8 34-8V46l6-9 6 9v14h10V42h4v-6h4v6h4v16h8V38l5-10 5 10v18h7V30l4-12V8M97 18l4 12v26h7V34l5-8 5 8v24h8V44h4v-6h4v6h4v16h10V50l6-9 6 9v12c8 0 20 6 40 8" />
    <path d="M97 2v18M89 10h16M91.5 4.500l11 11M102.5 4.500l-11 11M38 52h4M61 48h4M79 44h4M95 40h4M111 42h4M134 50h4M158 55h4" />
  </svg>
);
/** Canto da moldura (os outros três são este mesmo desenho, virado). */
export const Corners = () => <>{['tl', 'tr', 'bl', 'br'].map((c) => (
  <svg key={c} className={'map-corner ' + c} viewBox="0 0 60 60" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M2 58V20C2 9 9 2 20 2h38" strokeWidth="2.2" /><path d="M8 58V30c0-3 1-5 4-6 8-2 10-4 12-12 1-3 3-4 6-4h28" strokeWidth="1" /><path d="m13 7 5 6-5 6-5-6 5-6Z" fill="currentColor" stroke="none" />
  </svg>))}</>;
